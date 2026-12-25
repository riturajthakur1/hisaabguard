"use client";

import { useCallback, useEffect, useState } from "react";
import { Database, ShieldCheck } from "lucide-react";
import AppNav from "./AppNav";
import BudgetEnvelopes from "./BudgetEnvelopes";
import Ledger from "./Ledger";
import ManualAddForm from "./ManualAddForm";
import ResearchDrawer from "./ResearchDrawer";
import SummaryCards from "./SummaryCards";
import VoiceRecorder from "./VoiceRecorder";
import type {
  BudgetsResponse,
  DbMode,
  HealthResponse,
  LedgerSummary,
  Transaction,
  TransactionsResponse,
} from "@/lib/types";

export default function Dashboard() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [summary, setSummary] = useState<LedgerSummary | null>(null);
  const [budgets, setBudgets] = useState<BudgetsResponse | null>(null);
  const [dbMode, setDbMode] = useState<DbMode | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadLedger = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [txRes, budgetRes] = await Promise.all([
        fetch("/api/transactions", { cache: "no-store" }),
        fetch("/api/budgets", { cache: "no-store" }),
      ]);
      const data: unknown = await txRes.json().catch(() => null);
      if (!txRes.ok) {
        const message =
          (data as { error?: string } | null)?.error ??
          `Could not load ledger (HTTP ${txRes.status}).`;
        setError(message);
        return;
      }
      const typed = data as TransactionsResponse;
      setTransactions(typed.transactions);
      setSummary(typed.summary);
      setDbMode(typed.dbMode);

      if (budgetRes.ok) {
        setBudgets((await budgetRes.json()) as BudgetsResponse);
      }
    } catch {
      setError("Network error — couldn't reach the ledger API. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      const [healthRes, ledgerRes, budgetRes] = await Promise.allSettled([
        fetch("/api/health", { cache: "no-store" }),
        fetch("/api/transactions", { cache: "no-store" }),
        fetch("/api/budgets", { cache: "no-store" }),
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

      if (budgetRes.status === "fulfilled" && budgetRes.value.ok) {
        const bData = (await budgetRes.value.json()) as BudgetsResponse;
        if (!cancelled) setBudgets(bData);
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
      <AppNav active="speak" />

      {/* Summary cards */}
      <SummaryCards summary={summary} loading={loading && !summary} />

      {/* Budget Envelopes (Thaler mental accounting) */}
      <BudgetEnvelopes
        envelopes={budgets?.envelopes ?? []}
        totalBudgetInr={budgets?.totalBudgetInr ?? 0}
        totalSpentInr={budgets?.totalSpentInr ?? 0}
        loading={loading && !budgets}
      />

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

      {/* Research drawer */}
      <ResearchDrawer />

      {/* Footer */}
      <footer className="mt-2 border-t border-line pt-4 text-xs text-ink-soft">
        <p>
          Powered by all 5 Sarvam AI products:{" "}
          <span className="font-medium text-ink">Saaras (saaras:v4)</span>,{" "}
          <span className="font-medium text-ink">Sarvam 105B</span>,{" "}
          <span className="font-medium text-ink">Document AI</span>,{" "}
          <span className="font-medium text-ink">Sarvam Prism</span>, and{" "}
          <span className="font-medium text-ink">Bulbul (v4-flash)</span>.
        </p>
      </footer>
    </main>
  );
}
