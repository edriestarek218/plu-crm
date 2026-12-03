import { sql } from "../db";

export async function consumeRate(bucket: string, limit: number, windowSeconds: number) {
  const rows = await sql<{ hits: number }[]>`
    insert into rate_buckets (bucket, hits, window_start)
    values (${bucket}, 1, now())
    on conflict (bucket) do update set
      hits = case
        when rate_buckets.window_start < now() - make_interval(secs => ${windowSeconds}) then 1
        else rate_buckets.hits + 1
      end,
      window_start = case
        when rate_buckets.window_start < now() - make_interval(secs => ${windowSeconds}) then now()
        else rate_buckets.window_start
      end
    returning hits
  `;
  return Number(rows[0]?.hits ?? 1) <= limit;
}
