export async function withDeadlockRetry<T>(run: () => Promise<T>, attempts = 3): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      last = error;
      const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
      if ((code === "40P01" || code === "40001") && attempt < attempts - 1) continue;
      throw error;
    }
  }
  throw last;
}
