"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Download,
  Flame,
  LoaderCircle,
  Play,
  ShieldCheck,
  Sparkles,
  Volume2,
} from "lucide-react";
import AppNav from "@/components/AppNav";
import { formatInr } from "@/lib/format";
import type { DetectedLeak, UpiVelocityMetrics } from "@/lib/analytics";

const LANGUAGES = [
  { code: "hi-IN", label: "Hindi / Hinglish" },
  { code: "en-IN", label: "English (India)" },
  { code: "mr-IN", label: "Marathi" },
  { code: "ta-IN", label: "Tamil" },
  { code: "te-IN", label: "Telugu" },
  { code: "bn-IN", label: "Bengali" },
  { code: "kn-IN", label: "Kannada" },
  { code: "pa-IN", label: "Punjabi" },
] as const;

type Persona = "strict_dad" | "calm_coach";

interface BriefingPayload {
  cached: boolean;
  language: string;
  persona: Persona;
  speaker: string;
  script: string;
  audioBase64: string;
  velocity: UpiVelocityMetrics;
  leaks: DetectedLeak[];
  savedByGuardianInr: number;
}

const VELOCITY_STYLE: Record<UpiVelocityMetrics["level"], { label: string; bar: string; badge: string }> = {
  low: {
    label: "Calm pace",
    bar: "bg-leaf",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  moderate: {
    label: "Moderate bleed",
    bar: "bg-amber-500",
    badge: "border-amber-200 bg-amber-50 text-amber-900",
  },
  high: {
    label: "High velocity bleed",
    bar: "bg-signal",
    badge: "border-red-200 bg-red-50 text-red-800",
  },
};

export default function BriefingPage() {
  const [language, setLanguage] = useState<string>("hi-IN");
  const [persona, setPersona] = useState<Persona>("strict_dad");
  const [velocity, setVelocity] = useState<UpiVelocityMetrics | null>(null);
  const [leaks, setLeaks] = useState<DetectedLeak[]>([]);
  const [savedByGuardianInr, setSavedByGuardianInr] = useState(0);
  const [loadingStats, setLoadingStats] = useState(true);

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [briefing, setBriefing] = useState<BriefingPayload | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const audioBase64 = briefing?.audioBase64 ?? null;

  // Convert base64 MP3 into a Blob object URL so Safari, Chrome, and embedded
  // webviews decode and seek reliably (large data: URIs can fail silently).
  const audioUrl = useMemo(() => {
    if (!audioBase64) return null;
    try {
      const cleaned = audioBase64
        .replace(/^data:audio\/[a-z0-9.+-]+;base64,/i, "")
        .replace(/\s+/g, "");
      const binary = atob(cleaned);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: "audio/mpeg" });
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  }, [audioBase64]);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/weekly-briefing", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          velocity: UpiVelocityMetrics;
          leaks: DetectedLeak[];
          savedByGuardianInr: number;
        };
        if (!cancelled) {
          setVelocity(data.velocity);
          setLeaks(data.leaks);
          setSavedByGuardianInr(data.savedByGuardianInr);
        }
      } catch {
        // Ignore initial error.
      } finally {
        if (!cancelled) setLoadingStats(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleGenerate() {
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch("/api/weekly-briefing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language, persona }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          (data as { error?: string } | null)?.error ??
            `Could not generate briefing (HTTP ${res.status}).`,
        );
        return;
      }
      const typed = data as BriefingPayload;
      setAudioError(null);
      setBriefing(typed);
      setVelocity(typed.velocity);
      setLeaks(typed.leaks);
      setSavedByGuardianInr(typed.savedByGuardianInr);
    } catch {
      setError("Network error — couldn't reach Bulbul TTS.");
    } finally {
      setGenerating(false);
    }
  }

  const vMeta = velocity ? VELOCITY_STYLE[velocity.level] : null;

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 pb-14 pt-6 sm:px-6 sm:pt-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-xl bg-ink text-paper shadow-sm">
              <ShieldCheck className="size-4" aria-hidden="true" />
            </span>
            <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
              Weekly Audio Audit
            </h1>
          </div>
          <p className="mt-1 text-sm text-ink-soft">
            <span className="font-medium text-ink">Sarvam 105B</span> writes the
            roast or coaching script.{" "}
            <span className="font-medium text-ink">Bulbul v4 Flash</span> reads
            it aloud in your language.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-sky-900">
          <Volume2 className="size-3" aria-hidden="true" />
          bulbul:v4-flash
        </span>
      </header>

      <AppNav active="briefing" />

      {/* Pain-of-Paying / UPI Velocity Meter */}
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-ink-soft">
              Pain-of-Paying · UPI Velocity Meter
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-3xl font-semibold tabular-nums text-ink">
                {loadingStats || !velocity ? "—" : velocity.score}
              </span>
              <span className="text-xs text-ink-soft">/ 100 bleed score</span>
              {vMeta && (
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${vMeta.badge}`}
                >
                  {vMeta.label}
                </span>
              )}
            </div>
          </div>
          <div className="text-right">
            <p className="text-[11px] uppercase tracking-wide text-ink-soft">
              Saved via pauses
            </p>
            <p className="font-mono text-lg font-semibold text-leaf">
              {formatInr(savedByGuardianInr)}
            </p>
          </div>
        </div>

        <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-paper">
          <div
            className={`h-full rounded-full transition-all duration-500 ${vMeta?.bar ?? "bg-line"}`}
            style={{ width: `${velocity?.score ?? 0}%` }}
          />
        </div>

        {velocity && (
          <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-xl border border-line bg-paper/60 p-2.5">
              <p className="font-mono text-base font-semibold text-ink">
                {velocity.microSpendCount}
              </p>
              <p className="text-[11px] text-ink-soft">taps &lt; ₹500</p>
            </div>
            <div className="rounded-xl border border-line bg-paper/60 p-2.5">
              <p className="font-mono text-base font-semibold text-ink">
                {velocity.lateNightCount}
              </p>
              <p className="text-[11px] text-ink-soft">late-night orders</p>
            </div>
            <div className="rounded-xl border border-line bg-paper/60 p-2.5">
              <p className="font-mono text-base font-semibold text-ink">
                {formatInr(velocity.microSpendTotalInr)}
              </p>
              <p className="text-[11px] text-ink-soft">micro-spend total</p>
            </div>
          </div>
        )}
      </section>

      {/* Bulbul Audio Generator */}
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5">
        <h2 className="text-base font-semibold text-ink">
          Generate your 25-second spoken briefing
        </h2>
        <p className="mt-0.5 text-xs text-ink-soft">
          Cached by ledger snapshot + language + persona (replays cost 0 Indus
          credits).
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setPersona("strict_dad")}
            className={`rounded-xl border p-3 text-left transition ${
              persona === "strict_dad"
                ? "border-signal bg-signal/5 ring-2 ring-signal/20"
                : "border-line bg-paper/50 hover:border-ink/25"
            }`}
          >
            <p className="text-sm font-semibold text-ink">
              Strict Indian Dad
            </p>
            <p className="mt-0.5 text-xs text-ink-soft">
              Witty, firm reality check on Swiggy/chai taps &amp; late-night
              orders.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setPersona("calm_coach")}
            className={`rounded-xl border p-3 text-left transition ${
              persona === "calm_coach"
                ? "border-leaf bg-emerald-50/70 ring-2 ring-leaf/20"
                : "border-line bg-paper/50 hover:border-ink/25"
            }`}
          >
            <p className="text-sm font-semibold text-ink">
              Calm Financial Coach
            </p>
            <p className="mt-0.5 text-xs text-ink-soft">
              Warm, practical weekly takeaway and one tiny rule for next week.
            </p>
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="text-xs font-medium text-ink-soft">
            <span className="sr-only">Briefing language</span>
            <select
              value={language}
              disabled={generating}
              onChange={(e) => setLanguage(e.target.value)}
              className="rounded-xl border border-line bg-paper px-3 py-2.5 text-xs font-semibold text-ink outline-none focus:border-signal"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            disabled={generating}
            onClick={handleGenerate}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-signal px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-signal-ink disabled:opacity-60 sm:flex-none"
          >
            {generating ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Writing &amp; speaking with Bulbul…
              </>
            ) : (
              <>
                <Sparkles className="size-4" aria-hidden="true" />
                Generate Audio Briefing
              </>
            )}
          </button>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}

        {briefing && (
          <div className="mt-4 rounded-xl border border-line bg-paper/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                <Play className="size-3.5 text-signal" aria-hidden="true" />
                {briefing.persona === "strict_dad"
                  ? "Strict Indian Dad"
                  : "Calm Financial Coach"}{" "}
                · <span className="font-mono text-ink-soft">{briefing.speaker}</span>
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                  briefing.cached
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-sky-200 bg-sky-50 text-sky-900"
                }`}
              >
                {briefing.cached ? "Cached · 0 credits" : "Live Bulbul v4 Flash"}
              </span>
            </div>

            {audioUrl ? (
              <audio
                ref={audioRef}
                key={audioUrl}
                controls
                preload="auto"
                playsInline
                className="mt-3 w-full"
                src={audioUrl}
                onError={() =>
                  setAudioError(
                    "Your browser couldn't decode this audio inline. Try the Download MP3 button below.",
                  )
                }
              />
            ) : (
              <p className="mt-3 text-xs text-red-700">
                Could not prepare audio playback for this briefing.
              </p>
            )}

            <div className="mt-2.5 flex flex-wrap items-center gap-3">
              {audioUrl && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setAudioError(null);
                      const el = audioRef.current;
                      if (!el) return;
                      void el.play().catch(() => {
                        setAudioError(
                          "Tap the Play icon on the audio bar above, or use Download MP3.",
                        );
                      });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-paper transition hover:bg-ink/90"
                  >
                    <Play className="size-3" aria-hidden="true" />
                    Play briefing
                  </button>
                  <a
                    href={audioUrl}
                    download={`hisaabguard-${briefing.persona}-${briefing.language}.mp3`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition hover:border-ink/25"
                  >
                    <Download className="size-3" aria-hidden="true" />
                    Download MP3
                  </a>
                </>
              )}
            </div>

            {audioError && (
              <p role="alert" className="mt-2 text-xs text-amber-900">
                {audioError}
              </p>
            )}

            <blockquote className="mt-3 border-l-2 border-signal/40 pl-3 text-sm leading-relaxed text-ink">
              {briefing.script}
            </blockquote>
          </div>
        )}
      </section>

      {/* Recurring Leak Detector */}
      <section className="rounded-2xl border border-line bg-surface shadow-sm">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3.5 sm:px-5">
          <Flame className="size-4 text-signal" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink">
            Silent Leaks Detected ({leaks.length})
          </h2>
        </div>

        {leaks.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-ink-soft sm:px-5">
            No recurring subscriptions or late-night leaks flagged yet.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {leaks.map((leak) => (
              <li
                key={`${leak.merchant}-${leak.kind}`}
                className="flex items-start justify-between gap-3 px-4 py-3.5 text-xs sm:px-5"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-ink">
                    {leak.merchant}{" "}
                    <span className="font-normal text-ink-soft">
                      ({leak.count}× this month)
                    </span>
                  </p>
                  <p className="mt-0.5 text-ink-soft">{leak.reason}</p>
                </div>
                <span className="shrink-0 font-mono font-semibold text-signal-ink">
                  {formatInr(leak.totalInr)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
