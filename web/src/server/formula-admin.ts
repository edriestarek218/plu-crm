import { and, desc, eq, sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { canManageStudio, type Session } from "./access";
import { supportsCalculations } from "./datasets/capabilities";
import { createCalculatedField } from "./columns";
import { currentDb, withTenant } from "./tenant";
import {
  calculationPeriodLocks,
  datasets,
  fields,
  formulaDependencies,
  formulaEvents,
  formulaTestCases,
  formulaTestResults,
  formulaVersions,
  formulas,
} from "./db/schema";
import { validateExpression } from "./formula/check";
import { calculateRows, detectCycle } from "./formula/engine";
import { referencedFields } from "./formula/parser";
import { parseFormula } from "./formula/parser";
import { previewDataset, recalculateDataset } from "./invoices";

type TestInputs = {
  row: Record<string, string | null>;
  peers?: Record<string, string | null>[];
};

const PROTECTED_OUTPUTS = new Set(["duplicate_count", "calculated_gp", "exception_status"]);

function sameRecord(left: Record<string, string | null>, right: Record<string, string | null>) {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) {
    if ((left[key] ?? null) !== (right[key] ?? null)) return false;
  }
  return true;
}

function outputMatches(expected: string, result: { numeric: string | null; text: string | null }) {
  if (expected === "blank") return result.numeric === null && result.text === null;
  if (result.text !== null) return result.text === expected;
  if (result.numeric === null) return false;
  try {
    return new Decimal(result.numeric).eq(expected);
  } catch {
    return false;
  }
}

async function fieldTypesFor(datasetId: string) {
  const rows = await currentDb().select().from(fields).where(eq(fields.datasetId, datasetId));
  return {
    rows,
    types: Object.fromEntries(rows.map((field) => [field.key, field.dataType])),
  };
}

async function latestExpressions(datasetId: string, key: string, outputFieldKey: string, expression: string) {
  const rows = await currentDb()
    .select({
      key: formulas.key,
      outputFieldKey: formulas.outputFieldKey,
      expression: formulaVersions.expression,
      version: formulaVersions.version,
    })
    .from(formulas)
    .innerJoin(formulaVersions, eq(formulaVersions.formulaId, formulas.id))
    .where(eq(formulas.datasetId, datasetId))
    .orderBy(desc(formulaVersions.version));
  const seen = new Set<string>();
  const defs: { outputFieldKey: string; expression: string }[] = [];
  for (const row of rows) {
    if (seen.has(row.key)) continue;
    seen.add(row.key);
    defs.push({
      outputFieldKey: row.key === key ? outputFieldKey : row.outputFieldKey,
      expression: row.key === key ? expression : row.expression,
    });
  }
  if (!seen.has(key)) defs.push({ outputFieldKey, expression });
  return defs;
}

async function recordEvent(formulaId: string | null, actorId: string, action: string, detail: Record<string, string | null>) {
  await currentDb().insert(formulaEvents).values({ formulaId, actorId, action, detail });
}

export async function runTestsForFormula(session: Session, formulaKey: string, draftExpression?: string) {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, () => runTestsForFormulaInner(formulaKey, draftExpression));
}

async function runTestsForFormulaInner(formulaKey: string, draftExpression?: string) {
  const [formula] = await currentDb().select().from(formulas).where(eq(formulas.key, formulaKey)).limit(1);
  if (!formula) return { ok: false as const, error: "Formula was not found." };
  const expression = draftExpression ?? (await publishedExpression(formula.publishedVersionId));
  if (!expression) return { ok: false as const, error: "There is no expression to test." };
  const checked = await checkedExpression(formula.datasetId, formula.outputFieldKey, expression);
  if (!checked.ok) return checked;
  const versions = await currentDb()
    .select({ key: formulas.key, outputFieldKey: formulas.outputFieldKey, expression: formulaVersions.expression, versionId: formulaVersions.id })
    .from(formulas)
    .innerJoin(formulaVersions, eq(formulaVersions.id, formulas.publishedVersionId))
    .where(eq(formulas.datasetId, formula.datasetId));
  const defs = versions.map((item) =>
    item.key === formulaKey ? { ...item, expression, versionId: item.versionId } : item,
  );
  if (!defs.some((item) => item.key === formulaKey)) {
    defs.push({
      key: formula.key,
      outputFieldKey: formula.outputFieldKey,
      expression,
      versionId: formula.publishedVersionId ?? formula.id,
    });
  }
  if (detectCycle(defs)) return { ok: false as const, error: "This expression creates a circular reference." };
  const needed = new Set<string>();
  const visit = (item: (typeof defs)[number]) => {
    if (needed.has(item.key)) return;
    needed.add(item.key);
    for (const ref of referencedFields(parseFormula(item.expression))) {
      const dependency = defs.find((candidate) => candidate.outputFieldKey === ref);
      if (dependency) visit(dependency);
    }
  };
  const target = defs.find((item) => item.key === formulaKey);
  if (target) visit(target);
  const independent = defs.filter((item) => needed.has(item.key));
  const cases = await currentDb().select().from(formulaTestCases).where(eq(formulaTestCases.formulaId, formula.id));
  const catalog = await fieldTypesFor(formula.datasetId);
  const results = cases.map((testCase) => {
    const inputs = testCase.inputs as TestInputs;
    const peers = inputs.peers ?? [inputs.row];
    let actual = "error";
    let passed = false;
    try {
      const calculated = calculateRows(independent, peers, catalog.types);
      const index = peers.findIndex((peer) => sameRecord(peer, inputs.row));
      const chosen = calculated[index === -1 ? 0 : index].find((item) => item.fieldKey === formula.outputFieldKey);
      if (!chosen || chosen.status === "error") actual = chosen?.error ?? "blank";
      else if (chosen.text !== null) actual = chosen.text;
      else if (chosen.numeric === null) actual = "blank";
      else actual = new Decimal(chosen.numeric).toFixed();
      passed = chosen && chosen.status !== "error" ? outputMatches(testCase.expectedOutput, chosen) : testCase.expectedOutput === "blank";
    } catch (error) {
      actual = error instanceof Error ? error.message : "error";
    }
    return { id: testCase.id, description: testCase.description, expected: testCase.expectedOutput, actual, passed };
  });
  return { ok: true as const, results };
}

async function checkedExpression(datasetId: string, outputFieldKey: string, expression: string) {
  const catalog = await fieldTypesFor(datasetId);
  const output = catalog.rows.find((field) => field.key === outputFieldKey);
  if (!output) return { ok: false as const, error: "The output column is not on this dataset." };
  return validateExpression(expression, catalog.types, output.dataType);
}

async function publishedExpression(versionId: string | null) {
  if (!versionId) return null;
  const [version] = await currentDb().select().from(formulaVersions).where(eq(formulaVersions.id, versionId)).limit(1);
  return version?.expression ?? null;
}

export async function saveDraft(session: Session, formulaKey: string, expression: string) {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, () => saveDraftInner(session, formulaKey, expression));
}

async function saveDraftInner(session: Session, formulaKey: string, expression: string) {
  const [formula] = await currentDb().select().from(formulas).where(eq(formulas.key, formulaKey)).limit(1);
  if (!formula) return { ok: false as const, error: "Formula was not found." };
  const checked = await checkedExpression(formula.datasetId, formula.outputFieldKey, expression);
  if (!checked.ok) return checked;
  const defs = await latestExpressions(formula.datasetId, formula.key, formula.outputFieldKey, expression);
  if (detectCycle(defs)) return { ok: false as const, error: "This expression creates a circular reference." };
  const versions = await currentDb().select().from(formulaVersions).where(eq(formulaVersions.formulaId, formula.id));
  const nextVersion = Math.max(0, ...versions.map((version) => version.version)) + 1;
  const current = versions.find((version) => version.id === formula.publishedVersionId);
  const [created] = await currentDb()
    .insert(formulaVersions)
    .values({
      formulaId: formula.id,
      version: nextVersion,
      expression,
      originalFormula: current?.originalFormula ?? "",
      sourceWorkbook: current?.sourceWorkbook ?? "",
      sourceSheet: current?.sourceSheet ?? "",
      sourceCell: current?.sourceCell ?? "",
      status: "draft",
    })
    .returning();
  if (checked.refs.length) {
    await currentDb().insert(formulaDependencies).values(checked.refs.map((fieldKey) => ({ versionId: created.id, fieldKey })));
  }
  if (!formula.publishedVersionId) {
    await currentDb().update(formulas).set({ status: "draft" }).where(eq(formulas.id, formula.id));
  }
  await recordEvent(formula.id, session.userId, "draft", { version: String(created.version) });
  return { ok: true as const, versionId: created.id };
}

export async function publishFormula(session: Session, formulaKey: string, versionId: string) {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, () => publishFormulaInner(session, formulaKey, versionId));
}

async function publishFormulaInner(session: Session, formulaKey: string, versionId: string) {
  const [version] = await currentDb().select().from(formulaVersions).where(eq(formulaVersions.id, versionId)).limit(1);
  if (!version) return { ok: false as const, error: "Version was not found." };
  if (version.status !== "approved") {
    return { ok: false as const, error: "Publish is blocked until this version is approved." };
  }
  const targeted = await runTestsForFormulaInner(formulaKey, version.expression);
  if (!targeted.ok) return targeted;
  if (targeted.results.length === 0 || targeted.results.some((result) => !result.passed)) {
    return { ok: false as const, error: "Publish is blocked until every test for this version passes." };
  }
  await currentDb().execute(sql`select id from formulas where id = ${version.formulaId} for update`);
  const [locked] = await currentDb().select().from(formulaVersions).where(eq(formulaVersions.id, versionId)).limit(1);
  if (!locked || locked.status !== "approved") {
    return { ok: false as const, error: "Publish is blocked until this version is approved." };
  }
  const [formula] = await currentDb().select().from(formulas).where(eq(formulas.key, formulaKey)).limit(1);
  if (!formula || formula.id !== version.formulaId) return { ok: false as const, error: "Formula was not found." };
  if (formula.publishedVersionId) {
    await currentDb().update(formulaVersions).set({ status: "retired" }).where(eq(formulaVersions.id, formula.publishedVersionId));
  }
  await currentDb().update(formulaVersions).set({ status: "published" }).where(eq(formulaVersions.id, versionId));
  await currentDb().update(formulas).set({ status: "published", publishedVersionId: versionId }).where(eq(formulas.id, formula.id));
  for (const result of targeted.results) {
    await currentDb().insert(formulaTestResults).values({
      testCaseId: result.id,
      formulaVersionId: versionId,
      actualOutput: result.actual,
      difference: result.passed ? "0" : `${result.actual} vs ${result.expected}`,
      passed: result.passed,
    });
  }
  const [dataset] = await currentDb().select().from(datasets).where(eq(datasets.id, formula.datasetId)).limit(1);
  if (dataset) await recalculateDataset(dataset.key);
  await recordEvent(formula.id, session.userId, "publish", { versionId });
  return { ok: true as const, results: targeted.results };
}

export async function approveFormula(session: Session, formulaKey: string, versionId: string, note: string) {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [version] = await currentDb().select().from(formulaVersions).where(eq(formulaVersions.id, versionId)).limit(1);
    if (!version || version.status !== "draft") return { ok: false as const, error: "Only a draft can be approved." };
    const targeted = await runTestsForFormulaInner(formulaKey, version.expression);
    if (!targeted.ok) return targeted;
    if (targeted.results.length === 0) return { ok: false as const, error: "Add a test before approving this equation." };
    if (targeted.results.some((result) => !result.passed)) {
      return { ok: false as const, error: "Approval is blocked until every test passes." };
    }
    await currentDb()
      .update(formulaVersions)
      .set({ status: "approved", approvedAt: new Date(), approvedBy: session.userId, approvalNote: note.trim() })
      .where(eq(formulaVersions.id, versionId));
    const [formula] = await currentDb().select().from(formulas).where(eq(formulas.key, formulaKey)).limit(1);
    if (formula) await recordEvent(formula.id, session.userId, "approve", { versionId, note: note.trim() });
    return { ok: true as const };
  });
}

export async function createDraftEquation(
  session: Session,
  input: {
    datasetKey: string;
    key: string;
    name: string;
    nameAr?: string;
    description: string;
    expression: string;
    outputFieldKey?: string;
    newOutput?: { key: string; label: string; dataType: string; permissions?: { roleCode: string; canRead: boolean; canWrite: boolean }[] };
    sourceWorkbook?: string;
    sourceSheet?: string;
    sourceCell?: string;
  },
) {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  if (!supportsCalculations(input.datasetKey)) {
    return { ok: false as const, error: "Calculated columns are not enabled for this dataset." };
  }
  const key = input.key.trim();
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(key)) return { ok: false as const, error: "Use an equation identifier such as EQ-NOTE-001." };
  return withTenant(session, async () => {
    const [dataset] = await currentDb().select().from(datasets).where(eq(datasets.key, input.datasetKey)).limit(1);
    if (!dataset) return { ok: false as const, error: "Dataset was not found." };
    const existing = await currentDb().select().from(formulas).where(eq(formulas.key, key)).limit(1);
    if (existing.length) return { ok: false as const, error: "That equation identifier already exists." };
    let outputFieldKey = input.outputFieldKey?.trim() ?? "";
    let checked: { ok: true; refs: string[] } | { ok: false; error: string } = { ok: false, error: "Choose the calculated column this equation fills." };
    if (input.newOutput?.key) {
      outputFieldKey = input.newOutput.key.trim();
      if (PROTECTED_OUTPUTS.has(outputFieldKey)) {
        return { ok: false as const, error: "That output already belongs to a published invoice equation." };
      }
      const catalog = await fieldTypesFor(dataset.id);
      checked = validateExpression(input.expression, { ...catalog.types, [outputFieldKey]: input.newOutput.dataType }, input.newOutput.dataType);
      if (!checked.ok) return checked;
      const created = await createCalculatedField(session, {
        datasetKey: dataset.key,
        key: input.newOutput.key,
        label: input.newOutput.label,
        dataType: input.newOutput.dataType,
        description: input.description,
        permissions: input.newOutput.permissions,
      });
      if (!created.ok) return created;
    }
    if (!outputFieldKey) return { ok: false as const, error: "Choose the calculated column this equation fills." };
    if (PROTECTED_OUTPUTS.has(outputFieldKey)) {
      return { ok: false as const, error: "That output already belongs to a published invoice equation." };
    }
    const [output] = await currentDb()
      .select()
      .from(fields)
      .where(and(eq(fields.datasetId, dataset.id), eq(fields.key, outputFieldKey)))
      .limit(1);
    if (!output || output.sourceKind !== "calculated") {
      return { ok: false as const, error: "The output column must be a calculated column on this dataset." };
    }
    const taken = await currentDb().select().from(formulas).where(and(eq(formulas.datasetId, dataset.id), eq(formulas.outputFieldKey, outputFieldKey))).limit(1);
    if (taken.length) return { ok: false as const, error: "Another equation already fills that column." };
    if (!input.newOutput?.key) {
      checked = await checkedExpression(dataset.id, outputFieldKey, input.expression);
    }
    if (!checked.ok) return checked;
    const defs = await latestExpressions(dataset.id, key, outputFieldKey, input.expression);
    if (detectCycle(defs)) return { ok: false as const, error: "This expression creates a circular reference." };
    const [formula] = await currentDb()
      .insert(formulas)
      .values({
        datasetId: dataset.id,
        key,
        name: input.name.trim() || key,
        nameAr: input.nameAr?.trim() ?? "",
        description: input.description.trim(),
        outputFieldKey,
        status: "draft",
      })
      .returning();
    const [version] = await currentDb()
      .insert(formulaVersions)
      .values({
        formulaId: formula.id,
        version: 1,
        expression: input.expression,
        originalFormula: "",
        sourceWorkbook: input.sourceWorkbook?.trim() ?? "",
        sourceSheet: input.sourceSheet?.trim() ?? "",
        sourceCell: input.sourceCell?.trim() ?? "",
        status: "draft",
      })
      .returning();
    if (checked.refs.length) {
      await currentDb().insert(formulaDependencies).values(checked.refs.map((fieldKey) => ({ versionId: version.id, fieldKey })));
    }
    await recordEvent(formula.id, session.userId, "create", { versionId: version.id });
    return { ok: true as const, key: formula.key, versionId: version.id };
  });
}

export async function addFormulaTestCase(
  session: Session,
  formulaKey: string,
  input: { description: string; expected: string; row: Record<string, string | null>; peers?: Record<string, string | null>[] },
) {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [formula] = await currentDb().select().from(formulas).where(eq(formulas.key, formulaKey)).limit(1);
    if (!formula) return { ok: false as const, error: "Formula was not found." };
    if (!input.description.trim() || !input.expected.trim()) return { ok: false as const, error: "A test needs a description and an expected result." };
    await currentDb().insert(formulaTestCases).values({
      formulaId: formula.id,
      description: input.description.trim(),
      expectedOutput: input.expected.trim(),
      inputs: { row: input.row, peers: input.peers },
    });
    await recordEvent(formula.id, session.userId, "test-case", { description: input.description.trim() });
    return { ok: true as const };
  });
}

export async function previewFormula(session: Session, formulaKey: string, expression: string) {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [formula] = await currentDb().select().from(formulas).where(eq(formulas.key, formulaKey)).limit(1);
    if (!formula) return { ok: false as const, error: "Formula was not found." };
    const checked = await checkedExpression(formula.datasetId, formula.outputFieldKey, expression);
    if (!checked.ok) return checked;
    const [dataset] = await currentDb().select().from(datasets).where(eq(datasets.id, formula.datasetId)).limit(1);
    if (!dataset) return { ok: false as const, error: "Dataset was not found." };
    const preview = await previewDataset(dataset.key, [{
      key: formula.key,
      outputFieldKey: formula.outputFieldKey,
      expression,
      versionId: formula.publishedVersionId ?? formula.id,
    }]);
    return { ok: true as const, changed: preview.changed, locked: preview.locked, rows: [] };
  });
}

export async function lockCalculationPeriod(
  session: Session,
  input: { datasetKey: string; periodStart: string; periodEnd: string; note: string },
) {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.periodStart) || !/^\d{4}-\d{2}-\d{2}$/.test(input.periodEnd)) {
    return { ok: false as const, error: "Use dates in YYYY-MM-DD form." };
  }
  if (input.periodStart > input.periodEnd) return { ok: false as const, error: "The start date must be on or before the end date." };
  return withTenant(session, async () => {
    const [dataset] = await currentDb().select().from(datasets).where(eq(datasets.key, input.datasetKey)).limit(1);
    if (!dataset) return { ok: false as const, error: "Dataset was not found." };
    const [lock] = await currentDb()
      .insert(calculationPeriodLocks)
      .values({
        datasetKey: dataset.key,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        note: input.note.trim(),
        lockedBy: session.userId,
      })
      .returning();
    await recordEvent(null, session.userId, "lock-period", { datasetKey: dataset.key, lockId: lock.id });
    return { ok: true as const, id: lock.id };
  });
}

export async function unlockCalculationPeriod(session: Session, lockId: string) {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [lock] = await currentDb().select().from(calculationPeriodLocks).where(eq(calculationPeriodLocks.id, lockId)).limit(1);
    if (!lock) return { ok: false as const, error: "That lock was not found." };
    await currentDb().delete(calculationPeriodLocks).where(eq(calculationPeriodLocks.id, lockId));
    await recordEvent(null, session.userId, "unlock-period", { lockId });
    return { ok: true as const };
  });
}

export { changeFieldDataType, createField, deleteField, updateFieldPresentation } from "./columns";
