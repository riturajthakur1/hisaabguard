import "server-only";

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { getDbMode } from "./db";
import type { Category } from "./types";
import type {
  CourtroomSession,
  CourtroomTurn,
  CourtroomVerdict,
  DarkPatternFlag,
  EmiBreakdown,
  PapaPayLanguage,
  ParentPersona,
  TrapSeverity,
  XrayAudit,
} from "./papapay-types";

/**
 * PapaPay persistence (courtroom_sessions + xray_audits).
 * Uses Supabase Postgres when configured, and gracefully falls back to
 * local JSON (.data/papapay.json) if tables haven't been created yet or no DB is configured.
 */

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

  const g = globalThis as unknown as { __ppSupabase?: SupabaseClient; __ppUrl?: string };
  if (!g.__ppSupabase || g.__ppUrl !== url) {
    g.__ppSupabase = createSupabaseClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    g.__ppUrl = url;
  }
  return g.__ppSupabase;
}

function shouldUseSupabase(): boolean {
  return getDbMode() === "supabase" && getSupabaseClient() !== null;
}

/* -------------------------------------------------------------------------- */
/*  Local JSON fallback                                                       */
/* -------------------------------------------------------------------------- */

interface JsonPapaPayState {
  version: 1;
  sessions: Record<string, CourtroomSession[]>;
  audits: Record<string, XrayAudit[]>;
}

const gQueue = globalThis as unknown as { __ppQueue?: Promise<unknown> };

function getJsonFile(): string {
  const dataDir =
    process.env.HG_DATA_DIR?.trim() ||
    (process.env.VERCEL ? path.join(os.tmpdir(), "hisaabguard") : path.join(process.cwd(), ".data"));
  return path.join(dataDir, "papapay.json");
}

async function readJson(): Promise<JsonPapaPayState> {
  try {
    const raw = await readFile(getJsonFile(), "utf8");
    const parsed = JSON.parse(raw) as Partial<JsonPapaPayState> | null;
    return {
      version: 1,
      sessions: parsed?.sessions && typeof parsed.sessions === "object" ? parsed.sessions : {},
      audits: parsed?.audits && typeof parsed.audits === "object" ? parsed.audits : {},
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { version: 1, sessions: {}, audits: {} };
    }
    throw error;
  }
}

async function writeJson(state: JsonPapaPayState): Promise<void> {
  const file = getJsonFile();
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temp, JSON.stringify(state, null, 2), "utf8");
  await rename(temp, file);
}

function withJson<T>(task: () => Promise<T>): Promise<T> {
  const prev = gQueue.__ppQueue ?? Promise.resolve();
  const next = prev.then(task, task);
  gQueue.__ppQueue = next.catch(() => undefined);
  return next;
}

function mapSessionRow(r: Record<string, unknown>): CourtroomSession {
  return {
    id: String(r.id),
    itemName: String(r.item_name),
    amountInr: Number(r.amount_inr),
    category: String(r.category) as Category,
    persona: (r.persona as ParentPersona) ?? "strict_dad",
    language: (r.language as PapaPayLanguage) ?? "hi-IN",
    trapContext: r.trap_context == null ? null : String(r.trap_context),
    turns: Array.isArray(r.turns_json) ? (r.turns_json as CourtroomTurn[]) : [],
    approvalPct: Number(r.approval_pct ?? 50),
    pImpulse: Number(r.p_impulse ?? 0.5),
    verdict: (r.verdict as CourtroomVerdict) ?? "active",
    amountSavedInr: Number(r.amount_saved_inr ?? 0),
    roastQuote: r.roast_quote == null ? null : String(r.roast_quote),
    lastAudioBase64: r.last_audio_base64 == null ? null : String(r.last_audio_base64),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapAuditRow(r: Record<string, unknown>): XrayAudit {
  return {
    id: String(r.id),
    mode: r.mode === "screenshot" ? "screenshot" : "emi",
    fileHash: r.file_hash == null ? null : String(r.file_hash),
    title: String(r.title),
    stickerPriceInr: Number(r.sticker_price_inr),
    hiddenExtraInr: Number(r.hidden_extra_inr ?? 0),
    trueTotalInr: Number(r.true_total_inr),
    trapSeverity: (r.trap_severity as TrapSeverity) ?? "mild_drip",
    trapProbabilities: (r.trap_probs_json ?? {
      clean: 0,
      mild_drip: 0,
      dark_pattern: 0,
      predatory: 0,
    }) as Record<TrapSeverity, number>,
    darkPatterns: Array.isArray(r.dark_patterns_json)
      ? (r.dark_patterns_json as DarkPatternFlag[])
      : [],
    emiBreakdown: (r.emi_breakdown_json ?? null) as EmiBreakdown | null,
    complaintDraft: r.complaint_draft == null ? null : String(r.complaint_draft),
    rawMarkdown: r.raw_markdown == null ? null : String(r.raw_markdown),
    latencyMs: Number(r.latency_ms ?? 0),
    createdAt: String(r.created_at),
  };
}

function stripHeavyAudioFromTurns(turns: CourtroomTurn[]): CourtroomTurn[] {
  // Keep audio only on the latest parent message in DB storage to stay crisp & lightweight.
  return turns.map((t, idx) =>
    idx === turns.length - 1 ? t : { ...t, audioBase64: null },
  );
}

/* -------------------------------------------------------------------------- */
/*  Courtroom Sessions CRUD                                                   */
/* -------------------------------------------------------------------------- */

export async function listCourtroomSessions(workspaceId: string): Promise<CourtroomSession[]> {
  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("courtroom_sessions")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(25);

    if (!error && data) {
      return data.map((r) => mapSessionRow(r as Record<string, unknown>));
    }
    console.warn(`[papapay-db] Supabase courtroom list fallback: ${error?.message ?? "unknown"}`);
  }

  return withJson(async () => {
    const state = await readJson();
    return (state.sessions[workspaceId] ?? []).sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
  });
}

export async function getCourtroomSession(
  workspaceId: string,
  sessionId: string,
): Promise<CourtroomSession | null> {
  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("courtroom_sessions")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("id", sessionId)
      .maybeSingle();

    if (!error) {
      return data ? mapSessionRow(data as Record<string, unknown>) : null;
    }
    console.warn(`[papapay-db] Supabase courtroom get fallback: ${error.message}`);
  }

  return withJson(async () => {
    const state = await readJson();
    return (state.sessions[workspaceId] ?? []).find((s) => s.id === sessionId) ?? null;
  });
}

export async function saveCourtroomSession(
  workspaceId: string,
  session: CourtroomSession,
): Promise<CourtroomSession> {
  const slimTurns = stripHeavyAudioFromTurns(session.turns);
  const toStore: CourtroomSession = { ...session, turns: slimTurns };

  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("courtroom_sessions")
      .upsert(
        {
          id: toStore.id,
          workspace_id: workspaceId,
          item_name: toStore.itemName,
          amount_inr: toStore.amountInr,
          category: toStore.category,
          persona: toStore.persona,
          language: toStore.language,
          trap_context: toStore.trapContext ?? null,
          turns_json: toStore.turns,
          approval_pct: Math.round(toStore.approvalPct),
          p_impulse: toStore.pImpulse,
          verdict: toStore.verdict,
          amount_saved_inr: toStore.amountSavedInr,
          roast_quote: toStore.roastQuote ?? null,
          last_audio_base64: toStore.lastAudioBase64 ?? null,
          created_at: toStore.createdAt,
          updated_at: toStore.updatedAt,
        },
        { onConflict: "id" },
      )
      .select("*")
      .single();

    if (!error && data) {
      return mapSessionRow(data as Record<string, unknown>);
    }
    console.warn(`[papapay-db] Supabase courtroom save fallback: ${error?.message ?? "unknown"}`);
  }

  return withJson(async () => {
    const state = await readJson();
    const list = state.sessions[workspaceId] ?? [];
    const idx = list.findIndex((s) => s.id === toStore.id);
    if (idx >= 0) list[idx] = toStore;
    else list.unshift(toStore);
    state.sessions[workspaceId] = list.slice(0, 25);
    await writeJson(state);
    return toStore;
  });
}

/* -------------------------------------------------------------------------- */
/*  X-Ray Audits CRUD                                                         */
/* -------------------------------------------------------------------------- */

export async function getXrayAudit(
  workspaceId: string,
  auditId: string,
): Promise<XrayAudit | null> {
  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("xray_audits")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("id", auditId)
      .maybeSingle();

    if (!error) {
      return data ? mapAuditRow(data as Record<string, unknown>) : null;
    }
    console.warn(`[papapay-db] Supabase xray get fallback: ${error.message}`);
  }

  return withJson(async () => {
    const state = await readJson();
    return (state.audits[workspaceId] ?? []).find((a) => a.id === auditId) ?? null;
  });
}

export async function findXrayByHash(
  workspaceId: string,
  fileHash: string,
): Promise<XrayAudit | null> {
  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("xray_audits")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("file_hash", fileHash)
      .maybeSingle();

    if (!error) {
      return data ? mapAuditRow(data as Record<string, unknown>) : null;
    }
    console.warn(`[papapay-db] Supabase xray hash fallback: ${error.message}`);
  }

  return withJson(async () => {
    const state = await readJson();
    return (state.audits[workspaceId] ?? []).find((a) => a.fileHash === fileHash) ?? null;
  });
}

export async function listXrayAudits(workspaceId: string): Promise<XrayAudit[]> {
  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("xray_audits")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(20);

    if (!error && data) {
      return data.map((r) => mapAuditRow(r as Record<string, unknown>));
    }
    console.warn(`[papapay-db] Supabase xray list fallback: ${error?.message ?? "unknown"}`);
  }

  return withJson(async () => {
    const state = await readJson();
    return (state.audits[workspaceId] ?? []).sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
  });
}

export async function saveXrayAudit(
  workspaceId: string,
  audit: XrayAudit,
): Promise<XrayAudit> {
  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("xray_audits")
      .insert({
        id: audit.id,
        workspace_id: workspaceId,
        mode: audit.mode,
        file_hash: audit.fileHash ?? null,
        title: audit.title,
        sticker_price_inr: audit.stickerPriceInr,
        hidden_extra_inr: audit.hiddenExtraInr,
        true_total_inr: audit.trueTotalInr,
        trap_severity: audit.trapSeverity,
        trap_probs_json: audit.trapProbabilities,
        dark_patterns_json: audit.darkPatterns,
        emi_breakdown_json: audit.emiBreakdown ?? null,
        complaint_draft: audit.complaintDraft ?? null,
        raw_markdown: audit.rawMarkdown ?? null,
        latency_ms: audit.latencyMs,
        created_at: audit.createdAt,
      })
      .select("*")
      .single();

    if (!error && data) {
      return mapAuditRow(data as Record<string, unknown>);
    }
    console.warn(`[papapay-db] Supabase xray save fallback: ${error?.message ?? "unknown"}`);
  }

  return withJson(async () => {
    const state = await readJson();
    const list = state.audits[workspaceId] ?? [];
    list.unshift(audit);
    state.audits[workspaceId] = list.slice(0, 20);
    await writeJson(state);
    return audit;
  });
}
