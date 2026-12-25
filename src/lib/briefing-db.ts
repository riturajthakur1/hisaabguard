import "server-only";

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import type { DetectedLeak, UpiVelocityMetrics } from "./analytics";
import { getDbMode } from "./db";

export interface StoredBriefing {
  id: string;
  ledgerHash: string;
  language: string;
  persona: "calm_coach" | "strict_dad";
  scriptText: string;
  leaks: DetectedLeak[];
  velocity: UpiVelocityMetrics;
  audioBase64: string;
  speaker: string;
  createdAt: string;
}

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

  const g = globalThis as unknown as { __hgP3Supabase?: SupabaseClient; __hgP3Url?: string };
  if (!g.__hgP3Supabase || g.__hgP3Url !== url) {
    g.__hgP3Supabase = createSupabaseClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    g.__hgP3Url = url;
  }
  return g.__hgP3Supabase;
}

function shouldUseSupabase(): boolean {
  return getDbMode() === "supabase" && getSupabaseClient() !== null;
}

interface JsonBriefingState {
  version: 1;
  workspaces: Record<string, StoredBriefing[]>;
}

const gQueue = globalThis as unknown as { __hgP3Queue?: Promise<unknown> };

function getJsonFile(): string {
  const dataDir =
    process.env.HG_DATA_DIR?.trim() ||
    (process.env.VERCEL ? path.join(os.tmpdir(), "hisaabguard") : path.join(process.cwd(), ".data"));
  return path.join(dataDir, "hisaabguard-briefings.json");
}

async function readJson(): Promise<JsonBriefingState> {
  try {
    const raw = await readFile(getJsonFile(), "utf8");
    const parsed = JSON.parse(raw) as Partial<JsonBriefingState> | null;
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

async function writeJson(state: JsonBriefingState): Promise<void> {
  const file = getJsonFile();
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temp, JSON.stringify(state, null, 2), "utf8");
  await rename(temp, file);
}

function withJson<T>(task: () => Promise<T>): Promise<T> {
  const prev = gQueue.__hgP3Queue ?? Promise.resolve();
  const next = prev.then(task, task);
  gQueue.__hgP3Queue = next.catch(() => undefined);
  return next;
}

function mapSupabaseRow(r: Record<string, unknown>): StoredBriefing {
  return {
    id: String(r.id),
    ledgerHash: String(r.ledger_hash),
    language: String(r.language),
    persona: r.persona === "strict_dad" ? "strict_dad" : "calm_coach",
    scriptText: String(r.script_text),
    leaks: Array.isArray(r.leaks_json) ? (r.leaks_json as DetectedLeak[]) : [],
    velocity: (r.velocity_json ?? {}) as UpiVelocityMetrics,
    audioBase64: String(r.audio_base64),
    speaker: String(r.speaker),
    createdAt: String(r.created_at),
  };
}

export async function findCachedBriefing(
  workspaceId: string,
  ledgerHash: string,
  language: string,
  persona: "calm_coach" | "strict_dad",
): Promise<StoredBriefing | null> {
  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("weekly_briefings")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("ledger_hash", ledgerHash)
      .eq("language", language)
      .eq("persona", persona)
      .maybeSingle();

    if (error) {
      console.warn(`[briefing-db] cache lookup skipped: ${error.message}`);
      return null;
    }
    return data ? mapSupabaseRow(data as Record<string, unknown>) : null;
  }

  return withJson(async () => {
    const state = await readJson();
    const list = state.workspaces[workspaceId] ?? [];
    return (
      list.find(
        (b) =>
          b.ledgerHash === ledgerHash && b.language === language && b.persona === persona,
      ) ?? null
    );
  });
}

export async function saveBriefing(
  workspaceId: string,
  input: Omit<StoredBriefing, "id" | "createdAt">,
): Promise<StoredBriefing> {
  const row: StoredBriefing = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };

  if (shouldUseSupabase()) {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from("weekly_briefings")
      .upsert(
        {
          id: row.id,
          workspace_id: workspaceId,
          ledger_hash: row.ledgerHash,
          language: row.language,
          persona: row.persona,
          script_text: row.scriptText,
          leaks_json: row.leaks,
          velocity_json: row.velocity,
          audio_base64: row.audioBase64,
          speaker: row.speaker,
          created_at: row.createdAt,
        },
        { onConflict: "workspace_id,ledger_hash,language,persona" },
      )
      .select("*")
      .single();

    if (error) {
      console.warn(`[briefing-db] save skipped: ${error.message}`);
      return row;
    }
    return mapSupabaseRow(data as Record<string, unknown>);
  }

  return withJson(async () => {
    const state = await readJson();
    const list = state.workspaces[workspaceId] ?? [];
    const idx = list.findIndex(
      (b) =>
        b.ledgerHash === row.ledgerHash &&
        b.language === row.language &&
        b.persona === row.persona,
    );
    if (idx >= 0) list[idx] = row;
    else list.unshift(row);
    state.workspaces[workspaceId] = list.slice(0, 12);
    await writeJson(state);
    return row;
  });
}
