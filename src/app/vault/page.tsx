"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  Copy,
  Equal,
  Gavel,
  Lock,
  Pencil,
  Plus,
  ShieldCheck,
  Target,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import IosMenuDrawer from "@/components/IosMenuDrawer";
import PersonaAvatar from "@/components/PersonaAvatar";
import ResearchDrawer from "@/components/ResearchDrawer";
import { formatInr } from "@/lib/format";
import { PERSONA_META, type CourtroomSession } from "@/lib/papapay-types";
import type { SavingsGoal } from "@/lib/types";

export default function VaultPage() {
  const [sessions, setSessions] = useState<CourtroomSession[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [totalSavedInr, setTotalSavedInr] = useState(0);
  const [approvedCount, setApprovedCount] = useState(0);
  const [rejectedCount, setRejectedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  // Goal editing / adding state
  const [goalError, setGoalError] = useState<string | null>(null);
  const [savingGoal, setSavingGoal] = useState(false);
  const [showAddGoal, setShowAddGoal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newTarget, setNewTarget] = useState("");
  const [newSaved, setNewSaved] = useState("0");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editTarget, setEditTarget] = useState("");
  const [editSaved, setEditSaved] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [courtRes, goalsRes] = await Promise.all([
          fetch("/api/courtroom", { cache: "no-store" }),
          fetch("/api/goals", { cache: "no-store" }),
        ]);
        if (courtRes.ok && !cancelled) {
          const data = (await courtRes.json()) as {
            sessions: CourtroomSession[];
            totalSavedInr: number;
            approvedCount: number;
            rejectedCount: number;
          };
          setSessions(data.sessions);
          setTotalSavedInr(data.totalSavedInr);
          setApprovedCount(data.approvedCount);
          setRejectedCount(data.rejectedCount);
        }
        if (goalsRes.ok && !cancelled) {
          const gData = (await goalsRes.json()) as { goals: SavingsGoal[] };
          setGoals(gData.goals);
        }
      } catch {
        // Ignore network error on initial load.
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  function startEdit(g: SavingsGoal) {
    setGoalError(null);
    setShowAddGoal(false);
    setEditingId(g.id);
    setEditName(g.name);
    setEditTarget(String(Math.round(g.targetInr)));
    setEditSaved(String(Math.round(g.savedInr)));
  }

  async function saveEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingId) return;
    const targetNum = Number(editTarget);
    const savedNum = Number(editSaved);
    if (!editName.trim() || !Number.isFinite(targetNum) || targetNum <= 0) {
      setGoalError("Enter a valid goal name and positive target amount.");
      return;
    }
    if (!Number.isFinite(savedNum) || savedNum < 0) {
      setGoalError("Saved amount cannot be negative.");
      return;
    }
    setGoalError(null);
    setSavingGoal(true);
    try {
      const res = await fetch("/api/goals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingId,
          name: editName.trim(),
          targetInr: targetNum,
          savedInr: savedNum,
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setGoalError((data as { error?: string } | null)?.error ?? "Could not update goal.");
        return;
      }
      const updated = (data as { goal: SavingsGoal }).goal;
      setGoals((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
      setEditingId(null);
    } catch {
      setGoalError("Network error while updating goal.");
    } finally {
      setSavingGoal(false);
    }
  }

  async function handleAddGoal(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const targetNum = Number(newTarget);
    const savedNum = Number(newSaved || 0);
    if (!newName.trim() || !Number.isFinite(targetNum) || targetNum <= 0) {
      setGoalError("Enter a goal name and positive target amount.");
      return;
    }
    if (!Number.isFinite(savedNum) || savedNum < 0 || savedNum > targetNum) {
      setGoalError("Starting saved amount must be between ₹0 and target amount.");
      return;
    }
    setGoalError(null);
    setSavingGoal(true);
    try {
      const res = await fetch("/api/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          targetInr: targetNum,
          savedInr: savedNum,
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setGoalError((data as { error?: string } | null)?.error ?? "Could not create goal.");
        return;
      }
      const created = (data as { goal: SavingsGoal }).goal;
      setGoals((prev) => [...prev, created]);
      setNewName("");
      setNewTarget("");
      setNewSaved("0");
      setShowAddGoal(false);
    } catch {
      setGoalError("Network error while creating goal.");
    } finally {
      setSavingGoal(false);
    }
  }

  async function handleDeleteGoal(goalId: string) {
    setGoalError(null);
    try {
      const res = await fetch(`/api/goals?id=${encodeURIComponent(goalId)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data: unknown = await res.json().catch(() => null);
        setGoalError((data as { error?: string } | null)?.error ?? "Could not delete goal.");
        return;
      }
      setGoals((prev) => prev.filter((g) => g.id !== goalId));
      if (editingId === goalId) setEditingId(null);
    } catch {
      setGoalError("Network error while deleting goal.");
    }
  }

  async function copyCard(s: CourtroomSession) {
    const label = PERSONA_META[s.persona].label;
    const text = `🚫 ${label} REJECTED my ${formatInr(s.amountInr)} "${s.itemName}"!\n"${s.roastQuote}"\nSaved ${formatInr(s.amountSavedInr)} with PakkaLoon: https://hisaabguard.vercel.app`;
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopiedId(s.id);
    setTimeout(() => setCopiedId(null), 2000);
  }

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

        {/* Hero Vault Total */}
        <section className="pp-fade-up relative overflow-hidden rounded-3xl bg-sarvam-forest p-5 text-paper shadow-sm">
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
        </section>

        {/* Interactive Savings Goals Manager */}
        <section className="pp-fade-up rounded-3xl border border-line bg-surface p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2 pb-3">
            <div className="flex items-center gap-1.5">
              <Target className="size-4 text-leaf" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-ink">Savings Goals</h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setGoalError(null);
                setEditingId(null);
                setShowAddGoal((v) => !v);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-ink px-3 py-1 text-[11px] font-semibold text-white transition active:scale-95"
            >
              {showAddGoal ? (
                <>
                  <X className="size-3" aria-hidden="true" />
                  Cancel
                </>
              ) : (
                <>
                  <Plus className="size-3" aria-hidden="true" />
                  New Goal
                </>
              )}
            </button>
          </div>

          {goalError && (
            <p
              role="alert"
              className="mb-3 flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-danger"
            >
              <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
              {goalError}
            </p>
          )}

          {/* Add New Goal Form */}
          {showAddGoal && (
            <form
              onSubmit={handleAddGoal}
              className="mb-3 space-y-2 rounded-2xl border border-line bg-paper p-3"
            >
              <input
                type="text"
                placeholder="Goal name (e.g. New Laptop, Emergency Fund)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink outline-none focus:border-ink/40"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  placeholder="Target (₹)"
                  value={newTarget}
                  onChange={(e) => setNewTarget(e.target.value)}
                  className="rounded-xl border border-line bg-surface px-3 py-2 font-mono text-xs text-ink outline-none focus:border-ink/40"
                />
                <input
                  type="number"
                  placeholder="Already saved (₹)"
                  value={newSaved}
                  onChange={(e) => setNewSaved(e.target.value)}
                  className="rounded-xl border border-line bg-surface px-3 py-2 font-mono text-xs text-ink outline-none focus:border-ink/40"
                />
              </div>
              <button
                type="submit"
                disabled={savingGoal}
                className="w-full rounded-full bg-sarvam-forest py-2 text-xs font-semibold text-white transition active:scale-[0.98] disabled:opacity-60"
              >
                {savingGoal ? "Saving…" : "Create Goal"}
              </button>
            </form>
          )}

          {/* Goals List */}
          {loading ? (
            <p className="py-4 text-center text-xs text-ink-soft">Loading goals…</p>
          ) : goals.length === 0 ? (
            <p className="py-4 text-center text-xs text-ink-soft">
              No goals yet — tap <strong>New Goal</strong> to add what you&apos;re saving for.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {goals.map((g, idx) => {
                const pct =
                  g.targetInr > 0
                    ? Math.min(100, Math.round((g.savedInr / g.targetInr) * 100))
                    : 0;
                const isEditing = editingId === g.id;

                if (isEditing) {
                  return (
                    <li
                      key={g.id}
                      className="rounded-2xl border border-ink/20 bg-paper p-3"
                    >
                      <form onSubmit={saveEdit} className="space-y-2">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          placeholder="Goal name"
                          className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink outline-none"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <label className="text-[10px] font-medium text-ink-soft">
                            Saved (₹)
                            <input
                              type="number"
                              value={editSaved}
                              onChange={(e) => setEditSaved(e.target.value)}
                              className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-1.5 font-mono text-xs text-ink outline-none"
                            />
                          </label>
                          <label className="text-[10px] font-medium text-ink-soft">
                            Target (₹)
                            <input
                              type="number"
                              value={editTarget}
                              onChange={(e) => setEditTarget(e.target.value)}
                              className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-1.5 font-mono text-xs text-ink outline-none"
                            />
                          </label>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="submit"
                            disabled={savingGoal}
                            className="flex-1 rounded-full bg-sarvam-forest py-2 text-xs font-semibold text-white disabled:opacity-60"
                          >
                            {savingGoal ? "Saving…" : "Save"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded-full border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    </li>
                  );
                }

                return (
                  <li
                    key={g.id}
                    className="rounded-2xl border border-line bg-paper p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-semibold text-ink">
                            {g.name}
                          </p>
                          {idx === 0 && (
                            <span className="rounded-full bg-[#EDF4E6] px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-sarvam-forest">
                              Auto-fills
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 font-mono text-xs text-ink-soft">
                          {formatInr(g.savedInr)} of {formatInr(g.targetInr)} ({pct}%)
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(g)}
                          aria-label={`Edit ${g.name}`}
                          className="flex size-7 items-center justify-center rounded-full bg-surface text-ink-soft hover:text-ink"
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                        </button>
                        {goals.length > 1 && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteGoal(g.id)}
                            aria-label={`Delete ${g.name}`}
                            className="flex size-7 items-center justify-center rounded-full bg-surface text-ink-soft hover:text-danger"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-surface">
                      <div
                        className="pp-bar-spring h-full rounded-full bg-leaf"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-2.5 text-[10.5px] text-ink-soft">
            Blocked impulse buys automatically add ₹ to your top <strong>Auto-fills</strong> goal.
          </p>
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
                Enter PakkaLoon&apos;s Courtroom and try defending a ₹2,499 impulse buy!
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
