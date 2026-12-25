"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  AudioLines,
  Calculator,
  Camera,
  Check,
  ChevronDown,
  Copy,
  Equal,
  Headphones,
  LoaderCircle,
  Lock,
  Mic,
  Plus,
  RotateCcw,
  ScanSearch,
  ShieldCheck,
  Smartphone,
  Square,
  SquarePen,
  UtensilsCrossed,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import IosMenuDrawer from "./IosMenuDrawer";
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

const GLOW_CLASS: Record<ParentPersona, string> = {
  strict_dad: "pp-glow-dad",
  caring_mom: "pp-glow-mom",
  baniya_uncle: "pp-glow-uncle",
};

const SCENARIO_ICON = [Headphones, Smartphone, UtensilsCrossed] as const;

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

  // iOS sheets & drawer
  const [menuOpen, setMenuOpen] = useState(false);
  const [plusSheetOpen, setPlusSheetOpen] = useState(false);
  const [personaSheetOpen, setPersonaSheetOpen] = useState(false);
  const [showScrollBtn, setShowScrollBtn] = useState(false);

  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const autoStopRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const autoLaunchedXrayRef = useRef(false);

  const activePersona = session?.persona ?? persona;
  const activePersonaMeta = PERSONA_META[activePersona];
  const activeLangLabel =
    PAPAPAY_LANGUAGES.find((l) => l.code === (session?.language ?? language))?.label.split(" ")[0] ??
    "Hindi";

  const scrollToBottom = useCallback(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, []);

  useEffect(() => {
    if (session) {
      scrollToBottom();
    }
  }, [session?.turns.length, session, scrollToBottom]);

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
    }): Promise<CourtroomSession | null> => {
      setError(null);
      setCopiedRoast(false);
      setPlusSheetOpen(false);
      setPersonaSheetOpen(false);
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
          return null;
        }
        const typed = data as { session: CourtroomSession; prism: PrismTurnScore };
        setSession(typed.session);
        setLatestPrism(typed.prism);
        return typed.session;
      } catch {
        setError("Network error — couldn't connect to PapaPay.");
        return null;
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
    const txt = (textOverride ?? excuseText).trim();
    if (txt.length < 2) {
      if (!session) {
        void launchCourt();
        return;
      }
      setError("Say or type your answer first.");
      return;
    }

    let targetSession = session;
    if (!targetSession) {
      targetSession = await launchCourt();
      if (!targetSession) return;
    }
    if (targetSession.verdict !== "active") return;

    setError(null);
    setBusy(true);
    setBusyLabel(`Prism scoring… ${PERSONA_META[targetSession.persona].shortLabel} replying…`);
    try {
      const res = await fetch("/api/courtroom/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: targetSession.id, excuseText: txt }),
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
    let targetSession = session;
    if (!targetSession) {
      targetSession = await launchCourt();
      if (!targetSession) return;
    }
    if (targetSession.verdict !== "active") return;

    if (audioRef.current) {
      audioRef.current.pause();
      setIsSpeaking(false);
    }
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Mic not supported here — type your answer in the pill below.");
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("Mic blocked — allow microphone access or type below.");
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

    const capturedSessionId = targetSession.id;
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
      setBusyLabel("Saaras → Prism → Bulbul replying…");
      try {
        const form = new FormData();
        form.append("sessionId", capturedSessionId);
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
    setExcuseText("");
    setPlusSheetOpen(false);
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

  function handleScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBtn(distFromBottom > 120);
  }

  const lastParentTurn = session
    ? [...session.turns].reverse().find((t) => t.role === "parent") ?? null
    : null;
  const userTurns = session?.turns.filter((t) => t.role === "user").length ?? 0;
  const approvalPct = session?.approvalPct ?? 25;
  const meterColor =
    approvalPct >= 68 ? "bg-leaf" : approvalPct >= 38 ? "bg-amber-400" : "bg-danger";
  const hasDetectedItem =
    session && session.amountInr > 0 && session.itemName !== "Pending confession";

  return (
    <div className="relative mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-paper sm:my-0 sm:max-w-lg sm:shadow-[0_0_60px_-15px_rgba(17,19,24,0.12)]">
      {/* Gemini-inspired soft bottom atmospheric glow */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-x-0 bottom-0 h-[56vh] transition-all duration-700 ${GLOW_CLASS[activePersona]}`}
      />

      {/* ================================================================= */}
      {/*  iOS FLOATING TOP BAR                                             */}
      {/* ================================================================= */}
      <header className="relative z-20 flex shrink-0 items-center justify-between px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open menu"
          className="pp-ios-circle flex size-10 items-center justify-center rounded-full text-ink transition active:scale-95"
        >
          <Equal className="size-[18px]" aria-hidden="true" />
        </button>

        {/* Center Selector Pill (like "Gemini Flash-Lite ⌄") */}
        <button
          type="button"
          onClick={() => setPersonaSheetOpen(true)}
          className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[15px] font-medium tracking-tight text-ink transition hover:bg-surface active:scale-[0.98]"
        >
          <span>{activePersonaMeta.shortLabel}</span>
          <span className="font-normal text-ink-soft">{activeLangLabel}</span>
          <ChevronDown className="ml-0.5 size-3.5 text-ink-soft" aria-hidden="true" />
          <span className="ml-1 size-1.5 rounded-full bg-signal" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={endCourt}
            aria-label="New court session"
            title="New court"
            className="pp-ios-circle flex size-10 items-center justify-center rounded-full text-ink transition active:scale-95"
          >
            <SquarePen className="size-[17px]" aria-hidden="true" />
          </button>

          <Link
            href="/vault"
            aria-label={`Papa's Vault: ${formatInr(vaultSavedInr)} saved`}
            title={`Vault: ${formatInr(vaultSavedInr)} saved`}
            className="relative flex size-10 items-center justify-center rounded-full bg-ink text-xs font-semibold text-white shadow-sm transition active:scale-95"
          >
            <Lock className="size-4" aria-hidden="true" />
            {rejectedCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-leaf text-[9px] font-bold text-white ring-2 ring-paper">
                {Math.min(9, rejectedCount)}
              </span>
            )}
          </Link>
        </div>
      </header>

      {/* ================================================================= */}
      {/*  MAIN SCROLLABLE AREA                                             */}
      {/* ================================================================= */}
      <div
        ref={scrollAreaRef}
        onScroll={handleScroll}
        className="relative z-10 flex-1 overflow-y-auto px-5 pb-32"
      >
        {!session ? (
          /* ---------------- IDLE / WELCOME STAGE (Screen 2) ---------------- */
          <div className="flex min-h-full flex-col justify-between pb-4 pt-10">
            <div className="flex flex-col items-center text-center">
              {/* Clean Avatar Slot (ready for custom 3D Memoji PNGs) */}
              <button
                type="button"
                onClick={() => setPersonaSheetOpen(true)}
                aria-label="Switch persona"
                className="group relative flex size-24 items-center justify-center rounded-full bg-surface shadow-[0_8px_28px_-8px_rgba(17,19,24,0.14)] ring-4 ring-white transition hover:scale-105 active:scale-95"
              >
                <span className="text-5xl select-none" aria-hidden="true">
                  {activePersonaMeta.emoji}
                </span>
              </button>

              <h1 className="mt-6 text-[28px] font-medium leading-[1.2] tracking-[-0.025em] text-ink">
                {handoffLoading
                  ? `Briefing ${activePersonaMeta.shortLabel}…`
                  : "Where should we start?"}
              </h1>
              <p className="mt-2 max-w-[260px] text-[13.5px] leading-relaxed text-ink-soft">
                {handoffLoading
                  ? "Pulling the exact fees & EMI math from your X-Ray scan."
                  : `Pitch what you're buying to ${activePersonaMeta.shortLabel} before you pay.`}
              </p>

              {handoffLoading && (
                <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-surface px-4 py-2 text-xs font-medium text-ink">
                  <LoaderCircle className="size-3.5 animate-spin text-signal" aria-hidden="true" />
                  Connecting to live voice…
                </div>
              )}

              {error && (
                <p
                  role="alert"
                  className="mt-4 inline-flex items-center gap-1.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-danger"
                >
                  <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                  {error}
                </p>
              )}
            </div>

            {/* Quiet Gemini-style Suggestion Rows (no card grid clutter) */}
            <div className="mt-10 flex flex-col gap-1">
              {DEMO_SCENARIOS.slice(0, 3).map((s, idx) => {
                const Icon = SCENARIO_ICON[idx] ?? Headphones;
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={busy || handoffLoading}
                    onClick={() => handlePreset(s)}
                    className="flex items-center gap-3.5 rounded-2xl px-2.5 py-3 text-left transition hover:bg-black/[0.03] active:scale-[0.99] disabled:opacity-50"
                  >
                    <Icon className="size-[19px] shrink-0 text-ink/75" strokeWidth={1.7} aria-hidden="true" />
                    <span className="text-[14.5px] font-normal text-ink">
                      {s.badge} ·{" "}
                      <span className="font-medium">{formatInr(s.amountInr)}</span>
                    </span>
                  </button>
                );
              })}
              <Link
                href="/xray"
                className="flex items-center gap-3.5 rounded-2xl px-2.5 py-3 text-left transition hover:bg-black/[0.03] active:scale-[0.99]"
              >
                <ScanSearch className="size-[19px] shrink-0 text-ink/75" strokeWidth={1.7} aria-hidden="true" />
                <span className="text-[14.5px] font-normal text-ink">
                  X-Ray a checkout or EMI trap
                </span>
              </Link>
            </div>
          </div>
        ) : (
          /* ---------------- ACTIVE CONVERSATION (Screen 3) ---------------- */
          <div className="flex flex-col gap-4 pt-3">
            {/* Compact Status & Approval Bar */}
            <div className="sticky top-0 z-10 -mx-1 rounded-2xl bg-paper/85 px-3 py-2.5 backdrop-blur-md">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-semibold text-ink">
                  {hasDetectedItem
                    ? `${session.itemName} · ${formatInr(session.amountInr)}`
                    : `Tell ${activePersonaMeta.shortLabel} what you're buying`}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-ink-soft">
                  {Math.min(3, userTurns)}/3
                </span>
              </div>
              <div className="mt-2 flex items-center gap-2.5">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${meterColor}`}
                    style={{ width: `${approvalPct}%` }}
                  />
                </div>
                <span className="shrink-0 font-mono text-[11px] font-semibold text-ink">
                  {approvalPct}%
                  {latestPrism && latestPrism.approvalDelta !== 0 && (
                    <span
                      className={`ml-1 ${
                        latestPrism.approvalDelta > 0 ? "text-leaf" : "text-danger"
                      }`}
                    >
                      {latestPrism.approvalDelta > 0 ? "+" : ""}
                      {latestPrism.approvalDelta}
                    </span>
                  )}
                </span>
                {latestPrism && latestPrism.latencyMs > 0 && (
                  <span className="hidden items-center gap-0.5 font-mono text-[10px] text-ink-soft sm:inline-flex">
                    <Zap className="size-3 text-amber-500" aria-hidden="true" />
                    {latestPrism.latencyMs}ms
                  </span>
                )}
              </div>
            </div>

            {/* Collapsible X-Ray Case Brief */}
            {session.trapContext && (
              <details className="group rounded-2xl border border-amber-200/80 bg-amber-50/75 text-left">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-semibold text-amber-950 [&::-webkit-details-marker]:hidden">
                  <span className="inline-flex items-center gap-1.5">
                    <ScanSearch className="size-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                    X-Ray Case Brief
                    <span className="font-normal text-amber-900/70">
                      · caught fees loaded
                    </span>
                  </span>
                  <ChevronDown
                    className="size-3.5 shrink-0 text-amber-700 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <div className="border-t border-amber-200/60 px-3.5 py-2.5">
                  <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-amber-950/90">
                    {session.trapContext}
                  </pre>
                </div>
              </details>
            )}

            {/* Clean Chat Messages (Gemini iOS cadence) */}
            <div className="flex flex-col gap-5 pt-1">
              {session.turns.map((turn, idx) => {
                const isLatestParent =
                  turn.role === "parent" &&
                  lastParentTurn?.turnNumber === turn.turnNumber &&
                  lastParentTurn?.createdAt === turn.createdAt;

                if (turn.role === "user") {
                  return (
                    <div key={`turn-${idx}`} className="flex justify-end">
                      <div className="max-w-[82%] rounded-[24px] bg-surface px-4 py-2.5 text-[15px] leading-relaxed text-ink">
                        {turn.text}
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={`turn-${idx}`} className="flex items-start gap-3">
                    <div className="relative mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-surface text-lg">
                      {isLatestParent && isSpeaking && (
                        <span
                          aria-hidden="true"
                          className="hg-rec-ring absolute inset-0 rounded-full border border-signal"
                        />
                      )}
                      <span aria-hidden="true">{activePersonaMeta.emoji}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15.5px] leading-[1.6] text-ink">
                        {turn.text}
                      </p>
                      {isLatestParent && turn.audioBase64 && (
                        <button
                          type="button"
                          onClick={replayLatestAudio}
                          className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-[11px] font-medium text-ink-soft transition hover:text-ink"
                        >
                          <Volume2 className="size-3.5" aria-hidden="true" />
                          {isSpeaking ? "Speaking…" : "Replay voice"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {busy && (
                <div className="flex items-center gap-3 text-xs text-ink-soft" role="status">
                  <div className="flex size-8 items-center justify-center rounded-full bg-surface">
                    <LoaderCircle className="size-4 animate-spin text-signal" aria-hidden="true" />
                  </div>
                  <span>{busyLabel || `${activePersonaMeta.shortLabel} is thinking…`}</span>
                </div>
              )}

              {/* Final Verdict Sheet Card */}
              {session.verdict !== "active" && (
                <div className="mt-2 rounded-[28px] bg-surface p-5 text-center shadow-sm">
                  <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-paper shadow-sm">
                    {session.verdict === "approved" ? (
                      <ShieldCheck className="size-5 text-leaf" aria-hidden="true" />
                    ) : (
                      <Lock className="size-5 text-danger" aria-hidden="true" />
                    )}
                  </div>
                  <h2 className="mt-3 text-lg font-semibold text-ink">
                    {session.verdict === "approved"
                      ? "Spend Pass Approved"
                      : session.amountSavedInr > 0
                        ? `Blocked · ${formatInr(session.amountSavedInr)} Saved`
                        : "Purchase Rejected"}
                  </h2>
                  <p className="mt-1 text-xs text-ink-soft">
                    {session.verdict === "approved"
                      ? `${activePersonaMeta.shortLabel} cleared this purchase.`
                      : `Added to Papa's Vault instead of leaving your bank.`}
                  </p>

                  <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={endCourt}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-signal px-5 py-3 text-sm font-semibold text-white transition hover:bg-signal-ink active:scale-[0.98]"
                    >
                      <RotateCcw className="size-4" aria-hidden="true" />
                      New Court
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyRoast()}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-paper px-5 py-3 text-sm font-semibold text-ink ring-1 ring-line transition hover:bg-white active:scale-[0.98]"
                    >
                      {copiedRoast ? (
                        <>
                          <Check className="size-4 text-leaf" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="size-4" aria-hidden="true" />
                          Copy Roast
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <p
                  role="alert"
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-danger"
                >
                  <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                  {error}
                </p>
              )}

              <div ref={feedEndRef} />
            </div>
          </div>
        )}
      </div>

      {/* Hidden Audio Player for auto-play + replay */}
      {lastParentTurn?.audioBase64 && (
        <audio
          ref={audioRef}
          key={`${session?.id ?? "none"}-${lastParentTurn.turnNumber}-${lastParentTurn.createdAt}`}
          autoPlay
          playsInline
          onPlay={() => setIsSpeaking(true)}
          onEnded={() => setIsSpeaking(false)}
          onPause={() => setIsSpeaking(false)}
          src={`data:audio/mpeg;base64,${lastParentTurn.audioBase64}`}
          className="sr-only"
        />
      )}

      {/* Floating Scroll-to-Bottom Button (Screen 3) */}
      {session && showScrollBtn && (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label="Scroll to latest message"
          className="pp-ios-circle fixed bottom-[calc(5.2rem+env(safe-area-inset-bottom))] left-1/2 z-30 flex size-9 -translate-x-1/2 items-center justify-center rounded-full text-ink transition active:scale-95"
        >
          <ArrowDown className="size-4" aria-hidden="true" />
        </button>
      )}

      {/* ================================================================= */}
      {/*  SIGNATURE FLOATING iOS PILL DOCK (Screens 2 & 3)                 */}
      {/* ================================================================= */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-md px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:max-w-lg">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitTextExcuse();
          }}
          className="pp-ios-pill pointer-events-auto flex items-center gap-1 rounded-full px-2 py-1.5"
        >
          {/* Left '+' Button -> opens iOS Tool Sheet (Screen 4) */}
          <button
            type="button"
            onClick={() => setPlusSheetOpen(true)}
            aria-label="More actions"
            className="flex size-10 shrink-0 items-center justify-center rounded-full text-ink/80 transition hover:bg-surface active:scale-95"
          >
            <Plus className="size-5" strokeWidth={1.9} aria-hidden="true" />
          </button>

          {/* Text Input */}
          <input
            type="text"
            value={excuseText}
            disabled={busy || recording || (session !== null && session.verdict !== "active")}
            onChange={(e) => setExcuseText(e.target.value)}
            placeholder={
              recording
                ? "Listening…"
                : session
                  ? session.verdict === "active"
                    ? `Reply to ${activePersonaMeta.shortLabel}…`
                    : "Case closed — start new court"
                  : `Ask ${activePersonaMeta.shortLabel}`
            }
            className="min-w-0 flex-1 bg-transparent px-1.5 py-2 text-[15.5px] text-ink placeholder:text-ink-soft/80 outline-none disabled:opacity-60"
          />

          {/* Mic Record Button */}
          {recording ? (
            <button
              type="button"
              onClick={stopVoiceDefense}
              aria-label="Stop recording and send"
              className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-danger text-white shadow-sm transition active:scale-95"
            >
              <span
                aria-hidden="true"
                className="hg-rec-ring absolute inset-0 rounded-full border-2 border-danger"
              />
              <Square className="relative size-4 fill-current" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || (session !== null && session.verdict !== "active")}
              onClick={() => void startVoiceDefense()}
              aria-label="Speak by voice"
              className="flex size-10 shrink-0 items-center justify-center rounded-full text-ink/80 transition hover:bg-surface active:scale-95 disabled:opacity-40"
            >
              <Mic className="size-[19px]" strokeWidth={1.85} aria-hidden="true" />
            </button>
          )}

          {/* Far-right Primary Action: Send (if typing) OR Live Wave Start/Replay */}
          {excuseText.trim().length > 0 ? (
            <button
              type="submit"
              disabled={busy || recording}
              aria-label="Send message"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-signal text-white shadow-sm transition hover:bg-signal-ink active:scale-95 disabled:opacity-50"
            >
              <ArrowUp className="size-[19px]" strokeWidth={2.2} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || handoffLoading || recording}
              onClick={() => {
                if (!session) {
                  void launchCourt();
                } else if (lastParentTurn?.audioBase64) {
                  replayLatestAudio();
                } else {
                  void startVoiceDefense();
                }
              }}
              aria-label={!session ? "Start voice court" : "Replay voice"}
              title={!session ? "Start Court" : "Replay voice"}
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#e3eeff] text-[#174ea6] transition hover:bg-[#d2e3fc] active:scale-95 disabled:opacity-50"
            >
              {busy || handoffLoading ? (
                <LoaderCircle className="size-[18px] animate-spin" aria-hidden="true" />
              ) : (
                <AudioLines className="size-[19px]" strokeWidth={2} aria-hidden="true" />
              )}
            </button>
          )}
        </form>
        <p className="mt-1.5 text-center font-mono text-[10px] text-ink-soft/75">
          {rejectedCount} blocked · {approvedCount} approved · {formatInr(vaultSavedInr)} saved
        </p>
      </div>

      {/* ================================================================= */}
      {/*  LEFT MENU DRAWER                                                 */}
      {/* ================================================================= */}
      <IosMenuDrawer open={menuOpen} active="courtroom" onClose={() => setMenuOpen(false)} />

      {/* ================================================================= */}
      {/*  '+' TOOLS BOTTOM SHEET (exact Screen 4 layout)                   */}
      {/* ================================================================= */}
      {plusSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label="Quick tools">
          <button
            type="button"
            aria-label="Close tools sheet"
            onClick={() => setPlusSheetOpen(false)}
            className="fixed inset-0 bg-ink/25 backdrop-blur-[2px]"
          />
          <div className="pp-sheet-up pp-sheet-shadow relative z-10 w-full max-w-md rounded-t-[32px] bg-paper px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 sm:max-w-lg">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-ink/15" aria-hidden="true" />

            {/* 3 Chunky Rounded Top Tiles (Photos / Camera / Avatar style) */}
            <div className="grid grid-cols-3 gap-2.5">
              <Link
                href="/xray"
                onClick={() => setPlusSheetOpen(false)}
                className="flex flex-col items-center justify-center gap-2 rounded-[24px] bg-surface px-2 py-5 text-center transition hover:bg-black/[0.06] active:scale-[0.98]"
              >
                <Camera className="size-5 text-ink" strokeWidth={1.7} aria-hidden="true" />
                <span className="text-[13px] font-medium text-ink">Scan Bill</span>
              </Link>
              <Link
                href="/xray"
                onClick={() => setPlusSheetOpen(false)}
                className="flex flex-col items-center justify-center gap-2 rounded-[24px] bg-surface px-2 py-5 text-center transition hover:bg-black/[0.06] active:scale-[0.98]"
              >
                <Calculator className="size-5 text-ink" strokeWidth={1.7} aria-hidden="true" />
                <span className="text-[13px] font-medium text-ink">EMI X-Ray</span>
              </Link>
              <Link
                href="/vault"
                onClick={() => setPlusSheetOpen(false)}
                className="flex flex-col items-center justify-center gap-2 rounded-[24px] bg-surface px-2 py-5 text-center transition hover:bg-black/[0.06] active:scale-[0.98]"
              >
                <Lock className="size-5 text-ink" strokeWidth={1.7} aria-hidden="true" />
                <span className="text-[13px] font-medium text-ink">Vault</span>
              </Link>
            </div>

            {/* Clean Action Rows */}
            <div className="mt-4 flex flex-col divide-y divide-line/60">
              <button
                type="button"
                onClick={() => {
                  setPlusSheetOpen(false);
                  setPersonaSheetOpen(true);
                }}
                className="flex items-center gap-3.5 py-3.5 text-left transition hover:opacity-80"
              >
                <span className="text-xl" aria-hidden="true">{activePersonaMeta.emoji}</span>
                <span className="min-w-0">
                  <span className="block text-[14.5px] font-medium text-ink">
                    Switch Persona &amp; Language
                  </span>
                  <span className="block text-xs text-ink-soft">
                    Currently {activePersonaMeta.label} · {activeLangLabel}
                  </span>
                </span>
              </button>

              {DEMO_SCENARIOS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handlePreset(s)}
                  className="flex items-center gap-3.5 py-3.5 text-left transition hover:opacity-80"
                >
                  <ScanSearch className="size-[19px] shrink-0 text-ink/75" strokeWidth={1.7} aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-[14.5px] font-medium text-ink">
                      {s.badge} ({formatInr(s.amountInr)})
                    </span>
                    <span className="block truncate text-xs text-ink-soft">
                      {s.itemName}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/*  PERSONA & LANGUAGE BOTTOM SHEET (Screen 1 bottom sheet feel)     */}
      {/* ================================================================= */}
      {personaSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label="Choose persona and language">
          <button
            type="button"
            aria-label="Close selector"
            onClick={() => setPersonaSheetOpen(false)}
            className="fixed inset-0 bg-ink/25 backdrop-blur-[2px]"
          />
          <div className="pp-sheet-up pp-sheet-shadow relative z-10 w-full max-w-md rounded-t-[32px] bg-surface px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 sm:max-w-lg">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-ink/15" aria-hidden="true" />
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-base font-semibold text-ink">Who&apos;s on the call?</h2>
              <button
                type="button"
                onClick={() => setPersonaSheetOpen(false)}
                aria-label="Close"
                className="flex size-8 items-center justify-center rounded-full bg-paper text-ink-soft"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2">
              {PARENT_PERSONAS.map((p) => {
                const meta = PERSONA_META[p];
                const selected = persona === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPersona(p)}
                    className={`flex w-full items-center gap-3.5 rounded-2xl bg-paper px-4 py-3.5 text-left transition ${
                      selected ? "ring-2 ring-signal" : "ring-1 ring-line"
                    }`}
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-2xl">
                      {meta.emoji}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-ink">
                        {meta.label}
                      </span>
                      <span className="block text-xs text-ink-soft">
                        {meta.tagline}
                      </span>
                    </span>
                    {selected && (
                      <Check className="size-4 shrink-0 text-signal" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>

            <label className="mt-4 block text-xs font-medium text-ink-soft">
              Language
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as PapaPayLanguage)}
                className="mt-1.5 w-full rounded-2xl border border-line bg-paper px-3.5 py-2.5 text-sm font-medium text-ink outline-none focus:border-signal"
              >
                {PAPAPAY_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => setPersonaSheetOpen(false)}
              className="mt-4 w-full rounded-full bg-signal py-3 text-sm font-semibold text-white transition hover:bg-signal-ink active:scale-[0.99]"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
