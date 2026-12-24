import "server-only";

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createClient, type Client, type Row } from "@libsql/client";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { CATEGORIES, PAYMENT_MODES, TRANSACTION_SOURCES } from "./constants";
import { buildSeedTransactions } from "./seed";
import type {
  Category,
  DbMode,
  PaymentMode,
  Transaction,
  TransactionInsert,
  TransactionSource,
} from "./types";

/**
 * Persistence layer with zero-config fallback.
 *
 * - SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (or DATABASE_URL pointing at supabase.co + DATABASE_AUTH_TOKEN)
 *                     -> Supabase Postgres
 * - DATABASE_URL set  -> Turso / libSQL (tables: workspace_meta, transactions)
 * - Unset             -> local JSON store (.data/hisaabguard.json, or /tmp on Vercel)
 *
 * Every read/write is scoped by workspace_id; a workspace is lazily seeded with
 * clearly-labelled demo rows (source = "seed") the first time it is touched.
 */

interface StoredTransaction extends Transaction {
  workspaceId: string;
}

const globalForDb = globalThis as unknown as {
  __hgJsonQueue?: Promise<unknown>;
  __hgTursoClient?: Client;
  __hgTursoClientUrl?: string;
  __hgTursoSchema?: Promise<void>;
  __hgSupabaseClient?: SupabaseClient;
  __hgSupabaseClientUrl?: string;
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

function resolveSupabaseConfig(): { url: string; key: string } | null {
  const explicitUrl = process.env.SUPABASE_URL?.trim();
  const explicitKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (explicitUrl && explicitKey) {
    const origin = normalizeSupabaseUrl(explicitUrl);
    if (origin) return { url: origin, key: explicitKey };
  }

  const dbUrl = process.env.DATABASE_URL?.trim();
  const dbToken = process.env.DATABASE_AUTH_TOKEN?.trim();
  if (dbUrl && dbToken) {
    const origin = normalizeSupabaseUrl(dbUrl);
    if (origin) return { url: origin, key: dbToken };
  }

  return null;
}

export function getDbMode(): DbMode {
  if (resolveSupabaseConfig()) return "supabase";
  return process.env.DATABASE_URL?.trim() ? "turso" : "local-json";
}

/* -------------------------------------------------------------------------- */
/*  Shared mapping helpers                                                    */
/* -------------------------------------------------------------------------- */

function asCategory(value: unknown): Category {
  return typeof value === "string" && (CATEGORIES as readonly string[]).includes(value)
    ? (value as Category)
    : "Other";
}

function asPaymentMode(value: unknown): PaymentMode {
  return typeof value === "string" && (PAYMENT_MODES as readonly string[]).includes(value)
    ? (value as PaymentMode)
    : "other";
}

function asSource(value: unknown): TransactionSource {
  return typeof value === "string" && (TRANSACTION_SOURCES as readonly string[]).includes(value)
    ? (value as TransactionSource)
    : "manual";
}

function createStoredTransaction(
  workspaceId: string,
  input: TransactionInsert,
  nowIso: string,
): StoredTransaction {
  const spentAtDate = input.spentAt ? new Date(input.spentAt) : new Date(nowIso);
  const spentAt = Number.isNaN(spentAtDate.getTime()) ? nowIso : spentAtDate.toISOString();

  return {
    id: crypto.randomUUID(),
    workspaceId,
    merchant: input.merchant,
    amountInr: Math.round(input.amountInr * 100) / 100,
    category: input.category,
    paymentMode: input.paymentMode,
    source: input.source,
    transcript: input.transcript ?? null,
    note: input.note ?? null,
    spentAt,
    createdAt: nowIso,
  };
}

function toPublicTransaction(stored: StoredTransaction): Transaction {
  return {
    id: stored.id,
    merchant: stored.merchant,
    amountInr: stored.amountInr,
    category: stored.category,
    paymentMode: stored.paymentMode,
    source: stored.source,
    transcript: stored.transcript ?? null,
    note: stored.note ?? null,
    spentAt: stored.spentAt,
    createdAt: stored.createdAt,
  };
}

function sortNewestFirst<T extends Transaction>(transactions: T[]): T[] {
  return [...transactions].sort((a, b) => {
    const bySpentAt = Date.parse(b.spentAt) - Date.parse(a.spentAt);
    return bySpentAt !== 0 ? bySpentAt : Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });
}

/* -------------------------------------------------------------------------- */
/*  Supabase Postgres adapter                                                 */
/* -------------------------------------------------------------------------- */

function getSupabaseClient(): SupabaseClient {
  const config = resolveSupabaseConfig();
  if (!config) throw new Error("Supabase URL/key is not configured");
  if (!globalForDb.__hgSupabaseClient || globalForDb.__hgSupabaseClientUrl !== config.url) {
    globalForDb.__hgSupabaseClient = createSupabaseClient(config.url, config.key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    globalForDb.__hgSupabaseClientUrl = config.url;
  }
  return globalForDb.__hgSupabaseClient;
}

function supabaseRowToTransaction(row: Record<string, unknown>): Transaction {
  return {
    id: String(row.id),
    merchant: String(row.merchant),
    amountInr: Number(row.amount_inr),
    category: asCategory(row.category),
    paymentMode: asPaymentMode(row.payment_mode),
    source: asSource(row.source),
    transcript: row.raw_input == null ? null : String(row.raw_input),
    note: row.note == null ? null : String(row.note),
    spentAt: String(row.occurred_at),
    createdAt: String(row.created_at),
  };
}

function toSupabaseInsertRow(stored: StoredTransaction): Record<string, unknown> {
  return {
    id: stored.id,
    workspace_id: stored.workspaceId,
    merchant: stored.merchant,
    amount_inr: stored.amountInr,
    category: stored.category,
    payment_mode: stored.paymentMode,
    source: stored.source,
    raw_input: stored.transcript ?? null,
    language: null,
    note: stored.note ?? null,
    occurred_at: stored.spentAt,
    created_at: stored.createdAt,
  };
}

async function ensureSupabaseWorkspace(client: SupabaseClient, workspaceId: string): Promise<void> {
  const { data: existing, error: selectError } = await client
    .from("workspace_meta")
    .select("id")
    .eq("id", workspaceId)
    .maybeSingle();

  if (selectError) throw new Error(`Supabase workspace_meta check failed: ${selectError.message}`);
  if (existing) return;

  const now = new Date();
  const nowIso = now.toISOString();
  const { data: insertedMeta, error: metaError } = await client
    .from("workspace_meta")
    .upsert(
      { id: workspaceId, created_at: nowIso, seeded_at: nowIso },
      { onConflict: "id", ignoreDuplicates: true },
    )
    .select("id");

  if (metaError) throw new Error(`Supabase workspace_meta insert failed: ${metaError.message}`);
  // Another concurrent request won the race to initialize this workspace.
  if (!insertedMeta || insertedMeta.length === 0) return;

  const seeds = buildSeedTransactions(now).map((seed) =>
    toSupabaseInsertRow(createStoredTransaction(workspaceId, seed, nowIso)),
  );
  const { error: seedError } = await client.from("transactions").insert(seeds);
  if (seedError) throw new Error(`Supabase seed insert failed: ${seedError.message}`);
}

async function listSupabaseTransactions(workspaceId: string): Promise<Transaction[]> {
  const client = getSupabaseClient();
  await ensureSupabaseWorkspace(client, workspaceId);

  const { data, error } = await client
    .from("transactions")
    .select("id, merchant, amount_inr, category, payment_mode, source, raw_input, note, occurred_at, created_at")
    .eq("workspace_id", workspaceId)
    .order("occurred_at", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Supabase list failed: ${error.message}`);
  return sortNewestFirst((data ?? []).map((row) => supabaseRowToTransaction(row as Record<string, unknown>)));
}

async function insertSupabaseTransactions(
  workspaceId: string,
  inputs: TransactionInsert[],
): Promise<Transaction[]> {
  const client = getSupabaseClient();
  await ensureSupabaseWorkspace(client, workspaceId);

  if (inputs.length === 0) return [];

  const nowIso = new Date().toISOString();
  const inserted = inputs.map((input) => createStoredTransaction(workspaceId, input, nowIso));
  const { error } = await client
    .from("transactions")
    .insert(inserted.map(toSupabaseInsertRow));

  if (error) throw new Error(`Supabase insert failed: ${error.message}`);
  return inserted.map(toPublicTransaction);
}

async function deleteSupabaseTransaction(workspaceId: string, id: string): Promise<boolean> {
  const client = getSupabaseClient();
  await ensureSupabaseWorkspace(client, workspaceId);

  const { data, error } = await client
    .from("transactions")
    .delete()
    .eq("workspace_id", workspaceId)
    .eq("id", id)
    .select("id");

  if (error) throw new Error(`Supabase delete failed: ${error.message}`);
  return Boolean(data && data.length > 0);
}

async function clearSupabaseTransactions(workspaceId: string): Promise<number> {
  const client = getSupabaseClient();
  await ensureSupabaseWorkspace(client, workspaceId);

  const { data, error } = await client
    .from("transactions")
    .delete()
    .eq("workspace_id", workspaceId)
    .select("id");

  if (error) throw new Error(`Supabase clear failed: ${error.message}`);
  return data?.length ?? 0;
}

/* -------------------------------------------------------------------------- */
/*  Turso / libSQL adapter                                                    */
/* -------------------------------------------------------------------------- */

const TURSO_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS workspace_meta (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    seeded_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    merchant TEXT NOT NULL,
    amount_inr REAL NOT NULL,
    category TEXT NOT NULL,
    payment_mode TEXT NOT NULL,
    source TEXT NOT NULL,
    raw_input TEXT,
    language TEXT,
    note TEXT,
    occurred_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS transactions_workspace_occurred_idx
    ON transactions (workspace_id, occurred_at DESC)`,
];

const INSERT_TURSO_SQL = `INSERT INTO transactions
  (id, workspace_id, merchant, amount_inr, category, payment_mode, source, raw_input, language, note, occurred_at, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

function getTursoClient(): Client {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error("DATABASE_URL is not configured");
  if (!globalForDb.__hgTursoClient || globalForDb.__hgTursoClientUrl !== url) {
    globalForDb.__hgTursoClient = createClient({
      url,
      authToken: process.env.DATABASE_AUTH_TOKEN?.trim() || undefined,
    });
    globalForDb.__hgTursoClientUrl = url;
  }
  return globalForDb.__hgTursoClient;
}

async function ensureTursoSchema(client: Client): Promise<void> {
  if (!globalForDb.__hgTursoSchema) {
    globalForDb.__hgTursoSchema = (async () => {
      for (const statement of TURSO_SCHEMA_STATEMENTS) {
        await client.execute(statement);
      }
    })().catch((error: unknown) => {
      globalForDb.__hgTursoSchema = undefined;
      throw error;
    });
  }
  await globalForDb.__hgTursoSchema;
}

function toTursoArgs(stored: StoredTransaction): (string | number | null)[] {
  return [
    stored.id,
    stored.workspaceId,
    stored.merchant,
    stored.amountInr,
    stored.category,
    stored.paymentMode,
    stored.source,
    stored.transcript ?? null,
    null, // language (stored when voice language hints are persisted in a later phase)
    stored.note ?? null,
    stored.spentAt,
    stored.createdAt,
  ];
}

function rowToTransaction(row: Row): Transaction {
  const record = row as unknown as Record<string, unknown>;
  return {
    id: String(record.id),
    merchant: String(record.merchant),
    amountInr: Number(record.amount_inr),
    category: asCategory(record.category),
    paymentMode: asPaymentMode(record.payment_mode),
    source: asSource(record.source),
    transcript: record.raw_input == null ? null : String(record.raw_input),
    note: record.note == null ? null : String(record.note),
    spentAt: String(record.occurred_at),
    createdAt: String(record.created_at),
  };
}

async function ensureTursoWorkspace(client: Client, workspaceId: string): Promise<void> {
  const now = new Date();
  const nowIso = now.toISOString();
  const tx = await client.transaction("write");
  try {
    const existing = await tx.execute({
      sql: "SELECT seeded_at FROM workspace_meta WHERE id = ? LIMIT 1",
      args: [workspaceId],
    });
    if (existing.rows.length > 0) {
      await tx.rollback();
      return;
    }

    await tx.execute({
      sql: "INSERT INTO workspace_meta (id, created_at, seeded_at) VALUES (?, ?, ?)",
      args: [workspaceId, nowIso, nowIso],
    });

    const seeds = buildSeedTransactions(now).map((seed) =>
      createStoredTransaction(workspaceId, seed, nowIso),
    );
    for (const seed of seeds) {
      await tx.execute({ sql: INSERT_TURSO_SQL, args: toTursoArgs(seed) });
    }

    await tx.commit();
  } catch (error) {
    try {
      await tx.rollback();
    } catch {
      // Transaction may already be closed; surface the original error.
    }
    throw error;
  }
}

async function listTursoTransactions(workspaceId: string): Promise<Transaction[]> {
  const client = getTursoClient();
  await ensureTursoSchema(client);
  await ensureTursoWorkspace(client, workspaceId);

  const result = await client.execute({
    sql: `SELECT id, merchant, amount_inr, category, payment_mode, source, raw_input, note, occurred_at, created_at
          FROM transactions
          WHERE workspace_id = ?
          ORDER BY occurred_at DESC, created_at DESC`,
    args: [workspaceId],
  });

  return sortNewestFirst(result.rows.map(rowToTransaction));
}

async function insertTursoTransactions(
  workspaceId: string,
  inputs: TransactionInsert[],
): Promise<Transaction[]> {
  const client = getTursoClient();
  await ensureTursoSchema(client);
  await ensureTursoWorkspace(client, workspaceId);

  if (inputs.length === 0) return [];

  const nowIso = new Date().toISOString();
  const inserted = inputs.map((input) => createStoredTransaction(workspaceId, input, nowIso));

  await client.batch(
    inserted.map((row) => ({ sql: INSERT_TURSO_SQL, args: toTursoArgs(row) })),
    "write",
  );

  return inserted.map(toPublicTransaction);
}

async function deleteTursoTransaction(workspaceId: string, id: string): Promise<boolean> {
  const client = getTursoClient();
  await ensureTursoSchema(client);
  await ensureTursoWorkspace(client, workspaceId);

  const result = await client.execute({
    sql: "DELETE FROM transactions WHERE workspace_id = ? AND id = ?",
    args: [workspaceId, id],
  });
  return result.rowsAffected > 0;
}

async function clearTursoTransactions(workspaceId: string): Promise<number> {
  const client = getTursoClient();
  await ensureTursoSchema(client);
  await ensureTursoWorkspace(client, workspaceId);

  const result = await client.execute({
    sql: "DELETE FROM transactions WHERE workspace_id = ?",
    args: [workspaceId],
  });
  return result.rowsAffected;
}

/* -------------------------------------------------------------------------- */
/*  Local JSON fallback store                                                 */
/* -------------------------------------------------------------------------- */

interface JsonWorkspace {
  seededAt: string | null;
  transactions: StoredTransaction[];
}

interface JsonState {
  version: 1;
  workspaces: Record<string, JsonWorkspace>;
}

function getJsonStoreFile(): string {
  const dataDir =
    process.env.HG_DATA_DIR?.trim() ||
    (process.env.VERCEL ? path.join(os.tmpdir(), "hisaabguard") : path.join(process.cwd(), ".data"));
  return path.join(dataDir, "hisaabguard.json");
}

function emptyJsonState(): JsonState {
  return { version: 1, workspaces: {} };
}

async function readJsonState(): Promise<JsonState> {
  const file = getJsonStoreFile();
  try {
    const raw = await readFile(file, "utf8");
    const parsed = JSON.parse(raw) as Partial<JsonState> | null;
    if (!parsed || typeof parsed !== "object" || !parsed.workspaces || typeof parsed.workspaces !== "object") {
      return emptyJsonState();
    }
    return { version: 1, workspaces: parsed.workspaces };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return emptyJsonState();
    }
    throw error;
  }
}

async function writeJsonState(state: JsonState): Promise<void> {
  const file = getJsonStoreFile();
  await mkdir(path.dirname(file), { recursive: true });
  const tempFile = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempFile, JSON.stringify(state, null, 2), "utf8");
  await rename(tempFile, file);
}

/** Serialize read-modify-write cycles inside this process. */
function withJsonStore<T>(task: () => Promise<T>): Promise<T> {
  const previous = globalForDb.__hgJsonQueue ?? Promise.resolve();
  const run = previous.then(task, task);
  globalForDb.__hgJsonQueue = run.catch(() => undefined);
  return run;
}

function ensureJsonWorkspace(state: JsonState, workspaceId: string, now: Date): void {
  if (state.workspaces[workspaceId]) return;

  const nowIso = now.toISOString();
  const seeds = buildSeedTransactions(now).map((seed) =>
    createStoredTransaction(workspaceId, seed, nowIso),
  );
  state.workspaces[workspaceId] = { seededAt: nowIso, transactions: seeds };
}

async function listJsonTransactions(workspaceId: string): Promise<Transaction[]> {
  return withJsonStore(async () => {
    const state = await readJsonState();
    const existed = Boolean(state.workspaces[workspaceId]);
    ensureJsonWorkspace(state, workspaceId, new Date());
    if (!existed) await writeJsonState(state);

    const workspace = state.workspaces[workspaceId];
    return sortNewestFirst((workspace?.transactions ?? []).map(toPublicTransaction));
  });
}

async function insertJsonTransactions(
  workspaceId: string,
  inputs: TransactionInsert[],
): Promise<Transaction[]> {
  return withJsonStore(async () => {
    const now = new Date();
    const state = await readJsonState();
    ensureJsonWorkspace(state, workspaceId, now);

    const workspace = state.workspaces[workspaceId];
    if (!workspace) throw new Error("Failed to initialize local workspace store");

    const nowIso = now.toISOString();
    const inserted = inputs.map((input) => createStoredTransaction(workspaceId, input, nowIso));
    workspace.transactions.push(...inserted);
    await writeJsonState(state);

    return inserted.map(toPublicTransaction);
  });
}

async function deleteJsonTransaction(workspaceId: string, id: string): Promise<boolean> {
  return withJsonStore(async () => {
    const state = await readJsonState();
    ensureJsonWorkspace(state, workspaceId, new Date());

    const workspace = state.workspaces[workspaceId];
    if (!workspace) return false;

    const before = workspace.transactions.length;
    workspace.transactions = workspace.transactions.filter((transaction) => transaction.id !== id);
    if (workspace.transactions.length === before) return false;

    await writeJsonState(state);
    return true;
  });
}

async function clearJsonTransactions(workspaceId: string): Promise<number> {
  return withJsonStore(async () => {
    const state = await readJsonState();
    ensureJsonWorkspace(state, workspaceId, new Date());

    const workspace = state.workspaces[workspaceId];
    if (!workspace) return 0;

    const removed = workspace.transactions.length;
    workspace.transactions = [];
    await writeJsonState(state);
    return removed;
  });
}

/* -------------------------------------------------------------------------- */
/*  Public API                                                                */
/* -------------------------------------------------------------------------- */

/** List all ledger rows for a workspace (newest first), lazily seeding demo data. */
export async function listTransactions(workspaceId: string): Promise<Transaction[]> {
  const mode = getDbMode();
  if (mode === "supabase") return listSupabaseTransactions(workspaceId);
  return mode === "turso"
    ? listTursoTransactions(workspaceId)
    : listJsonTransactions(workspaceId);
}

/** Insert validated ledger rows for a workspace and return the saved rows. */
export async function insertTransactions(
  workspaceId: string,
  inputs: TransactionInsert[],
): Promise<Transaction[]> {
  const mode = getDbMode();
  if (mode === "supabase") return insertSupabaseTransactions(workspaceId, inputs);
  return mode === "turso"
    ? insertTursoTransactions(workspaceId, inputs)
    : insertJsonTransactions(workspaceId, inputs);
}

/** Delete one row only if it belongs to the given workspace. */
export async function deleteTransaction(workspaceId: string, id: string): Promise<boolean> {
  const mode = getDbMode();
  if (mode === "supabase") return deleteSupabaseTransaction(workspaceId, id);
  return mode === "turso"
    ? deleteTursoTransaction(workspaceId, id)
    : deleteJsonTransaction(workspaceId, id);
}

/** Delete every ledger row in a workspace (workspace stays initialized, no re-seed). */
export async function clearTransactions(workspaceId: string): Promise<number> {
  const mode = getDbMode();
  if (mode === "supabase") return clearSupabaseTransactions(workspaceId);
  return mode === "turso"
    ? clearTursoTransactions(workspaceId)
    : clearJsonTransactions(workspaceId);
}
