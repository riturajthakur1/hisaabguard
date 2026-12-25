"use client";

import Link from "next/link";
import { ArrowRight, Layers } from "lucide-react";
import { formatInr } from "@/lib/format";
import type { BudgetEnvelope } from "@/lib/types";

interface BudgetEnvelopesProps {
  envelopes: BudgetEnvelope[];
  totalBudgetInr: number;
  totalSpentInr: number;
  loading: boolean;
}

const BAR_COLORS: Record<BudgetEnvelope["status"], string> = {
  safe: "bg-leaf",
  warning: "bg-amber-500",
  danger: "bg-signal",
};

const BADGE_STYLES: Record<BudgetEnvelope["status"], string> = {
  safe: "bg-emerald-50 text-emerald-800 border-emerald-200",
  warning: "bg-amber-50 text-amber-900 border-amber-200",
  danger: "bg-red-50 text-red-800 border-red-200",
};

export default function BudgetEnvelopes({
  envelopes,
  totalBudgetInr,
  totalSpentInr,
  loading,
}: BudgetEnvelopesProps) {
  const visible = envelopes.filter((e) => e.spentInr > 0).slice(0, 5);
  const shown = visible.length > 0 ? visible : envelopes.slice(0, 4);

  return (
    <section
      aria-labelledby="envelopes-title"
      className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="size-4 text-ink-soft" aria-hidden="true" />
            <h2
              id="envelopes-title"
              className="text-base font-semibold tracking-tight text-ink"
            >
              Budget envelopes
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-ink-soft">
            Thaler mental accounting ·{" "}
            {loading
              ? "calculating…"
              : `${formatInr(totalSpentInr)} of ${formatInr(totalBudgetInr)} monthly limit`}
          </p>
        </div>
        <Link
          href="/impulse"
          className="inline-flex items-center gap-1 rounded-full border border-line bg-paper px-2.5 py-1 text-xs font-medium text-ink transition hover:border-ink/25"
        >
          Check before buying
          <ArrowRight className="size-3" aria-hidden="true" />
        </Link>
      </div>

      {loading && shown.length === 0 ? (
        <div className="mt-4 space-y-3" aria-hidden="true">
          {[1, 2, 3].map((i) => (
            <div key={i} className="space-y-1.5">
              <div className="h-3.5 w-1/2 animate-pulse rounded bg-line/70" />
              <div className="h-2 w-full animate-pulse rounded-full bg-line/50" />
            </div>
          ))}
        </div>
      ) : (
        <ul className="mt-4 space-y-3">
          {shown.map((env) => {
            const width = Math.min(100, Math.max(0, env.usedPct));
            return (
              <li key={env.id}>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-2 font-medium text-ink">
                    {env.category}
                    {env.status !== "safe" && (
                      <span
                        className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${BADGE_STYLES[env.status]}`}
                      >
                        {env.usedPct}%
                      </span>
                    )}
                  </span>
                  <span className="font-mono tabular-nums text-ink-soft">
                    <span className="font-semibold text-ink">
                      {formatInr(env.spentInr)}
                    </span>{" "}
                    / {formatInr(env.monthlyLimitInr)}
                  </span>
                </div>
                <div
                  className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-paper"
                  role="progressbar"
                  aria-valuenow={env.usedPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${env.category} budget used`}
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${BAR_COLORS[env.status]}`}
                    style={{ width: `${width}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
