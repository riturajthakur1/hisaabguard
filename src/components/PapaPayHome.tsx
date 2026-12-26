"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Calculator,
  Camera,
  Check,
  ChevronDown,
  Equal,
  Headphones,
  Keyboard,
  Link2,
  LoaderCircle,
  Lock,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RotateCcw,
  ScanSearch,
  Send,
  Share2,
  ShieldCheck,
  Smartphone,
  Target,
  UtensilsCrossed,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import IntakeSheet, { type IntakeLaunchPayload, type IntakeMode } from "./IntakeSheet";
import IosMenuDrawer from "./IosMenuDrawer";
import PakkaLoonLogo from "./PakkaLoonLogo";
import PersonaAvatar from "./PersonaAvatar";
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
import type { Category, SavingsGoal } from "@/lib/types";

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

// Hands-free VAD thresholds (tuned for fast phone response)
const VAD_SPEECH_RMS = 0.018;
const VAD_SILENCE_RMS = 0.013;
const VAD_SPEECH_MIN_MS = 80;
const VAD_SILENCE_MS = 950;
const VAD_TICK_MS = 40;
const VAD_REARM_MS = 80;
const VAD_MAX_RECORD_MS = 15000;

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
  const [goal, setGoal] = useState<SavingsGoal | null>(null);
  const [intakeMode, setIntakeMode] = useState<IntakeMode | null>(null);

  const [session, setSession] = useState<CourtroomSession | null>(null);
  const [latestPrism, setLatestPrism] = useState<PrismTurnScore | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [recording, setRecording] = useState(false);
  const [speechDetected, setSpeechDetected] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [showTyping, setShowTyping] = useState(false);
  const [excuseText, setExcuseText] = useState("");
  const [handoffLoading, setHandoffLoading] = useState(() => {
    if (searchParams.get("resume") === "latest") return true;
    if (searchParams.get("xrayId")) return true;
    const qItem = searchParams.get("item");
    const qAmount = Number(searchParams.get("amount") ?? "0");
    return Boolean(qItem && Number.isFinite(qAmount) && qAmount > 0);
  });
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copiedRoast, setCopiedRoast] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [langSheetOpen, setLangSheetOpen] = useState(false);

  // Refs for clean async audio + hands-free mic lifecycle
  const sessionRef = useRef<CourtroomSession | null>(null);
  const micMutedRef = useRef(false);
  const busyRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const vadTimerRef = useRef<number | null>(null);
  const maxStopTimerRef = useRef<number | null>(null);
  const rearmTimerRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastPlayedKeyRef = useRef<string>("");
  const autoLaunchedXrayRef = useRef(false);
  const startListeningRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  const activePersona = session?.persona ?? persona;
  const activePersonaMeta = PERSONA_META[activePersona];
  const activeLangLabel =
    PAPAPAY_LANGUAGES.find((l) => l.code === (session?.language ?? language))?.label.split(" ")[0] ??
    "Hindi";

  const clearTimers = useCallback(() => {
    if (vadTimerRef.current !== null) {
      window.clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
    if (maxStopTimerRef.current !== null) {
      window.clearTimeout(maxStopTimerRef.current);
      maxStopTimerRef.current = null;
    }
    if (rearmTimerRef.current !== null) {
      window.clearTimeout(rearmTimerRef.current);
      rearmTimerRef.current = null;
    }
  }, []);

  const stopMicHardware = useCallback(() => {
    clearTimers();
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore.
      }
    }
    recorderRef.current = null;
    try {
      micSourceRef.current?.disconnect();
    } catch {
      // Ignore.
    }
    micSourceRef.current = null;
    analyserRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setRecording(false);
    setSpeechDetected(false);
    setMicLevel(0);
  }, [clearTimers]);

  // Cancel recording WITHOUT sending audio (e.g. when user mutes or hangs up)
  const cancelCurrentRecording = useCallback(() => {
    clearTimers();
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.ondataavailable = null;
      rec.onstop = null;
      try {
        rec.stop();
      } catch {
        // Ignore.
      }
    }
    recorderRef.current = null;
    chunksRef.current = [];
    // Keep persistent AudioContext + micSource alive across turns for instant phone startup!
    setRecording(false);
    setSpeechDetected(false);
    setMicLevel(0);
  }, [clearTimers]);

  const refreshVault = useCallback(async () => {
    try {
      const res = await fetch("/api/courtroom", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        totalSavedInr: number;
        goal?: SavingsGoal | null;
      };
      setVaultSavedInr(data.totalSavedInr);
      if (data.goal !== undefined) setGoal(data.goal);
    } catch {
      // Ignore background refresh error.
    }
  }, []);

  // Keep ONE persistent AudioContext + AnalyserNode warm across the entire call
  const ensureAudioAnalyser = useCallback((stream: MediaStream): AnalyserNode | null => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => undefined);
      }
      if (!micSourceRef.current || !analyserRef.current) {
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        micSourceRef.current = source;
        analyserRef.current = analyser;
      }
      return analyserRef.current;
    } catch {
      return null;
    }
  }, []);

  // Pre-warm microphone stream + AudioContext inside user click gesture so hands-free starts instantly!
  const ensureMicStream = useCallback(async (): Promise<MediaStream | null> => {
    const existing = streamRef.current;
    if (existing && existing.getAudioTracks().some((t) => t.readyState === "live")) {
      ensureAudioAnalyser(existing);
      return existing;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setShowTyping(true);
      setError("Mic not supported here — type your reply below.");
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
      ensureAudioAnalyser(stream);
      return stream;
    } catch {
      const inIframe = (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();
      setMicMuted(true);
      micMutedRef.current = true;
      setShowTyping(true);
      setError(
        inIframe
          ? "Chrome blocked mic inside this shopping page — tap '↗' (top right) to open the call window or type below."
          : "Mic permission blocked — allow microphone or type your reply.",
      );
      return null;
    }
  }, [ensureAudioAnalyser]);

  const submitAudioTurn = useCallback(
    async (sessionId: string, blob: Blob, mimeType: string) => {
      if (blob.size < 1200) {
        // Too tiny/empty clip — re-arm silently if still active & unmuted
        if (
          sessionRef.current?.verdict === "active" &&
          !micMutedRef.current &&
          !busyRef.current
        ) {
          rearmTimerRef.current = window.setTimeout(() => {
            void startListeningRef.current();
          }, 300);
        }
        return;
      }

      setError(null);
      setBusy(true);
      busyRef.current = true;
      setBusyLabel("Saaras → Prism → Bulbul replying…");
      try {
        const ext = mimeType.includes("mp4") ? "m4a" : "webm";
        const form = new FormData();
        form.append("sessionId", sessionId);
        form.append("audio", new File([blob], `defense.${ext}`, { type: mimeType }));

        const res = await fetch("/api/courtroom/turn", { method: "POST", body: form });
        const data: unknown = await res.json().catch(() => null);
        if (!res.ok) {
          const msg = (data as { error?: string } | null)?.error ?? "Voice turn failed.";
          setError(msg);
          return;
        }
        const typed = data as {
          session: CourtroomSession;
          prism: PrismTurnScore;
          updatedGoal?: SavingsGoal | null;
        };
        setSession(typed.session);
        setLatestPrism(typed.prism);
        if (typed.updatedGoal) setGoal(typed.updatedGoal);
        if (typed.session.verdict !== "active") {
          stopMicHardware();
          await refreshVault();
        }
      } catch {
        setError("Network error while sending your voice.");
      } finally {
        setBusy(false);
        busyRef.current = false;
        setBusyLabel("");
      }
    },
    [refreshVault, stopMicHardware],
  );

  // Hands-free listening with Web Audio API silence detection (VAD)
  const startListening = useCallback(async () => {
    const active = sessionRef.current;
    if (!active || active.verdict !== "active") return;
    if (micMutedRef.current || busyRef.current) return;
    if (recorderRef.current && recorderRef.current.state === "recording") return;

    // Pause parent audio only if user explicitly interrupts
    const stream = await ensureMicStream();
    if (!stream || micMutedRef.current || !sessionRef.current || sessionRef.current.verdict !== "active") {
      return;
    }

    clearTimers();
    chunksRef.current = [];
    setSpeechDetected(false);

    const mimeType = PREFERRED_MIMES.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream);

    recorderRef.current = recorder;
    const capturedSessionId = active.id;

    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunksRef.current.push(ev.data);
    };

    recorder.onstop = () => {
      clearTimers();
      // Keep persistent AudioContext warm for zero-lag next turn on phones
      setRecording(false);
      setSpeechDetected(false);
      setMicLevel(0);
      const blobMime = (recorder.mimeType || mimeType || "audio/webm").split(";")[0];
      const blob = new Blob(chunksRef.current, { type: blobMime });
      chunksRef.current = [];
      recorderRef.current = null;
      void submitAudioTurn(capturedSessionId, blob, blobMime);
    };

    // Attach to the already-warm persistent AnalyserNode for instant VAD (<1ms overhead)
    const analyser = ensureAudioAnalyser(stream);
    if (analyser) {
      const data = new Float32Array(analyser.fftSize);
      let heardSpeech = false;
      let speechMs = 0;
      let silenceMs = 0;

      vadTimerRef.current = window.setInterval(() => {
        analyser.getFloatTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          sumSq += data[i] * data[i];
        }
        const rms = Math.sqrt(sumSq / data.length);
        const normalized = Math.min(1, rms * 11);
        setMicLevel(normalized);

        if (rms >= VAD_SPEECH_RMS) {
          speechMs += VAD_TICK_MS;
          silenceMs = 0;
          if (!heardSpeech && speechMs >= VAD_SPEECH_MIN_MS) {
            heardSpeech = true;
            setSpeechDetected(true);
          }
        } else if (heardSpeech && rms < VAD_SILENCE_RMS) {
          silenceMs += VAD_TICK_MS;
          if (silenceMs >= VAD_SILENCE_MS) {
            clearTimers();
            if (recorder.state === "recording") {
              recorder.stop();
            }
          }
        }
      }, VAD_TICK_MS);
    }

    recorder.start(100);
    setRecording(true);
    maxStopTimerRef.current = window.setTimeout(() => {
      if (recorder.state === "recording") recorder.stop();
    }, VAD_MAX_RECORD_MS);
  }, [clearTimers, ensureAudioAnalyser, ensureMicStream, submitAudioTurn]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  // Trigger stop-and-send immediately when user taps "Send now"
  function sendRecordingNow() {
    clearTimers();
    const rec = recorderRef.current;
    if (rec && rec.state === "recording") {
      rec.stop();
    }
  }

  function toggleMute() {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    micMutedRef.current = nextMuted;
    if (nextMuted) {
      cancelCurrentRecording();
    } else if (!isSpeaking && !busy && session?.verdict === "active") {
      void startListening();
    }
  }

  // User manually interrupts Papa while he's speaking
  function interruptAndSpeak() {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setIsSpeaking(false);
    setAutoplayBlocked(false);
    setMicMuted(false);
    micMutedRef.current = false;
    void startListening();
  }

  const launchCourt = useCallback(
    async (payload?: {
      personaOverride?: ParentPersona;
      xrayId?: string;
      itemName?: string;
      amountInr?: number;
      category?: Category;
      trapContext?: string;
    }) => {
      const targetPersona = payload?.personaOverride ?? persona;
      if (payload?.personaOverride && payload.personaOverride !== persona) {
        setPersona(payload.personaOverride);
      }
      setIntakeMode(null);
      setError(null);
      setCopiedRoast(false);
      setAutoplayBlocked(false);
      setMicMuted(false);
      micMutedRef.current = false;
      setBusy(true);
      busyRef.current = true;
      setBusyLabel(`Calling ${PERSONA_META[targetPersona].shortLabel}…`);

      // Immediately unlock mic & AudioContext inside the user's click gesture for zero-lag phone voice!
      void ensureMicStream();
      if (audioRef.current) {
        try {
          audioRef.current.load();
        } catch {
          // Ignore.
        }
      }

      try {
        const body: Record<string, unknown> = {
          persona: targetPersona,
          language,
        };
        if (payload?.xrayId) {
          body.xrayId = payload.xrayId;
        } else {
          if (payload?.itemName) body.itemName = payload.itemName;
          if (payload?.amountInr) body.amountInr = payload.amountInr;
          if (payload?.category) body.category = payload.category;
          if (payload?.trapContext) body.trapContext = payload.trapContext;
        }
        const res = await fetch("/api/courtroom", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data: unknown = await res.json().catch(() => null);
        if (!res.ok) {
          setError((data as { error?: string } | null)?.error ?? "Could not start court.");
          stopMicHardware();
          return;
        }
        const typed = data as {
          session: CourtroomSession;
          prism: PrismTurnScore;
          updatedGoal?: SavingsGoal | null;
        };
        setSession(typed.session);
        setLatestPrism(typed.prism);
        if (typed.updatedGoal) setGoal(typed.updatedGoal);
      } catch {
        setError("Network error — couldn't connect to PakkaLu.");
        stopMicHardware();
      } finally {
        setBusy(false);
        busyRef.current = false;
        setBusyLabel("");
      }
    },
    [persona, language, ensureMicStream, stopMicHardware],
  );

  // Initial vault stats load
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/courtroom", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          totalSavedInr: number;
          goal?: SavingsGoal | null;
        };
        if (!cancelled) {
          setVaultSavedInr(data.totalSavedInr);
          if (data.goal !== undefined) setGoal(data.goal);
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

  // Auto-launch straight into the courtroom when arriving from iPhone Shortcut (?resume=latest),
  // Trap X-Ray (?xrayId=), or legacy ?item=&amount=
  useEffect(() => {
    if (autoLaunchedXrayRef.current) return;

    const qResume = searchParams.get("resume") === "latest";
    const qXrayId = searchParams.get("xrayId")?.trim() || null;
    const qItem = searchParams.get("item");
    const qAmount = Number(searchParams.get("amount") ?? "0");
    const hasLegacy = Boolean(qItem && Number.isFinite(qAmount) && qAmount > 0);
    if (!qResume && !qXrayId && !hasLegacy) return;

    autoLaunchedXrayRef.current = true;

    if (qResume) {
      let cancelled = false;
      async function resumeLatest() {
        try {
          const res = await fetch("/api/courtroom?latest=1", { cache: "no-store" });
          const data: unknown = await res.json().catch(() => null);
          const latest = (data as { latestSession?: CourtroomSession | null } | null)
            ?.latestSession;
          if (!res.ok || !latest) {
            if (!cancelled) {
              setError(
                "No recent Back-Tap call found. Re-copy your Block 2 URL from /iphone so your Shortcut syncs with this browser.",
              );
            }
            return;
          }
          if (!cancelled) {
            const lastPrism =
              [...latest.turns].reverse().find((t) => t.prism)?.prism ?? null;
            setPersona(latest.persona);
            setLanguage(latest.language);
            setSession(latest);
            if (lastPrism) setLatestPrism(lastPrism);
          }
        } catch {
          if (!cancelled) {
            setError("Network error while resuming your Back-Tap conversation.");
          }
        } finally {
          if (!cancelled) setHandoffLoading(false);
        }
      }
      void resumeLatest();
      return () => {
        cancelled = true;
      };
    }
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

  // Clean up mic on unmount
  useEffect(() => {
    return () => {
      stopMicHardware();
    };
  }, [stopMicHardware]);

  const lastParentTurn = session
    ? [...session.turns].reverse().find((t) => t.role === "parent") ?? null
    : null;

  // Attempt autoplay whenever a new parent audio turn arrives
  useEffect(() => {
    if (!session || !lastParentTurn?.audioBase64) return;
    const key = `${session.id}-${lastParentTurn.turnNumber}-${lastParentTurn.createdAt}`;
    if (lastPlayedKeyRef.current === key) return;
    lastPlayedKeyRef.current = key;

    const el = audioRef.current;
    if (!el) return;
    cancelCurrentRecording();
    el.src = `data:audio/mpeg;base64,${lastParentTurn.audioBase64}`;
    el.currentTime = 0;

    const playPromise = el.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          setAutoplayBlocked(false);
          setIsSpeaking(true);
        })
        .catch(() => {
          // Browser blocked autoplay (e.g. cold navigation from /xray)
          setIsSpeaking(false);
          setAutoplayBlocked(true);
        });
    }
  }, [session, lastParentTurn, cancelCurrentRecording]);

  function handleParentAudioEnded() {
    setIsSpeaking(false);
    setAutoplayBlocked(false);
    // Auto-arm hands-free mic immediately (tiny 80ms gap) after parent finishes speaking!
    if (
      sessionRef.current?.verdict === "active" &&
      !micMutedRef.current &&
      !busyRef.current
    ) {
      rearmTimerRef.current = window.setTimeout(() => {
        void startListeningRef.current();
      }, VAD_REARM_MS);
    }
  }

  function replayLatestAudio() {
    const el = audioRef.current;
    if (!el || !lastParentTurn?.audioBase64) return;
    cancelCurrentRecording();
    setAutoplayBlocked(false);
    // Warm the microphone inside this user click gesture too (crucial when opened from extension!)
    if (!micMutedRef.current) {
      void ensureMicStream();
    }
    el.currentTime = 0;
    void el
      .play()
      .then(() => setIsSpeaking(true))
      .catch(() => setAutoplayBlocked(true));
  }

  async function submitTextExcuse() {
    if (!session || session.verdict !== "active") return;
    const txt = excuseText.trim();
    if (txt.length < 2) return;

    cancelCurrentRecording();
    if (audioRef.current) {
      audioRef.current.pause();
      setIsSpeaking(false);
    }
    setError(null);
    setBusy(true);
    busyRef.current = true;
    setBusyLabel(`Prism scoring… ${activePersonaMeta.shortLabel} replying…`);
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
      const typed = data as {
        session: CourtroomSession;
        prism: PrismTurnScore;
        updatedGoal?: SavingsGoal | null;
      };
      setSession(typed.session);
      setLatestPrism(typed.prism);
      if (typed.updatedGoal) setGoal(typed.updatedGoal);
      setExcuseText("");
      if (typed.session.verdict !== "active") {
        stopMicHardware();
        await refreshVault();
      }
    } catch {
      setError("Network error — please try again.");
    } finally {
      setBusy(false);
      busyRef.current = false;
      setBusyLabel("");
    }
  }

  function endCourt() {
    if (audioRef.current) audioRef.current.pause();
    stopMicHardware();
    lastPlayedKeyRef.current = "";
    setIsSpeaking(false);
    setAutoplayBlocked(false);
    setMicMuted(false);
    micMutedRef.current = false;
    setSession(null);
    setLatestPrism(null);
    setError(null);
    setShowTyping(false);
    setExcuseText("");
  }

  async function shareOrCopyRoast() {
    if (!session) return;
    const label = PERSONA_META[session.persona].label;
    const text =
      session.verdict === "rejected"
        ? `🚫 ${label} REJECTED my ${formatInr(session.amountInr)} "${session.itemName}"!\n\n"${session.roastQuote}"\n\nSaved ${formatInr(session.amountSavedInr)} with PakkaLu: https://hisaabguard.vercel.app`
        : `✅ ${label} APPROVED my ${formatInr(session.amountInr)} "${session.itemName}"!\n\n"${session.roastQuote}"\n\nTry PakkaLu: https://hisaabguard.vercel.app`;
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "PakkaLu Verdict",
          text,
          url: "https://hisaabguard.vercel.app",
        });
        return;
      } catch {
        // User dismissed or share unavailable — fall back to clipboard copy.
      }
    }
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopiedRoast(true);
    setTimeout(() => setCopiedRoast(false), 2500);
  }

  function handleIntakeStart(payload: IntakeLaunchPayload) {
    void launchCourt(payload);
  }

  function handlePreset(s: DemoScenario) {
    void launchCourt({
      itemName: s.itemName,
      amountInr: s.amountInr,
      category: s.category,
      trapContext: s.trapContext,
    });
  }

  const userTurns = session?.turns.filter((t) => t.role === "user").length ?? 0;
  const approvalPct = session?.approvalPct ?? 25;
  const meterColor =
    approvalPct >= 68 ? "bg-leaf" : approvalPct >= 38 ? "bg-amber-400" : "bg-danger";
  const hasDetectedItem =
    session && session.amountInr > 0 && session.itemName !== "Pending confession";

  const liveStatusText = recording
    ? speechDetected
      ? "Hearing you… pause to send"
      : `Listening… speak to ${activePersonaMeta.shortLabel}`
    : isSpeaking
      ? `${activePersonaMeta.shortLabel} is speaking`
      : busy
        ? busyLabel || "Thinking…"
        : autoplayBlocked
          ? "Tap below to hear & start call"
          : micMuted
            ? "Mic muted"
            : "Hands-free ready";

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-hidden bg-paper sm:max-w-lg sm:shadow-[0_0_60px_-15px_rgba(17,19,24,0.12)]">
      {/* Subtle persona-tinted ambient bottom glow */}
      <div
        aria-hidden="true"
        className={`pp-glow-drift pointer-events-none fixed inset-x-0 bottom-0 h-[52vh] transition-all duration-700 ${GLOW_CLASS[activePersona]}`}
      />

      {/* Hidden Audio Element (managed imperatively for reliable autoplay + auto-rearm) */}
      <audio
        ref={audioRef}
        playsInline
        onPlay={() => {
          setIsSpeaking(true);
          setAutoplayBlocked(false);
        }}
        onEnded={handleParentAudioEnded}
        onPause={() => setIsSpeaking(false)}
        className="sr-only"
      />

      {/* ================================================================= */}
      {/*  TOP BAR — UNMISTAKABLY PAPAPAY (NOT A CHATBOT!)                  */}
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

        <div className="inline-flex items-center gap-2">
          <PakkaLoonLogo size={22} className="text-ink" />
          <span className="font-serif text-[19px] font-semibold tracking-tight text-ink">
            pakkalu
          </span>
          {session && (
            <span className="ml-0.5 inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-danger">
              <span className="size-1.5 animate-pulse rounded-full bg-danger" />
              Live
            </span>
          )}
        </div>

        <Link
          href="/vault"
          aria-label={`Papa's Vault: ${formatInr(vaultSavedInr)} saved`}
          className="pp-ios-circle inline-flex items-center gap-1.5 rounded-full px-3 py-2 font-mono text-[11px] font-semibold text-leaf transition active:scale-95"
        >
          <Lock className="size-3.5" aria-hidden="true" />
          {formatInr(vaultSavedInr)}
        </Link>
      </header>

      {/* ================================================================= */}
      {/*  PRE-CALL STAGE — LIVE FAMILY CALL DIALER                         */}
      {/* ================================================================= */}
      {!session ? (
        <main className="relative z-10 flex flex-1 flex-col justify-between px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3">
          {/* Caller Card */}
          <div className="flex flex-col items-center text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-ink-soft">
              Live Voice Spend Courtroom
            </span>

            {/* Big Sarvam Gateway Arch Portrait Avatar */}
            <div className="pp-pop mt-5">
              <PersonaAvatar
                persona={activePersona}
                size="xl"
                variant="arch"
              />
            </div>

            <h1 className="pp-fade-up pp-delay-1 mt-5 font-serif text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-ink">
              {handoffLoading
                ? `Briefing ${activePersonaMeta.shortLabel}…`
                : `Convince ${activePersonaMeta.shortLabel} before you pay.`}
            </h1>
            <p className="pp-fade-up pp-delay-1 mt-2 max-w-[295px] text-[13.5px] leading-relaxed text-ink-soft">
              {handoffLoading
                ? "Loading exact caught fees & EMI math from your X-Ray scan."
                : "Mic starts hands-free automatically — defend your purchase in a quick voice call or it gets locked in your Vault."}
            </p>

            {/* 3-Persona Tactile Switcher with Real Portraits */}
            <div className="pp-fade-up pp-delay-2 mt-5 inline-flex items-center gap-1 rounded-full bg-surface p-1 ring-1 ring-line/80">
              {PARENT_PERSONAS.map((p) => {
                const meta = PERSONA_META[p];
                const selected = persona === p;
                return (
                  <button
                    key={p}
                    type="button"
                    disabled={busy || handoffLoading}
                    onClick={() => setPersona(p)}
                    className={`inline-flex items-center gap-1.5 rounded-full py-1 pl-1.5 pr-3 text-xs font-semibold transition ${
                      selected
                        ? "bg-white text-ink shadow-sm ring-1 ring-line/70"
                        : "text-ink-soft hover:text-ink"
                    }`}
                  >
                    <PersonaAvatar persona={p} size="sm" variant="circle" />
                    <span>{meta.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            {/* Compact Language Pill */}
            <button
              type="button"
              onClick={() => setLangSheetOpen(true)}
              className="mt-2.5 inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-ink-soft transition hover:bg-surface hover:text-ink"
            >
              Speaking in <strong className="text-ink">{activeLangLabel}</strong>
              <ChevronDown className="size-3.5" aria-hidden="true" />
            </button>

            {/* ONE Unmistakable Live Call Button (Sarvam Forest #293A18) */}
            <button
              type="button"
              disabled={busy || handoffLoading}
              onClick={() => void launchCourt()}
              className="pp-fade-up pp-delay-3 mt-6 inline-flex w-full max-w-[280px] items-center justify-center gap-2.5 rounded-full bg-sarvam-forest px-7 py-4 text-[16px] font-semibold text-white shadow-[0_14px_30px_-10px_rgba(41,58,24,0.48)] transition-all duration-200 hover:scale-[1.02] hover:bg-[#1f2c12] active:scale-[0.97] disabled:opacity-65"
            >
              {busy || handoffLoading ? (
                <>
                  <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                  {handoffLoading ? "Opening briefing…" : busyLabel}
                </>
              ) : (
                <>
                  <Phone className="size-5" aria-hidden="true" />
                  Start Voice Court
                </>
              )}
            </button>

            {error && (
              <p
                role="alert"
                className="mt-3 inline-flex items-center gap-1.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-danger"
              >
                <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                {error}
              </p>
            )}
          </div>

          {/* Single-Screen Inline Intake Deck — Zero Page Hopping! */}
          <div className="pp-fade-up pp-delay-4 mt-6 space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={busy || handoffLoading}
                onClick={() => setIntakeMode("scan")}
                className="flex flex-col items-center gap-1.5 rounded-2xl bg-surface p-3 text-center ring-1 ring-line/60 transition hover:bg-black/[0.04] active:scale-[0.97] disabled:opacity-50"
              >
                <span className="flex size-8 items-center justify-center rounded-xl bg-white text-ink shadow-sm">
                  <Camera className="size-4" aria-hidden="true" />
                </span>
                <span className="text-[11px] font-bold text-ink">Scan Bill</span>
              </button>

              <button
                type="button"
                disabled={busy || handoffLoading}
                onClick={() => setIntakeMode("link")}
                className="flex flex-col items-center gap-1.5 rounded-2xl bg-surface p-3 text-center ring-1 ring-line/60 transition hover:bg-black/[0.04] active:scale-[0.97] disabled:opacity-50"
              >
                <span className="flex size-8 items-center justify-center rounded-xl bg-white text-sarvam-ochre shadow-sm">
                  <Link2 className="size-4" aria-hidden="true" />
                </span>
                <span className="text-[11px] font-bold text-ink">Paste Link</span>
              </button>

              <button
                type="button"
                disabled={busy || handoffLoading}
                onClick={() => setIntakeMode("emi")}
                className="flex flex-col items-center gap-1.5 rounded-2xl bg-surface p-3 text-center ring-1 ring-line/60 transition hover:bg-black/[0.04] active:scale-[0.97] disabled:opacity-50"
              >
                <span className="flex size-8 items-center justify-center rounded-xl bg-white text-sarvam-magenta shadow-sm">
                  <Calculator className="size-4" aria-hidden="true" />
                </span>
                <span className="text-[11px] font-bold text-ink">EMI Trap</span>
              </button>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <span className="shrink-0 text-[10.5px] font-semibold uppercase tracking-wide text-ink-soft">
                Try:
              </span>
              {DEMO_SCENARIOS.slice(0, 3).map((s, idx) => {
                const Icon = SCENARIO_ICON[idx] ?? Headphones;
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={busy || handoffLoading}
                    onClick={() => handlePreset(s)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[11px] font-medium text-ink ring-1 ring-line transition hover:ring-ink/30 active:scale-95 disabled:opacity-50"
                  >
                    <Icon className="size-3.5 text-ink-soft" aria-hidden="true" />
                    {s.badge} · {formatInr(s.amountInr)}
                  </button>
                );
              })}
            </div>
          </div>
        </main>
      ) : (
        /* ================================================================= */
        /*  ACTIVE HANDS-FREE LIVE VOICE CALL COURTROOM                      */
        /* ================================================================= */
        <main className="pp-fade-up relative z-10 flex flex-1 flex-col justify-between px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2">
          {/* Compact Case & Prism Approval Meter */}
          <div className="space-y-2.5">
            <div className="rounded-2xl bg-surface/90 px-3.5 py-2.5 ring-1 ring-line/60">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-semibold text-ink">
                  {hasDetectedItem
                    ? `${session.itemName} · ${formatInr(session.amountInr)}`
                    : "Tell what you're buying & ₹ price"}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-ink-soft">
                  Turn {Math.min(5, userTurns)}/5
                </span>
              </div>
              <div className="mt-2 flex items-center gap-2.5">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-white ring-1 ring-line/50">
                  <div
                    className={`pp-bar-spring h-full rounded-full ${meterColor}`}
                    style={{ width: `${approvalPct}%` }}
                  />
                </div>
                <span className="shrink-0 font-mono text-xs font-bold text-ink">
                  {approvalPct}%
                  {latestPrism && latestPrism.approvalDelta !== 0 && (
                    <span
                      className={`ml-1 ${
                        latestPrism.approvalDelta > 0 ? "text-leaf" : "text-danger"
                      }`}
                    >
                      ({latestPrism.approvalDelta > 0 ? "+" : ""}
                      {latestPrism.approvalDelta})
                    </span>
                  )}
                </span>
                {latestPrism && latestPrism.latencyMs > 0 && (
                  <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-ink-soft">
                    <Zap className="size-3 text-amber-500" aria-hidden="true" />
                    {latestPrism.latencyMs}ms
                  </span>
                )}
              </div>
            </div>

            {/* Collapsible X-Ray Case Brief */}
            {session.trapContext && (
              <details className="group rounded-2xl border border-amber-200/80 bg-amber-50/80 text-left">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2 text-[11px] font-semibold text-amber-950 [&::-webkit-details-marker]:hidden">
                  <span className="inline-flex items-center gap-1.5">
                    <ScanSearch className="size-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                    X-Ray Case Brief · caught fees loaded
                  </span>
                  <ChevronDown
                    className="size-3.5 shrink-0 text-amber-700 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <div className="border-t border-amber-200/60 px-3.5 py-2">
                  <pre className="whitespace-pre-wrap break-words font-mono text-[10.5px] leading-relaxed text-amber-950/90">
                    {session.trapContext}
                  </pre>
                </div>
              </details>
            )}
          </div>

          {/* Center Calling Stage — Big Gateway Arch Avatar (Live Idle <-> Speaking Swap!) */}
          <div className="my-4 flex flex-col items-center text-center">
            <PersonaAvatar
              persona={activePersona}
              speaking={isSpeaking}
              listening={recording && speechDetected}
              size="xl"
              variant="arch"
            />

            <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-ink-soft">
              {activePersonaMeta.label} · {activeLangLabel}
            </p>

            {/* Live Status Pill + Real-time Mic Level Bar */}
            <div className="mt-1.5 inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-xs font-medium text-ink">
              <span
                className={`size-2 rounded-full ${
                  recording
                    ? "animate-pulse bg-sarvam-forest"
                    : isSpeaking
                      ? "animate-pulse bg-sarvam-magenta"
                      : busy
                        ? "animate-pulse bg-sarvam-marigold"
                        : micMuted
                          ? "bg-danger"
                          : "bg-ink-soft/40"
                }`}
              />
              <span>{liveStatusText}</span>
              {recording && (
                <span className="flex h-3 items-center gap-0.5" aria-hidden="true">
                  {[0.35, 0.7, 1, 0.55].map((mult, i) => (
                    <span
                      key={i}
                      className="w-0.5 rounded-full bg-sarvam-forest transition-all duration-75"
                      style={{
                        height: `${Math.max(3, Math.round(micLevel * mult * 14))}px`,
                      }}
                    />
                  ))}
                </span>
              )}
            </div>

            {/* Crystal-clear Live Subtitle Caption */}
            {lastParentTurn && (
              <div
                key={`${session.id}-${lastParentTurn.turnNumber}-${lastParentTurn.createdAt}`}
                className="pp-caption-swap mt-4 w-full rounded-3xl bg-white/95 px-4 py-3.5 text-left shadow-[0_6px_24px_-10px_rgba(17,19,24,0.1)] ring-1 ring-line/70"
              >
                <p className="text-[15px] leading-[1.55] text-ink">
                  {lastParentTurn.text}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {autoplayBlocked ? (
                    <button
                      type="button"
                      onClick={replayLatestAudio}
                      className="inline-flex items-center gap-1.5 rounded-full bg-signal px-3 py-1 text-[11px] font-semibold text-white shadow-sm"
                    >
                      <Volume2 className="size-3.5" aria-hidden="true" />
                      Tap to hear &amp; start mic
                    </button>
                  ) : (
                    lastParentTurn.audioBase64 && (
                      <button
                        type="button"
                        onClick={replayLatestAudio}
                        className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-soft hover:text-ink"
                      >
                        <Volume2 className="size-3" aria-hidden="true" />
                        Replay
                      </button>
                    )
                  )}

                  {isSpeaking && (
                    <button
                      type="button"
                      onClick={interruptAndSpeak}
                      className="inline-flex items-center gap-1 rounded-full bg-[#16a34a]/10 px-2.5 py-1 text-[11px] font-semibold text-[#15803d]"
                    >
                      <Mic className="size-3" aria-hidden="true" />
                      Interrupt &amp; speak
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Collapsible Transcript */}
            {session.turns.length > 1 && (
              <details className="mt-2.5 w-full rounded-2xl bg-surface/70 text-left">
                <summary className="cursor-pointer px-3.5 py-2 text-[11px] font-medium text-ink-soft">
                  Show transcript ({session.turns.length} turns)
                </summary>
                <ul className="max-h-36 space-y-1.5 overflow-y-auto px-3.5 pb-2.5 text-[11.5px]">
                  {session.turns.map((t, i) => (
                    <li key={i} className="text-ink-soft">
                      <strong className="text-ink">
                        {t.role === "user" ? "You: " : `${activePersonaMeta.shortLabel}: `}
                      </strong>
                      {t.text}
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {error && (
              <p
                role="alert"
                className="mt-3 inline-flex items-center gap-1.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-danger"
              >
                <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                {error}
              </p>
            )}
          </div>

          {/* Bottom Controls — Either Final Verdict Card OR Native Phone Call Controls */}
          {session.verdict !== "active" ? (
            <div className="pp-pop rounded-[28px] bg-white p-5 text-center shadow-[0_12px_36px_-10px_rgba(17,19,24,0.14)] ring-1 ring-line/70">
              <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-surface">
                {session.verdict === "approved" ? (
                  <ShieldCheck className="size-5 text-leaf" aria-hidden="true" />
                ) : (
                  <Lock className="size-5 text-danger" aria-hidden="true" />
                )}
              </div>
              <h2 className="mt-2.5 text-lg font-bold text-ink">
                {session.verdict === "approved"
                  ? "Spend Pass Approved"
                  : session.amountSavedInr > 0
                    ? `Blocked · ${formatInr(session.amountSavedInr)} Saved`
                    : "Purchase Rejected"}
              </h2>
              <p className="mt-0.5 text-xs text-ink-soft">
                {session.verdict === "approved"
                  ? `${activePersonaMeta.shortLabel} cleared this purchase.`
                  : "Locked inside Papa's Vault instead of leaving your bank."}
              </p>

              {/* Live Savings Goal Reward Progress */}
              {session.verdict === "rejected" && goal && goal.targetInr > 0 && (
                <div className="mt-3.5 rounded-2xl bg-surface px-3.5 py-2.5 text-left">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 font-semibold text-ink">
                      <Target className="size-3.5 text-leaf" aria-hidden="true" />
                      {goal.name}
                    </span>
                    <span className="font-mono font-semibold text-leaf">
                      {Math.min(100, Math.round((goal.savedInr / goal.targetInr) * 100))}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white">
                    <div
                      className="pp-bar-spring h-full rounded-full bg-leaf"
                      style={{
                        width: `${Math.min(100, Math.round((goal.savedInr / goal.targetInr) * 100))}%`,
                      }}
                    />
                  </div>
                  <p className="mt-1 font-mono text-[10px] text-ink-soft">
                    {formatInr(goal.savedInr)} of {formatInr(goal.targetInr)} saved
                  </p>
                </div>
              )}

              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={endCourt}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-ink px-4 py-3 text-sm font-semibold text-white transition active:scale-[0.98]"
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  New Call
                </button>
                <button
                  type="button"
                  onClick={() => void shareOrCopyRoast()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-surface px-4 py-3 text-sm font-semibold text-ink transition active:scale-[0.98]"
                >
                  {copiedRoast ? (
                    <>
                      <Check className="size-4 text-leaf" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Share2 className="size-4" aria-hidden="true" />
                      Share Roast
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Optional keyboard fallback input */}
              {showTyping && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitTextExcuse();
                  }}
                  className="pp-ios-pill flex items-center gap-2 rounded-full px-3 py-1.5"
                >
                  <input
                    type="text"
                    disabled={busy}
                    value={excuseText}
                    onChange={(e) => setExcuseText(e.target.value)}
                    placeholder={`Type reply to ${activePersonaMeta.shortLabel}…`}
                    className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-sm text-ink outline-none placeholder:text-ink-soft"
                  />
                  <button
                    type="submit"
                    disabled={busy || excuseText.trim().length < 2}
                    aria-label="Send reply"
                    className="flex size-9 items-center justify-center rounded-full bg-signal text-white disabled:opacity-45"
                  >
                    <Send className="size-4" aria-hidden="true" />
                  </button>
                </form>
              )}

              {/* True iOS Phone Call Control Dock */}
              <div className="pp-ios-pill flex items-center justify-around rounded-full px-4 py-3">
                {/* Mute / Unmute Mic (starts LIVE/UNMUTED!) */}
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={micMuted ? "Unmute microphone" : "Mute microphone"}
                  className="flex flex-col items-center gap-1"
                >
                  <span
                    className={`flex size-12 items-center justify-center rounded-full transition active:scale-95 ${
                      micMuted
                        ? "bg-ink text-white"
                        : recording
                          ? "bg-sarvam-forest text-white shadow-sm"
                          : "bg-surface text-ink"
                    }`}
                  >
                    {micMuted ? (
                      <MicOff className="size-5" aria-hidden="true" />
                    ) : (
                      <Mic className="size-5" aria-hidden="true" />
                    )}
                  </span>
                  <span className="text-[10px] font-medium text-ink-soft">
                    {micMuted ? "Unmute" : "Mute"}
                  </span>
                </button>

                {/* Manual Send-now button while recording, else Keyboard toggle */}
                {recording ? (
                  <button
                    type="button"
                    onClick={sendRecordingNow}
                    aria-label="Send spoken answer now"
                    className="flex flex-col items-center gap-1"
                  >
                    <span className="flex size-12 items-center justify-center rounded-full bg-signal text-white shadow-sm transition active:scale-95">
                      <Send className="size-5" aria-hidden="true" />
                    </span>
                    <span className="text-[10px] font-semibold text-signal-ink">
                      Send now
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowTyping((v) => !v)}
                    aria-label="Toggle keyboard typing"
                    className="flex flex-col items-center gap-1"
                  >
                    <span
                      className={`flex size-12 items-center justify-center rounded-full transition active:scale-95 ${
                        showTyping ? "bg-signal text-white" : "bg-surface text-ink"
                      }`}
                    >
                      <Keyboard className="size-5" aria-hidden="true" />
                    </span>
                    <span className="text-[10px] font-medium text-ink-soft">
                      Type
                    </span>
                  </button>
                )}

                {/* Red End Call Button */}
                <button
                  type="button"
                  onClick={endCourt}
                  aria-label="End voice court"
                  className="flex flex-col items-center gap-1"
                >
                  <span className="flex size-12 items-center justify-center rounded-full bg-danger text-white shadow-sm transition active:scale-95">
                    <PhoneOff className="size-5" aria-hidden="true" />
                  </span>
                  <span className="text-[10px] font-medium text-ink-soft">
                    End
                  </span>
                </button>
              </div>
            </div>
          )}
        </main>
      )}

      {/* Left Menu Drawer */}
      <IosMenuDrawer open={menuOpen} active="courtroom" onClose={() => setMenuOpen(false)} />

      {/* Unified Single-Screen Bottom Sheet (Scan Bill · Paste Link · EMI Trap) */}
      <IntakeSheet
        mode={intakeMode}
        onChangeMode={(m) => setIntakeMode(m)}
        onClose={() => setIntakeMode(null)}
        onStartCall={handleIntakeStart}
      />

      {/* Compact Language Picker Bottom Sheet */}
      {langSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Choose language"
        >
          <button
            type="button"
            aria-label="Close language picker"
            onClick={() => setLangSheetOpen(false)}
            className="pp-backdrop-in fixed inset-0 bg-ink/25 backdrop-blur-[2px]"
          />
          <div className="pp-sheet-up pp-sheet-shadow relative z-10 w-full max-w-md rounded-t-[32px] bg-paper px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 sm:max-w-lg">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-ink/15" aria-hidden="true" />
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-base font-semibold text-ink">Call language</h2>
              <button
                type="button"
                onClick={() => setLangSheetOpen(false)}
                aria-label="Close"
                className="flex size-8 items-center justify-center rounded-full bg-surface text-ink-soft"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {PAPAPAY_LANGUAGES.map((l) => {
                const selected = language === l.code;
                return (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => {
                      setLanguage(l.code);
                      setLangSheetOpen(false);
                    }}
                    className={`rounded-2xl px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                      selected
                        ? "bg-signal text-white"
                        : "bg-surface text-ink hover:bg-black/[0.06]"
                    }`}
                  >
                    {l.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
