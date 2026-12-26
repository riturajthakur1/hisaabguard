import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { CATEGORIES, IMPULSE_RATE_LIMIT } from "@/lib/constants";
import { getXrayAudit, listCourtroomSessions, saveCourtroomSession } from "@/lib/papapay-db";
import {
  PAPAPAY_LANGUAGES,
  PARENT_PERSONAS,
  type CourtroomSession,
  type CourtroomTurn,
  type PapaPayLanguage,
  type XrayAudit,
} from "@/lib/papapay-types";
import { listGoals } from "@/lib/phase2-db";
import { checkRateLimit, rateLimitKey } from "@/lib/rate-limit";
import { SarvamServiceError } from "@/lib/sarvam";
import {
  evaluateCourtroomWithPrism,
  generateParentReply,
  getOpenCourtGreeting,
  shouldFastApproveNecessity,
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
    xrayId: z.uuid("Invalid xrayId").optional(),
    itemName: z.string().trim().min(1).max(120).optional(),
    amountInr: z.number().finite().positive().max(10_000_000).optional(),
    category: z.enum(CATEGORIES).optional(),
    persona: z.enum(PARENT_PERSONAS).default("strict_dad"),
    language: z.enum(LANG_CODES).default("hi-IN"),
    trapContext: z.string().trim().max(1500).optional(),
  })
  .strict();

function buildXrayTrapContext(audit: XrayAudit): string {
  const lines: string[] = [
    `Trap X-Ray Audit (${audit.mode === "emi" ? "No-Cost EMI Math" : "Checkout Screenshot Scan"}) — Severity: ${audit.trapSeverity}`,
    `Item: ${audit.title}`,
    `Sticker price: ₹${Math.round(audit.stickerPriceInr)} | Hidden extra cost: +₹${Math.round(audit.hiddenExtraInr)} | True total: ₹${Math.round(audit.trueTotalInr)}`,
  ];

  if (audit.mode === "emi" && audit.emiBreakdown) {
    const e = audit.emiBreakdown;
    lines.push(
      `EMI Breakdown: ${e.tenureMonths} mo @ ${e.annualInterestPct}% p.a. | Monthly EMI ₹${Math.round(e.monthlyEmiInr)} | Bank interest ₹${Math.round(e.totalBankInterestInr)} + 18% GST on interest ₹${Math.round(e.gstOnInterestInr)} | Processing fee ₹${Math.round(e.processingFeeInr)} + GST ₹${Math.round(e.gstOnProcessingFeeInr)} | Forfeited cash discount ₹${Math.round(e.forfeitedCashDiscountInr)} | Effective APR ~${e.approxEffectiveAprPct}%`,
    );
  }

  if (audit.darkPatterns.length > 0) {
    lines.push("CCPA Dark Patterns Flagged:");
    for (const dp of audit.darkPatterns) {
      lines.push(`- ${dp.label} (+₹${Math.round(dp.amountInr)}): ${dp.evidence}`);
    }
  }

  return lines.join("\n").slice(0, 1500);
}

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

    const wantLatest = request.nextUrl.searchParams.get("latest") === "1";
    const latestActive = wantLatest
      ? (sessions.find(
          (s) =>
            s.verdict === "active" &&
            Date.now() - new Date(s.updatedAt).getTime() < 30 * 60 * 1000,
        ) ?? null)
      : null;

    const response = NextResponse.json(
      {
        sessions,
        ...(wantLatest ? { latestSession: latestActive } : {}),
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
    let resolvedItem = input.itemName ?? "Pending confession";
    let resolvedAmount = input.amountInr ? Math.round(input.amountInr * 100) / 100 : 0;
    let resolvedCategory = input.category ?? "Other";
    let resolvedTrapContext: string | undefined = input.trapContext;

    if (input.xrayId) {
      const audit = await getXrayAudit(workspace.workspaceId, input.xrayId);
      if (!audit) {
        return jsonError(
          workspace,
          404,
          "XRAY_NOT_FOUND",
          "X-Ray audit not found in this workspace.",
          rateHeaders,
        );
      }
      resolvedItem = audit.title;
      resolvedAmount = Math.round(audit.trueTotalInr * 100) / 100;
      resolvedCategory = "Shopping";
      resolvedTrapContext = buildXrayTrapContext(audit);
    }

    const isOpenCourt = !input.xrayId && (!input.itemName || !input.amountInr);

    let prism;
    let openingText: string;
    let fastApproved = false;

    if (isOpenCourt) {
      // 1-Tap Open Court: Papa picks up immediately in anger, zero form required!
      prism = {
        approvalPct: 25,
        approvalDelta: 0,
        pImpulse: 0.75,
        excuseQualityScore: 0.5,
        recommendedVerdict: "interrogate_more" as const,
        verdictProbabilities: { reject: 0.45, interrogate_more: 0.5, approve: 0.05 },
        latencyMs: 0,
      };
      openingText = getOpenCourtGreeting(input.persona, input.language);
    } else {
      prism = await evaluateCourtroomWithPrism({
        itemName: resolvedItem,
        amountInr: resolvedAmount,
        category: resolvedCategory,
        trapContext: resolvedTrapContext,
        turns: [],
        previousApprovalPct: null,
        turnNumber: 0,
      });

      fastApproved = shouldFastApproveNecessity({
        prism,
        trapContext: resolvedTrapContext,
        amountInr: resolvedAmount,
      });

      const [goals, pastSessions] = await Promise.all([
        listGoals(workspace.workspaceId).catch(() => []),
        listCourtroomSessions(workspace.workspaceId).catch(() => []),
      ]);
      const topGoal = goals[0] ?? null;
      const recentRejected = pastSessions
        .filter((s) => s.verdict === "rejected" && s.amountInr > 0)
        .slice(0, 2)
        .map((s) => `${s.itemName} (₹${Math.round(s.amountInr)})`);

      openingText = await generateParentReply({
        persona: input.persona,
        language: input.language,
        itemName: resolvedItem,
        amountInr: resolvedAmount,
        trapContext: resolvedTrapContext,
        familyMemory: fastApproved
          ? null
          : {
              goalName: topGoal?.name ?? null,
              goalSavedInr: topGoal?.savedInr ?? 0,
              goalTargetInr: topGoal?.targetInr ?? 0,
              recentRejected,
            },
        turns: [],
        prism,
        stage: fastApproved ? "final_approve" : "opening",
      });
    }

    const { audioBase64, speaker } = await synthesizeParentVoice({
      text: openingText,
      language: input.language,
      persona: input.persona,
      intensity: !fastApproved && (isOpenCourt || prism.pImpulse >= 0.72) ? "angry" : "normal",
    });

    const nowIso = new Date().toISOString();
    const openingTurn: CourtroomTurn = {
      turnNumber: 0,
      role: "parent",
      text: openingText,
      source: "system",
      audioBase64,
      speaker,
      prism: isOpenCourt ? null : prism,
      createdAt: nowIso,
    };

    const session: CourtroomSession = {
      id: crypto.randomUUID(),
      itemName: resolvedItem,
      amountInr: resolvedAmount,
      category: resolvedCategory,
      persona: input.persona,
      language: input.language,
      trapContext: resolvedTrapContext ?? null,
      turns: [openingTurn],
      approvalPct: fastApproved ? Math.max(prism.approvalPct, 85) : prism.approvalPct,
      pImpulse: prism.pImpulse,
      verdict: fastApproved ? "approved" : "active",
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
