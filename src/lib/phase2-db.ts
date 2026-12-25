import "server-only";

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { CATEGORIES, IMPULSE_ACTIONS, IMPULSE_DECISIONS } from "./constants";
import { getDbMode } from "./db";
import type {
  Budget,
  Category,
  ImpulseAction,
  ImpulseCheck,
  ImpulseDecision,
  ReceiptHiddenFee,
  ReceiptLineItem,
  ReceiptScan,
  SavingsGoal,
} from "./types";

/**
 * Phase 2 Persistence Layer (Budgets, Savings Goals, Impulse Checks, Receipt Scans).
 * Uses Supabase Postgres when configured (same env vars as db.ts), otherwise falls
 * back to a zero-config local JSON file (.data/hisaabguard-phase2.json).
 */

export const DEFAULT_MONTHLY_BUDGETS: Record<Category, number> = {
  "Food & Delivery": 4000,
  Groceries: 4500,
  Commute: 2000,
  "Bills & Recharge": 3000,
  Shopping: 2500,
  Entertainment: 1000,
  Health: 1500,
  "Chai & Snacks": 1000,
  Other: 1500,
};

function normalizeSupabaseUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return null;
    if (!parsed.hostname.includes(".supabase.co") && !parsed.hostname.includes(".supabase.com")) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function getSupabaseClient(): SupabaseClient | null {
  const explicitUrl = process.env.SUPABASE_URL?.trim();
  const explicitKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const dbUrl = process.env.DATABASE_URL?.trim();
  const dbToken = process.env.DATABASE_AUTH_TOKEN?.trim();

  const url =
    explicitUrl && explicitKey
      ? normalizeSupabaseUrl(explicitUrl)
      : dbUrl && dbToken
        ? normalizeSupabaseUrl(dbUrl)
        : null;
  const key = explicitUrl && explicitKey ? explicitKey : dbToken;
  if (!url || !key) return null;

  const g = globalThis as unknown as { __hgP2Supabase?: SupabaseClient; __hgP2Url?: string };
  if (!g.__hgP2Supabase || g.__hgP2Url !== url) {
    g.__hgP2Supabase = createSupabaseClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    g.__hgP2Url = url;
  }
  return g.__hgP2Supabase;
}

function shouldUseSupabase(): boolean {
  return getDbMode() === "supabase" && getSupabaseClient() !== null;
}

function asCategory(value: unknown): Category {
  return typeof value === "string" && (CATEGORIES as readonly string[]).includes(value)
    ? (value as Category)
    : "Other";
}

function asAction(value: unknown): ImpulseAction {
  return typeof value === "string" && (IMPULSE_ACTIONS as readonly string[]).includes(value)
    ? (value as ImpulseAction)
    : "wait_24h";
}

function asDecision(value: unknown): ImpulseDecision {
  return typeof value === "string" && (IMPULSE_DECISIONS as readonly string[]).includes(value)
    ? (value as ImpulseDecision)
    : "pending";
}

/* -------------------------------------------------------------------------- */
/*  Local JSON fallback                                                       */
/* -------------------------------------------------------------------------- */

interface JsonPhase2Workspace {
  budgets: Budget[];
  goals: SavingsGoal[];
  impulseChecks: ImpulseCheck[];
  receiptScans: ReceiptScan[];
}

interface JsonPhase2State {
  version: 1;
  workspaces: Record<string, JsonPhase2Workspace>;
}

const globalQueue = globalThis as unknown as { __hgP2Queue?: Promise<unknown> };

function getJsonFile(): string {
  const dataDir =
    process.env.HG_DATA_DIR?.trim() ||
    (process.env.VERCEL ? path.join(os.tmpdir(), "hisaabguard") : path.join(process.cwd(), ".data"));
  return path.join(dataDir, "hisaabguard-phase2.json");
}

function buildDefaultBudgets(nowIso: string): Budget[] {
  return CATEGORIES.map((category) => ({
    id: crypto.randomUUID(),
    category,
    monthlyLimitInr: DEFAULT_MONTHLY_BUDGETS[category],
    createdAt: nowIso,
    updatedAt: nowIso,
  }));
}

function buildDefaultGoal(nowIso: string): SavingsGoal {
  const target = new Date();
  target.setDate(target.getDate() + 90);
  return {
    id: crypto.randomUUID(),
    name: "Goa Trip & Emergency Buffer",
    targetInr: 25000,
    savedInr: 4500,
    targetDate: target.toISOString().slice(0, 10),
    createdAt: nowIso,
  };
}

async function readJsonState(): Promise<JsonPhase2State> {
  const file = getJsonFile();
  try {
    const raw = await readFile(file, "utf8");
    const parsed = JSON.parse(raw) as Partial<JsonPhase2State> | null;
    if (!parsed || typeof parsed !== "object" || !parsed.workspaces) {
      return { version: 1, workspaces: {} };
    }
    return { version: 1, workspaces: parsed.workspaces };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { version: 1, workspaces: {} };
    }
    throw error;
  }
}

async function writeJsonState(state: JsonPhase2State): Promise<void> {
  const file = getJsonFile();
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temp, JSON.stringify(state, null, 2), "utf8");
  await rename(temp, file);
}

function withJson<T>(task: () => Promise<T>): Promise<T> {
  const prev = globalQueue.__hgP2Queue ?? Promise.resolve();
  const next = prev.then(task, task);
  globalQueue.__hgP2Queue = next.catch(() => undefined);
  return next;
}

function ensureJsonWorkspace(state: JsonPhase2State, workspaceId: string): JsonPhase2Workspace {
  const existing = state.workspaces[workspaceId];
  if (existing) return existing;
  const nowIso = new Date().toISOString();
  const ws: JsonPhase2Workspace = {
    budgets: buildDefaultBudgets(nowIso),
    goals: [buildDefaultGoal(nowIso)],
    impulseChecks: [],
    receiptScans: [],
  };
  state.workspaces[workspaceId] = ws;
  return ws;
}

/* -------------------------------------------------------------------------- */
/*  Budgets                                                                   */
/* -------------------------------------------------------------------------- */

export async function listBudgets(workspaceId: string): Promise<Budget[]> {
  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("budgets")
      .select("id, category, monthly_limit_inr, created_at, updated_at")
      .eq("workspace_id", workspaceId);

    if (error) throw new Error(`Supabase budgets list failed: ${error.message}`);

    if (!data || data.length === 0) {
      const nowIso = new Date().toISOString();
      const rows = buildDefaultBudgets(nowIso).map((b) => ({
        id: b.id,
        workspace_id: workspaceId,
        category: b.category,
        monthly_limit_inr: b.monthlyLimitInr,
        created_at: b.createdAt,
        updated_at: b.updatedAt,
      }));
      const { error: seedErr } = await client
        .from("budgets")
        .upsert(rows, { onConflict: "workspace_id,category", ignoreDuplicates: true });
      if (seedErr) throw new Error(`Supabase budgets seed failed: ${seedErr.message}`);
      return rows.map((r) => ({
        id: r.id,
        category: asCategory(r.category),
        monthlyLimitInr: Number(r.monthly_limit_inr),
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }));
    }

    return data.map((r) => ({
      id: String(r.id),
      category: asCategory(r.category),
      monthlyLimitInr: Number(r.monthly_limit_inr),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  return withJson(async () => {
    const state = await readJsonState();
    const existed = Boolean(state.workspaces[workspaceId]);
    const ws = ensureJsonWorkspace(state, workspaceId);
    if (!existed) await writeJsonState(state);
    return ws.budgets;
  });
}

export async function upsertBudget(
  workspaceId: string,
  category: Category,
  monthlyLimitInr: number,
): Promise<Budget> {
  const nowIso = new Date().toISOString();
  const rounded = Math.round(monthlyLimitInr * 100) / 100;

  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("budgets")
      .upsert(
        {
          id: crypto.randomUUID(),
          workspace_id: workspaceId,
          category,
          monthly_limit_inr: rounded,
          created_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: "workspace_id,category" },
      )
      .select("id, category, monthly_limit_inr, created_at, updated_at")
      .single();

    if (error) throw new Error(`Supabase budget upsert failed: ${error.message}`);
    return {
      id: String(data.id),
      category: asCategory(data.category),
      monthlyLimitInr: Number(data.monthly_limit_inr),
      createdAt: String(data.created_at),
      updatedAt: String(data.updated_at),
    };
  }

  return withJson(async () => {
    const state = await readJsonState();
    const ws = ensureJsonWorkspace(state, workspaceId);
    const existing = ws.budgets.find((b) => b.category === category);
    if (existing) {
      existing.monthlyLimitInr = rounded;
      existing.updatedAt = nowIso;
      await writeJsonState(state);
      return existing;
    }
    const created: Budget = {
      id: crypto.randomUUID(),
      category,
      monthlyLimitInr: rounded,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    ws.budgets.push(created);
    await writeJsonState(state);
    return created;
  });
}

/* -------------------------------------------------------------------------- */
/*  Savings Goals                                                             */
/* -------------------------------------------------------------------------- */

export async function listGoals(workspaceId: string): Promise<SavingsGoal[]> {
  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("savings_goals")
      .select("id, name, target_inr, saved_inr, target_date, created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true });

    if (error) throw new Error(`Supabase goals list failed: ${error.message}`);
    if (!data || data.length === 0) {
      const def = buildDefaultGoal(new Date().toISOString());
      const { error: insertErr } = await client.from("savings_goals").insert({
        id: def.id,
        workspace_id: workspaceId,
        name: def.name,
        target_inr: def.targetInr,
        saved_inr: def.savedInr,
        target_date: def.targetDate ?? null,
        created_at: def.createdAt,
      });
      if (insertErr) throw new Error(`Supabase default goal insert failed: ${insertErr.message}`);
      return [def];
    }

    return data.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      targetInr: Number(r.target_inr),
      savedInr: Number(r.saved_inr),
      targetDate: r.target_date ? String(r.target_date) : null,
      createdAt: String(r.created_at),
    }));
  }

  return withJson(async () => {
    const state = await readJsonState();
    const existed = Boolean(state.workspaces[workspaceId]);
    const ws = ensureJsonWorkspace(state, workspaceId);
    if (!existed) await writeJsonState(state);
    return ws.goals;
  });
}

export async function createGoal(
  workspaceId: string,
  input: { name: string; targetInr: number; savedInr: number; targetDate?: string },
): Promise<SavingsGoal> {
  const goal: SavingsGoal = {
    id: crypto.randomUUID(),
    name: input.name,
    targetInr: Math.round(input.targetInr * 100) / 100,
    savedInr: Math.round(input.savedInr * 100) / 100,
    targetDate: input.targetDate ?? null,
    createdAt: new Date().toISOString(),
  };

  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { error } = await client.from("savings_goals").insert({
      id: goal.id,
      workspace_id: workspaceId,
      name: goal.name,
      target_inr: goal.targetInr,
      saved_inr: goal.savedInr,
      target_date: goal.targetDate,
      created_at: goal.createdAt,
    });
    if (error) throw new Error(`Supabase goal create failed: ${error.message}`);
    return goal;
  }

  return withJson(async () => {
    const state = await readJsonState();
    const ws = ensureJsonWorkspace(state, workspaceId);
    ws.goals.push(goal);
    await writeJsonState(state);
    return goal;
  });
}

export async function incrementPrimaryGoalSavings(
  workspaceId: string,
  deltaInr: number,
): Promise<SavingsGoal | null> {
  if (deltaInr === 0) return null;
  const goals = await listGoals(workspaceId);
  const primary = goals[0];
  if (!primary) return null;

  const nextSaved = Math.max(0, Math.min(primary.targetInr, Math.round((primary.savedInr + deltaInr) * 100) / 100));

  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("savings_goals")
      .update({ saved_inr: nextSaved })
      .eq("workspace_id", workspaceId)
      .eq("id", primary.id)
      .select("id, name, target_inr, saved_inr, target_date, created_at")
      .single();
    if (error) throw new Error(`Supabase goal update failed: ${error.message}`);
    return {
      id: String(data.id),
      name: String(data.name),
      targetInr: Number(data.target_inr),
      savedInr: Number(data.saved_inr),
      targetDate: data.target_date ? String(data.target_date) : null,
      createdAt: String(data.created_at),
    };
  }

  return withJson(async () => {
    const state = await readJsonState();
    const ws = ensureJsonWorkspace(state, workspaceId);
    const target = ws.goals.find((g) => g.id === primary.id);
    if (!target) return null;
    target.savedInr = nextSaved;
    await writeJsonState(state);
    return target;
  });
}

export async function updateGoal(
  workspaceId: string,
  input: { id: string; name?: string; targetInr?: number; savedInr?: number },
): Promise<SavingsGoal | null> {
  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const patch: Record<string, unknown> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.targetInr !== undefined) patch.target_inr = Math.round(input.targetInr * 100) / 100;
    if (input.savedInr !== undefined) patch.saved_inr = Math.round(input.savedInr * 100) / 100;

    const { data, error } = await client
      .from("savings_goals")
      .update(patch)
      .eq("workspace_id", workspaceId)
      .eq("id", input.id)
      .select("id, name, target_inr, saved_inr, target_date, created_at")
      .maybeSingle();

    if (error) throw new Error(`Supabase goal update failed: ${error.message}`);
    if (!data) return null;
    return {
      id: String(data.id),
      name: String(data.name),
      targetInr: Number(data.target_inr),
      savedInr: Number(data.saved_inr),
      targetDate: data.target_date ? String(data.target_date) : null,
      createdAt: String(data.created_at),
    };
  }

  return withJson(async () => {
    const state = await readJsonState();
    const ws = ensureJsonWorkspace(state, workspaceId);
    const target = ws.goals.find((g) => g.id === input.id);
    if (!target) return null;
    if (input.name !== undefined) target.name = input.name;
    if (input.targetInr !== undefined) target.targetInr = Math.round(input.targetInr * 100) / 100;
    if (input.savedInr !== undefined) target.savedInr = Math.round(input.savedInr * 100) / 100;
    await writeJsonState(state);
    return target;
  });
}

export async function deleteGoal(workspaceId: string, goalId: string): Promise<boolean> {
  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("savings_goals")
      .delete()
      .eq("workspace_id", workspaceId)
      .eq("id", goalId)
      .select("id");
    if (error) throw new Error(`Supabase goal delete failed: ${error.message}`);
    return Boolean(data && data.length > 0);
  }

  return withJson(async () => {
    const state = await readJsonState();
    const ws = ensureJsonWorkspace(state, workspaceId);
    const before = ws.goals.length;
    ws.goals = ws.goals.filter((g) => g.id !== goalId);
    if (ws.goals.length === before) return false;
    await writeJsonState(state);
    return true;
  });
}

/* -------------------------------------------------------------------------- */
/*  Impulse Checks (Sarvam Prism)                                             */
/* -------------------------------------------------------------------------- */

function mapSupabaseImpulseRow(r: Record<string, unknown>): ImpulseCheck {
  const riskProbs = (r.budget_risk_probs_json ?? {}) as Record<string, unknown>;
  const actionProbs = (r.action_probs_json ?? {}) as Record<string, unknown>;
  return {
    id: String(r.id),
    itemName: String(r.item_name),
    amountInr: Number(r.amount_inr),
    category: asCategory(r.category),
    reason: r.reason == null ? null : String(r.reason),
    pImpulse: Number(r.p_impulse),
    budgetRiskScore: Number(r.budget_risk_score),
    budgetRiskProbabilities: {
      low: Number(riskProbs.low ?? 0),
      medium: Number(riskProbs.medium ?? 0),
      high: Number(riskProbs.high ?? 0),
      critical: Number(riskProbs.critical ?? 0),
    },
    recommendedAction: asAction(r.recommended_action),
    actionProbabilities: {
      buy_now: Number(actionProbs.buy_now ?? 0),
      wait_24h: Number(actionProbs.wait_24h ?? 0),
      skip: Number(actionProbs.skip ?? 0),
    },
    actionConfidence: Number(r.action_confidence ?? 0),
    goalDelayDays: Number(r.goal_delay_days ?? 0),
    latencyMs: Number(r.latency_ms ?? 0),
    userDecision: asDecision(r.user_decision),
    amountSavedInr: Number(r.amount_saved_inr ?? 0),
    createdAt: String(r.created_at),
  };
}

export async function listImpulseChecks(workspaceId: string): Promise<ImpulseCheck[]> {
  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("impulse_checks")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) throw new Error(`Supabase impulse_checks list failed: ${error.message}`);
    return (data ?? []).map((r) => mapSupabaseImpulseRow(r as Record<string, unknown>));
  }

  return withJson(async () => {
    const state = await readJsonState();
    const ws = ensureJsonWorkspace(state, workspaceId);
    return [...ws.impulseChecks].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  });
}

export async function insertImpulseCheck(
  workspaceId: string,
  check: Omit<ImpulseCheck, "id" | "createdAt">,
): Promise<ImpulseCheck> {
  const row: ImpulseCheck = {
    ...check,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };

  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { error } = await client.from("impulse_checks").insert({
      id: row.id,
      workspace_id: workspaceId,
      item_name: row.itemName,
      amount_inr: row.amountInr,
      category: row.category,
      reason: row.reason ?? null,
      p_impulse: row.pImpulse,
      budget_risk_score: row.budgetRiskScore,
      budget_risk_probs_json: row.budgetRiskProbabilities,
      recommended_action: row.recommendedAction,
      action_probs_json: row.actionProbabilities,
      action_confidence: row.actionConfidence,
      goal_delay_days: row.goalDelayDays,
      latency_ms: row.latencyMs,
      user_decision: row.userDecision,
      amount_saved_inr: row.amountSavedInr,
      created_at: row.createdAt,
    });
    if (error) throw new Error(`Supabase impulse insert failed: ${error.message}`);
    return row;
  }

  return withJson(async () => {
    const state = await readJsonState();
    const ws = ensureJsonWorkspace(state, workspaceId);
    ws.impulseChecks.unshift(row);
    await writeJsonState(state);
    return row;
  });
}

export async function updateImpulseDecision(
  workspaceId: string,
  id: string,
  decision: "bought" | "wait_24h" | "skipped",
): Promise<{ check: ImpulseCheck; savingsDeltaInr: number } | null> {
  const amountSavedFor = (decisionVal: ImpulseDecision, amount: number) =>
    decisionVal === "skipped" || decisionVal === "wait_24h" ? amount : 0;

  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data: existing, error: findErr } = await client
      .from("impulse_checks")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .maybeSingle();

    if (findErr) throw new Error(`Supabase impulse lookup failed: ${findErr.message}`);
    if (!existing) return null;

    const prevSaved = Number(existing.amount_saved_inr ?? 0);
    const nextSaved = amountSavedFor(decision, Number(existing.amount_inr));
    const savingsDeltaInr = Math.round((nextSaved - prevSaved) * 100) / 100;

    const { data: updated, error: updErr } = await client
      .from("impulse_checks")
      .update({ user_decision: decision, amount_saved_inr: nextSaved })
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .select("*")
      .single();

    if (updErr) throw new Error(`Supabase impulse decision update failed: ${updErr.message}`);
    return {
      check: mapSupabaseImpulseRow(updated as Record<string, unknown>),
      savingsDeltaInr,
    };
  }

  return withJson(async () => {
    const state = await readJsonState();
    const ws = ensureJsonWorkspace(state, workspaceId);
    const target = ws.impulseChecks.find((c) => c.id === id);
    if (!target) return null;
    const prevSaved = target.amountSavedInr;
    target.userDecision = decision;
    target.amountSavedInr = amountSavedFor(decision, target.amountInr);
    await writeJsonState(state);
    return {
      check: target,
      savingsDeltaInr: Math.round((target.amountSavedInr - prevSaved) * 100) / 100,
    };
  });
}

/* -------------------------------------------------------------------------- */
/*  Receipt Scans (Document AI + SHA-256 Cache)                               */
/* -------------------------------------------------------------------------- */

function mapSupabaseReceiptRow(r: Record<string, unknown>): ReceiptScan {
  return {
    id: String(r.id),
    fileHash: String(r.file_hash),
    filename: String(r.filename),
    mimeType: String(r.mime_type),
    merchant: String(r.merchant),
    receiptDate: r.receipt_date == null ? null : String(r.receipt_date),
    category: asCategory(r.category),
    items: Array.isArray(r.items_json) ? (r.items_json as ReceiptLineItem[]) : [],
    hiddenFees: Array.isArray(r.hidden_fees_json) ? (r.hidden_fees_json as ReceiptHiddenFee[]) : [],
    hiddenFeesTotalInr: Number(r.hidden_fees_total_inr ?? 0),
    totalInr: Number(r.total_inr),
    rawMarkdown: r.raw_markdown == null ? null : String(r.raw_markdown),
    createdAt: String(r.created_at),
  };
}

export async function findReceiptScanByHash(
  workspaceId: string,
  fileHash: string,
): Promise<ReceiptScan | null> {
  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("receipt_scans")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("file_hash", fileHash)
      .maybeSingle();

    if (error) throw new Error(`Supabase receipt cache lookup failed: ${error.message}`);
    return data ? mapSupabaseReceiptRow(data as Record<string, unknown>) : null;
  }

  return withJson(async () => {
    const state = await readJsonState();
    const ws = ensureJsonWorkspace(state, workspaceId);
    return ws.receiptScans.find((r) => r.fileHash === fileHash) ?? null;
  });
}

export async function listReceiptScans(workspaceId: string): Promise<ReceiptScan[]> {
  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("receipt_scans")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) throw new Error(`Supabase receipt_scans list failed: ${error.message}`);
    return (data ?? []).map((r) => mapSupabaseReceiptRow(r as Record<string, unknown>));
  }

  return withJson(async () => {
    const state = await readJsonState();
    const ws = ensureJsonWorkspace(state, workspaceId);
    return [...ws.receiptScans].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  });
}

export async function saveReceiptScan(
  workspaceId: string,
  scan: Omit<ReceiptScan, "id" | "createdAt">,
): Promise<ReceiptScan> {
  const row: ReceiptScan = {
    ...scan,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };

  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("receipt_scans")
      .upsert(
        {
          id: row.id,
          workspace_id: workspaceId,
          file_hash: row.fileHash,
          filename: row.filename,
          mime_type: row.mimeType,
          merchant: row.merchant,
          receipt_date: row.receiptDate ?? null,
          category: row.category,
          items_json: row.items,
          hidden_fees_json: row.hiddenFees,
          hidden_fees_total_inr: row.hiddenFeesTotalInr,
          total_inr: row.totalInr,
          raw_markdown: row.rawMarkdown ?? null,
          created_at: row.createdAt,
        },
        { onConflict: "workspace_id,file_hash" },
      )
      .select("*")
      .single();

    if (error) throw new Error(`Supabase receipt save failed: ${error.message}`);
    return mapSupabaseReceiptRow(data as Record<string, unknown>);
  }

  return withJson(async () => {
    const state = await readJsonState();
    const ws = ensureJsonWorkspace(state, workspaceId);
    const existingIdx = ws.receiptScans.findIndex((r) => r.fileHash === row.fileHash);
    if (existingIdx >= 0) {
      ws.receiptScans[existingIdx] = row;
    } else {
      ws.receiptScans.unshift(row);
    }
    await writeJsonState(state);
    return row;
  });
}
