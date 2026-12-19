import { route } from "@/server/http";
import { deleteAsset, getAssetStatus, updateAsset } from "@/server/modules/media";

export const GET = route<{ id: string }>(async (_req, h) => getAssetStatus(h.ctx, await h.actor(), h.params.id));
export const PATCH = route<{ id: string }>(async (_req, h) => updateAsset(h.ctx, await h.actor(), h.params.id, await h.body()));
export const DELETE = route<{ id: string }>(async (_req, h) => deleteAsset(h.ctx, await h.actor(), h.params.id));
