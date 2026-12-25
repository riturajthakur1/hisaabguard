"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Check,
  Copy,
  Gavel,
  LoaderCircle,
  Lock,
  Mic,
  RotateCcw,
  ScanSearch,
  Send,
  ShieldCheck,
  Square,
  Volume2,
  Zap,
} from "lucide-react";
import AppNav from "./AppNav";
import { CATEGORIES } from "@/lib/constants";
import { DEMO_SCENARIOS, type DemoScenario } from "@/lib/emi-math";
import { formatInr } from "@/lib/format";
import {
  PAPAPAY_LANGUAGES,
  PARENT_PERSONAS,
  PERSONA_META,
  type CourtroomSession,
  type PapaPayLanguage,
  type ParentPersona,
  type PrismTurnScore,
} from "@/lib/papapay-types";
import type { Category } from "@/lib/types";

const PREFERRED_MIMES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
] as const;

export default function PapaPayHome() {
  const searchParams = useSearchParams();

  const [persona, setPersona] = useState<ParentPersona>("strict_dad");
  const [language, setLanguage] = useState<PapaPayLanguage>("hi-IN");
  const [itemName, setItemName] = useState(() => searchParams.get("item") ?? "");
  const [amount, setAmount] = useState(() => searchParams.get("amount") ?? "");
  const [category, setCategory] = useState<Category>(() => {
    const qCat = searchParams.get("category");
    return qCat && (CATEGORIES as readonly string[]).includes(qCat)
      ? (qCat as Category)
      : "Shopping";
  });
  const [trapContext, setTrapContext] = useState(() => searchParams.get("trap") ?? "");
  const [excuseChips, setExcuseChips] = useState<string[]>(
    DEMO_SCENARIOS[0].sampleExcuses,
  );

  const [vaultSavedInr, setVaultSavedInr] = useState(0);
  const [rejectedCount, setRejectedCount] = useState(0);
  const [approvedCount, setApprovedCount] = useState(0);

  const [session, setSession] = useState<CourtroomSession | null>(null);
  const [latestPrism, setLatestPrism] = useState<PrismTurnScore | null>(null);
  const [excuseText, setExcuseText] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copiedRoast, setCopiedRoast] = useState(false);

  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const autoStopRef = useRef<number | null>(null);

  const refreshVault = useCallback(async () => {
    try {
      const res = await fetch("/api/courtroom", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        totalSavedInr: number;
        approvedCount: number;
        rejectedCount: number;
      };
      setVaultSavedInr(data.totalSavedInr);
      setApprovedCount(data.approvedCount);
      setRejectedCount(data.rejectedCount);
    } catch {
      // Ignore background refresh error.
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/courtroom", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          totalSavedInr: number;
          approvedCount: number;
          rejectedCount: number;
        };
        if (!cancelled) {
          setVaultSavedInr(data.totalSavedInr);
          setApprovedCount(data.approvedCount);
          setRejectedCount(data.rejectedCount);
        }
      } catch {
        // Ignore.
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (autoStopRef.current !== null) window.clearTimeout(autoStopRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function applyPreset(s: DemoScenario) {
    setItemName(s.itemName);
    setAmount(String(s.amountInr));
    setCategory(s.category);
    setTrapContext(s.trapContext);
    setExcuseChips(s.sampleExcuses);
    setError(null);
  }

  async function startCourtroom(override?: DemoScenario) {
    const targetItem = (override?.itemName ?? itemName).trim();
    const targetAmount = override?.amountInr ?? Number(amount);
    const targetCategory = override?.category ?? category;
    const targetTrap = (override?.trapContext ?? trapContext).trim();

    if (!targetItem) {
      setError("Pick a scenario or enter what you want to buy.");
      return;
    }
    if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
      setError("Enter a valid ₹ price.");
      return;
    }
    if (override) {
      applyPreset(override);
    }

    setError(null);
    setBusy(true);
    setBusyLabel(`${PERSONA_META[persona].shortLabel} is reviewing your cart…`);
    try {
      const res = await fetch("/api/courtroom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemName: targetItem,
          amountInr: targetAmount,
          category: targetCategory,
          persona,
          language,
          trapContext: targetTrap || undefined,
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setError((data as { error?: string } | null)?.error ?? "Could not start courtroom.");
        return;
      }
      const typed = data as { session: CourtroomSession; prism: PrismTurnScore };
      setSession(typed.session);
      setLatestPrism(typed.prism);
      setCopiedRoast(false);
    } catch {
      setError("Network error — couldn't reach Papa's Courtroom.");
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }

  async function submitTextExcuse(textOverride?: string) {
    if (!session || session.verdict !== "active") return;
    const txt = (textOverride ?? excuseText).trim();
    if (txt.length < 2) {
      setError("Speak or type your defense first!");
      return;
    }
    setError(null);
    setBusy(true);
    setBusyLabel("Sarvam Prism scoring your excuse + Bulbul speaking…");
    try {
      const res = await fetch("/api/courtroom/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: session.id, excuseText: txt }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setError((data as { error?: string } | null)?.error ?? "Turn failed.");
        return;
      }
      const typed = data as { session: CourtroomSession; prism: PrismTurnScore };
      setSession(typed.session);
      setLatestPrism(typed.prism);
      setExcuseText("");
      if (typed.session.verdict !== "active") {
        await refreshVault();
      }
    } catch {
      setError("Network error — try again.");
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }

  async function startVoiceDefense() {
    if (!session || session.verdict !== "active") return;
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Mic not supported here — type your excuse below.");
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("Mic permission blocked — allow mic access or type your excuse below.");
      return;
    }

    const mimeType = PREFERRED_MIMES.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream);

    streamRef.current = stream;
    recorderRef.current = recorder;
    chunksRef.current = [];

    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunksRef.current.push(ev.data);
    };

    recorder.onstop = async () => {
      if (autoStopRef.current !== null) {
        window.clearTimeout(autoStopRef.current);
        autoStopRef.current = null;
      }
      stream.getTracks().forEach((t) => t.stop());
      setRecording(false);
      const blobMime = (recorder.mimeType || mimeType || "audio/webm").split(";")[0];
      const ext = blobMime.includes("mp4") ? "m4a" : "webm";
      const blob = new Blob(chunksRef.current, { type: blobMime });
      chunksRef.current = [];
      if (blob.size === 0) return;

      setBusy(true);
      setBusyLabel("Saaras transcribing → Prism scoring → Bulbul replying…");
      try {
        const form = new FormData();
        form.append("sessionId", session.id);
        form.append("audio", new File([blob], `defense.${ext}`, { type: blobMime }));

        const res = await fetch("/api/courtroom/turn", { method: "POST", body: form });
        const data: unknown = await res.json().catch(() => null);
        if (!res.ok) {
          setError((data as { error?: string } | null)?.error ?? "Voice defense failed.");
          return;
        }
        const typed = data as { session: CourtroomSession; prism: PrismTurnScore };
        setSession(typed.session);
        setLatestPrism(typed.prism);
        if (typed.session.verdict !== "active") {
          await refreshVault();
        }
      } catch {
        setError("Network error while sending voice excuse.");
      } finally {
        setBusy(false);
        setBusyLabel("");
      }
    };

    recorder.start(250);
    setRecording(true);
    autoStopRef.current = window.setTimeout(() => {
      if (recorder.state !== "inactive") recorder.stop();
    }, 15000);
  }

  function stopVoiceDefense() {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  }

  async function copyRoast() {
    if (!session) return;
    const label = PERSONA_META[session.persona].label;
    const text =
      session.verdict === "rejected"
        ? `🚫 ${label} REJECTED my ${formatInr(session.amountInr)} "${session.itemName}" purchase!\n\n"${session.roastQuote}"\n\n💰 Saved ${formatInr(session.amountInr)} with PapaPay (powered by 5 Sarvam AI APIs): https://hisaabguard.vercel.app`
        : `✅ ${label} APPROVED my ${formatInr(session.amountInr)} "${session.itemName}" purchase!\n\n"${session.roastQuote}"\n\nTry convincing your strict Indian dad: https://hisaabguard.vercel.app`;
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopiedRoast(true);
    setTimeout(() => setCopiedRoast(false), 2500);
  }

  const userTurns = session?.turns.filter((t) => t.role === "user").length ?? 0;
  const approvalPct = session?.approvalPct ?? 0;
  const meterColor =
    approvalPct >= 68 ? "bg-leaf" : approvalPct >= 38 ? "bg-amber-500" : "bg-signal";

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 pb-16 pt-6 sm:px-6 sm:pt-8">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-ink text-paper shadow-sm">
              <Gavel className="size-4" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
                PapaPay
              </h1>
              <p className="text-xs text-ink-soft">
                Convince your strict Indian dad <strong>by voice</strong> before
                you pay.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/vault"
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-mono text-xs font-semibold text-emerald-900"
          >
            <Lock className="size-3" aria-hidden="true" />
            Vault: {formatInr(vaultSavedInr)}
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-soft">
            <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            5 Sarvam APIs live
          </span>
        </div>
      </header>

      <AppNav active="courtroom" />

      {/* STAGE 1: Pitch Setup */}
      {!session ? (
        <>
          {/* Hero Value Prop Strip */}
          <section className="relative overflow-hidden rounded-2xl bg-ink p-5 text-paper shadow-sm">
            <div
              aria-hidden="true"
              className="hg-ledger-lines pointer-events-none absolute inset-0"
            />
            <div className="relative">
              <p className="font-mono text-[11px] uppercase tracking-wider text-paper/65">
                Track 03 · Save More Money · 81% Commitment Savings Lift
              </p>
              <h2 className="mt-1.5 text-lg font-semibold leading-snug sm:text-xl">
                Charts don&apos;t stop impulse buys.{" "}
                <span className="text-amber-300">
                  Explaining it to Papa does.
                </span>
              </h2>
              <p className="mt-1.5 max-w-lg text-xs text-paper/75 sm:text-sm">
                Pick a purchase or scan a checkout trap in{" "}
                <Link
                  href="/xray"
                  className="font-semibold text-white underline underline-offset-2"
                >
                  Trap X-Ray
                </Link>
                , then survive <strong>3 live voice turns</strong> with{" "}
                <span className="font-medium text-white">
                  Saaras + Sarvam Prism + Bulbul v4 Flash
                </span>{" "}
                to unlock a Spend Pass.
              </p>
              <div className="mt-3 flex flex-wrap gap-3 font-mono text-[11px] text-paper/70">
                <span>🚫 {rejectedCount} roasts banked</span>
                <span>✅ {approvedCount} passes approved</span>
              </div>
            </div>
          </section>

          {/* Persona + Language Selector */}
          <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">
                1. Choose who guards your wallet
              </h2>
              <select
                aria-label="Courtroom language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as PapaPayLanguage)}
                className="rounded-lg border border-line bg-paper px-2.5 py-1.5 text-xs font-semibold text-ink outline-none focus:border-signal"
              >
                {PAPAPAY_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {PARENT_PERSONAS.map((p) => {
                const meta = PERSONA_META[p];
                const selected = persona === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPersona(p)}
                    className={`rounded-xl border p-3 text-left transition ${
                      selected
                        ? "border-signal bg-signal/5 ring-2 ring-signal/20"
                        : "border-line bg-paper/50 hover:border-ink/25"
                    }`}
                  >
                    <p className="text-sm font-semibold text-ink">
                      {meta.emoji} {meta.label}
                    </p>
                    <p className="mt-1 text-[11px] leading-snug text-ink-soft">
                      {meta.tagline}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 1-Click Indian Demo Scenarios */}
          <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">
                2. Instant Indian checkout cases (1-tap test)
              </h2>
              <Link
                href="/xray"
                className="inline-flex items-center gap-1 text-xs font-semibold text-signal-ink hover:underline"
              >
                <ScanSearch className="size-3.5" aria-hidden="true" />
                Or X-ray a screenshot
              </Link>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {DEMO_SCENARIOS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void startCourtroom(s)}
                  className="group rounded-xl border border-line bg-paper/60 p-3 text-left transition hover:border-signal/60 hover:bg-surface disabled:opacity-60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full border border-line bg-surface px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-ink-soft group-hover:border-signal/30 group-hover:text-signal-ink">
                      {s.badge}
                    </span>
                    <span className="font-mono text-xs font-semibold text-ink">
                      {formatInr(s.amountInr)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-ink">
                    {s.title}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-soft">
                    {s.trapContext}
                  </p>
                </button>
              ))}
            </div>
          </section>

          {/* Custom Purchase Form */}
          <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5">
            <h2 className="text-sm font-semibold text-ink">
              Or pitch your own purchase
            </h2>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="text-xs font-medium text-ink-soft sm:col-span-2">
                What do you want to buy?
                <input
                  type="text"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="PS5 game / sneakers / Zomato order"
                  className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-signal"
                />
              </label>
              <label className="text-xs font-medium text-ink-soft">
                Amount (₹)
                <input
                  type="number"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="2499"
                  className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 font-mono text-sm text-ink outline-none focus:border-signal"
                />
              </label>
              <label className="text-xs font-medium text-ink-soft">
                Category
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as Category)}
                  className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-signal"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-medium text-ink-soft sm:col-span-2">
                Hidden fees / sale context <span className="font-normal">(optional)</span>
                <input
                  type="text"
                  value={trapContext}
                  onChange={(e) => setTrapContext(e.target.value)}
                  placeholder="50% off countdown, ₹73 surge fee, 6-mo No-Cost EMI"
                  className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-signal"
                />
              </label>
            </div>

            {error && (
              <p
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
              >
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {error}
              </p>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void startCourtroom()}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-signal px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-signal-ink disabled:opacity-60 sm:w-auto"
            >
              {busy ? (
                <>
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  {busyLabel || "Opening courtroom…"}
                </>
              ) : (
                <>
                  <Gavel className="size-4" aria-hidden="true" />
                  Enter {PERSONA_META[persona].shortLabel}&apos;s Courtroom
                </>
              )}
            </button>
          </section>
        </>
      ) : (
        /* STAGE 2: LIVE 3-TURN VOICE COURTROOM */
        <section className="space-y-4">
          {/* Approval Meter Header */}
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wide text-ink-soft">
                  {PERSONA_META[session.persona].emoji}{" "}
                  {PERSONA_META[session.persona].label} · Turn{" "}
                  {Math.min(3, userTurns)}/3
                </p>
                <h2 className="mt-0.5 text-base font-semibold text-ink sm:text-lg">
                  {session.itemName}{" "}
                  <span className="font-mono text-ink-soft">
                    ({formatInr(session.amountInr)})
                  </span>
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSession(null);
                  setLatestPrism(null);
                  setError(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-paper px-2.5 py-1.5 text-xs font-medium text-ink hover:border-ink/25"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                New case
              </button>
            </div>

            <div className="mt-3 flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-3xl font-semibold tabular-nums text-ink">
                  {approvalPct}%
                </span>
                <span className="text-xs text-ink-soft">Approval Meter</span>
                {latestPrism && latestPrism.approvalDelta !== 0 && (
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
                      latestPrism.approvalDelta > 0
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-red-50 text-red-800"
                    }`}
                  >
                    {latestPrism.approvalDelta > 0 ? "+" : ""}
                    {latestPrism.approvalDelta}%
                  </span>
                )}
              </div>
              {latestPrism && (
                <span className="inline-flex items-center gap-1 rounded-full border border-line bg-paper px-2 py-0.5 font-mono text-[10px] font-medium text-ink-soft">
                  <Zap className="size-3 text-amber-600" aria-hidden="true" />
                  Prism {latestPrism.latencyMs}ms · Impulse{" "}
                  {Math.round(latestPrism.pImpulse * 100)}%
                </span>
              )}
            </div>

            <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-paper">
              <div
                className={`h-full rounded-full transition-all duration-500 ${meterColor}`}
                style={{ width: `${approvalPct}%` }}
              />
            </div>

            {session.trapContext && (
              <p className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-[11px] text-amber-950">
                <strong>Case file:</strong> {session.trapContext}
              </p>
            )}
          </div>

          {/* Conversation Feed */}
          <div className="space-y-3">
            {session.turns.map((turn, idx) =>
              turn.role === "parent" ? (
                <div
                  key={`p-${idx}`}
                  className="rounded-2xl border border-line bg-surface p-4 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-ink">
                      {PERSONA_META[session.persona].emoji}{" "}
                      {PERSONA_META[session.persona].label}
                    </span>
                    {turn.speaker && (
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-ink-soft">
                        <Volume2 className="size-3" aria-hidden="true" />
                        {turn.speaker}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-ink">
                    {turn.text}
                  </p>
                  {turn.audioBase64 && (
                    <audio
                      key={`${session.id}-${idx}`}
                      controls
                      autoPlay={idx === session.turns.length - 1}
                      className="mt-3 w-full"
                      src={`data:audio/mpeg;base64,${turn.audioBase64}`}
                    />
                  )}
                </div>
              ) : (
                <div
                  key={`u-${idx}`}
                  className="ml-8 rounded-2xl bg-ink px-4 py-3 text-sm text-paper shadow-sm"
                >
                  <p className="text-[10px] font-mono uppercase tracking-wide text-paper/60">
                    Your defense · {turn.source === "voice" ? "Saaras voice" : "text"}
                  </p>
                  <p className="mt-1">{turn.text}</p>
                </div>
              ),
            )}
          </div>

          {/* Verdict Banner */}
          {session.verdict !== "active" && (
            <div
              className={`rounded-2xl border p-5 shadow-sm ${
                session.verdict === "approved"
                  ? "border-emerald-300 bg-emerald-50"
                  : "border-red-300 bg-red-50"
              }`}
            >
              <div className="flex items-center gap-2">
                {session.verdict === "approved" ? (
                  <ShieldCheck className="size-6 text-leaf" aria-hidden="true" />
                ) : (
                  <Lock className="size-6 text-signal" aria-hidden="true" />
                )}
                <h3 className="text-lg font-bold text-ink">
                  {session.verdict === "approved"
                    ? `${PERSONA_META[session.persona].shortLabel.toUpperCase()} APPROVED — SPEND PASS`
                    : `${PERSONA_META[session.persona].shortLabel.toUpperCase()} REJECTED — ${formatInr(session.amountSavedInr)} BANKED IN VAULT!`}
                </h3>
              </div>
              <p className="mt-1.5 text-xs text-ink-soft">
                {session.verdict === "approved"
                  ? "Solid justification. Fairly priced and genuinely needed."
                  : "Locked in your 24-hour Cooling-Off Vault and added to your active Savings Goal."}
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void copyRoast()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-paper hover:bg-ink/90"
                >
                  {copiedRoast ? (
                    <>
                      <Check className="size-3.5" aria-hidden="true" />
                      Copied roast card!
                    </>
                  ) : (
                    <>
                      <Copy className="size-3.5" aria-hidden="true" />
                      Copy Shareable Roast Card
                    </>
                  )}
                </button>
                <Link
                  href="/vault"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink hover:border-ink/25"
                >
                  <Lock className="size-3.5" aria-hidden="true" />
                  Open Papa&apos;s Vault
                </Link>
              </div>
            </div>
          )}

          {/* Active Turn Defense Controls */}
          {session.verdict === "active" && (
            <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5">
              <div className="flex flex-wrap items-center gap-3">
                {recording ? (
                  <button
                    type="button"
                    onClick={stopVoiceDefense}
                    className="inline-flex items-center gap-2 rounded-full bg-signal px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-signal/30"
                  >
                    <Square className="size-4 fill-current" aria-hidden="true" />
                    Stop &amp; defend
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void startVoiceDefense()}
                    className="inline-flex items-center gap-2 rounded-full bg-signal px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-signal-ink disabled:opacity-60"
                  >
                    <Mic className="size-4" aria-hidden="true" />
                    Defend by Voice (Saaras)
                  </button>
                )}
                {busy && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-ink-soft">
                    <LoaderCircle className="size-3.5 animate-spin text-signal" aria-hidden="true" />
                    {busyLabel}
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {excuseChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={busy || recording}
                    onClick={() => void submitTextExcuse(chip)}
                    className="rounded-full border border-line bg-paper px-2.5 py-1 text-[11px] text-ink transition hover:border-signal/50 disabled:opacity-50"
                  >
                    “{chip}”
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitTextExcuse();
                }}
                className="mt-3 flex gap-2"
              >
                <input
                  type="text"
                  disabled={busy || recording}
                  value={excuseText}
                  onChange={(e) => setExcuseText(e.target.value)}
                  placeholder="Or type your excuse in Hinglish / English…"
                  className="min-w-0 flex-1 rounded-xl border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-signal"
                />
                <button
                  type="submit"
                  disabled={busy || recording}
                  aria-label="Send excuse"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-paper disabled:opacity-60"
                >
                  <Send className="size-3.5" aria-hidden="true" />
                  Argue
                </button>
              </form>

              {error && (
                <p
                  role="alert"
                  className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                >
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  {error}
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
