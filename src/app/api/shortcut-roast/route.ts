import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { sha256Hex, sniffReceiptMime } from "@/lib/cache";
import { LIMITS, RECEIPT_RATE_LIMIT } from "@/lib/constants";
import {
  findXrayByHash,
  listCourtroomSessions,
  saveCourtroomSession,
  saveXrayAudit,
} from "@/lib/papapay-db";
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
  auditDarkPatternsWith105B,
  evaluateCourtroomWithPrism,
  generateParentReply,
  scoreTrapSeverityWithPrism,
  shouldFastApproveNecessity,
  synthesizeParentVoice,
} from "@/lib/sarvam-papapay";
import { checkReceiptParseJob, startReceiptParseJob } from "@/lib/sarvam-phase2";
import {
  jsonError,
  resolveWorkspace,
  signWorkspaceToken,
  verifyWorkspaceToken,
  withWorkspaceCookie,
  type WorkspaceContext,
} from "@/lib/workspace";

export const maxDuration = 60;

const LANG_CODES = PAPAPAY_LANGUAGES.map((l) => l.code) as [
  PapaPayLanguage,
  ...PapaPayLanguage[],
];

const querySchema = z.object({
  persona: z.enum(PARENT_PERSONAS).catch("strict_dad"),
  language: z.enum(LANG_CODES).catch("hi-IN"),
  format: z.enum(["audio", "json"]).catch("audio"),
});

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

function buildEvidenceTrapContext(audit: XrayAudit): string | undefined {
  if (audit.hiddenExtraInr <= 0 && audit.darkPatterns.length === 0) {
    return undefined;
  }
  const lines = [
    `Screen X-Ray (${audit.trapSeverity}): Sticker ₹${Math.round(audit.stickerPriceInr)}, Hidden extra +₹${Math.round(audit.hiddenExtraInr)}, True total ₹${Math.round(audit.trueTotalInr)}.`,
  ];
  for (const dp of audit.darkPatterns.slice(0, 4)) {
    lines.push(`- ${dp.label} (+₹${Math.round(dp.amountInr)}): ${dp.evidence}`);
  }
  return lines.join("\n").slice(0, 900);
}

/**
 * GET /api/shortcut-roast
 * Returns a signed, workspace-scoped token for the caller's own browser vault so
 * their iPhone Apple Shortcut saves screenshots & Turn 0 directly into this SAME
 * conversation (enabling seamless ?resume=latest handoff in Safari).
 */
export async function GET(request: NextRequest) {
  const workspace = resolveWorkspace(request);
  const wsToken = signWorkspaceToken(workspace.workspaceId);
  const response = NextResponse.json(
    { wsToken },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
  return withWorkspaceCookie(response, workspace);
}

/**
 * POST /api/shortcut-roast
 * Built specifically for iPhone Back-Tap / Action Button Apple Shortcuts:
 *  - Accepts either raw binary image body (Apple Shortcut Request Body: File)
 *    OR multipart/form-data (`file` field).
 *  - Runs Document AI (SHA-256 cached) -> 105B Dark-Pattern Audit -> Sarvam Prism
 *    -> 105B Conversations (fair pause-first + family memory) -> Bulbul v4 Flash MP3.
 *  - Saves a real active CourtroomSession in the user's workspace (via signed `wsToken`
 *    or cookie) so opening `/?resume=latest` continues the EXACT conversation seamlessly!
 */
export async function POST(request: NextRequest) {
  const linkedWorkspaceId = verifyWorkspaceToken(request.nextUrl.searchParams.get("wsToken"));
  const workspace: WorkspaceContext = linkedWorkspaceId
    ? { workspaceId: linkedWorkspaceId, isNew: false }
    : resolveWorkspace(request);

  const limit = checkRateLimit({
    key: rateLimitKey("shortcut-roast", request),
    limit: RECEIPT_RATE_LIMIT.limit,
    windowMs: RECEIPT_RATE_LIMIT.windowMs,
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
      `Too many shortcut scans. Try again in ${limit.retryAfterSeconds}s.`,
      { ...rateHeaders, "Retry-After": String(limit.retryAfterSeconds) },
    );
  }

  const q = querySchema.parse({
    persona: request.nextUrl.searchParams.get("persona") ?? undefined,
    language: request.nextUrl.searchParams.get("language") ?? undefined,
    format: request.nextUrl.searchParams.get("format") ?? undefined,
  });

  // Extract screenshot bytes from either multipart/form-data OR raw binary body (Apple Shortcuts File)
  let bytes: Uint8Array;
  let filename = "screenshot.png";
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();

  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file") ?? form.get("image") ?? form.get("screenshot");
      if (!(file instanceof File) || file.size === 0) {
        return jsonError(
          workspace,
          400,
          "MISSING_FILE",
          "Attach a screenshot image (`file` field or raw image body).",
          rateHeaders,
        );
      }
      if (file.size > LIMITS.maxReceiptBytes) {
        return jsonError(workspace, 413, "FILE_TOO_LARGE", "Screenshot must be under 5 MB.", rateHeaders);
      }
      bytes = new Uint8Array(await file.arrayBuffer());
      filename = file.name || filename;
    } else {
      const contentLen = Number(request.headers.get("content-length") ?? "0");
      if (contentLen > LIMITS.maxReceiptBytes) {
        return jsonError(workspace, 413, "FILE_TOO_LARGE", "Screenshot must be under 5 MB.", rateHeaders);
      }
      const buf = await request.arrayBuffer();
      if (buf.byteLength === 0) {
        return jsonError(
          workspace,
          400,
          "MISSING_FILE",
          "Send a screenshot image in the request body.",
          rateHeaders,
        );
      }
      if (buf.byteLength > LIMITS.maxReceiptBytes) {
        return jsonError(workspace, 413, "FILE_TOO_LARGE", "Screenshot must be under 5 MB.", rateHeaders);
      }
      bytes = new Uint8Array(buf);
    }
  } catch {
    return jsonError(workspace, 400, "INVALID_BODY", "Could not read screenshot upload.", rateHeaders);
  }

  // Strict magic-byte sniffing (OWASP API8 — blocks spoofed binaries before calling Sarvam)
  const sniffedMime = sniffReceiptMime(bytes);
  if (!sniffedMime) {
    return jsonError(
      workspace,
      400,
      "UNSUPPORTED_FILE_TYPE",
      "Only real PNG, JPEG, WebP, or PDF screenshots are accepted.",
      rateHeaders,
    );
  }

  const ext = EXT_BY_MIME[sniffedMime] ?? "png";
  const safeFilename = filename.includes(".") ? filename : `screenshot.${ext}`;
  const fileHash = sha256Hex(bytes);

  try {
    let audit = await findXrayByHash(workspace.workspaceId, fileHash);
    let cached = Boolean(audit);

    if (!audit) {
      cached = false;
      const started = await startReceiptParseJob({
        bytes,
        filename: safeFilename,
        mimeType: sniffedMime,
      });

      let markdown = "";
      const pollStart = Date.now();
      while (Date.now() - pollStart < 34_000) {
        await new Promise((r) => setTimeout(r, 1200));
        const status = await checkReceiptParseJob(started.jobId);
        if (status.state === "processing") continue;
        if (status.state === "failed") {
          return jsonError(workspace, 422, "OCR_FAILED", status.message, rateHeaders);
        }
        markdown = status.markdown;
        break;
      }

      if (!markdown.trim()) {
        return jsonError(
          workspace,
          504,
          "OCR_TIMEOUT",
          "Document AI took too long on that screenshot — please retry.",
          rateHeaders,
        );
      }

      const extracted = await auditDarkPatternsWith105B(markdown);
      const scored = await scoreTrapSeverityWithPrism({
        title: extracted.title,
        stickerPriceInr: extracted.stickerPriceInr,
        hiddenExtraInr: extracted.hiddenExtraInr,
        darkPatterns: extracted.darkPatterns,
      });

      audit = await saveXrayAudit(workspace.workspaceId, {
        id: crypto.randomUUID(),
        mode: "screenshot",
        fileHash,
        title: extracted.title,
        stickerPriceInr: extracted.stickerPriceInr,
        hiddenExtraInr: extracted.hiddenExtraInr,
        trueTotalInr: extracted.trueTotalInr,
        trapSeverity: scored.trapSeverity,
        trapProbabilities: scored.trapProbabilities,
        darkPatterns: extracted.darkPatterns,
        emiBreakdown: null,
        complaintDraft: extracted.complaintDraft,
        rawMarkdown: markdown.slice(0, 6000),
        latencyMs: scored.latencyMs,
        createdAt: new Date().toISOString(),
      });
    }

    const trapContext = buildEvidenceTrapContext(audit);
    const [prism, goals, pastSessions] = await Promise.all([
      evaluateCourtroomWithPrism({
        itemName: audit.title,
        amountInr: audit.trueTotalInr,
        category: "Shopping",
        trapContext,
        turns: [],
        previousApprovalPct: null,
        turnNumber: 0,
      }),
      listGoals(workspace.workspaceId).catch(() => []),
      listCourtroomSessions(workspace.workspaceId).catch(() => []),
    ]);

    const topGoal = goals[0] ?? null;
    const recentRejected = pastSessions
      .filter((s) => s.verdict === "rejected" && s.amountInr > 0)
      .slice(0, 2)
      .map((s) => `${s.itemName} (₹${Math.round(s.amountInr)})`);

    const fastApproved = shouldFastApproveNecessity({
      prism,
      trapContext,
      amountInr: audit.trueTotalInr,
    });

    const replyText = await generateParentReply({
      persona: q.persona,
      language: q.language,
      itemName: audit.title,
      amountInr: audit.trueTotalInr,
      trapContext,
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

    const { audioBase64, speaker } = await synthesizeParentVoice({
      text: replyText,
      language: q.language,
      persona: q.persona,
      intensity:
        !fastApproved && (Boolean(trapContext) || prism.pImpulse >= 0.72) ? "angry" : "normal",
    });

    // Save the active CourtroomSession with Turn 0 so Safari `/?resume=latest` continues
    // the EXACT conversation right where Papa just left off over Blinkit!
    const nowIso = new Date().toISOString();
    const openingTurn: CourtroomTurn = {
      turnNumber: 0,
      role: "parent",
      text: replyText,
      source: "system",
      speaker,
      prism,
      createdAt: nowIso,
    };
    const session: CourtroomSession = {
      id: crypto.randomUUID(),
      itemName: audit.title,
      amountInr: audit.trueTotalInr,
      category: "Shopping",
      persona: q.persona,
      language: q.language,
      trapContext: trapContext ?? null,
      turns: [openingTurn],
      approvalPct: fastApproved ? Math.max(prism.approvalPct, 85) : prism.approvalPct,
      pImpulse: prism.pImpulse,
      verdict: fastApproved ? "approved" : "active",
      amountSavedInr: 0,
      roastQuote: replyText,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await saveCourtroomSession(workspace.workspaceId, session);

    const courtroomUrl = `${request.nextUrl.origin}/?resume=latest&persona=${encodeURIComponent(q.persona)}&language=${encodeURIComponent(q.language)}`;

    if (q.format === "json") {
      const response = NextResponse.json(
        {
          audit,
          sessionId: session.id,
          replyText,
          audioBase64,
          speaker,
          cached,
          courtroomUrl,
        },
        { status: 200, headers: { "Cache-Control": "no-store", ...rateHeaders } },
      );
      return withWorkspaceCookie(response, workspace);
    }

    // Default `format=audio`: return raw MP3 bytes directly for Apple Shortcuts `Play Sound`!
    const audioBuffer = Buffer.from(audioBase64, "base64");
    const response = new NextResponse(new Uint8Array(audioBuffer), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(audioBuffer.byteLength),
        "Content-Disposition": 'inline; filename="pakkalu-voice.mp3"',
        "Cache-Control": "no-store",
        "X-PakkaLu-Audit-Id": audit.id,
        "X-PakkaLu-Session-Id": session.id,
        "X-PakkaLu-Cached": cached ? "true" : "false",
        "X-PakkaLu-Reply": encodeURIComponent(replyText.slice(0, 240)),
        "X-PakkaLu-Url": courtroomUrl,
        ...rateHeaders,
      },
    });
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    if (error instanceof SarvamServiceError) {
      return jsonError(workspace, error.status, error.code, error.message, rateHeaders);
    }
    console.error("[api/shortcut-roast] POST failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "INTERNAL_ERROR", "Could not analyze screenshot right now.", rateHeaders);
  }
}
