"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  Clock,
  LoaderCircle,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  Zap,
} from "lucide-react";
import AppNav from "@/components/AppNav";
import { CATEGORIES, LIMITS } from "@/lib/constants";
import { formatInr } from "@/lib/format";
import type {
  Category,
  ImpulseAction,
  ImpulseCheck,
  ImpulseCheckResponse,
  ImpulseListResponse,
  SavingsGoal,
} from "@/lib/types";

const PRESETS: Array<{ label: string; itemName: string; amountInr: number; category: Category; reason: string }> = [
  {
    label: "₹2,499 flash-sale headphones",
    itemName: "Wireless headphones (flash sale)",
    amountInr: 2499,
    category: "Shopping",
    reason: "Late night sale banner, 50% off countdown",
  },
  {
    label: "₹420 midnight Swiggy",
    itemName: "Swiggy biryani & dessert",
    amountInr: 420,
    category: "Food & Delivery",
    reason: "Already ate dinner but craving something sweet",
  },
  {
    label: "₹650 pharmacy medicines",
    itemName: "Monthly prescription medicines",
    amountInr: 650,
    category: "Health",
    reason: "Planned monthly refill from Apollo Pharmacy",
  },
];

const ACTION_META: Record<
  ImpulseAction,
  { label: string; desc: string; badge: string; bar: string }
> = {
  buy_now: {
    label: "Buy now",
    desc: "Essential or comfortably inside your envelope.",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-800",
    bar: "bg-leaf",
  },
  wait_24h: {
    label: "Wait 24 hours",
    desc: "Cooling-off pause recommended (Gollwitzer 1999).",
    badge: "border-amber-200 bg-amber-50 text-amber-900",
    bar: "bg-amber-500",
  },
  skip: {
    label: "Skip & bank it",
    desc: "High impulse or budget overrun risk — protect your goal.",
    badge: "border-red-200 bg-red-50 text-red-800",
    bar: "bg-signal",
  },
};

function pct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export default function ImpulsePage() {
  const [itemName, setItemName] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<Category>("Shopping");
  const [reason, setReason] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [latest, setLatest] = useState<ImpulseCheckResponse | null>(null);
  const [history, setHistory] = useState<ImpulseCheck[]>([]);
  const [totalSavedInr, setTotalSavedInr] = useState(0);
  const [goal, setGoal] = useState<SavingsGoal | null>(null);

  const refreshHistory = useCallback(async () => {
    try {
      const res = await fetch("/api/impulse-check", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as ImpulseListResponse;
      setHistory(data.checks);
      setTotalSavedInr(data.totalSavedInr);
      setGoal(data.goal);
    } catch {
      // Keep current state.
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/impulse-check", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as ImpulseListResponse;
        if (!cancelled) {
          setHistory(data.checks);
          setTotalSavedInr(data.totalSavedInr);
          setGoal(data.goal);
        }
      } catch {
        // Ignore initial load network error.
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCheck(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const amountNum = Number(amount);
    if (!itemName.trim()) {
      setError("Enter what you're thinking of buying.");
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum < LIMITS.minAmountInr) {
      setError(`Enter a valid amount of at least ₹${LIMITS.minAmountInr}.`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/impulse-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemName: itemName.trim(),
          amountInr: Math.round(amountNum * 100) / 100,
          category,
          reason: reason.trim() || undefined,
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          (data as { error?: string } | null)?.error ??
            `Impulse check failed (HTTP ${res.status}).`,
        );
        return;
      }
      setLatest(data as ImpulseCheckResponse);
      await refreshHistory();
    } catch {
      setError("Network error — couldn't reach Sarvam Prism.");
    } finally {
      setSubmitting(false);
    }
  }

  async function recordDecision(
    id: string,
    decision: "bought" | "wait_24h" | "skipped",
  ) {
    setDecidingId(id);
    setError(null);
    try {
      const res = await fetch("/api/impulse-check", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, decision }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          (data as { error?: string } | null)?.error ??
            "Could not save your decision.",
        );
        return;
      }
      const typed = data as {
        check: ImpulseCheck;
        totalSavedInr: number;
        goal: SavingsGoal | null;
      };
      setTotalSavedInr(typed.totalSavedInr);
      if (typed.goal) setGoal(typed.goal);
      setLatest((prev) =>
        prev && prev.check.id === id ? { ...prev, check: typed.check } : prev,
      );
      await refreshHistory();
    } catch {
      setError("Network error — couldn't update decision.");
    } finally {
      setDecidingId(null);
    }
  }

  const goalPct =
    goal && goal.targetInr > 0
      ? Math.min(100, Math.round((goal.savedInr / goal.targetInr) * 100))
      : 0;

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 pb-14 pt-6 sm:px-6 sm:pt-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-xl bg-ink text-paper shadow-sm">
              <ShieldCheck className="size-4" aria-hidden="true" />
            </span>
            <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
              Impulse Guardian
            </h1>
          </div>
          <p className="mt-1 text-sm text-ink-soft">
            Powered by{" "}
            <span className="font-medium text-ink">Sarvam Prism</span>{" "}
            calibrated probability decisions before you scan the QR.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-800">
          <Zap className="size-3" aria-hidden="true" />
          System-1 · /v2/systemone
        </span>
      </header>

      <AppNav active="courtroom" />

      {/* Money saved hero card + primary goal */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="relative overflow-hidden rounded-2xl bg-ink p-4 text-paper shadow-sm">
          <div
            aria-hidden="true"
            className="hg-ledger-lines pointer-events-none absolute inset-0"
          />
          <div className="relative">
            <p className="text-xs font-medium uppercase tracking-wide text-paper/65">
              Saved via HisaabGuard
            </p>
            <p className="mt-1.5 font-mono text-3xl font-semibold tabular-nums tracking-tight">
              {formatInr(totalSavedInr)}
            </p>
            <p className="mt-1 text-xs text-paper/65">
              Banked by pausing or skipping impulse buys
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-soft">
              Active savings goal
            </p>
            <Target className="size-4 text-leaf" aria-hidden="true" />
          </div>
          <p className="mt-1 truncate text-sm font-semibold text-ink">
            {goal?.name ?? "Goa Trip & Emergency Buffer"}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-ink-soft">
            {goal
              ? `${formatInr(goal.savedInr)} of ${formatInr(goal.targetInr)} (${goalPct}%)`
              : "Loading goal…"}
          </p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-paper">
            <div
              className="h-full rounded-full bg-leaf transition-all duration-300"
              style={{ width: `${goalPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Form */}
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5">
        <h2 className="text-base font-semibold tracking-tight text-ink">
          Thinking of buying something?
        </h2>
        <p className="mt-0.5 text-sm text-ink-soft">
          Get calibrated probabilities for impulse risk, budget risk, and the
          best action in one forward pass.
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setItemName(preset.itemName);
                setAmount(String(preset.amountInr));
                setCategory(preset.category);
                setReason(preset.reason);
                setError(null);
              }}
              className="rounded-full border border-line bg-paper px-2.5 py-1 text-xs text-ink transition hover:border-signal/50 hover:text-signal-ink"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleCheck} className="mt-4 space-y-3" noValidate>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="text-xs font-medium text-ink-soft sm:col-span-2">
              What do you want to buy?
              <input
                type="text"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="Wireless headphones"
                maxLength={100}
                className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-signal focus:ring-2 focus:ring-signal/25"
              />
            </label>
            <label className="text-xs font-medium text-ink-soft">
              Price (₹)
              <input
                type="number"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="2499"
                min={1}
                className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 font-mono text-sm text-ink outline-none focus:border-signal focus:ring-2 focus:ring-signal/25"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-ink-soft">
              Budget envelope
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Category)}
                className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-signal focus:ring-2 focus:ring-signal/25"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-ink-soft">
              Why right now? <span className="font-normal">(optional)</span>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Flash sale ending in 10 mins"
                maxLength={240}
                className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-signal focus:ring-2 focus:ring-signal/25"
              />
            </label>
          </div>

          {error && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-signal px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-signal-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-signal/30 disabled:opacity-60 sm:w-auto"
          >
            {submitting ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Checking with Sarvam Prism…
              </>
            ) : (
              <>
                <Sparkles className="size-4" aria-hidden="true" />
                Check with Sarvam Prism
              </>
            )}
          </button>
        </form>
      </section>

      {/* Latest Prism Result */}
      {latest && (
        <section
          aria-live="polite"
          className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-ink-soft">
                Prism verdict · {latest.check.itemName} (
                {formatInr(latest.check.amountInr)})
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${ACTION_META[latest.check.recommendedAction].badge}`}
                >
                  <ShieldAlert className="size-3.5" aria-hidden="true" />
                  {ACTION_META[latest.check.recommendedAction].label}
                </span>
                <span className="rounded-full border border-line bg-paper px-2.5 py-1 font-mono text-[11px] font-medium text-ink-soft">
                  {latest.check.latencyMs} ms
                </span>
              </div>
              <p className="mt-1.5 text-xs text-ink-soft">
                {ACTION_META[latest.check.recommendedAction].desc}
              </p>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-right">
              <p className="text-[11px] font-medium uppercase tracking-wide text-amber-900">
                Goal delay
              </p>
              <p className="font-mono text-sm font-semibold text-amber-950">
                +{latest.check.goalDelayDays}{" "}
                {latest.check.goalDelayDays === 1 ? "day" : "days"}
              </p>
            </div>
          </div>

          {/* Probability Bars */}
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-line bg-paper/60 p-3">
              <p className="text-xs font-semibold text-ink">
                Impulse probability
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-ink">
                {pct(latest.check.pImpulse)}
              </p>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-line/70">
                <div
                  className={`h-full rounded-full transition-all ${
                    latest.check.pImpulse >= 0.65
                      ? "bg-signal"
                      : latest.check.pImpulse >= 0.4
                        ? "bg-amber-500"
                        : "bg-leaf"
                  }`}
                  style={{ width: pct(latest.check.pImpulse) }}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-ink-soft">
                Envelope after buy:{" "}
                <span className="font-mono font-medium text-ink">
                  {formatInr(latest.envelopeRemainingAfterInr)}
                </span>{" "}
                of {formatInr(latest.envelopeLimitInr)} left
              </p>
            </div>

            <div className="rounded-xl border border-line bg-paper/60 p-3">
              <p className="text-xs font-semibold text-ink">
                Action probabilities (sum = 100%)
              </p>
              <div className="mt-2 space-y-2">
                {(["skip", "wait_24h", "buy_now"] as const).map((action) => (
                  <div key={action}>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-ink">
                        {ACTION_META[action].label}
                      </span>
                      <span className="font-mono tabular-nums text-ink-soft">
                        {pct(latest.check.actionProbabilities[action])}
                      </span>
                    </div>
                    <div className="mt-0.5 h-2 w-full overflow-hidden rounded-full bg-line/70">
                      <div
                        className={`h-full rounded-full ${ACTION_META[action].bar}`}
                        style={{
                          width: pct(latest.check.actionProbabilities[action]),
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <p className="mt-3 text-xs text-ink-soft">{latest.goalImpactLabel}</p>

          {/* Decision Buttons */}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={decidingId === latest.check.id}
              onClick={() => recordDecision(latest.check.id, "skipped")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-leaf px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-60"
            >
              <Check className="size-3.5" aria-hidden="true" />
              Skip &amp; Bank {formatInr(latest.check.amountInr)}
            </button>
            <button
              type="button"
              disabled={decidingId === latest.check.id}
              onClick={() => recordDecision(latest.check.id, "wait_24h")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950 transition hover:bg-amber-100 disabled:opacity-60"
            >
              <Clock className="size-3.5" aria-hidden="true" />
              Wait 24h &amp; pause
            </button>
            <button
              type="button"
              disabled={decidingId === latest.check.id}
              onClick={() => recordDecision(latest.check.id, "bought")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink-soft transition hover:text-ink disabled:opacity-60"
            >
              Buy anyway
            </button>
          </div>
          {latest.check.userDecision !== "pending" && (
            <p className="mt-2.5 text-xs font-medium text-leaf">
              Recorded: {latest.check.userDecision.replace("_", " ")}
              {latest.check.amountSavedInr > 0
                ? ` · ${formatInr(latest.check.amountSavedInr)} banked toward your goal!`
                : ""}
            </p>
          )}
        </section>
      )}

      {/* History */}
      {history.length > 0 && (
        <section className="rounded-2xl border border-line bg-surface shadow-sm">
          <div className="border-b border-line px-4 py-3 sm:px-5">
            <h2 className="text-sm font-semibold text-ink">
              Recent impulse checks ({history.length})
            </h2>
          </div>
          <ul className="divide-y divide-line">
            {history.slice(0, 8).map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs sm:px-5"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">
                    {item.itemName} ·{" "}
                    <span className="font-mono">
                      {formatInr(item.amountInr)}
                    </span>
                  </p>
                  <p className="mt-0.5 text-ink-soft">
                    Impulse {pct(item.pImpulse)} · Prism:{" "}
                    {ACTION_META[item.recommendedAction].label} ·{" "}
                    <span className="font-mono">{item.latencyMs}ms</span>
                  </p>
                </div>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    item.userDecision === "skipped" ||
                    item.userDecision === "wait_24h"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : item.userDecision === "bought"
                        ? "border-line bg-paper text-ink-soft"
                        : "border-amber-200 bg-amber-50 text-amber-900"
                  }`}
                >
                  {item.userDecision === "skipped"
                    ? `Saved ${formatInr(item.amountSavedInr)}`
                    : item.userDecision === "wait_24h"
                      ? "Paused 24h"
                      : item.userDecision}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
