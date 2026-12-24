"use client";

import { AlertCircle, LoaderCircle, RefreshCw, Trash2 } from "lucide-react";
import { CATEGORY_META } from "./category-meta";
import { formatInr, formatIstTimestamp } from "@/lib/format";
import type { PaymentMode, Transaction, TransactionSource } from "@/lib/types";

interface LedgerProps {
  transactions: Transaction[];
  loading: boolean;
  error: string | null;
  deletingId: string | null;
  onDelete: (id: string) => void;
  onRetry: () => void;
}

const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  upi: "UPI",
  cash: "Cash",
  card: "Card",
  other: "Other",
};

const SOURCE_STYLES: Record<TransactionSource, { label: string; className: string }> = {
  voice: {
    label: "voice",
    className: "border-signal/25 bg-signal/10 text-signal-ink",
  },
  seed: {
    label: "seed · demo",
    className: "border-line bg-paper text-ink-soft",
  },
  manual: {
    label: "manual",
    className: "border-sky-200 bg-sky-50 text-sky-800",
  },
  receipt: {
    label: "receipt",
    className: "border-violet-200 bg-violet-50 text-violet-800",
  },
};

function LedgerSkeleton() {
  return (
    <ul aria-hidden="true" className="divide-y divide-line">
      {Array.from({ length: 5 }).map((_, index) => (
        <li key={index} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
          <span className="size-9 shrink-0 animate-pulse rounded-lg bg-line/70" />
          <div className="min-w-0 flex-1 space-y-2">
            <span className="block h-3.5 w-1/3 animate-pulse rounded bg-line/80" />
            <span className="block h-3 w-1/2 animate-pulse rounded bg-line/60" />
          </div>
          <span className="h-4 w-14 shrink-0 animate-pulse rounded bg-line/80" />
        </li>
      ))}
    </ul>
  );
}

export default function Ledger({
  transactions,
  loading,
  error,
  deletingId,
  onDelete,
  onRetry,
}: LedgerProps) {
  const hasSeedRows = transactions.some((transaction) => transaction.source === "seed");

  return (
    <section
      aria-labelledby="ledger-title"
      className="rounded-2xl border border-line bg-surface shadow-sm"
    >
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
        <div className="flex items-baseline gap-2">
          <h2 id="ledger-title" className="text-base font-semibold tracking-tight text-ink">
            Ledger
          </h2>
          {!loading && (
            <span className="font-mono text-xs tabular-nums text-ink-soft">
              {transactions.length} {transactions.length === 1 ? "entry" : "entries"}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onRetry}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-ink-soft transition hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal/35 disabled:opacity-50"
        >
          <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mx-4 mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 sm:mx-5"
        >
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1">{error}</p>
        </div>
      )}

      {loading && transactions.length === 0 ? (
        <LedgerSkeleton />
      ) : transactions.length === 0 ? (
        <div className="px-5 py-10 text-center">
          <p className="text-sm font-medium text-ink">No expenses yet</p>
          <p className="mx-auto mt-1 max-w-xs text-sm text-ink-soft">
            Tap the mic and say something like “240 ka Swiggy aur 80 auto”, or add one manually.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {transactions.map((transaction) => {
            const meta = CATEGORY_META[transaction.category];
            const Icon = meta.icon;
            const source = SOURCE_STYLES[transaction.source];
            const isDeleting = deletingId === transaction.id;

            return (
              <li
                key={transaction.id}
                className={`flex items-start gap-3 px-4 py-3.5 transition sm:px-5 ${
                  isDeleting ? "opacity-55" : ""
                }`}
              >
                <span
                  className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg ${meta.tile}`}
                  aria-hidden="true"
                >
                  <Icon className="size-4" />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">
                        {transaction.merchant}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-soft">
                        {transaction.category} · {PAYMENT_MODE_LABELS[transaction.paymentMode]} ·{" "}
                        {formatIstTimestamp(transaction.spentAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <p className="font-mono text-sm font-semibold tabular-nums text-ink">
                        {formatInr(transaction.amountInr)}
                      </p>
                      <span
                        className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${source.className}`}
                      >
                        {source.label}
                      </span>
                    </div>
                  </div>

                  {transaction.transcript && (
                    <p className="mt-2 rounded-md border border-line/70 bg-paper/70 px-2.5 py-1.5 text-xs italic text-ink-soft">
                      “{transaction.transcript}”
                    </p>
                  )}
                  {!transaction.transcript && transaction.note && transaction.source !== "seed" && (
                    <p className="mt-1.5 text-xs text-ink-soft">{transaction.note}</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onDelete(transaction.id)}
                  disabled={isDeleting}
                  aria-label={`Delete ${transaction.merchant} ${formatInr(transaction.amountInr)}`}
                  title="Delete entry"
                  className="mt-1 flex size-8 shrink-0 items-center justify-center rounded-lg text-ink-soft/70 transition hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:cursor-not-allowed"
                >
                  {isDeleting ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 className="size-4" aria-hidden="true" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {hasSeedRows && (
        <p className="border-t border-line px-4 py-3 text-xs text-ink-soft sm:px-5">
          Rows tagged <span className="font-semibold text-ink-soft">seed · demo</span> are sample
          expenses so the dashboard is populated on first run. Delete them any time — voice and
          manual rows are yours.
        </p>
      )}
    </section>
  );
}
