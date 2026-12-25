"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Copy,
  Gavel,
  Keyboard,
  LoaderCircle,
  Lock,
  Mic,
  PhoneOff,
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

  const [persona, setPersona] = useState<ParentPersona>(() => {
    const q = searchParams.get("persona");
    return q && (PARENT_PERSONAS as readonly string[]).includes(q)
      ? (q as ParentPersona)
      : "strict_dad";
  });
  const [language, setLanguage] = useState<PapaPayLanguage>(() => {
    const q = searchParams.get("language");
    return q && PAPAPAY_LANGUAGES.some((l) => l.code === q)
      ? (q as PapaPayLanguage)
      : "hi-IN";
  });

  const [vaultSavedInr, setVaultSavedInr] = useState(0);
  const [rejectedCount, setRejectedCount] = useState(0);
  const [approvedCount, setApprovedCount] = useState(0);

  const [session, setSession] = useState<CourtroomSession | null>(null);
  const [latestPrism, setLatestPrism] = useState<PrismTurnScore | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [showTyping, setShowTyping] = useState(false);
  const [excuseText, setExcuseText] = useState("");
  const [handoffLoading, setHandoffLoading] = useState(() => {
    if (searchParams.get("xrayId")) return true;
    const qItem = searchParams.get("item");
    const qAmount = Number(searchParams.get("amount") ?? "0");
    return Boolean(qItem && Number.isFinite(qAmount) && qAmount > 0);
  });
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copiedRoast, setCopiedRoast] = useState(false);

  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const autoStopRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const autoLaunchedXrayRef = useRef(false);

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

  const launchCourt = useCallback(
    async (payload?: {
      itemName?: string;
      amountInr?: number;
      category?: Category;
      trapContext?: string;
    }) => {
      setError(null);
      setCopiedRoast(false);
      setShowTyping(false);
      setBusy(true);
      setBusyLabel(`${PERSONA_META[persona].shortLabel} is picking up…`);
      try {
        const res = await fetch("/api/courtroom", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            persona,
            language,
            ...(payload ?? {}),
          }),
        });
        const data: unknown = await res.json().catch(() => null);
        if (!res.ok) {
          setError((data as { error?: string } | null)?.error ?? "Could not start court.");
          return;
        }
        const typed = data as { session: CourtroomSession; prism: PrismTurnScore };
        setSession(typed.session);
        setLatestPrism(typed.prism);
      } catch {
        setError("Network error — couldn't connect to Papa's Courtroom.");
      } finally {
        setBusy(false);
        setBusyLabel("");
      }
    },
    [persona, language],
  );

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

  // Auto-launch straight into the courtroom when arriving from Trap X-Ray (?xrayId= or legacy ?item=&amount=)
  useEffect(() => {
    if (autoLaunchedXrayRef.current) return;

    const qXrayId = searchParams.get("xrayId")?.trim() || null;
    const qItem = searchParams.get("item");
    const qAmount = Number(searchParams.get("amount") ?? "0");
    const hasLegacy = Boolean(qItem && Number.isFinite(qAmount) && qAmount > 0);
    if (!qXrayId && !hasLegacy) return;

    autoLaunchedXrayRef.current = true;
    const qPersona = searchParams.get("persona");
    const resolvedPersona: ParentPersona =
      qPersona && (PARENT_PERSONAS as readonly string[]).includes(qPersona)
        ? (qPersona as ParentPersona)
        : "strict_dad";
    const qLang = searchParams.get("language");
    const resolvedLanguage: PapaPayLanguage =
      qLang && PAPAPAY_LANGUAGES.some((l) => l.code === qLang)
        ? (qLang as PapaPayLanguage)
        : "hi-IN";

    const qCat = searchParams.get("category");
    const qTrap = searchParams.get("trap") ?? undefined;
    const validCat =
      qCat && (CATEGORIES as readonly string[]).includes(qCat)
        ? (qCat as Category)
        : "Shopping";

    let cancelled = false;
    async function openFromXray() {
      try {
        const body = qXrayId
          ? {
              xrayId: qXrayId,
              persona: resolvedPersona,
              language: resolvedLanguage,
            }
          : {
              persona: resolvedPersona,
              language: resolvedLanguage,
              itemName: qItem,
              amountInr: qAmount,
              category: validCat,
              trapContext: qTrap,
            };
        const res = await fetch("/api/courtroom", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data: unknown = await res.json().catch(() => null);
        if (!res.ok) {
          if (!cancelled) {
            setError(
              (data as { error?: string } | null)?.error ??
                "Could not load that X-Ray briefing into Courtroom.",
            );
          }
          return;
        }
        const typed = data as {
          session: CourtroomSession;
          prism: PrismTurnScore;
        };
        if (!cancelled) {
          setSession(typed.session);
          setLatestPrism(typed.prism);
        }
      } catch {
        if (!cancelled) {
          setError("Network error while loading your X-Ray briefing.");
        }
      } finally {
        if (!cancelled) setHandoffLoading(false);
      }
    }
    void openFromXray();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  useEffect(() => {
    return () => {
      if (autoStopRef.current !== null) window.clearTimeout(autoStopRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function submitTextExcuse(textOverride?: string) {
    if (!session || session.verdict !== "active") return;
    const txt = (textOverride ?? excuseText).trim();
    if (txt.length < 2) {
      setError("Say or type your answer first.");
      return;
    }
    setError(null);
    setBusy(true);
    setBusyLabel(`Prism scoring… ${PERSONA_META[session.persona].shortLabel} preparing reply…`);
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
      setError("Network error — please try again.");
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }

  async function startVoiceDefense() {
    if (!session || session.verdict !== "active") return;
    // Pause Papa's playback if user interrupts to talk.
    if (audioRef.current) {
      audioRef.current.pause();
      setIsSpeaking(false);
    }
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setShowTyping(true);
      setError("Mic not supported here — type your answer below.");
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setShowTyping(true);
      setError("Mic blocked — allow microphone access or type your answer below.");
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
          setError((data as { error?: string } | null)?.error ?? "Voice turn failed.");
          return;
        }
        const typed = data as { session: CourtroomSession; prism: PrismTurnScore };
        setSession(typed.session);
        setLatestPrism(typed.prism);
        if (typed.session.verdict !== "active") {
          await refreshVault();
        }
      } catch {
        setError("Network error while sending voice.");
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

  function endCourt() {
    if (audioRef.current) audioRef.current.pause();
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    setIsSpeaking(false);
    setRecording(false);
    setSession(null);
    setLatestPrism(null);
    setError(null);
    setShowTyping(false);
  }

  function replayLatestAudio() {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    void el.play().catch(() => undefined);
  }

  async function copyRoast() {
    if (!session) return;
    const label = PERSONA_META[session.persona].label;
    const text =
      session.verdict === "rejected"
        ? `🚫 ${label} REJECTED my ${formatInr(session.amountInr)} "${session.itemName}"!\n\n"${session.roastQuote}"\n\nSaved ${formatInr(session.amountSavedInr)} with PapaPay: https://hisaabguard.vercel.app`
        : `✅ ${label} APPROVED my ${formatInr(session.amountInr)} "${session.itemName}"!\n\n"${session.roastQuote}"\n\nTry PapaPay: https://hisaabguard.vercel.app`;
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopiedRoast(true);
    setTimeout(() => setCopiedRoast(false), 2500);
  }

  function handlePreset(s: DemoScenario) {
    void launchCourt({
      itemName: s.itemName,
      amountInr: s.amountInr,
      category: s.category,
      trapContext: s.trapContext,
    });
  }

  const lastParentTurn = session
    ? [...session.turns].reverse().find((t) => t.role === "parent") ?? null
    : null;
  const userTurns = session?.turns.filter((t) => t.role === "user").length ?? 0;
  const approvalPct = session?.approvalPct ?? 25;
  const meterColor =
    approvalPct >= 68 ? "bg-leaf" : approvalPct >= 38 ? "bg-amber-400" : "bg-signal";
  const hasDetectedItem = session && session.amountInr > 0 && session.itemName !== "Pending confession";

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 pb-16 pt-5 sm:px-6 sm:pt-7">
      {/* Compact Header */}
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-ink text-paper shadow-sm">
            <Gavel className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-semibold leading-tight tracking-tight text-ink sm:text-xl">
              PapaPay
            </h1>
            <p className="text-[11px] text-ink-soft">
              Convince Papa by voice before you pay.
            </p>
          </div>
        </div>

        <Link
          href="/vault"
          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-mono text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100"
        >
          <Lock className="size-3" aria-hidden="true" />
          {formatInr(vaultSavedInr)} saved
        </Link>
      </header>

      <AppNav active="courtroom" />

      {/* ================================================================= */}
      {/*  PRE-CALL STAGE — ZERO FORMS, ONE BIG "START COURT" BUTTON        */}
      {/* ================================================================= */}
      {!session ? (
        <section className="space-y-4">
          <div className="relative overflow-hidden rounded-3xl bg-ink px-5 py-7 text-center text-paper shadow-xl sm:px-8 sm:py-9">
            <div
              aria-hidden="true"
              className="hg-ledger-lines pointer-events-none absolute inset-0 opacity-60"
            />
            <div className="relative flex flex-col items-center">
              {/* Compact Persona + Language Row */}
              <div className="flex flex-wrap items-center justify-center gap-2">
                <div className="inline-flex rounded-full border border-paper/15 bg-paper/5 p-1">
                  {PARENT_PERSONAS.map((p) => {
                    const meta = PERSONA_META[p];
                    const active = persona === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        disabled={busy}
                        onClick={() => setPersona(p)}
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                          active
                            ? "bg-paper text-ink shadow-sm"
                            : "text-paper/70 hover:text-paper"
                        }`}
                      >
                        {meta.emoji} {meta.shortLabel}
                      </button>
                    );
                  })}
                </div>

                <select
                  aria-label="Language"
                  value={language}
                  disabled={busy}
                  onChange={(e) => setLanguage(e.target.value as PapaPayLanguage)}
                  className="rounded-full border border-paper/20 bg-paper/10 px-3 py-1.5 text-xs font-medium text-paper outline-none focus:border-signal"
                >
                  {PAPAPAY_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code} className="bg-ink text-paper">
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Avatar */}
              <div className="relative mt-7 flex size-24 items-center justify-center sm:size-28">
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full border border-signal/35 bg-signal/10"
                />
                <span
                  className="relative flex size-20 items-center justify-center rounded-full border-2 border-paper/20 bg-paper/10 text-4xl shadow-inner sm:size-24 sm:text-5xl"
                  aria-hidden="true"
                >
                  {PERSONA_META[persona].emoji}
                </span>
              </div>

              <h2 className="mt-5 text-2xl font-bold tracking-tight sm:text-3xl">
                Ready to face {PERSONA_META[persona].shortLabel}?
              </h2>
              <p className="mt-1.5 max-w-sm text-xs text-paper/70 sm:text-sm">
                Tap <strong>Start Court</strong>. {PERSONA_META[persona].shortLabel}{" "}
                picks up angry — tell him what you want to buy and defend yourself
                in 3 voice turns.
              </p>

              {/* ONE Giant Primary CTA */}
              <button
                type="button"
                disabled={busy || handoffLoading}
                onClick={() => void launchCourt()}
                className="mt-7 inline-flex items-center justify-center gap-2.5 rounded-full bg-signal px-8 py-4 text-base font-bold text-white shadow-lg shadow-signal/35 transition hover:scale-[1.02] hover:bg-signal-ink active:scale-[0.99] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-signal/40 disabled:opacity-65"
              >
                {handoffLoading ? (
                  <>
                    <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                    Loading X-Ray briefing for {PERSONA_META[persona].shortLabel}…
                  </>
                ) : busy ? (
                  <>
                    <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                    {busyLabel || "Starting Court…"}
                  </>
                ) : (
                  <>
                    <Mic className="size-5" aria-hidden="true" />
                    Start Court
                  </>
                )}
              </button>

              {error && (
                <p
                  role="alert"
                  className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-red-400/40 bg-red-500/20 px-3.5 py-1.5 text-xs text-red-100"
                >
                  <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                  {error}
                </p>
              )}

              <p className="mt-5 font-mono text-[11px] text-paper/55">
                {rejectedCount} blocked · {approvedCount} approved · 5 Sarvam AI APIs live
              </p>
            </div>
          </div>

          {/* Quiet 1-row quick demo chips (no form clutter!) */}
          <div className="flex flex-wrap items-center justify-center gap-2 px-1">
            <span className="text-[11px] font-medium text-ink-soft">
              Or jump into a case:
            </span>
            {DEMO_SCENARIOS.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={busy}
                onClick={() => handlePreset(s)}
                className="rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink transition hover:border-signal/60 hover:text-signal-ink disabled:opacity-50"
              >
                {s.badge} · {formatInr(s.amountInr)}
              </button>
            ))}
            <Link
              href="/xray"
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-ink/25 px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-signal hover:text-signal-ink"
            >
              <ScanSearch className="size-3" aria-hidden="true" />
              X-Ray a Screenshot
            </Link>
          </div>
        </section>
      ) : (
        /* ================================================================= */
        /*  ACTIVE LIVE VOICE COURTROOM                                      */
        /* ================================================================= */
        <section className="space-y-4">
          <div className="relative overflow-hidden rounded-3xl bg-ink p-5 text-paper shadow-xl sm:p-6">
            <div
              aria-hidden="true"
              className="hg-ledger-lines pointer-events-none absolute inset-0 opacity-45"
            />
            <div className="relative flex flex-col">
              {/* Top call bar */}
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-paper/15 bg-paper/10 px-2.5 py-1 text-[11px] font-medium">
                  <span
                    className={`size-1.5 rounded-full ${
                      session.verdict === "active"
                        ? "animate-pulse bg-emerald-400"
                        : session.verdict === "approved"
                          ? "bg-emerald-400"
                          : "bg-red-400"
                    }`}
                  />
                  {hasDetectedItem
                    ? `${session.itemName} · ${formatInr(session.amountInr)}`
                    : `Tell ${PERSONA_META[session.persona].shortLabel} what you want to buy`}
                </span>

                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-paper/65">
                    Turn {Math.min(3, userTurns)}/3
                  </span>
                  <button
                    type="button"
                    onClick={endCourt}
                    title="End court"
                    aria-label="End court"
                    className="flex size-8 items-center justify-center rounded-full bg-paper/10 text-paper/80 transition hover:bg-red-500/80 hover:text-white"
                  >
                    <PhoneOff className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Collapsible X-Ray Case Brief inside Call Screen */}
              {session.trapContext && (
                <details className="group mt-3 rounded-2xl border border-amber-300/30 bg-amber-400/10 text-left">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2 text-[11px] font-semibold text-amber-200 [&::-webkit-details-marker]:hidden">
                    <span className="inline-flex items-center gap-1.5">
                      <ScanSearch className="size-3.5 shrink-0" aria-hidden="true" />
                      X-Ray Case Brief
                      <span className="font-normal text-amber-100/70">
                        · {PERSONA_META[session.persona].shortLabel} has the caught fees
                      </span>
                    </span>
                    <ChevronDown
                      className="size-3.5 shrink-0 transition-transform group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <div className="border-t border-amber-300/20 px-3.5 py-2.5">
                    <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-amber-50/90">
                      {session.trapContext}
                    </pre>
                  </div>
                </details>
              )}

              {/* Animated Talking Avatar + Meter */}
              <div className="mt-5 flex flex-col items-center text-center">
                <div className="relative flex size-24 items-center justify-center">
                  {isSpeaking && (
                    <>
                      <span
                        aria-hidden="true"
                        className="hg-rec-ring absolute inset-0 rounded-full border-2 border-signal"
                      />
                      <span
                        aria-hidden="true"
                        className="hg-rec-ring hg-rec-ring-delay absolute inset-0 rounded-full border-2 border-signal"
                      />
                    </>
                  )}
                  <span
                    className={`relative flex size-20 items-center justify-center rounded-full border-2 text-4xl transition ${
                      isSpeaking
                        ? "border-signal bg-signal/20 scale-105"
                        : "border-paper/20 bg-paper/10"
                    }`}
                  >
                    {PERSONA_META[session.persona].emoji}
                  </span>
                </div>

                {/* Live Approval Meter */}
                <div className="mt-4 w-full max-w-sm">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold">
                      {PERSONA_META[session.persona].label} Approval:{" "}
                      <span className="font-mono text-sm">{approvalPct}%</span>
                      {latestPrism && latestPrism.approvalDelta !== 0 && (
                        <span
                          className={`ml-1.5 font-mono font-semibold ${
                            latestPrism.approvalDelta > 0
                              ? "text-emerald-300"
                              : "text-red-300"
                          }`}
                        >
                          ({latestPrism.approvalDelta > 0 ? "+" : ""}
                          {latestPrism.approvalDelta}%)
                        </span>
                      )}
                    </span>
                    {latestPrism && latestPrism.latencyMs > 0 && (
                      <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-paper/65">
                        <Zap className="size-3 text-amber-300" aria-hidden="true" />
                        {latestPrism.latencyMs}ms
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-paper/15">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${meterColor}`}
                      style={{ width: `${approvalPct}%` }}
                    />
                  </div>
                </div>

                {/* Big Clear Live Caption (Papa's Exact Words) */}
                {lastParentTurn && (
                  <div className="mt-5 w-full rounded-2xl border border-paper/15 bg-paper/10 px-4 py-3.5 text-left backdrop-blur-sm">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider text-paper/60">
                      <span>
                        {isSpeaking ? "Speaking now…" : `${PERSONA_META[session.persona].shortLabel} says`}
                      </span>
                      {lastParentTurn.audioBase64 && (
                        <button
                          type="button"
                          onClick={replayLatestAudio}
                          className="inline-flex items-center gap-1 rounded-full border border-paper/20 bg-paper/10 px-2 py-0.5 text-[10px] font-semibold text-paper hover:bg-paper/20"
                        >
                          <Volume2 className="size-3" aria-hidden="true" />
                          Replay
                        </button>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-paper sm:text-[15px]">
                      {lastParentTurn.text}
                    </p>
                    {lastParentTurn.audioBase64 && (
                      <audio
                        ref={audioRef}
                        key={`${session.id}-${lastParentTurn.turnNumber}-${lastParentTurn.createdAt}`}
                        autoPlay
                        playsInline
                        onPlay={() => setIsSpeaking(true)}
                        onEnded={() => setIsSpeaking(false)}
                        onPause={() => setIsSpeaking(false)}
                        src={`data:audio/mpeg;base64,${lastParentTurn.audioBase64}`}
                        className="sr-only"
                      />
                    )}
                  </div>
                )}

                {/* Active Voice Control */}
                {session.verdict === "active" ? (
                  <div className="mt-6 flex flex-col items-center gap-3">
                    {recording ? (
                      <div className="relative flex size-20 items-center justify-center">
                        <span
                          aria-hidden="true"
                          className="hg-rec-ring absolute inset-0 rounded-full border-2 border-signal"
                        />
                        <button
                          type="button"
                          onClick={stopVoiceDefense}
                          aria-label="Stop speaking and send"
                          className="relative flex size-16 items-center justify-center rounded-full bg-signal text-white shadow-lg shadow-signal/40"
                        >
                          <Square className="size-6 fill-current" aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void startVoiceDefense()}
                        aria-label="Tap to speak your answer"
                        className="flex size-16 items-center justify-center rounded-full bg-signal text-white shadow-lg shadow-signal/40 transition hover:scale-105 hover:bg-signal-ink active:scale-95 disabled:opacity-55 sm:size-20"
                      >
                        {busy ? (
                          <LoaderCircle className="size-7 animate-spin" aria-hidden="true" />
                        ) : (
                          <Mic className="size-7" aria-hidden="true" />
                        )}
                      </button>
                    )}

                    <p className="text-xs font-medium text-paper/80" role="status">
                      {recording
                        ? "Listening… tap stop when done"
                        : busy
                          ? busyLabel
                          : userTurns === 0
                            ? session.trapContext
                              ? `Tap mic & ask ${PERSONA_META[session.persona].shortLabel} about the fees or defend buying`
                              : `Tap mic & tell ${PERSONA_META[session.persona].shortLabel} what you're buying + the ₹ price`
                            : "Tap mic & defend your purchase"}
                    </p>

                    <button
                      type="button"
                      onClick={() => setShowTyping((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] text-paper/55 underline-offset-2 hover:text-paper hover:underline"
                    >
                      <Keyboard className="size-3" aria-hidden="true" />
                      {showTyping ? "Hide keyboard" : "Type instead"}
                    </button>

                    {showTyping && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void submitTextExcuse();
                        }}
                        className="mt-1 flex w-full max-w-md gap-2"
                      >
                        <input
                          type="text"
                          disabled={busy || recording}
                          value={excuseText}
                          onChange={(e) => setExcuseText(e.target.value)}
                          placeholder={
                            userTurns === 0
                              ? "e.g. Papa ₹2,499 ke headphones flash sale pe hain"
                              : "Type your excuse…"
                          }
                          className="min-w-0 flex-1 rounded-xl border border-paper/20 bg-paper/10 px-3 py-2 text-sm text-paper placeholder:text-paper/45 outline-none focus:border-signal"
                        />
                        <button
                          type="submit"
                          disabled={busy || recording}
                          aria-label="Send answer"
                          className="inline-flex items-center gap-1 rounded-xl bg-paper px-3.5 py-2 text-xs font-semibold text-ink disabled:opacity-55"
                        >
                          <Send className="size-3.5" aria-hidden="true" />
                          Send
                        </button>
                      </form>
                    )}

                    {error && (
                      <p
                        role="alert"
                        className="mt-1 inline-flex items-center gap-1.5 rounded-xl border border-red-400/40 bg-red-500/20 px-3 py-1.5 text-xs text-red-100"
                      >
                        <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                        {error}
                      </p>
                    )}
                  </div>
                ) : (
                  /* FINAL VERDICT */
                  <div className="mt-5 w-full rounded-2xl border border-paper/15 bg-paper/10 p-4 text-center">
                    <div className="inline-flex items-center gap-2 text-base font-bold">
                      {session.verdict === "approved" ? (
                        <>
                          <ShieldCheck className="size-5 text-emerald-400" aria-hidden="true" />
                          <span className="text-emerald-300">
                            APPROVED — SPEND PASS
                          </span>
                        </>
                      ) : (
                        <>
                          <Lock className="size-5 text-red-300" aria-hidden="true" />
                          <span className="text-red-200">
                            REJECTED
                            {session.amountSavedInr > 0
                              ? ` — ${formatInr(session.amountSavedInr)} SAVED`
                              : ""}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => void copyRoast()}
                        className="inline-flex items-center gap-1.5 rounded-full bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-paper/90"
                      >
                        {copiedRoast ? (
                          <>
                            <Check className="size-3.5 text-leaf" aria-hidden="true" />
                            Copied!
                          </>
                        ) : (
                          <>
                            <Copy className="size-3.5" aria-hidden="true" />
                            Copy Roast Card
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={endCourt}
                        className="inline-flex items-center gap-1.5 rounded-full bg-signal px-4 py-2 text-xs font-semibold text-white hover:bg-signal-ink"
                      >
                        <RotateCcw className="size-3.5" aria-hidden="true" />
                        Start New Court
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Clean Transcript Log (Previous Turns) */}
          {session.turns.length > 1 && (
            <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
              <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
                Court transcript
              </p>
              <ul className="space-y-2 text-xs">
                {session.turns.map((turn, idx) => (
                  <li
                    key={`tr-${idx}`}
                    className={
                      turn.role === "user"
                        ? "rounded-xl bg-paper px-3 py-2 text-ink"
                        : "rounded-xl border border-line bg-surface px-3 py-2 text-ink-soft"
                    }
                  >
                    <span className="font-semibold text-ink">
                      {turn.role === "user"
                        ? `You (${turn.source === "voice" ? "voice" : "text"}): `
                        : `${PERSONA_META[session.persona].shortLabel}: `}
                    </span>
                    {turn.text}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </section>
      )}
    </main>
  );
}
