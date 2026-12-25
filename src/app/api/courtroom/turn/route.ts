import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { IMPULSE_RATE_LIMIT, LIMITS } from "@/lib/constants";
import { getCourtroomSession, listCourtroomSessions, saveCourtroomSession } from "@/lib/papapay-db";
import type { CourtroomTurn, CourtroomVerdict } from "@/lib/papapay-types";
import { incrementPrimaryGoalSavings, listGoals } from "@/lib/phase2-db";
import { checkRateLimit, rateLimitKey } from "@/lib/rate-limit";
import {
  isAllowedAudioMime,
  normalizeAudioMime,
  SarvamServiceError,
  transcribeWithSaaras,
} from "@/lib/sarvam";
import {
  evaluateCourtroomWithPrism,
  extractPitchFromExcuse,
  generateParentReply,
  synthesizeParentVoice,
} from "@/lib/sarvam-papapay";
import { jsonError, resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

export const maxDuration = 60;

const textTurnSchema = z
  .strictObject({
    sessionId: z.uuid("Invalid sessionId"),
    excuseText: z.string().trim().min(2, "Say or type your excuse first").max(400),
  })
  .strict();

export async function POST(request: NextRequest) {
  const workspace = resolveWorkspace(request);

  const limit = checkRateLimit({
    key: rateLimitKey("courtroom-turn", request),
    limit: IMPULSE_RATE_LIMIT.limit,
    windowMs: IMPULSE_RATE_LIMIT.windowMs,
  });
  const rateHeaders: Record<string, string> = {
    "X-RateLimit-Limit": String(limit.limit),
    "X-RateLimit-Remaining": String(limit.remaining),
  };
  if (!limit.allowed) {
    return jsonError(
      workspace,
      429,
      "RATE_LIMITED",
      `Too many courtroom turns. Try again in ${limit.retryAfterSeconds}s.`,
      { ...rateHeaders, "Retry-After": String(limit.retryAfterSeconds) },
    );
  }

  let sessionId = "";
  let excuseText = "";
  let source: "voice" | "text" = "text";

  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();

  try {
    if (contentType.startsWith("multipart/form-data")) {
      const form = await request.formData();
      sessionId = String(form.get("sessionId") ?? "").trim();
      if (!z.uuid().safeParse(sessionId).success) {
        return jsonError(workspace, 400, "VALIDATION_ERROR", "Invalid sessionId.", rateHeaders);
      }

      const audio = form.get("audio");
      if (!(audio instanceof File) || audio.size === 0) {
        return jsonError(workspace, 400, "MISSING_AUDIO", "Attach a voice recording.", rateHeaders);
      }
      if (audio.size > LIMITS.maxAudioBytes) {
        return jsonError(workspace, 413, "AUDIO_TOO_LARGE", "Keep your excuse under 15s / 2 MB.", rateHeaders);
      }
      const mime = normalizeAudioMime(audio.type || "audio/webm");
      if (!isAllowedAudioMime(mime)) {
        return jsonError(workspace, 400, "UNSUPPORTED_AUDIO_TYPE", "Unsupported audio format.", rateHeaders);
      }

      const sessionPreview = await getCourtroomSession(workspace.workspaceId, sessionId);
      if (!sessionPreview) {
        return jsonError(workspace, 404, "NOT_FOUND", "Courtroom session not found.", rateHeaders);
      }

      const bytes = new Uint8Array(await audio.arrayBuffer());
      const stt = await transcribeWithSaaras({
        audio: bytes,
        mimeType: mime,
        languageCode: sessionPreview.language,
      });
      if (!stt.transcript) {
        return jsonError(
          workspace,
          422,
          "EMPTY_TRANSCRIPT",
          "Saaras couldn't hear you clearly — speak closer to the mic or type your excuse.",
          rateHeaders,
        );
      }
      excuseText = stt.transcript.slice(0, 400);
      source = "voice";
    } else {
      let raw: unknown;
      try {
        raw = await request.json();
      } catch {
        return jsonError(workspace, 400, "INVALID_JSON", "Request body must be valid JSON.", rateHeaders);
      }
      const parsed = textTurnSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonError(
          workspace,
          400,
          "VALIDATION_ERROR",
          parsed.error.issues[0]?.message ?? "Invalid excuse.",
          rateHeaders,
        );
      }
      sessionId = parsed.data.sessionId;
      excuseText = parsed.data.excuseText;
    }

    const session = await getCourtroomSession(workspace.workspaceId, sessionId);
    if (!session) {
      return jsonError(workspace, 404, "NOT_FOUND", "Courtroom session not found.", rateHeaders);
    }
    if (session.verdict !== "active") {
      return jsonError(
        workspace,
        409,
        "SESSION_CLOSED",
        `This courtroom case is already ${session.verdict}. Start a new case.`,
        rateHeaders,
      );
    }

    const userTurnsSoFar = session.turns.filter((t) => t.role === "user").length;
    const nextTurnNumber = userTurnsSoFar + 1;
    const nowIso = new Date().toISOString();

    const userTurn: CourtroomTurn = {
      turnNumber: nextTurnNumber,
      role: "user",
      text: excuseText,
      source,
      createdAt: nowIso,
    };

    const updatedTurns = [...session.turns, userTurn];

    // If this started as a 1-tap Open Court (no item/₹ yet), extract it directly from user speech!
    let itemName = session.itemName;
    let amountInr = session.amountInr;
    let category = session.category;
    if (amountInr <= 0 || itemName === "Pending confession") {
      const extracted = await extractPitchFromExcuse(excuseText);
      if (extracted.itemName) itemName = extracted.itemName;
      if (extracted.amountInr > 0) amountInr = extracted.amountInr;
      if (extracted.category !== "Other" || category === "Other") {
        category = extracted.category;
      }
    }

    // 1. Score the full conversation via Sarvam Prism (~100 ms calibrated probabilities)
    const prism = await evaluateCourtroomWithPrism({
      itemName,
      amountInr,
      category,
      trapContext: session.trapContext,
      turns: updatedTurns,
      previousApprovalPct: session.approvalPct,
      turnNumber: nextTurnNumber,
    });

    // 2. Decide whether the case closes now or continues (let conversation breathe up to 5 turns!)
    let verdict: CourtroomVerdict = "active";
    if (amountInr > 0) {
      if (prism.approvalPct >= 82 && nextTurnNumber >= 2) {
        verdict = "approved";
      } else if (nextTurnNumber >= 5) {
        verdict = prism.approvalPct >= 60 ? "approved" : "rejected";
      } else if (nextTurnNumber >= 3 && prism.approvalPct <= 16) {
        verdict = "rejected";
      }
    } else if (nextTurnNumber >= 5) {
      verdict = prism.approvalPct >= 65 ? "approved" : "rejected";
    }

    const stage =
      verdict === "approved"
        ? "final_approve"
        : verdict === "rejected"
          ? "final_reject"
          : "rebuttal";

    // Pull real family memory (active Savings Goal + recently blocked buys)
    const [goals, pastSessions] = await Promise.all([
      listGoals(workspace.workspaceId).catch(() => []),
      listCourtroomSessions(workspace.workspaceId).catch(() => []),
    ]);
    const topGoal = goals[0] ?? null;
    const recentRejected = pastSessions
      .filter((s) => s.id !== session.id && s.verdict === "rejected" && s.amountInr > 0)
      .slice(0, 2)
      .map((s) => `${s.itemName} (₹${Math.round(s.amountInr)})`);

    // 3. Generate deeply in-character parent reply with FULL multi-turn history
    const replyText = await generateParentReply({
      persona: session.persona,
      language: session.language,
      itemName,
      amountInr,
      trapContext:
        amountInr <= 0
          ? "User hasn't stated the exact ₹ price yet — demand the exact price plainly."
          : session.trapContext,
      familyMemory: {
        goalName: topGoal?.name ?? null,
        goalSavedInr: topGoal?.savedInr ?? 0,
        goalTargetInr: topGoal?.targetInr ?? 0,
        recentRejected,
      },
      turns: updatedTurns,
      prism,
      stage,
    });

    // 4. Synthesize MP3 audio via Bulbul v4 Flash
    const { audioBase64, speaker } = await synthesizeParentVoice({
      text: replyText,
      language: session.language,
      persona: session.persona,
      intensity: prism.pImpulse >= 0.65 || stage === "final_reject" ? "angry" : "normal",
    });

    const parentTurn: CourtroomTurn = {
      turnNumber: nextTurnNumber,
      role: "parent",
      text: replyText,
      source: "system",
      audioBase64,
      speaker,
      prism,
      createdAt: new Date().toISOString(),
    };

    const amountSavedInr = verdict === "rejected" && amountInr > 0 ? amountInr : 0;
    const savedSession = {
      ...session,
      itemName,
      amountInr,
      category,
      turns: [...updatedTurns, parentTurn],
      approvalPct: prism.approvalPct,
      pImpulse: prism.pImpulse,
      verdict,
      amountSavedInr,
      roastQuote: replyText,
      lastAudioBase64: audioBase64,
      updatedAt: new Date().toISOString(),
    };

    await saveCourtroomSession(workspace.workspaceId, savedSession);

    // If Papa rejected the impulse purchase, automatically bank ₹X into primary Savings Goal!
    let updatedGoal = null;
    if (verdict === "rejected" && amountSavedInr > 0) {
      try {
        updatedGoal = await incrementPrimaryGoalSavings(workspace.workspaceId, amountSavedInr);
      } catch {
        // Non-fatal if goals table unavailable in offline dev.
      }
    }

    const response = NextResponse.json(
      {
        session: savedSession,
        transcript: source === "voice" ? excuseText : null,
        latestAudioBase64: audioBase64,
        speaker,
        prism,
        updatedGoal,
      },
      { status: 200, headers: { "Cache-Control": "no-store", ...rateHeaders } },
    );
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    if (error instanceof SarvamServiceError) {
      return jsonError(workspace, error.status, error.code, error.message, rateHeaders);
    }
    console.error("[api/courtroom/turn] POST failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "INTERNAL_ERROR", "Could not process courtroom turn.", rateHeaders);
  }
}
