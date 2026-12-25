import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { sha256Hex, sniffReceiptMime } from "@/lib/cache";
import { LIMITS, RECEIPT_MIME_ALLOWLIST, RECEIPT_RATE_LIMIT } from "@/lib/constants";
import { calculateNoCostEmiTrap } from "@/lib/emi-math";
import { findXrayByHash, listXrayAudits, saveXrayAudit } from "@/lib/papapay-db";
import type { DarkPatternFlag, XrayAudit } from "@/lib/papapay-types";
import { checkRateLimit, rateLimitKey } from "@/lib/rate-limit";
import { SarvamServiceError } from "@/lib/sarvam";
import { checkReceiptParseJob, startReceiptParseJob } from "@/lib/sarvam-phase2";
import { auditDarkPatternsWith105B, scoreTrapSeverityWithPrism } from "@/lib/sarvam-papapay";
import { jsonError, resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

export const maxDuration = 60;

const emiAuditSchema = z
  .strictObject({
    title: z.string().trim().min(1).max(100).default("No-Cost EMI Offer"),
    stickerPriceInr: z.number().finite().min(100).max(10_000_000),
    tenureMonths: z.number().int().min(1).max(60),
    annualInterestPct: z.number().finite().min(0).max(48).default(15),
    processingFeeInr: z.number().finite().min(0).max(50_000).default(299),
    forfeitedCashDiscountInr: z.number().finite().min(0).max(500_000).default(0),
  })
  .strict();

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function GET(request: NextRequest) {
  const workspace = resolveWorkspace(request);
  const url = new URL(request.url);
  const jobId = url.searchParams.get("jobId")?.trim() ?? "";

  if (!jobId) {
    try {
      const audits = await listXrayAudits(workspace.workspaceId);
      const response = NextResponse.json(
        { audits },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
      return withWorkspaceCookie(response, workspace);
    } catch (error) {
      console.error("[api/xray] GET list failed:", error instanceof Error ? error.message : "unknown");
      return jsonError(workspace, 500, "DB_ERROR", "Could not load X-Ray audits.");
    }
  }

  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(jobId)) {
    return jsonError(workspace, 400, "INVALID_JOB_ID", "Invalid Document AI job ID.");
  }
  const fileHash = url.searchParams.get("fileHash")?.trim() ?? "";

  try {
    if (fileHash && /^[a-f0-9]{64}$/.test(fileHash)) {
      const cached = await findXrayByHash(workspace.workspaceId, fileHash);
      if (cached) {
        const response = NextResponse.json(
          { status: "completed", cached: true, audit: cached },
          { status: 200, headers: { "Cache-Control": "no-store" } },
        );
        return withWorkspaceCookie(response, workspace);
      }
    }

    const job = await checkReceiptParseJob(jobId);
    if (job.state === "processing") {
      const response = NextResponse.json(
        { status: "processing", jobId, fileHash },
        { status: 202, headers: { "Cache-Control": "no-store" } },
      );
      return withWorkspaceCookie(response, workspace);
    }
    if (job.state === "failed") {
      return jsonError(workspace, 502, "DOC_AI_FAILED", job.message);
    }

    const extracted = await auditDarkPatternsWith105B(job.markdown);
    const prism = await scoreTrapSeverityWithPrism(extracted);

    const audit: XrayAudit = {
      id: crypto.randomUUID(),
      mode: "screenshot",
      fileHash: fileHash && /^[a-f0-9]{64}$/.test(fileHash) ? fileHash : sha256Hex(jobId),
      title: extracted.title,
      stickerPriceInr: extracted.stickerPriceInr,
      hiddenExtraInr: extracted.hiddenExtraInr,
      trueTotalInr: extracted.trueTotalInr,
      trapSeverity: prism.trapSeverity,
      trapProbabilities: prism.trapProbabilities,
      darkPatterns: extracted.darkPatterns,
      emiBreakdown: null,
      complaintDraft: extracted.complaintDraft,
      rawMarkdown: job.markdown.slice(0, 4000),
      latencyMs: prism.latencyMs,
      createdAt: new Date().toISOString(),
    };

    await saveXrayAudit(workspace.workspaceId, audit);
    const response = NextResponse.json(
      { status: "completed", cached: false, audit },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    if (error instanceof SarvamServiceError) {
      return jsonError(workspace, error.status, error.code, error.message);
    }
    console.error("[api/xray] GET poll failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "INTERNAL_ERROR", "Could not finish X-Ray audit.");
  }
}

export async function POST(request: NextRequest) {
  const workspace = resolveWorkspace(request);

  const limit = checkRateLimit({
    key: rateLimitKey("xray", request),
    limit: RECEIPT_RATE_LIMIT.limit * 2,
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
      `Too many X-Ray requests. Try again in ${limit.retryAfterSeconds}s.`,
      { ...rateHeaders, "Retry-After": String(limit.retryAfterSeconds) },
    );
  }

  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();

  try {
    // Mode 1: Deterministic No-Cost EMI True-Cost Calculator + Sarvam Prism Severity
    if (!contentType.startsWith("multipart/form-data")) {
      let raw: unknown;
      try {
        raw = await request.json();
      } catch {
        return jsonError(workspace, 400, "INVALID_JSON", "Request body must be valid JSON.", rateHeaders);
      }

      const parsed = emiAuditSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonError(
          workspace,
          400,
          "VALIDATION_ERROR",
          parsed.error.issues[0]?.message ?? "Check EMI fields.",
          rateHeaders,
        );
      }

      const emi = calculateNoCostEmiTrap(parsed.data);
      const flags: DarkPatternFlag[] = [];
      if (emi.gstOnInterestInr > 0) {
        flags.push({
          type: "hidden_gst_interest",
          label: "18% GST on hidden bank interest",
          amountInr: emi.gstOnInterestInr,
          evidence: `Bank charges ₹${emi.totalBankInterestInr.toFixed(0)} interest (masked by discount), so you owe 18% GST = ₹${emi.gstOnInterestInr.toFixed(0)}.`,
          ccpaNote: "RBI prohibits marketing financing as zero-cost when mandatory statutory interest GST passes to consumers.",
        });
      }
      if (emi.processingFeeInr > 0) {
        flags.push({
          type: "drip_pricing",
          label: "Processing fee + 18% GST",
          amountInr: Math.round((emi.processingFeeInr + emi.gstOnProcessingFeeInr) * 100) / 100,
          evidence: `₹${emi.processingFeeInr} fee + ₹${emi.gstOnProcessingFeeInr.toFixed(0)} GST charged on first statement.`,
          ccpaNote: "Upfront mandatory fee not reflected in the advertised '0% EMI' headline.",
        });
      }
      if (emi.forfeitedCashDiscountInr > 0) {
        flags.push({
          type: "hidden_gst_interest",
          label: "Forfeited instant cash discount",
          amountInr: emi.forfeitedCashDiscountInr,
          evidence: `Choosing EMI forfeits ₹${emi.forfeitedCashDiscountInr} upfront bank/cash discount.`,
          ccpaNote: "True opportunity cost increases effective APR above advertised zero interest.",
        });
      }

      const prism = await scoreTrapSeverityWithPrism({
        title: parsed.data.title,
        stickerPriceInr: emi.stickerPriceInr,
        hiddenExtraInr: emi.hiddenExtraCostInr,
        darkPatterns: flags,
        emiBreakdown: emi,
      });

      const audit: XrayAudit = {
        id: crypto.randomUUID(),
        mode: "emi",
        fileHash: null,
        title: parsed.data.title,
        stickerPriceInr: emi.stickerPriceInr,
        hiddenExtraInr: emi.hiddenExtraCostInr,
        trueTotalInr: emi.trueTotalCostInr,
        trapSeverity: prism.trapSeverity,
        trapProbabilities: prism.trapProbabilities,
        darkPatterns: flags,
        emiBreakdown: emi,
        complaintDraft:
          emi.hiddenExtraCostInr > 500
            ? `Subject: Request for fee transparency — ${parsed.data.title}\n\nHello,\nThis "No-Cost EMI" offer (₹${emi.stickerPriceInr}) carries ₹${emi.hiddenExtraCostInr.toFixed(0)} in extra charges (18% GST on bank interest, processing fee + GST, and forfeited upfront discount), bringing true cost to ₹${emi.trueTotalCostInr.toFixed(0)}. Please waive the processing fee or clarify upfront total cost under RBI fair-practices & CCPA 2023 guidelines.\n`
            : null,
        rawMarkdown: null,
        latencyMs: prism.latencyMs,
        createdAt: new Date().toISOString(),
      };

      await saveXrayAudit(workspace.workspaceId, audit);
      const response = NextResponse.json(
        { status: "completed", cached: false, audit },
        { status: 200, headers: { "Cache-Control": "no-store", ...rateHeaders } },
      );
      return withWorkspaceCookie(response, workspace);
    }

    // Mode 2: Checkout Screenshot / PDF Dark-Pattern X-Ray (Document AI + 105B + Prism)
    const declaredLen = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLen) && declaredLen > LIMITS.maxReceiptMultipartBodyBytes) {
      return jsonError(workspace, 413, "FILE_TOO_LARGE", "File must be under 5 MB.", rateHeaders);
    }

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return jsonError(workspace, 400, "MISSING_FILE", "Attach a screenshot (JPG/PNG/WebP) or PDF.", rateHeaders);
    }
    if (file.size > LIMITS.maxReceiptBytes) {
      return jsonError(workspace, 413, "FILE_TOO_LARGE", "File must be under 5 MB.", rateHeaders);
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const sniffedMime = sniffReceiptMime(bytes);
    if (!sniffedMime || !(RECEIPT_MIME_ALLOWLIST as readonly string[]).includes(sniffedMime)) {
      return jsonError(
        workspace,
        400,
        "UNSUPPORTED_FILE_TYPE",
        "Only real JPG, PNG, WebP images or PDFs are accepted.",
        rateHeaders,
      );
    }

    const fileHash = sha256Hex(bytes);
    const cached = await findXrayByHash(workspace.workspaceId, fileHash);
    if (cached) {
      const response = NextResponse.json(
        { status: "completed", cached: true, audit: cached },
        { status: 200, headers: { "Cache-Control": "no-store", ...rateHeaders } },
      );
      return withWorkspaceCookie(response, workspace);
    }

    const safeFilename = (file.name || "checkout").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
    const started = await startReceiptParseJob({
      bytes,
      filename: safeFilename,
      mimeType: sniffedMime,
      language: "en-IN",
    });

    for (let attempt = 0; attempt < 3; attempt++) {
      await sleep(2000);
      const job = await checkReceiptParseJob(started.jobId);
      if (job.state === "failed") {
        return jsonError(workspace, 502, "DOC_AI_FAILED", job.message, rateHeaders);
      }
      if (job.state === "completed") {
        const extracted = await auditDarkPatternsWith105B(job.markdown);
        const prism = await scoreTrapSeverityWithPrism(extracted);
        const audit: XrayAudit = {
          id: crypto.randomUUID(),
          mode: "screenshot",
          fileHash,
          title: extracted.title,
          stickerPriceInr: extracted.stickerPriceInr,
          hiddenExtraInr: extracted.hiddenExtraInr,
          trueTotalInr: extracted.trueTotalInr,
          trapSeverity: prism.trapSeverity,
          trapProbabilities: prism.trapProbabilities,
          darkPatterns: extracted.darkPatterns,
          emiBreakdown: null,
          complaintDraft: extracted.complaintDraft,
          rawMarkdown: job.markdown.slice(0, 4000),
          latencyMs: prism.latencyMs,
          createdAt: new Date().toISOString(),
        };
        await saveXrayAudit(workspace.workspaceId, audit);
        const response = NextResponse.json(
          { status: "completed", cached: false, audit },
          { status: 200, headers: { "Cache-Control": "no-store", ...rateHeaders } },
        );
        return withWorkspaceCookie(response, workspace);
      }
    }

    const response = NextResponse.json(
      { status: "processing", jobId: started.jobId, fileHash },
      { status: 202, headers: { "Cache-Control": "no-store", ...rateHeaders } },
    );
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    if (error instanceof SarvamServiceError) {
      return jsonError(workspace, error.status, error.code, error.message, rateHeaders);
    }
    console.error("[api/xray] POST failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "INTERNAL_ERROR", "Could not run Trap X-Ray audit.", rateHeaders);
  }
}
