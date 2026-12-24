import "server-only";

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
    response.cookies.set({
      name: WORKSPACE_COOKIE,
      value: workspace.workspaceId,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: LIMITS.workspaceCookieMaxAgeSeconds,
    });
  }
  return response;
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
