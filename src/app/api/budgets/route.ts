import { NextResponse, type NextRequest } from "next/server";
import { getDbMode, listTransactions } from "@/lib/db";
import { endOfIstMonth, startOfIstMonth } from "@/lib/ist";
import { listBudgets, upsertBudget } from "@/lib/phase2-db";
import { upsertBudgetSchema } from "@/lib/schemas";
import type { BudgetEnvelope, BudgetsResponse, Category } from "@/lib/types";
import { jsonError, resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

export async function GET(request: NextRequest) {
  const workspace = resolveWorkspace(request);
  try {
    const [budgets, transactions] = await Promise.all([
      listBudgets(workspace.workspaceId),
      listTransactions(workspace.workspaceId),
    ]);

    const monthStartMs = startOfIstMonth().getTime();
    const monthEndMs = endOfIstMonth().getTime();
    const spentByCategory = new Map<Category, number>();
    for (const tx of transactions) {
      const ts = Date.parse(tx.spentAt);
      if (ts < monthStartMs || ts >= monthEndMs) continue;
      spentByCategory.set(tx.category, (spentByCategory.get(tx.category) ?? 0) + tx.amountInr);
    }

    const envelopes: BudgetEnvelope[] = budgets
      .map((budget) => {
        const spentInr = Math.round((spentByCategory.get(budget.category) ?? 0) * 100) / 100;
        const remainingInr = Math.round((budget.monthlyLimitInr - spentInr) * 100) / 100;
        const usedPct =
          budget.monthlyLimitInr > 0
            ? Math.round((spentInr / budget.monthlyLimitInr) * 100)
            : 0;
        const status: BudgetEnvelope["status"] =
          usedPct >= 90 ? "danger" : usedPct >= 75 ? "warning" : "safe";
        return { ...budget, spentInr, remainingInr, usedPct, status };
      })
      .sort((a, b) => b.usedPct - a.usedPct);

    const totalBudgetInr = Math.round(envelopes.reduce((sum, e) => sum + e.monthlyLimitInr, 0) * 100) / 100;
    const totalSpentInr = Math.round(envelopes.reduce((sum, e) => sum + e.spentInr, 0) * 100) / 100;

    const body: BudgetsResponse = {
      envelopes,
      totalBudgetInr,
      totalSpentInr,
      dbMode: getDbMode(),
    };
    const response = NextResponse.json(body, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    console.error("[api/budgets] GET failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "DB_ERROR", "Could not load budget envelopes.");
  }
}

export async function PUT(request: NextRequest) {
  const workspace = resolveWorkspace(request);
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return jsonError(workspace, 400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = upsertBudgetSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonError(workspace, 400, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid budget.");
  }

  try {
    const budget = await upsertBudget(
      workspace.workspaceId,
      parsed.data.category,
      parsed.data.monthlyLimitInr,
    );
    const response = NextResponse.json({ budget }, { status: 200 });
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    console.error("[api/budgets] PUT failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "DB_ERROR", "Could not update budget envelope.");
  }
}
