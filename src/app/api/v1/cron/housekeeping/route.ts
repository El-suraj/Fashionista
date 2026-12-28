import { timingSafeEqual } from "node:crypto";
import { AppError } from "@/server/errors";
import { route } from "@/server/http";
import { drain, housekeeping } from "@/server/worker-core";

export const maxDuration = 60;

const authorized = (header: string | null) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * GET — daily housekeeping, called by Vercel Cron (vercel.json) with CRON_SECRET:
 * requeue stuck photo jobs, expire abandoned uploads, clear old rate-limit rows, and
 * process any photos still waiting. Refused without the secret.
 */
export const GET = route(async (req, h) => {
  if (!authorized(req.headers.get("authorization"))) throw new AppError("forbidden", "Not allowed.");
  await housekeeping(h.ctx);
  const processed = await drain(h.ctx, { maxJobs: 50, log: (m) => console.log(`[photos] ${m}`) });
  return { ok: true, processed };
});
