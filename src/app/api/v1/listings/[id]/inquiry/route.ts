import { route } from "@/server/http";
import { getInquiryOptions } from "@/server/modules/inquiry";

/** GET — contact options built from current data. Opening one is not an order or a sent message. */
export const GET = route<{ id: string }>(async (_req, h) => getInquiryOptions(h.ctx, h.params.id));
