const hits = new Map<string, { count: number; started: number }>();

export function blocked(bucket: string, limit: number, windowMs: number) {
  const current = hits.get(bucket);
  if (!current || Date.now() - current.started > windowMs) return false;
  return current.count >= limit;
}

export function recordFailure(bucket: string, windowMs: number) {
  const now = Date.now();
  const current = hits.get(bucket);
  if (!current || now - current.started > windowMs) hits.set(bucket, { count: 1, started: now });
  else current.count += 1;
}

export function clearFailures(bucket: string) {
  hits.delete(bucket);
}
