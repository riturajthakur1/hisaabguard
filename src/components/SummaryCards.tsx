import { CalendarDays, Mic, Wallet, Zap } from "lucide-react";
import { formatInr } from "@/lib/format";
import { LIMITS } from "@/lib/constants";
import type { LedgerSummary } from "@/lib/types";

interface SummaryCardsProps {
  summary: LedgerSummary | null;
  loading: boolean;
}

function SkeletonValue() {
  return <span className="inline-block h-7 w-24 animate-pulse rounded-md bg-line/80" aria-hidden="true" />;
}

/**
 * Four at-a-glance numbers computed server-side in IST.
 * Uses tabular numerals so values stay steady while loading/updating.
 */
export default function SummaryCards({ summary, loading }: SummaryCardsProps) {
  const showSkeleton = loading || !summary;

  return (
    <section aria-label="Spending summary" className="grid grid-cols-2 gap-3">
      {/* Today */}
      <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-soft">Today</p>
          <span className="flex size-7 items-center justify-center rounded-lg bg-orange-100 text-orange-800">
            <Wallet className="size-3.5" aria-hidden="true" />
          </span>
        </div>
        <div className="mt-2 font-mono text-2xl font-semibold tabular-nums tracking-tight text-ink">
          {showSkeleton ? <SkeletonValue /> : formatInr(summary.todaySpentInr)}
        </div>
        <p className="mt-1 text-xs text-ink-soft">spent today · IST</p>
      </div>

      {/* This month — dark ledger card */}
      <div className="relative overflow-hidden rounded-2xl bg-ink p-4 text-paper shadow-sm">
        <div
          aria-hidden="true"
          className="hg-ledger-lines pointer-events-none absolute inset-0"
        />
        <div className="relative">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wide text-paper/65">
              {summary?.monthLabel ?? "This month"}
            </p>
            <span className="flex size-7 items-center justify-center rounded-lg bg-paper/10 text-paper/85">
              <CalendarDays className="size-3.5" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums tracking-tight">
            {showSkeleton ? (
              <span className="inline-block h-7 w-24 animate-pulse rounded-md bg-paper/20" aria-hidden="true" />
            ) : (
              formatInr(summary.monthlySpentInr)
            )}
          </div>
          <p className="mt-1 text-xs text-paper/65">
            {showSkeleton
              ? "loading month…"
              : `${summary.monthlyCount} ${summary.monthlyCount === 1 ? "entry" : "entries"} logged`}
          </p>
        </div>
      </div>

      {/* Small UPI taps */}
      <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-soft">
            UPI micro-spends
          </p>
          <span className="flex size-7 items-center justify-center rounded-lg bg-amber-100 text-amber-900">
            <Zap className="size-3.5" aria-hidden="true" />
          </span>
        </div>
        <div className="mt-2 font-mono text-2xl font-semibold tabular-nums tracking-tight text-ink">
          {showSkeleton ? (
            <SkeletonValue />
          ) : (
            summary.upiMicroSpendCount
          )}
        </div>
        <p className="mt-1 text-xs text-ink-soft">
          UPI payments under {formatInr(LIMITS.microSpendThresholdInr)} this month
        </p>
      </div>

      {/* Voice-logged */}
      <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-soft">
            Voice logged
          </p>
          <span className="flex size-7 items-center justify-center rounded-lg bg-signal/10 text-signal-ink">
            <Mic className="size-3.5" aria-hidden="true" />
          </span>
        </div>
        <div className="mt-2 font-mono text-2xl font-semibold tabular-nums tracking-tight text-ink">
          {showSkeleton ? <SkeletonValue /> : summary.voiceLoggedCount}
        </div>
        <p className="mt-1 text-xs text-ink-soft">expenses logged by speaking</p>
      </div>
    </section>
  );
}
