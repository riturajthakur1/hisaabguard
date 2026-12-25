import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { CATEGORIES, IMPULSE_RATE_LIMIT } from "@/lib/constants";
import { listCourtroomSessions, saveCourtroomSession } from "@/lib/papapay-db";
import {
  PAPAPAY_LANGUAGES,
  PARENT_PERSONAS,
  type CourtroomSession,
  type CourtroomTurn,
  type PapaPayLanguage,
} from "@/lib/papapay-types";
import { listGoals } from "@/lib/phase2-db";
import { checkRateLimit, rateLimitKey } from "@/lib/rate-limit";
import { SarvamServiceError } from "@/lib/sarvam";
import {
  evaluateCourtroomWithPrism,
  generateParentReply,
  synthesizeParentVoice,
} from "@/lib/sarvam-papapay";
import { jsonError, resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

export const maxDuration = 60;

const LANG_CODES = PAPAPAY_LANGUAGES.map((l) => l.code) as [
  PapaPayLanguage,
  ...PapaPayLanguage[],
];

const startCourtroomSchema = z
  .strictObject({
    itemName: z.string().trim().min(1, "Enter what you want to buy").max(120),
    amountInr: z.number().finite().positive().max(10_000_000),
    category: z.enum(CATEGORIES),
    persona: z.enum(PARENT_PERSONAS).default("strict_dad"),
    language: z.enum(LANG_CODES).default("hi-IN"),
    trapContext: z.string().trim().max(500).optional(),
  })
  .strict();

export async function GET(request: NextRequest) {
  const workspace = resolveWorkspace(request);
  try {
    const [sessions, goals] = await Promise.all([
      listCourtroomSessions(workspace.workspaceId),
      listGoals(workspace.workspaceId),
    ]);

    const totalSavedInr =
      Math.round(sessions.reduce((sum, s) => sum + s.amountSavedInr, 0) * 100) / 100;
    const approvedCount = sessions.filter((s) => s.verdict === "approved").length;
    const rejectedCount = sessions.filter((s) => s.verdict === "rejected").length;

    const response = NextResponse.json(
      {
        sessions,
        totalSavedInr,
        approvedCount,
        rejectedCount,
        goal: goals[0] ?? null,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    console.error("[api/courtroom] GET failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "DB_ERROR", "Could not load courtroom history.");
  }
}

export async function POST(request: NextRequest) {
  const workspace = resolveWorkspace(request);

  const limit = checkRateLimit({
    key: rateLimitKey("courtroom-start", request),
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
      `Too many courtroom sessions. Try again in ${limit.retryAfterSeconds}s.`,
      { ...rateHeaders, "Retry-After": String(limit.retryAfterSeconds) },
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return jsonError(workspace, 400, "INVALID_JSON", "Request body must be valid JSON.", rateHeaders);
  }

  const parsed = startCourtroomSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonError(
      workspace,
      400,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Check your purchase details.",
      rateHeaders,
    );
  }

  const input = parsed.data;
  try {
    const prism = await evaluateCourtroomWithPrism({
      itemName: input.itemName,
      amountInr: input.amountInr,
      category: input.category,
      trapContext: input.trapContext,
      turns: [],
      previousApprovalPct: null,
      turnNumber: 0,
    });

    const openingText = await generateParentReply({
      persona: input.persona,
      language: input.language,
      itemName: input.itemName,
      amountInr: input.amountInr,
      trapContext: input.trapContext,
      turns: [],
      prism,
      stage: "opening",
    });

    const { audioBase64, speaker } = await synthesizeParentVoice({
      text: openingText,
      language: input.language,
      persona: input.persona,
      intensity: prism.pImpulse >= 0.65 ? "angry" : "normal",
    });

    const nowIso = new Date().toISOString();
    const openingTurn: CourtroomTurn = {
      turnNumber: 0,
      role: "parent",
      text: openingText,
      source: "system",
      audioBase64,
      speaker,
      prism,
      createdAt: nowIso,
    };

    const session: CourtroomSession = {
      id: crypto.randomUUID(),
      itemName: input.itemName,
      amountInr: Math.round(input.amountInr * 100) / 100,
      category: input.category,
      persona: input.persona,
      language: input.language,
      trapContext: input.trapContext ?? null,
      turns: [openingTurn],
      approvalPct: prism.approvalPct,
      pImpulse: prism.pImpulse,
      verdict: "active",
      amountSavedInr: 0,
      roastQuote: openingText,
      lastAudioBase64: audioBase64,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await saveCourtroomSession(workspace.workspaceId, session);

    const response = NextResponse.json(
      { session, latestAudioBase64: audioBase64, speaker, prism },
      { status: 201, headers: { "Cache-Control": "no-store", ...rateHeaders } },
    );
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    if (error instanceof SarvamServiceError) {
      return jsonError(workspace, error.status, error.code, error.message, rateHeaders);
    }
    console.error("[api/courtroom] POST failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "INTERNAL_ERROR", "Could not start Papa's Courtroom.", rateHeaders);
  }
}
