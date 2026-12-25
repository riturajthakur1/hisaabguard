import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { analyzeSpending, buildLedgerSnapshotKey } from "@/lib/analytics";
import { findCachedBriefing, saveBriefing } from "@/lib/briefing-db";
import { sha256Hex } from "@/lib/cache";
import { getDbMode, listTransactions } from "@/lib/db";
import { listImpulseChecks } from "@/lib/phase2-db";
import { checkRateLimit, rateLimitKey } from "@/lib/rate-limit";
import { SarvamServiceError } from "@/lib/sarvam";
import {
  BRIEFING_LANGUAGES,
  generateBriefingScript,
  synthesizeWithBulbul,
  type BriefingLanguageCode,
} from "@/lib/sarvam-phase3";
import { jsonError, resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

export const maxDuration = 60;

const BRIEFING_RATE_LIMIT = {
  limit: 8,
  windowMs: 5 * 60 * 1000,
};

const LANG_CODES = BRIEFING_LANGUAGES.map((l) => l.code) as [
  BriefingLanguageCode,
  ...BriefingLanguageCode[],
];

const briefingRequestSchema = z
  .strictObject({
    language: z.enum(LANG_CODES).default("hi-IN"),
    persona: z.enum(["calm_coach", "strict_dad"]).default("strict_dad"),
  })
  .strict();

export async function GET(request: NextRequest) {
  const workspace = resolveWorkspace(request);
  try {
    const [transactions, checks] = await Promise.all([
      listTransactions(workspace.workspaceId),
      listImpulseChecks(workspace.workspaceId),
    ]);
    const { velocity, leaks } = analyzeSpending(transactions);
    const savedByGuardianInr =
      Math.round(checks.reduce((sum, c) => sum + c.amountSavedInr, 0) * 100) / 100;

    const response = NextResponse.json(
      { velocity, leaks, savedByGuardianInr, dbMode: getDbMode() },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    console.error("[api/weekly-briefing] GET failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "DB_ERROR", "Could not analyze spending right now.");
  }
}

export async function POST(request: NextRequest) {
  const workspace = resolveWorkspace(request);

  const limit = checkRateLimit({
    key: rateLimitKey("weekly-briefing", request),
    limit: BRIEFING_RATE_LIMIT.limit,
    windowMs: BRIEFING_RATE_LIMIT.windowMs,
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
      `Too many briefing requests. Try again in ${limit.retryAfterSeconds}s.`,
      { ...rateHeaders, "Retry-After": String(limit.retryAfterSeconds) },
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return jsonError(workspace, 400, "INVALID_JSON", "Request body must be valid JSON.", rateHeaders);
  }

  const parsed = briefingRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonError(
      workspace,
      400,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid briefing options.",
      rateHeaders,
    );
  }

  const { language, persona } = parsed.data;
  try {
    const [transactions, checks] = await Promise.all([
      listTransactions(workspace.workspaceId),
      listImpulseChecks(workspace.workspaceId),
    ]);

    const { velocity, leaks } = analyzeSpending(transactions);
    const savedByGuardianInr =
      Math.round(checks.reduce((sum, c) => sum + c.amountSavedInr, 0) * 100) / 100;

    const ledgerHash = sha256Hex(buildLedgerSnapshotKey(velocity, leaks, savedByGuardianInr));

    // 1. Check SHA-256 audio cache first (0 credits on replay!)
    const cached = await findCachedBriefing(workspace.workspaceId, ledgerHash, language, persona);
    if (cached) {
      const response = NextResponse.json(
        {
          cached: true,
          language: cached.language,
          persona: cached.persona,
          speaker: cached.speaker,
          script: cached.scriptText,
          audioBase64: cached.audioBase64,
          velocity,
          leaks,
          savedByGuardianInr,
        },
        { status: 200, headers: { "Cache-Control": "no-store", ...rateHeaders } },
      );
      return withWorkspaceCookie(response, workspace);
    }

    // 2. Generate <=450-char script with Sarvam 105B
    const script = await generateBriefingScript({
      language,
      persona,
      velocity,
      leaks,
      savedByGuardianInr,
    });

    // 3. Synthesize MP3 audio with Bulbul v4 Flash
    const { audioBase64, speaker } = await synthesizeWithBulbul({
      text: script,
      language,
      persona,
    });

    // 4. Persist to cache
    await saveBriefing(workspace.workspaceId, {
      ledgerHash,
      language,
      persona,
      scriptText: script,
      leaks,
      velocity,
      audioBase64,
      speaker,
    });

    const response = NextResponse.json(
      {
        cached: false,
        language,
        persona,
        speaker,
        script,
        audioBase64,
        velocity,
        leaks,
        savedByGuardianInr,
      },
      { status: 200, headers: { "Cache-Control": "no-store", ...rateHeaders } },
    );
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    if (error instanceof SarvamServiceError) {
      return jsonError(workspace, error.status, error.code, error.message, rateHeaders);
    }
    console.error("[api/weekly-briefing] POST failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "INTERNAL_ERROR", "Could not generate Bulbul audio briefing.", rateHeaders);
  }
}
