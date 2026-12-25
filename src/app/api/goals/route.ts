import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDbMode } from "@/lib/db";
import {
  createGoal,
  deleteGoal,
  listGoals,
  listImpulseChecks,
  updateGoal,
} from "@/lib/phase2-db";
import { createSavingsGoalSchema, patchGoalSchema } from "@/lib/schemas";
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

export async function PATCH(request: NextRequest) {
  const workspace = resolveWorkspace(request);
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return jsonError(workspace, 400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = patchGoalSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonError(
      workspace,
      400,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid goal update.",
    );
  }

  try {
    const updated = await updateGoal(workspace.workspaceId, parsed.data);
    if (!updated) {
      return jsonError(workspace, 404, "NOT_FOUND", "Savings goal not found.");
    }
    const response = NextResponse.json({ goal: updated }, { status: 200 });
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    console.error("[api/goals] PATCH failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "DB_ERROR", "Could not update goal.");
  }
}

export async function DELETE(request: NextRequest) {
  const workspace = resolveWorkspace(request);
  const id = request.nextUrl.searchParams.get("id")?.trim() ?? "";
  if (!z.uuid().safeParse(id).success) {
    return jsonError(workspace, 400, "VALIDATION_ERROR", "Valid goal id UUID is required.");
  }

  try {
    const deleted = await deleteGoal(workspace.workspaceId, id);
    if (!deleted) {
      return jsonError(workspace, 404, "NOT_FOUND", "Savings goal not found.");
    }
    const response = NextResponse.json({ deleted: true }, { status: 200 });
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    console.error("[api/goals] DELETE failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "DB_ERROR", "Could not delete goal.");
  }
}
