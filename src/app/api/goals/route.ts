import { NextResponse, type NextRequest } from "next/server";
import { getDbMode } from "@/lib/db";
import { createGoal, listGoals, listImpulseChecks } from "@/lib/phase2-db";
import { createSavingsGoalSchema } from "@/lib/schemas";
import type { GoalsResponse } from "@/lib/types";
import { jsonError, resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

export async function GET(request: NextRequest) {
  const workspace = resolveWorkspace(request);
  try {
    const [goals, checks] = await Promise.all([
      listGoals(workspace.workspaceId),
      listImpulseChecks(workspace.workspaceId),
    ]);
    const totalSavedByGuardianInr = Math.round(
      checks.reduce((sum, c) => sum + c.amountSavedInr, 0) * 100,
    ) / 100;

    const body: GoalsResponse = {
      goals,
      totalSavedByGuardianInr,
      dbMode: getDbMode(),
    };
    const response = NextResponse.json(body, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    console.error("[api/goals] GET failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "DB_ERROR", "Could not load savings goals.");
  }
}

export async function POST(request: NextRequest) {
  const workspace = resolveWorkspace(request);
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return jsonError(workspace, 400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = createSavingsGoalSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonError(workspace, 400, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid goal.");
  }

  try {
    const goal = await createGoal(workspace.workspaceId, parsed.data);
    const response = NextResponse.json({ goal }, { status: 201 });
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    console.error("[api/goals] POST failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "DB_ERROR", "Could not save goal.");
  }
}
