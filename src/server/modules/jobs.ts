import { sql } from "drizzle-orm";
import type { Tx } from "../db/client";

export type JobRow = {
  id: number;
  kind: string;
  payload: Record<string, unknown>;
  dedupe_key: string;
  attempts: number;
  max_attempts: number;
};

/**
 * Queue a job inside the caller's transaction (outbox pattern).
 * One row per semantic job (dedupe_key). Re-enqueuing a finished/failed job resets it.
 */
export async function enqueue(db: Tx, kind: string, payload: Record<string, unknown>, dedupeKey: string) {
  await db.execute(sql`
    insert into jobs (kind, payload, dedupe_key)
    values (${kind}, ${JSON.stringify(payload)}::jsonb, ${dedupeKey})
    on conflict (dedupe_key) do update
      set state = 'queued', attempts = 0, run_after = now(), last_error = null,
          locked_at = null, payload = excluded.payload, updated_at = now()
      where jobs.state in ('done', 'failed')`);
}

/** Claim the next ready job. SKIP LOCKED lets several workers run safely. */
export async function claimJob(db: Tx, kinds: string[]): Promise<JobRow | null> {
  const rows = await db.execute<JobRow>(sql`
    update jobs set state = 'running', locked_at = now(), attempts = attempts + 1, updated_at = now()
    where id = (
      select id from jobs
      where state = 'queued' and run_after <= now()
        and kind in (${sql.join(kinds.map((k) => sql`${k}`), sql`, `)})
      order by run_after
      limit 1
      for update skip locked
    )
    returning id, kind, payload, dedupe_key, attempts, max_attempts`);
  return rows[0] ?? null;
}

export async function completeJob(db: Tx, id: number) {
  await db.execute(sql`update jobs set state = 'done', locked_at = null, updated_at = now() where id = ${id}`);
}

/**
 * Retry with exponential backoff, or give up. `permanent` skips retries for
 * errors that will never succeed (e.g. a file that isn't an image).
 * Returns true when the job is now permanently failed.
 */
export async function failJob(db: Tx, job: JobRow, error: string, permanent = false): Promise<boolean> {
  const giveUp = permanent || job.attempts >= job.max_attempts;
  const backoffSeconds = Math.min(600, 10 * 2 ** (job.attempts - 1));
  await db.execute(sql`
    update jobs set
      state = ${giveUp ? "failed" : "queued"}::job_state,
      run_after = now() + make_interval(secs => ${backoffSeconds}),
      last_error = ${error.slice(0, 1000)},
      locked_at = null,
      updated_at = now()
    where id = ${job.id}`);
  return giveUp;
}

/**
 * "Still working on it": long jobs (video) call this every few seconds so the stuck-job
 * sweep, which treats a job locked for 2 minutes as abandoned, leaves them alone.
 */
export async function touchJob(db: Tx, id: number) {
  await db.execute(sql`update jobs set locked_at = now() where id = ${id} and state = 'running'`);
}

/** Put jobs back in the queue if a worker died mid-run. */
export async function reclaimStuckJobs(db: Tx, olderThanSeconds = 300) {
  await db.execute(sql`
    update jobs set state = 'queued', locked_at = null, updated_at = now()
    where state = 'running' and locked_at < now() - make_interval(secs => ${olderThanSeconds})`);
}

/** Oldest queued job age in seconds — the "image queue age" launch metric. */
export async function queueAgeSeconds(db: Tx): Promise<number> {
  const rows = await db.execute<{ age: number | null }>(sql`
    select extract(epoch from now() - min(created_at))::int as age from jobs where state in ('queued', 'running')`);
  return Number(rows[0]?.age ?? 0);
}
