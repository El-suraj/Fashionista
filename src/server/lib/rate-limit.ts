import { sql } from "drizzle-orm";
import type { Tx } from "../db/client";
import { AppError } from "../errors";

/**
 * Fixed-window counter in Postgres. Throws 429 once `limit` is exceeded.
 * bucket example: "suggest:guest:<hash>" or "otp:ip:1.2.3.4"
 */
export async function rateLimit(db: Tx, bucket: string, limit: number, windowSeconds: number) {
  const rows = await db.execute<{ hits: number }>(sql`
    insert into rate_limits (bucket, window_start, hits)
    values (${bucket}, to_timestamp(floor(extract(epoch from now()) / ${windowSeconds}) * ${windowSeconds}), 1)
    on conflict (bucket, window_start) do update set hits = rate_limits.hits + 1
    returning hits`);
  const hits = Number(rows[0]?.hits ?? 0);
  if (hits > limit) {
    throw new AppError("rate_limited", "Too many attempts. Please wait a little and try again.", undefined, {
      retryAfterSeconds: windowSeconds,
    });
  }
}
