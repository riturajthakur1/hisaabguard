import { NextResponse, type NextRequest } from "next/server";
import { IMPULSE_RATE_LIMIT } from "@/lib/constants";
import { getDbMode, listTransactions } from "@/lib/db";
import { endOfIstMonth, startOfIstMonth } from "@/lib/ist";
import {
  DEFAULT_MONTHLY_BUDGETS,
  incrementPrimaryGoalSavings,
  insertImpulseCheck,
  listBudgets,
  listGoals,
  listImpulseChecks,
  updateImpulseDecision,
} from "@/lib/phase2-db";
import { checkRateLimit, rateLimitKey } from "@/lib/rate-limit";
import { SarvamServiceError } from "@/lib/sarvam";
import { evaluateImpulseWithPrism } from "@/lib/sarvam-phase2";
import { impulseCheckRequestSchema, impulseDecisionPatchSchema } from "@/lib/schemas";
import type { ImpulseCheckResponse, ImpulseListResponse } from "@/lib/types";
import { jsonError, resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

export async function GET(request: NextRequest) {
  const workspace = resolveWorkspace(request);
  try {
    const [checks, goals] = await Promise.all([
      listImpulseChecks(workspace.workspaceId),
      listGoals(workspace.workspaceId),
    ]);
    const totalSavedInr =
      Math.round(checks.reduce((sum, c) => sum + c.amountSavedInr, 0) * 100) / 100;

    const body: ImpulseListResponse = {
      checks,
      totalSavedInr,
      goal: goals[0] ?? null,
      dbMode: getDbMode(),
    };
    const response = NextResponse.json(body, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    console.error("[api/impulse-check] GET failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "DB_ERROR", "Could not load impulse check history.");
  }
}

export async function POST(request: NextRequest) {
  const workspace = resolveWorkspace(request);

  const limit = checkRateLimit({
    key: rateLimitKey("impulse-check", request),
    limit: IMPULSE_RATE_LIMIT.limit,
    windowMs: IMPULSE_RATE_LIMIT.windowMs,
  });
  const rateHeaders: Record<string, string> = {
    "X-RateLimit-Limit": String(limit.limit),
    "X-RateLimit-Remaining": String(limit.remaining),
  };
  if (!limit.allowed) {
    return jsonError(
      workspace,
      429,
      "RATE_LIMITED",
      `Too many impulse checks. Try again in ${limit.retryAfterSeconds}s.`,
      { ...rateHeaders, "Retry-After": String(limit.retryAfterSeconds) },
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return jsonError(workspace, 400, "INVALID_JSON", "Request body must be valid JSON.", rateHeaders);
  }

  const parsed = impulseCheckRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonError(
      workspace,
      400,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Check your purchase details.",
      rateHeaders,
    );
  }

  const input = parsed.data;
  try {
    const [budgets, transactions, goals] = await Promise.all([
      listBudgets(workspace.workspaceId),
      listTransactions(workspace.workspaceId),
      listGoals(workspace.workspaceId),
    ]);

    const monthStartMs = startOfIstMonth().getTime();
    const monthEndMs = endOfIstMonth().getTime();
    let envelopeSpentInr = 0;
    let totalMonthlySpentInr = 0;
    for (const tx of transactions) {
      const ts = Date.parse(tx.spentAt);
      if (ts < monthStartMs || ts >= monthEndMs) continue;
      totalMonthlySpentInr += tx.amountInr;
      if (tx.category === input.category) envelopeSpentInr += tx.amountInr;
    }

    const envelopeLimitInr =
      budgets.find((b) => b.category === input.category)?.monthlyLimitInr ??
      DEFAULT_MONTHLY_BUDGETS[input.category];
    const totalMonthlyBudgetInr = budgets.reduce((sum, b) => sum + b.monthlyLimitInr, 0);

    const primaryGoal = goals[0] ?? null;
    const goalRemainingInr = primaryGoal
      ? Math.max(0, primaryGoal.targetInr - primaryGoal.savedInr)
      : 20000;
    // Assume realistic ₹300/day savings pace when estimating delay days.
    const dailySavingsRate = Math.max(150, Math.round(goalRemainingInr / 90));
    const goalDelayDays = Math.max(1, Math.ceil(input.amountInr / dailySavingsRate));

    const istHour = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Kolkata",
        hour: "numeric",
        hour12: false,
      }).format(new Date()),
    ) % 24;

    const prism = await evaluateImpulseWithPrism({
      itemName: input.itemName,
      amountInr: input.amountInr,
      category: input.category,
      reason: input.reason,
      envelopeSpentInr,
      envelopeLimitInr,
      totalMonthlySpentInr,
      totalMonthlyBudgetInr,
      goalName: primaryGoal?.name ?? "Savings Goal",
      goalRemainingInr,
      goalDelayDays,
      istHour,
    });

    const saved = await insertImpulseCheck(workspace.workspaceId, {
      itemName: input.itemName,
      amountInr: input.amountInr,
      category: input.category,
      reason: input.reason ?? null,
      pImpulse: prism.pImpulse,
      budgetRiskScore: prism.budgetRiskScore,
      budgetRiskProbabilities: prism.budgetRiskProbabilities,
      recommendedAction: prism.recommendedAction,
      actionProbabilities: prism.actionProbabilities,
      actionConfidence: prism.actionConfidence,
      goalDelayDays,
      latencyMs: prism.latencyMs,
      userDecision: "pending",
      amountSavedInr: 0,
    });

    const envelopeRemainingAfterInr = Math.round((envelopeLimitInr - envelopeSpentInr - input.amountInr) * 100) / 100;
    const goalName = primaryGoal?.name ?? "your savings goal";
    const goalImpactLabel = `Delays "${goalName}" by ~${goalDelayDays} ${goalDelayDays === 1 ? "day" : "days"}`;

    const body: ImpulseCheckResponse = {
      check: saved,
      goalImpactLabel,
      envelopeRemainingAfterInr,
      envelopeLimitInr,
    };
    const response = NextResponse.json(body, {
      status: 200,
      headers: { "Cache-Control": "no-store", ...rateHeaders },
    });
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    if (error instanceof SarvamServiceError) {
      return jsonError(workspace, error.status, error.code, error.message, rateHeaders);
    }
    console.error("[api/impulse-check] POST failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "INTERNAL_ERROR", "Could not run Sarvam Prism impulse check.", rateHeaders);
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

  const parsed = impulseDecisionPatchSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonError(workspace, 400, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid decision.");
  }

  try {
    const result = await updateImpulseDecision(
      workspace.workspaceId,
      parsed.data.id,
      parsed.data.decision,
    );
    if (!result) {
      return jsonError(workspace, 404, "NOT_FOUND", "Impulse check not found in this workspace.");
    }

    const updatedGoal =
      result.savingsDeltaInr !== 0
        ? await incrementPrimaryGoalSavings(workspace.workspaceId, result.savingsDeltaInr)
        : null;

    const checks = await listImpulseChecks(workspace.workspaceId);
    const totalSavedInr =
      Math.round(checks.reduce((sum, c) => sum + c.amountSavedInr, 0) * 100) / 100;

    const response = NextResponse.json(
      { check: result.check, totalSavedInr, goal: updatedGoal },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    console.error("[api/impulse-check] PATCH failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "DB_ERROR", "Could not record your decision.");
  }
}
