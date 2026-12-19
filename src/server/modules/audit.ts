import type { Tx } from "../db/client";
import { auditEvents } from "../db/schema";

export async function audit(
  db: Tx,
  e: { actorAccountId: string | null; action: string; entity: string; entityId?: string; data?: unknown },
) {
  await db.insert(auditEvents).values({
    actorAccountId: e.actorAccountId,
    action: e.action,
    entity: e.entity,
    entityId: e.entityId ?? null,
    data: e.data ?? null,
  });
}
