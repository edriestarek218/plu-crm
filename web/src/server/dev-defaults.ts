/** Development defaults that must never sign sessions or open the database in a real deployment. */
export const DEV_AUTH_SECRET = "dev-only-plu-auth-secret-change-me";

type Env = Record<string, string | undefined>;

/** Production runtime, unless this is `next build` or the operator explicitly allowed development secrets (local Compose, e2e). */
function enforced(env: Env) {
  return env.NODE_ENV === "production" && env.NEXT_PHASE !== "phase-production-build" && env.PLU_ALLOW_DEV_SECRETS !== "true";
}

export function authSecret(env: Env = process.env) {
  const value = env.AUTH_SECRET;
  if (enforced(env) && (!value || value.length < 32 || value === DEV_AUTH_SECRET)) {
    throw new Error("AUTH_SECRET must be set to a non-default value of at least 32 characters in production.");
  }
  return value ?? DEV_AUTH_SECRET;
}

export function appPasswordFallbackAllowed(env: Env = process.env) {
  return !enforced(env);
}
