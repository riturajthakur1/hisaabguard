"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  Copy,
  Equal,
  Gavel,
  Lock,
  ShieldCheck,
  Target,
  Volume2,
} from "lucide-react";
import IosMenuDrawer from "@/components/IosMenuDrawer";
import PersonaAvatar from "@/components/PersonaAvatar";
import ResearchDrawer from "@/components/ResearchDrawer";
import { formatInr } from "@/lib/format";
import { PERSONA_META, type CourtroomSession } from "@/lib/papapay-types";
import type { SavingsGoal } from "@/lib/types";

export default function VaultPage() {
  const [sessions, setSessions] = useState<CourtroomSession[]>([]);
  const [totalSavedInr, setTotalSavedInr] = useState(0);
  const [approvedCount, setApprovedCount] = useState(0);
  const [rejectedCount, setRejectedCount] = useState(0);
  const [goal, setGoal] = useState<SavingsGoal | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/courtroom", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          sessions: CourtroomSession[];
          totalSavedInr: number;
          approvedCount: number;
          rejectedCount: number;
          goal: SavingsGoal | null;
        };
        if (!cancelled) {
          setSessions(data.sessions);
          setTotalSavedInr(data.totalSavedInr);
          setApprovedCount(data.approvedCount);
          setRejectedCount(data.rejectedCount);
          setGoal(data.goal);
        }
      } catch {
        // Ignore.
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function copyCard(s: CourtroomSession) {
    const label = PERSONA_META[s.persona].label;
    const text = `🚫 ${label} REJECTED my ${formatInr(s.amountInr)} "${s.itemName}"!\n"${s.roastQuote}"\nSaved ${formatInr(s.amountSavedInr)} with PakkaLoon: https://hisaabguard.vercel.app`;
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopiedId(s.id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  const goalPct =
    goal && goal.targetInr > 0
      ? Math.min(100, Math.round((goal.savedInr / goal.targetInr) * 100))
      : 0;

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col bg-paper sm:max-w-lg sm:shadow-[0_0_60px_-15px_rgba(17,19,24,0.12)]">
      <div
        aria-hidden="true"
        className="pp-glow-drift pp-glow-uncle pointer-events-none fixed inset-x-0 bottom-0 h-[42vh]"
      />

      {/* iOS Floating Top Bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between bg-paper/85 px-4 pb-2.5 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-xl">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open menu"
          className="pp-ios-circle flex size-10 items-center justify-center rounded-full text-ink transition active:scale-95"
        >
          <Equal className="size-[18px]" aria-hidden="true" />
        </button>

        <h1 className="font-serif text-[19px] font-semibold tracking-tight text-ink">
          Papa&apos;s Vault
        </h1>

        <Link
          href="/"
          aria-label="Open Courtroom"
          className="pp-ios-circle flex size-10 items-center justify-center rounded-full text-ink transition active:scale-95"
        >
          <Gavel className="size-4" aria-hidden="true" />
        </Link>
      </header>

      <main className="relative z-10 flex flex-1 flex-col gap-4 px-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-2">
        <p className="text-center text-xs text-ink-soft">
          Real money protected from impulse buys &amp; dark-pattern traps.
        </p>

      {/* Hero Stats */}
      <section className="pp-fade-up grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="relative overflow-hidden rounded-3xl bg-sarvam-forest p-5 text-paper shadow-sm">
          <div className="relative">
            <p className="text-xs uppercase tracking-wide text-paper/75">
              Total locked in Vault
            </p>
            <p className="mt-1 font-mono text-3xl font-semibold tabular-nums">
              {loading ? "—" : formatInr(totalSavedInr)}
            </p>
            <p className="mt-1.5 font-mono text-[11px] text-paper/70">
              {rejectedCount} rejected · {approvedCount} spend passes
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-wide text-ink-soft">
              Savings Goal
            </p>
            <Target className="size-4 text-leaf" aria-hidden="true" />
          </div>
          <p className="mt-1 text-sm font-semibold text-ink">
            {goal?.name ?? "Goa Trip & Emergency Buffer"}
          </p>
          <p className="mt-1 font-mono text-xs text-ink-soft">
            {goal
              ? `${formatInr(goal.savedInr)} of ${formatInr(goal.targetInr)} (${goalPct}%)`
              : "Loading…"}
          </p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-paper">
            <div
              className="h-full rounded-full bg-leaf transition-all"
              style={{ width: `${goalPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Courtroom Verdict Archive */}
      <section className="rounded-2xl border border-line bg-surface shadow-sm">
        <div className="flex items-center justify-between border-b border-line px-4 py-3.5 sm:px-5">
          <h2 className="text-sm font-semibold text-ink">
            Roast Cards &amp; Spend Passes ({sessions.length})
          </h2>
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs font-semibold text-signal-ink hover:underline"
          >
            <Gavel className="size-3.5" aria-hidden="true" />
            New case
          </Link>
        </div>

        {loading ? (
          <p className="px-5 py-8 text-center text-xs text-ink-soft">
            Loading your courtroom archive…
          </p>
        ) : sessions.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm font-medium text-ink">No verdicts yet</p>
            <p className="mt-1 text-xs text-ink-soft">
              Enter Papa&apos;s Courtroom and try defending a ₹2,499 impulse buy!
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {sessions.map((s) => (
              <li key={s.id} className="space-y-2 px-4 py-4 sm:px-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          s.verdict === "rejected"
                            ? "border-red-200 bg-red-50 text-red-800"
                            : s.verdict === "approved"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : "border-amber-200 bg-amber-50 text-amber-900"
                        }`}
                      >
                        {s.verdict === "approved" ? (
                          <ShieldCheck className="size-3" aria-hidden="true" />
                        ) : (
                          <Lock className="size-3" aria-hidden="true" />
                        )}
                        {s.verdict === "rejected"
                          ? `Saved ${formatInr(s.amountSavedInr)}`
                          : s.verdict}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-xs text-ink-soft">
                        <PersonaAvatar persona={s.persona} size="sm" variant="circle" />
                        {PERSONA_META[s.persona].label}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-ink">
                      {s.itemName}{" "}
                      <span className="font-mono text-ink-soft">
                        ({formatInr(s.amountInr)})
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyCard(s)}
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-paper px-2.5 py-1 text-[11px] font-medium text-ink hover:border-ink/25"
                  >
                    {copiedId === s.id ? (
                      <>
                        <Check className="size-3 text-leaf" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="size-3" aria-hidden="true" />
                        Copy quote
                      </>
                    )}
                  </button>
                </div>

                {s.roastQuote && (
                  <blockquote className="border-l-2 border-signal/40 pl-3 text-xs italic text-ink-soft">
                    &ldquo;{s.roastQuote}&rdquo;
                  </blockquote>
                )}

                {s.lastAudioBase64 && (
                  <div className="flex items-center gap-2">
                    <Volume2 className="size-3.5 shrink-0 text-ink-soft" aria-hidden="true" />
                    <audio
                      controls
                      className="h-8 w-full"
                      src={`data:audio/mpeg;base64,${s.lastAudioBase64}`}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <ResearchDrawer />
      </main>
      <IosMenuDrawer open={menuOpen} active="vault" onClose={() => setMenuOpen(false)} />
    </div>
  );
}
