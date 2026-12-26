import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { LIMITS, WORKSPACE_COOKIE } from "./constants";

/**
 * Lightweight workspace isolation (OWASP API1 / BOLA guard without a login wall):
 * - First request gets an HttpOnly, SameSite=Lax, random UUID cookie `hg_workspace_id`.
 * - Every DB query is scoped by this workspace id, so two browsers never see
 *   or delete each other's receipts or ledger rows.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface WorkspaceContext {
  workspaceId: string;
  isNew: boolean;
}

export function resolveWorkspace(request: NextRequest): WorkspaceContext {
  const existing = request.cookies.get(WORKSPACE_COOKIE)?.value;
  if (existing && UUID_RE.test(existing)) {
    return { workspaceId: existing, isNew: false };
  }
  return { workspaceId: crypto.randomUUID(), isNew: true };
}

export function withWorkspaceCookie<T>(
  response: NextResponse<T>,
  workspace: WorkspaceContext,
): NextResponse<T> {
  if (workspace.isNew) {
    const isProd = process.env.NODE_ENV === "production";
    response.cookies.set({
      name: WORKSPACE_COOKIE,
      value: workspace.workspaceId,
      httpOnly: true,
      // Production uses SameSite=None + Secure + Partitioned (CHIPS) so cookies work
      // inside the PakkaLu extension iframe on amazon.in / flipkart.com while keeping
      // strict per-origin workspace isolation (OWASP API1).
      sameSite: isProd ? "none" : "lax",
      secure: isProd,
      ...(isProd ? { partitioned: true } : {}),
      path: "/",
      maxAge: LIMITS.workspaceCookieMaxAgeSeconds,
    });
  }
  return response;
}

function getWorkspaceSigningSecret(): string {
  return (
    process.env.WORKSPACE_SIGNING_SECRET ||
    process.env.SARVAM_API_KEY ||
    "pakkalu-local-dev-signing-key"
  );
}

/**
 * Signed opaque token so an external client without browser cookies (e.g. iPhone
 * Apple Shortcuts) can write strictly into the user's OWN workspace — never
 * accepting raw unsigned workspace IDs (OWASP API1 / BOLA).
 */
export function signWorkspaceToken(workspaceId: string): string {
  const sig = createHmac("sha256", getWorkspaceSigningSecret())
    .update(`ws:${workspaceId}`)
    .digest("base64url");
  return `${workspaceId}.${sig}`;
}

export function verifyWorkspaceToken(token: string | null | undefined): string | null {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const workspaceId = token.slice(0, dot);
  const providedSig = token.slice(dot + 1);
  if (!UUID_RE.test(workspaceId) || !providedSig) return null;

  const expectedSig = createHmac("sha256", getWorkspaceSigningSecret())
    .update(`ws:${workspaceId}`)
    .digest("base64url");

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length) return null;
  return timingSafeEqual(a, b) ? workspaceId : null;
}

/** Clean JSON error helper: attaches workspace cookie + no-store cache header. */
export function jsonError(
  workspace: WorkspaceContext,
  status: number,
  code: string,
  error: string,
  headers?: Record<string, string>,
): NextResponse {
  const response = NextResponse.json(
    { error, code },
    { status, headers: { "Cache-Control": "no-store", ...headers } },
  );
  return withWorkspaceCookie(response, workspace);
}
