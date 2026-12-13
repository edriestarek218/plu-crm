import type { Scorecard } from "@/server/performance/scoring";
import { METRICS } from "@/server/performance/metrics";

const STATE_LABEL: Record<string, string> = {
  scored: "Scored",
  manual: "Manual / external",
  no_data: "No data",
  no_target: "No approved target",
};

function formatValue(value: string | null, unit: string) {
  if (value === null) return "—";
  if (unit === "percent") return `${Number(value).toFixed(1)}%`;
  if (unit === "currency") return `EGP ${Number(value).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  return Number(value).toLocaleString("en-US");
}

/** Item-level scorecard: every row says whether it counted and why. */
export function ScorecardView({ card, setStatus }: { card: Scorecard; setStatus: string }) {
  return (
    <section className="mt-4 grid gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <article className="panel">
          <p className="text-xs uppercase tracking-[0.12em] text-ink/50">Measured score</p>
          <p className="mt-2 text-3xl text-leaf">{card.score === null ? "No data" : `${card.score}%`}</p>
          <p className="text-xs text-ink/55">{card.official ? "Official — active KPI set" : `Preview — set is ${setStatus.replace("_", " ")}`}</p>
        </article>
        <article className="panel">
          <p className="text-xs uppercase tracking-[0.12em] text-ink/50">Weight measured</p>
          <p className="mt-2 text-3xl text-leaf">{Number(card.measuredWeight).toFixed(0)}% <span className="text-base text-ink/50">of {Number(card.totalWeight).toFixed(0)}%</span></p>
          <p className="text-xs text-ink/55">Coverage {card.coverage}%</p>
        </article>
        <article className="panel">
          <p className="text-xs uppercase tracking-[0.12em] text-ink/50">Operations cap</p>
          <p className="mt-2 text-3xl text-leaf">{card.cap === null ? "None" : `${card.cap}%`}</p>
          <p className="text-xs text-ink/55">From verified, preventable, substantiated incidents</p>
        </article>
      </div>
      {card.reasons.length ? <div className="notice">{card.reasons.map((reason) => <p key={reason}>{reason}</p>)}</div> : null}
      <div className="overflow-x-auto">
        <table className="directory-table">
          <thead><tr><th>KPI</th><th>Weight</th><th>Measurement</th><th>Actual</th><th>Target</th><th>Achievement</th><th>Points</th><th>State</th></tr></thead>
          <tbody>
            {card.items.map((item) => {
              const metric = item.metricKey ? METRICS[item.metricKey] : null;
              const unit = item.measurement?.unit ?? metric?.unit ?? "percent";
              return (
                <tr key={item.key}>
                  <td>{item.label}</td>
                  <td>{Number(item.weight).toFixed(0)}%</td>
                  <td>{metric ? <span title={`${metric.description} Source: ${metric.source}`}>{metric.label}</span> : <span className="text-ink/55">Not in CRM</span>}</td>
                  <td>
                    {formatValue(item.measurement?.value ?? null, unit)}
                    {item.measurement?.denominator ? <small className="block text-ink/55">{item.measurement.numerator} / {item.measurement.denominator}</small> : null}
                  </td>
                  <td>{formatValue(item.targetValue, unit)}</td>
                  <td>{item.achievement === null ? "—" : `${(Number(item.achievement) * 100).toFixed(1)}%`}</td>
                  <td>{item.contribution === null ? "—" : Number(item.contribution).toFixed(2)}</td>
                  <td><span className="pill" data-status={item.state === "scored" ? "approved" : item.state === "manual" ? "retired" : "draft"}>{STATE_LABEL[item.state]}</span>{item.reason ? <small className="block text-ink/55">{item.reason}</small> : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
