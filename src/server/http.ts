import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { AppError } from "./errors";
import { appCtx } from "./app-context";
import { currentActor } from "./auth";
import { GUEST_COOKIE, hashGuest, isGuestToken, newGuestToken } from "./lib/guest";
import type { Ctx } from "./ports";
import type { Actor } from "./modules/makers";
import type { Guest } from "./modules/engagement";

type Params = Record<string, string>;

export interface Helpers<P extends Params> {
  params: P;
  ctx: Ctx;
  actor(): Promise<Actor | null>;
  /** The browser's guest identity; issues the cookie on first use. */
  guest(): Promise<Guest>;
  /** Existing guest identity only (no cookie issued) — for read paths. */
  existingGuest(): Promise<Guest | null>;
  body(): Promise<unknown>;
  ip: string | null;
}

type Handler<P extends Params> = (req: NextRequest, h: Helpers<P>) => Promise<unknown>;

const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Wraps every /api/v1 handler: CSRF origin check, JSON parsing, guest/actor
 * resolution, and one consistent error shape: { error: { code, message, fields? } }.
 */
export function route<P extends Params = Params>(handler: Handler<P>, opts: { cache?: string } = {}) {
  return async (req: NextRequest, context: { params: Promise<P> }) => {
    try {
      if (UNSAFE.has(req.method)) assertSameOrigin(req);
      const params = (await context.params) ?? ({} as P);
      const ctx = appCtx();
      let actorMemo: Promise<Actor | null> | undefined;
      const ip = clientIp(req);

      const helpers: Helpers<P> = {
        params,
        ctx,
        ip,
        actor: () => (actorMemo ??= currentActor()),
        guest: async () => {
          const store = await cookies();
          let token = store.get(GUEST_COOKIE)?.value;
          if (!isGuestToken(token)) {
            token = newGuestToken();
            store.set(GUEST_COOKIE, token, {
              httpOnly: true,
              sameSite: "lax",
              secure: process.env.NODE_ENV === "production",
              path: "/",
              maxAge: 60 * 60 * 24 * 365,
            });
          }
          return { hash: hashGuest(token, ctx.guestSecret), ip };
        },
        existingGuest: async () => {
          const token = (await cookies()).get(GUEST_COOKIE)?.value;
          return isGuestToken(token) ? { hash: hashGuest(token, ctx.guestSecret), ip } : null;
        },
        body: async () => {
          const type = req.headers.get("content-type") ?? "";
          if (!type.includes("application/json")) {
            throw new AppError("bad_request", "Send JSON with Content-Type: application/json.");
          }
          try {
            return await req.json();
          } catch {
            throw new AppError("bad_request", "Request body isn't valid JSON.");
          }
        },
      };

      const result = await handler(req, helpers);
      if (result instanceof Response) return result;
      const res = NextResponse.json(result ?? { ok: true });
      res.headers.set("Cache-Control", opts.cache ?? "private, no-store");
      return res;
    } catch (e) {
      // Next's own control-flow signals (e.g. "this route is dynamic" during build) must pass through.
      unstable_rethrow(e);
      return errorResponse(e);
    }
  };
}

export function errorResponse(e: unknown): NextResponse {
  if (e instanceof AppError) {
    const res = NextResponse.json(
      {
        error: {
          code: e.code,
          message: e.message,
          ...(e.fields ? { fields: e.fields } : {}),
          ...(e.extra ?? {}),
        },
      },
      { status: e.status },
    );
    if (e.code === "rate_limited" && typeof e.extra?.retryAfterSeconds === "number") {
      res.headers.set("Retry-After", String(e.extra.retryAfterSeconds));
    }
    return res;
  }
  if (e instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of e.issues) {
      const key = issue.path.join(".") || "_";
      fields[key] ??= issue.message;
    }
    return NextResponse.json(
      { error: { code: "validation_failed", message: "Some fields need attention.", fields } },
      { status: 422 },
    );
  }
  console.error("[api] unhandled error", e);
  return NextResponse.json(
    { error: { code: "internal", message: "Something went wrong. Please try again." } },
    { status: 500 },
  );
}

/** Browsers always send Origin on cross-site writes; reject a mismatch. */
function assertSameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser clients (tests, curl); cookies are SameSite=Lax
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    if (new URL(origin).host !== host) throw new AppError("forbidden", "Cross-site request blocked.");
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError("forbidden", "Cross-site request blocked.");
  }
}

function clientIp(req: NextRequest): string | null {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim().slice(0, 64);
  return req.headers.get("x-real-ip")?.slice(0, 64) ?? null;
}

/** Parse "If-Match: 7" / 'If-Match: "7"' into a version number. */
export function ifMatchVersion(req: NextRequest): number | null {
  const raw = req.headers.get("if-match");
  if (!raw) return null;
  const n = Number(raw.replace(/^W\//, "").replace(/"/g, "").trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

// Note: no CDN caching of API JSON. The feed is cached in the Next.js server
// cache (feed-cache.ts), which moderation can invalidate instantly; a CDN copy
// could keep showing a hidden post.
