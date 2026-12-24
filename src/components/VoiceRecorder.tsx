"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Check, LoaderCircle, Mic, RotateCcw, Square } from "lucide-react";
import {
  LIMITS,
  VOICE_LANGUAGE_CODES,
  VOICE_LANGUAGE_LABELS,
} from "@/lib/constants";
import { formatClock, formatInr } from "@/lib/format";
import type { VoiceLanguageCode, VoiceLogResponse } from "@/lib/types";

type RecorderStatus = "idle" | "requesting" | "recording" | "processing" | "done";

interface VoiceRecorderProps {
  /** true when the server reports SARVAM_API_KEY configured, null while checking. */
  voiceConfigured: boolean | null;
  /** Called after rows are persisted so the dashboard can refresh its ledger. */
  onSaved: () => void | Promise<void>;
}

const SAMPLE_PHRASES = [
  "240 ka Swiggy aur 80 auto",
  "Dedh sau ka chai aur samosa",
  "1.5k ka Jio recharge",
] as const;

const PREFERRED_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
] as const;

function baseMime(mime: string): string {
  return (mime.split(";")[0] ?? "").trim().toLowerCase();
}

function extensionForMime(mime: string): string {
  switch (baseMime(mime)) {
    case "audio/webm":
      return "webm";
    case "audio/mp4":
    case "audio/m4a":
    case "audio/x-m4a":
      return "m4a";
    case "audio/ogg":
    case "audio/opus":
      return "ogg";
    case "audio/mpeg":
    case "audio/mp3":
      return "mp3";
    case "audio/wav":
    case "audio/x-wav":
      return "wav";
    default:
      return "webm";
  }
}

function describeMicError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Microphone access was blocked. Allow mic access for this site in your browser settings, then try again.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No microphone was found on this device. You can add the expense manually instead.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "The microphone is busy in another app. Close it and try again.";
  }
  return "Couldn't start the microphone. Check your browser permissions and try again.";
}

/**
 * 15-second voice capture -> POST /api/voice-log (Saaras STT + Sarvam 105B parse).
 * Handles permission errors, oversize clips, rate limits and unconfigured servers
 * with plain-language, non-technical messages. Audio is never stored.
 */
export default function VoiceRecorder({ voiceConfigured, onSaved }: VoiceRecorderProps) {
  const [status, setStatus] = useState<RecorderStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [lang, setLang] = useState<VoiceLanguageCode>("unknown");
  const [result, setResult] = useState<VoiceLogResponse | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const autoStopRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const languageAtStartRef = useRef<VoiceLanguageCode>(lang);

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (autoStopRef.current !== null) {
      window.clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
  }, []);

  const releaseStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      clearTimers();
      const recorder = recorderRef.current;
      if (recorder) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
        if (recorder.state !== "inactive") {
          try {
            recorder.stop();
          } catch {
            // Recorder already stopped; nothing to clean up.
          }
        }
        recorderRef.current = null;
      }
      releaseStream();
    };
  }, [clearTimers, releaseStream]);

  const uploadRecording = useCallback(
    async (blob: Blob, durationMs: number, language: VoiceLanguageCode) => {
      if (blob.size === 0) {
        setError("That recording came back empty. Try again, a little closer to the mic.");
        setStatus("idle");
        return;
      }
      if (blob.size > LIMITS.maxAudioBytes) {
        setError("That clip is larger than 2 MB. Keep recordings under 15 seconds and try again.");
        setStatus("idle");
        return;
      }

      setStatus("processing");
      const mime = baseMime(blob.type) || "audio/webm";

      try {
        const form = new FormData();
        form.append(
          "audio",
          new File([blob], `expense-${Date.now()}.${extensionForMime(mime)}`, { type: mime }),
        );
        form.append("durationMs", String(Math.round(durationMs)));
        form.append("lang", language);

        const response = await fetch("/api/voice-log", { method: "POST", body: form });
        const data: unknown = await response.json().catch(() => null);

        if (!response.ok) {
          const message =
            (data as { error?: string } | null)?.error ??
            `Voice logging failed (HTTP ${response.status}). Please try again.`;
          setError(message);
          setStatus("idle");
          return;
        }

        setResult(data as VoiceLogResponse);
        setElapsedMs(0);
        setStatus("done");
        await onSaved();
      } catch {
        setError("Network error — couldn't reach the server. Check your connection and try again.");
        setStatus("idle");
      }
    },
    [onSaved],
  );

  const startRecording = useCallback(async () => {
    setError(null);
    setResult(null);
    setElapsedMs(0);
    cancelledRef.current = false;

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setError(
        "This browser can't record audio here. Try Chrome or Safari over HTTPS, or add the expense manually.",
      );
      return;
    }

    setStatus("requesting");

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (micError) {
      setError(describeMicError(micError));
      setStatus("idle");
      return;
    }

    const mimeType = PREFERRED_MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      setError("Couldn't start recording in this browser. Add the expense manually instead.");
      setStatus("idle");
      return;
    }

    streamRef.current = stream;
    recorderRef.current = recorder;
    chunksRef.current = [];

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
    };
    recorder.onerror = () => {
      cancelledRef.current = true;
      clearTimers();
      releaseStream();
      recorderRef.current = null;
      setError("The recording stopped unexpectedly. Please try again.");
      setStatus("idle");
    };
    recorder.onstop = () => {
      clearTimers();
      releaseStream();
      recorderRef.current = null;
      if (cancelledRef.current) {
        chunksRef.current = [];
        return;
      }
      const duration = Math.min(
        Date.now() - startedAtRef.current,
        LIMITS.maxAudioDurationMs + LIMITS.audioDurationGraceMs,
      );
      const recordedMime = baseMime(recorder.mimeType || mimeType) || "audio/webm";
      const blob = new Blob(chunksRef.current, { type: recordedMime });
      chunksRef.current = [];
      void uploadRecording(blob, duration, languageAtStartRef.current);
    };

    languageAtStartRef.current = lang;
    startedAtRef.current = Date.now();
    recorder.start(250);
    setStatus("recording");

    timerRef.current = window.setInterval(() => {
      setElapsedMs(Math.min(Date.now() - startedAtRef.current, LIMITS.maxAudioDurationMs));
    }, 200);

    autoStopRef.current = window.setTimeout(() => {
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        setElapsedMs(LIMITS.maxAudioDurationMs);
        recorderRef.current.stop();
      }
    }, LIMITS.maxAudioDurationMs);
  }, [clearTimers, lang, releaseStream, uploadRecording]);

  const stopRecording = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    clearTimers();
    setElapsedMs(Math.min(Date.now() - startedAtRef.current, LIMITS.maxAudioDurationMs));
    setStatus("processing");
    recorder.stop();
  }, [clearTimers]);

  const cancelRecording = useCallback(() => {
    cancelledRef.current = true;
    clearTimers();
    const recorder = recorderRef.current;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          // Already stopped.
        }
      }
    }
    recorderRef.current = null;
    releaseStream();
    chunksRef.current = [];
    setElapsedMs(0);
    setStatus("idle");
  }, [clearTimers, releaseStream]);

  const reset = useCallback(() => {
    setResult(null);
    setError(null);
    setElapsedMs(0);
    setStatus("idle");
  }, []);

  const isRecording = status === "recording";
  const isBusy = status === "requesting" || status === "processing";
  const controlsLocked = isBusy || isRecording || status === "done";
  const canStart = voiceConfigured === true && !controlsLocked;

  const idleCaption =
    voiceConfigured === null
      ? "Checking the voice service…"
      : voiceConfigured
        ? "Tap to record up to 15 seconds. Speak naturally — Hinglish works best."
        : "Live voice is off on this server. Add SARVAM_API_KEY to turn on Saaras + Sarvam 105B.";

  return (
    <section
      aria-labelledby="voice-panel-title"
      className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="voice-panel-title" className="text-base font-semibold tracking-tight text-ink">
            Speak your expense
          </h2>
          <p className="mt-0.5 text-sm text-ink-soft">
            Saaras transcribes. Sarvam 105B splits each item and files it in your ledger.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-ink-soft">
          <span className="sr-only">Spoken language hint</span>
          <select
            value={lang}
            onChange={(event) => setLang(event.target.value as VoiceLanguageCode)}
            disabled={controlsLocked}
            className="rounded-lg border border-line bg-paper px-2.5 py-1.5 text-xs font-medium text-ink shadow-sm outline-none transition focus-visible:border-signal focus-visible:ring-2 focus-visible:ring-signal/25 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {VOICE_LANGUAGE_CODES.map((code) => (
              <option key={code} value={code}>
                {VOICE_LANGUAGE_LABELS[code]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {status === "done" && result ? (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
            <span className="flex size-5 items-center justify-center rounded-full bg-emerald-600 text-white">
              <Check className="size-3" strokeWidth={3} aria-hidden="true" />
            </span>
            Saved to ledger
          </div>
          <blockquote className="mt-2.5 border-l-2 border-emerald-600/35 pl-3 text-sm italic text-ink-soft">
            “{result.transcript}”
          </blockquote>
          <ul className="mt-3 space-y-2">
            {result.transactions.map((transaction) => (
              <li
                key={transaction.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-line/80 bg-surface px-3 py-2"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-ink">
                    {transaction.merchant}
                  </span>
                  <span className="block text-xs text-ink-soft">
                    {transaction.category} · {transaction.paymentMode.toUpperCase()}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-ink">
                  {formatInr(transaction.amountInr)}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-ink-soft">
              {result.transactions.length}{" "}
              {result.transactions.length === 1 ? "expense" : "expenses"} logged by voice
            </span>
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink shadow-sm transition hover:border-ink/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal/35"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Log another
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-col items-center rounded-xl border border-line bg-paper/60 px-4 py-6 text-center">
          {isRecording ? (
            <>
              <div className="relative flex size-20 items-center justify-center">
                <span
                  aria-hidden="true"
                  className="hg-rec-ring absolute inset-0 rounded-full border-2 border-signal"
                />
                <span
                  aria-hidden="true"
                  className="hg-rec-ring hg-rec-ring-delay absolute inset-0 rounded-full border-2 border-signal"
                />
                <button
                  type="button"
                  onClick={stopRecording}
                  aria-label="Stop recording and save expense"
                  className="relative flex size-16 items-center justify-center rounded-full bg-signal text-white shadow-lg shadow-signal/30 transition hover:bg-signal-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-signal/35"
                >
                  <Square className="size-5 fill-current" aria-hidden="true" />
                </button>
              </div>
              <p
                className="mt-4 font-mono text-2xl font-semibold tabular-nums tracking-tight text-ink"
                aria-live="off"
              >
                {formatClock(elapsedMs)}{" "}
                <span className="text-sm font-normal text-ink-soft">/ 00:15</span>
              </p>
              <p className="mt-1 text-sm text-ink-soft" role="status" aria-live="polite">
                Listening… tap stop when you&apos;re done.
              </p>
              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={stopRecording}
                  className="rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-paper shadow-sm transition hover:bg-ink/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal/40"
                >
                  Stop &amp; save
                </button>
                <button
                  type="button"
                  onClick={cancelRecording}
                  className="rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink-soft transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal/35"
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={startRecording}
                disabled={!canStart}
                aria-label="Start recording an expense"
                className="flex size-20 items-center justify-center rounded-full bg-signal text-white shadow-lg shadow-signal/25 transition hover:bg-signal-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-signal/35 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-500 disabled:shadow-none"
              >
                {isBusy ? (
                  <LoaderCircle className="size-7 animate-spin" aria-hidden="true" />
                ) : (
                  <Mic className="size-7" aria-hidden="true" />
                )}
              </button>
              <p className="mt-4 max-w-sm text-sm text-ink-soft" role="status" aria-live="polite">
                {status === "requesting"
                  ? "Waiting for microphone permission…"
                  : status === "processing"
                    ? "Saaras is transcribing, then Sarvam 105B splits the items…"
                    : idleCaption}
              </p>
              {status === "idle" && voiceConfigured === true && (
                <p className="mt-1 text-xs text-ink-soft/80">
                  Audio is sent only for this request and is never stored.
                </p>
              )}
            </>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1">{error}</p>
          <button
            type="button"
            onClick={() => setError(null)}
            className="shrink-0 text-xs font-semibold underline underline-offset-2 hover:text-red-900"
          >
            Dismiss
          </button>
        </div>
      )}

      {status === "idle" && !result && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
            Try saying
          </span>
          {SAMPLE_PHRASES.map((phrase) => (
            <span
              key={phrase}
              className="rounded-full border border-line bg-paper px-2.5 py-1 text-xs text-ink/85"
            >
              “{phrase}”
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
