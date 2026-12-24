"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Camera,
  Database,
  Mic,
  ShieldAlert,
  ShieldCheck,
  Volume2,
} from "lucide-react";
import Ledger from "./Ledger";
import ManualAddForm from "./ManualAddForm";
import SummaryCards from "./SummaryCards";
import VoiceRecorder from "./VoiceRecorder";
import type {
  DbMode,
  HealthResponse,
  LedgerSummary,
  Transaction,
  TransactionsResponse,
} from "@/lib/types";

const COMING_NEXT = [
  { label: "Scan Bill", hint: "Day 2 · Document AI", icon: Camera },
  { label: "Impulse Check", hint: "Day 2 · Sarvam Prism", icon: ShieldAlert },
  { label: "Weekly Audio", hint: "Day 3 · Bulbul TTS", icon: Volume2 },
] as const;

export default function Dashboard() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [summary, setSummary] = useState<LedgerSummary | null>(null);
  const [dbMode, setDbMode] = useState<DbMode | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadLedger = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/transactions", { cache: "no-store" });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          (data as { error?: string } | null)?.error ??
          `Could not load ledger (HTTP ${response.status}).`;
        setError(message);
        return;
      }
      const typed = data as TransactionsResponse;
      setTransactions(typed.transactions);
      setSummary(typed.summary);
      setDbMode(typed.dbMode);
    } catch {
      setError("Network error — couldn't reach the ledger API. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      const [healthRes, ledgerRes] = await Promise.allSettled([
        fetch("/api/health", { cache: "no-store" }),
        fetch("/api/transactions", { cache: "no-store" }),
      ]);

      if (cancelled) return;

      if (healthRes.status === "fulfilled" && healthRes.value.ok) {
        const data = (await healthRes.value.json()) as HealthResponse;
        if (!cancelled) {
          setHealth(data);
          setDbMode(data.dbMode);
        }
      }

      if (ledgerRes.status === "fulfilled") {
        const data: unknown = await ledgerRes.value.json().catch(() => null);
        if (!cancelled) {
          if (ledgerRes.value.ok && data) {
            const typed = data as TransactionsResponse;
            setTransactions(typed.transactions);
            setSummary(typed.summary);
            setDbMode(typed.dbMode);
          } else {
            const message =
              (data as { error?: string } | null)?.error ??
              `Could not load ledger (HTTP ${ledgerRes.value.status}).`;
            setError(message);
          }
        }
      } else if (!cancelled) {
        setError("Network error — couldn't reach the ledger API. Please try again.");
      }

      if (!cancelled) setLoading(false);
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleDelete = useCallback(
    async (id: string) => {
      setDeletingId(id);
      setError(null);
      try {
        const response = await fetch(
          `/api/transactions?id=${encodeURIComponent(id)}`,
          { method: "DELETE" },
        );
        const data: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          const message =
            (data as { error?: string } | null)?.error ??
            `Could not delete expense (HTTP ${response.status}).`;
          setError(message);
          return;
        }
        await loadLedger();
      } catch {
        setError("Network error — couldn't delete that entry. Please try again.");
      } finally {
        setDeletingId(null);
      }
    },
    [loadLedger],
  );

  const voiceBadge =
    health === null
      ? {
          label: "Checking voice…",
          dot: "bg-stone-400",
          className: "border-line bg-surface text-ink-soft",
        }
      : health.sarvamConfigured
        ? {
            label: "Saaras + 105B live",
            dot: "bg-emerald-500",
            className: "border-emerald-200 bg-emerald-50 text-emerald-800",
          }
        : {
            label: "SARVAM_API_KEY missing",
            dot: "bg-amber-500",
            className: "border-amber-200 bg-amber-50 text-amber-900",
          };

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 pb-14 pt-6 sm:px-6 sm:pt-8">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-xl bg-ink text-paper shadow-sm">
              <ShieldCheck className="size-4" aria-hidden="true" />
            </span>
            <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
              HisaabGuard
            </h1>
          </div>
          <p className="mt-1 text-sm text-ink-soft">
            Vernacular UPI spend guardian · Track 03: Save More Money
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${voiceBadge.className}`}
          >
            <span
              className={`size-1.5 rounded-full ${voiceBadge.dot}`}
              aria-hidden="true"
            />
            {voiceBadge.label}
          </span>
          {dbMode && (
            <span
              title={
                dbMode === "supabase"
                  ? "Connected to Supabase Postgres"
                  : dbMode === "turso"
                    ? "Connected to Turso/libSQL hosted database"
                    : "Using zero-config local JSON fallback store"
              }
              className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 font-mono text-[11px] font-medium text-ink-soft"
            >
              <Database className="size-3" aria-hidden="true" />
              {dbMode}
            </span>
          )}
        </div>
      </header>

      {/* Action strip */}
      <nav
        aria-label="HisaabGuard flows"
        className="flex items-center gap-2 overflow-x-auto pb-0.5"
      >
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-signal px-3.5 py-2 text-xs font-semibold text-white shadow-sm">
          <Mic className="size-3.5" aria-hidden="true" />
          Speak
        </span>
        {COMING_NEXT.map(({ label, hint, icon: Icon }) => (
          <span
            key={label}
            title={hint}
            aria-disabled="true"
            className="inline-flex shrink-0 cursor-not-allowed items-center gap-1.5 rounded-full border border-dashed border-line bg-surface/70 px-3 py-2 text-xs font-medium text-ink-soft/80"
          >
            <Icon className="size-3.5" aria-hidden="true" />
            <span>{label}</span>
            <span className="rounded bg-paper px-1 py-0.5 font-mono text-[9px] uppercase tracking-wide text-ink-soft">
              Soon
            </span>
          </span>
        ))}
      </nav>

      {/* Summary cards */}
      <SummaryCards summary={summary} loading={loading && !summary} />

      {/* Voice logging (Saaras -> Sarvam 105B) */}
      <VoiceRecorder
        voiceConfigured={health ? health.sarvamConfigured : null}
        onSaved={loadLedger}
      />

      {/* Zero-credit manual entry fallback */}
      <ManualAddForm onSaved={loadLedger} />

      {/* Ledger */}
      <Ledger
        transactions={transactions}
        loading={loading}
        error={error}
        deletingId={deletingId}
        onDelete={handleDelete}
        onRetry={loadLedger}
      />

      {/* Footer */}
      <footer className="mt-2 border-t border-line pt-4 text-xs text-ink-soft">
        <p>
          Grounded in NPCI 2025–26 UPI velocity data and behavioral economics
          (Prelec &amp; Loewenstein 1998, Thaler 1999, Gollwitzer 1999, Fogg
          2009). Powered by{" "}
          <span className="font-medium text-ink">Saaras (saaras:v4)</span> and{" "}
          <span className="font-medium text-ink">Sarvam 105B</span>.
        </p>
      </footer>
    </main>
  );
}
