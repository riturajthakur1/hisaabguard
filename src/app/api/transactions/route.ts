import { NextResponse, type NextRequest } from "next/server";
import { LIMITS } from "@/lib/constants";
import {
  clearTransactions,
  deleteTransaction,
  getDbMode,
  insertTransactions,
  listTransactions,
} from "@/lib/db";
import { createTransactionSchema, deleteTransactionsQuerySchema } from "@/lib/schemas";
import { summarizeLedger } from "@/lib/summary";
import type {
  DeleteTransactionResponse,
  ManualTransactionResponse,
  TransactionsResponse,
} from "@/lib/types";
import { jsonError, resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

export async function GET(request: NextRequest) {
  const workspace = resolveWorkspace(request);
  try {
    const transactions = await listTransactions(workspace.workspaceId);
    const summary = summarizeLedger(transactions);
    const body: TransactionsResponse = {
      transactions,
      summary,
      dbMode: getDbMode(),
    };
    const response = NextResponse.json(body, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    console.error(
      "[api/transactions] GET failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return jsonError(workspace, 500, "DB_ERROR", "Could not load the ledger right now. Please try again.");
  }
}

export async function POST(request: NextRequest) {
  const workspace = resolveWorkspace(request);

  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > LIMITS.maxJsonBodyBytes) {
    return jsonError(workspace, 413, "PAYLOAD_TOO_LARGE", "Transaction payload is too large.");
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return jsonError(workspace, 400, "INVALID_BODY", "Could not read the request body.");
  }
  if (new TextEncoder().encode(rawText).byteLength > LIMITS.maxJsonBodyBytes) {
    return jsonError(workspace, 413, "PAYLOAD_TOO_LARGE", "Transaction payload is too large.");
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(rawText);
  } catch {
    return jsonError(workspace, 400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = createTransactionSchema.safeParse(rawJson);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue && issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
    return jsonError(
      workspace,
      400,
      "VALIDATION_ERROR",
      `Invalid transaction — ${where}${issue?.message ?? "check the fields"}.`,
    );
  }

  const input = parsed.data;
  try {
    const [created] = await insertTransactions(workspace.workspaceId, [
      {
        merchant: input.merchant,
        amountInr: input.amountInr,
        category: input.category,
        paymentMode: input.paymentMode,
        note: input.note ?? null,
        transcript: null,
        source: "manual",
        spentAt: input.spentAt ? new Date(input.spentAt).toISOString() : new Date().toISOString(),
      },
    ]);
    if (!created) {
      return jsonError(workspace, 500, "DB_ERROR", "The transaction could not be saved.");
    }
    const body: ManualTransactionResponse = { transaction: created };
    const response = NextResponse.json(body, { status: 201 });
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    console.error(
      "[api/transactions] POST failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return jsonError(workspace, 500, "DB_ERROR", "Could not save that transaction right now. Please try again.");
  }
}

export async function DELETE(request: NextRequest) {
  const workspace = resolveWorkspace(request);
  const url = new URL(request.url);
  const query: { id?: string; scope?: string } = {};
  if (url.searchParams.has("id")) query.id = url.searchParams.get("id") ?? "";
  if (url.searchParams.has("scope")) query.scope = url.searchParams.get("scope") ?? "";

  const parsed = deleteTransactionsQuerySchema.safeParse(query);
  if (!parsed.success) {
    return jsonError(
      workspace,
      400,
      "VALIDATION_ERROR",
      "Provide exactly one of ?id=<uuid> or ?scope=all.",
    );
  }

  try {
    if (parsed.data.id) {
      const deleted = await deleteTransaction(workspace.workspaceId, parsed.data.id);
      if (!deleted) {
        return jsonError(workspace, 404, "NOT_FOUND", "Transaction not found in this workspace.");
      }
      const body: DeleteTransactionResponse = { deleted: true, id: parsed.data.id };
      const response = NextResponse.json(body, { status: 200 });
      return withWorkspaceCookie(response, workspace);
    }

    const deletedCount = await clearTransactions(workspace.workspaceId);
    const body: DeleteTransactionResponse = { deleted: true, scope: "all", deletedCount };
    const response = NextResponse.json(body, { status: 200 });
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    console.error(
      "[api/transactions] DELETE failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return jsonError(workspace, 500, "DB_ERROR", "Could not delete right now. Please try again.");
  }
}
