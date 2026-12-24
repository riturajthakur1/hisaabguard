import { NextResponse, type NextRequest } from "next/server";
import { LIMITS, VOICE_LANGUAGE_CODES, VOICE_RATE_LIMIT } from "@/lib/constants";
import { insertTransactions } from "@/lib/db";
import { checkRateLimit, rateLimitKey } from "@/lib/rate-limit";
import { voiceLanguageSchema, voiceLogDurationHintSchema } from "@/lib/schemas";
import {
  extractExpensesWithSarvam105B,
  isAllowedAudioMime,
  normalizeAudioMime,
  SarvamServiceError,
  transcribeWithSaaras,
} from "@/lib/sarvam";
import type { ApiErrorBody, VoiceLogResponse, VoiceLanguageCode } from "@/lib/types";
import { jsonError, resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

// Allow Saaras + Sarvam 105B two-step pipeline to finish on Vercel.
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const workspace = resolveWorkspace(request);

  /* 1. Per-IP sliding-window rate limit (credit shield) */
  const limit = checkRateLimit({
    key: rateLimitKey("voice-log", request),
    limit: VOICE_RATE_LIMIT.limit,
    windowMs: VOICE_RATE_LIMIT.windowMs,
  });
  const rateHeaders: Record<string, string> = {
    "X-RateLimit-Limit": String(limit.limit),
    "X-RateLimit-Remaining": String(limit.remaining),
  };
  if (!limit.allowed) {
    const body: ApiErrorBody = {
      error: `Too many voice logs from this device. Try again in ${limit.retryAfterSeconds}s.`,
      code: "RATE_LIMITED",
      retryAfterSeconds: limit.retryAfterSeconds,
    };
    const response = NextResponse.json(body, {
      status: 429,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(limit.retryAfterSeconds),
        ...rateHeaders,
      },
    });
    return withWorkspaceCookie(response, workspace);
  }

  /* 2. Content-type + cheap size pre-checks before buffering the multipart body */
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    return jsonError(
      workspace,
      400,
      "INVALID_CONTENT_TYPE",
      "Send the recording as multipart/form-data with an 'audio' field.",
      rateHeaders,
    );
  }
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > LIMITS.maxMultipartBodyBytes) {
    return jsonError(
      workspace,
      413,
      "AUDIO_TOO_LARGE",
      "Recording is too large. Keep it under 2 MB and 15 seconds.",
      rateHeaders,
    );
  }

  /* 3. Parse and validate the upload */
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError(
      workspace,
      400,
      "INVALID_FORM_DATA",
      "Could not read the uploaded recording. Please try again.",
      rateHeaders,
    );
  }

  const audioField = form.get("audio");
  if (!(audioField instanceof File)) {
    return jsonError(
      workspace,
      400,
      "MISSING_AUDIO",
      "Attach an 'audio' recording file in the multipart form.",
      rateHeaders,
    );
  }
  if (audioField.size === 0) {
    return jsonError(workspace, 400, "EMPTY_AUDIO", "The recording was empty. Please try again.", rateHeaders);
  }
  if (audioField.size > LIMITS.maxAudioBytes) {
    return jsonError(
      workspace,
      413,
      "AUDIO_TOO_LARGE",
      "Recording is too large. Keep it under 2 MB and 15 seconds.",
      rateHeaders,
    );
  }

  const mimeType = normalizeAudioMime(audioField.type || "application/octet-stream");
  if (!isAllowedAudioMime(mimeType)) {
    return jsonError(
      workspace,
      400,
      "UNSUPPORTED_AUDIO_TYPE",
      "Unsupported audio format. Use webm, ogg, mp4/m4a, mp3, wav, aac or flac.",
      rateHeaders,
    );
  }

  const durationRaw = form.get("durationMs");
  if (typeof durationRaw === "string" && durationRaw.trim() !== "") {
    const durationParsed = voiceLogDurationHintSchema.safeParse(Number(durationRaw));
    if (!durationParsed.success) {
      return jsonError(
        workspace,
        400,
        "AUDIO_TOO_LONG",
        "Recording is longer than 15 seconds. Please keep it under 15 seconds.",
        rateHeaders,
      );
    }
  }

  const langRaw = form.get("lang");
  let languageCode: VoiceLanguageCode = "unknown";
  if (typeof langRaw === "string" && langRaw.trim() !== "") {
    const langParsed = voiceLanguageSchema.safeParse(langRaw.trim());
    if (!langParsed.success) {
      return jsonError(
        workspace,
        400,
        "INVALID_LANGUAGE",
        `Unsupported language hint. Use one of: ${VOICE_LANGUAGE_CODES.join(", ")}.`,
        rateHeaders,
      );
    }
    languageCode = langParsed.data;
  }

  /* 4. Live Sarvam pipeline: Saaras (STT) -> Sarvam 105B (structured extraction) */
  try {
    const audioBytes = new Uint8Array(await audioField.arrayBuffer());
    const stt = await transcribeWithSaaras({
      audio: audioBytes,
      mimeType,
      languageCode,
    });

    if (!stt.transcript) {
      return jsonError(
        workspace,
        422,
        "EMPTY_TRANSCRIPT",
        "Saaras could not hear any words. Please record again a little closer to the mic.",
        rateHeaders,
      );
    }

    const expenses = await extractExpensesWithSarvam105B(stt.transcript);

    const saved = await insertTransactions(
      workspace.workspaceId,
      expenses.map((expense) => ({
        merchant: expense.merchant,
        amountInr: expense.amountInr,
        category: expense.category,
        paymentMode: expense.paymentMode,
        source: "voice" as const,
        transcript: stt.transcript,
        note: null,
        spentAt: new Date().toISOString(),
      })),
    );

    const body: VoiceLogResponse = {
      transcript: stt.transcript,
      languageCode: stt.languageCode,
      transactions: saved,
      savedIds: saved.map((transaction) => transaction.id),
    };
    const response = NextResponse.json(body, {
      status: 200,
      headers: { "Cache-Control": "no-store", ...rateHeaders },
    });
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    if (error instanceof SarvamServiceError) {
      const headers = error.retryAfterSeconds
        ? { ...rateHeaders, "Retry-After": String(error.retryAfterSeconds) }
        : rateHeaders;
      return jsonError(workspace, error.status, error.code, error.message, headers);
    }
    console.error(
      "[api/voice-log] unexpected error:",
      error instanceof Error ? error.message : "unknown error",
    );
    return jsonError(
      workspace,
      500,
      "INTERNAL_ERROR",
      "Something went wrong while saving that recording. Please try again.",
      rateHeaders,
    );
  }
}
