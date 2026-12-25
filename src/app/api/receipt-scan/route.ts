import { NextResponse, type NextRequest } from "next/server";
import { sha256Hex, sniffReceiptMime } from "@/lib/cache";
import { LIMITS, RECEIPT_MIME_ALLOWLIST, RECEIPT_RATE_LIMIT } from "@/lib/constants";
import {
  findReceiptScanByHash,
  listReceiptScans,
  saveReceiptScan,
} from "@/lib/phase2-db";
import { checkRateLimit, rateLimitKey } from "@/lib/rate-limit";
import { SarvamServiceError } from "@/lib/sarvam";
import {
  checkReceiptParseJob,
  extractReceiptWithSarvam105B,
  startReceiptParseJob,
} from "@/lib/sarvam-phase2";
import type { ReceiptScanProcessingResponse, ReceiptScanResponse } from "@/lib/types";
import { jsonError, resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

export const maxDuration = 60;

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function GET(request: NextRequest) {
  const workspace = resolveWorkspace(request);
  const url = new URL(request.url);
  const jobId = url.searchParams.get("jobId")?.trim() ?? "";

  // Without jobId: return scan history for this workspace.
  if (!jobId) {
    try {
      const scans = await listReceiptScans(workspace.workspaceId);
      const response = NextResponse.json(
        { scans },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
      return withWorkspaceCookie(response, workspace);
    } catch (error) {
      console.error("[api/receipt-scan] GET list failed:", error instanceof Error ? error.message : "unknown");
      return jsonError(workspace, 500, "DB_ERROR", "Could not load past receipt scans.");
    }
  }

  // With jobId: poll Document AI job and finalize hidden-fee forensics when completed.
  const fileHash = url.searchParams.get("fileHash")?.trim() ?? "";
  const filename = (url.searchParams.get("filename")?.trim() || "receipt").slice(0, 120);
  const mimeType = url.searchParams.get("mimeType")?.trim() || "image/jpeg";

  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(jobId)) {
    return jsonError(workspace, 400, "INVALID_JOB_ID", "Invalid Document AI job ID.");
  }

  try {
    if (fileHash && /^[a-f0-9]{64}$/.test(fileHash)) {
      const cached = await findReceiptScanByHash(workspace.workspaceId, fileHash);
      if (cached) {
        const body: ReceiptScanResponse = { status: "completed", cached: true, scan: cached };
        const response = NextResponse.json(body, {
          status: 200,
          headers: { "Cache-Control": "no-store" },
        });
        return withWorkspaceCookie(response, workspace);
      }
    }

    const job = await checkReceiptParseJob(jobId);
    if (job.state === "processing") {
      const body: ReceiptScanProcessingResponse = {
        status: "processing",
        jobId,
        fileHash,
        filename,
        mimeType,
      };
      const response = NextResponse.json(body, {
        status: 202,
        headers: { "Cache-Control": "no-store" },
      });
      return withWorkspaceCookie(response, workspace);
    }

    if (job.state === "failed") {
      return jsonError(workspace, 502, "DOC_AI_FAILED", job.message);
    }

    const extracted = await extractReceiptWithSarvam105B(job.markdown);
    const hiddenFeesTotalInr =
      Math.round(extracted.hiddenFees.reduce((sum, f) => sum + f.amountInr, 0) * 100) / 100;

    const scan = await saveReceiptScan(workspace.workspaceId, {
      fileHash: fileHash && /^[a-f0-9]{64}$/.test(fileHash) ? fileHash : sha256Hex(jobId),
      filename,
      mimeType,
      merchant: extracted.merchant,
      receiptDate: extracted.receiptDate ?? null,
      category: extracted.category,
      items: extracted.items,
      hiddenFees: extracted.hiddenFees,
      hiddenFeesTotalInr,
      totalInr: Math.round(extracted.totalInr * 100) / 100,
      rawMarkdown: job.markdown.slice(0, 4000),
    });

    const body: ReceiptScanResponse = { status: "completed", cached: false, scan };
    const response = NextResponse.json(body, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    if (error instanceof SarvamServiceError) {
      return jsonError(workspace, error.status, error.code, error.message);
    }
    console.error("[api/receipt-scan] GET poll failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "INTERNAL_ERROR", "Could not finish scanning that receipt.");
  }
}

export async function POST(request: NextRequest) {
  const workspace = resolveWorkspace(request);

  const limit = checkRateLimit({
    key: rateLimitKey("receipt-scan", request),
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
      `Too many receipt scans. Try again in ${limit.retryAfterSeconds}s.`,
      { ...rateHeaders, "Retry-After": String(limit.retryAfterSeconds) },
    );
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    return jsonError(workspace, 400, "INVALID_CONTENT_TYPE", "Upload the receipt as multipart/form-data.", rateHeaders);
  }

  const declaredLen = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLen) && declaredLen > LIMITS.maxReceiptMultipartBodyBytes) {
    return jsonError(workspace, 413, "FILE_TOO_LARGE", "Receipt file must be under 5 MB.", rateHeaders);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError(workspace, 400, "INVALID_FORM_DATA", "Could not read uploaded file.", rateHeaders);
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return jsonError(workspace, 400, "MISSING_FILE", "Attach a bill image (JPG/PNG/WebP) or PDF.", rateHeaders);
  }
  if (file.size > LIMITS.maxReceiptBytes) {
    return jsonError(workspace, 413, "FILE_TOO_LARGE", "Receipt file must be under 5 MB.", rateHeaders);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const sniffedMime = sniffReceiptMime(bytes);
  if (!sniffedMime || !(RECEIPT_MIME_ALLOWLIST as readonly string[]).includes(sniffedMime)) {
    return jsonError(
      workspace,
      400,
      "UNSUPPORTED_FILE_TYPE",
      "Only real JPG, PNG, WebP images or PDF statements are accepted.",
      rateHeaders,
    );
  }

  const langRaw = typeof form.get("lang") === "string" ? String(form.get("lang")).trim() : "en-IN";
  const safeLang = /^[a-z]{2}-[A-Z]{2}$/.test(langRaw) ? langRaw : "en-IN";
  const safeFilename = (file.name || "receipt").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
  const fileHash = sha256Hex(bytes);

  try {
    // 1. SHA-256 credit shield: re-scans cost 0 Indus credits.
    const cached = await findReceiptScanByHash(workspace.workspaceId, fileHash);
    if (cached) {
      const body: ReceiptScanResponse = { status: "completed", cached: true, scan: cached };
      const response = NextResponse.json(body, {
        status: 200,
        headers: { "Cache-Control": "no-store", ...rateHeaders },
      });
      return withWorkspaceCookie(response, workspace);
    }

    // 2. Start Document AI (sarvam-vision-v1) async Parse job.
    const started = await startReceiptParseJob({
      bytes,
      filename: safeFilename,
      mimeType: sniffedMime,
      language: safeLang,
    });

    // 3. Do up to ~6 seconds of quick polling so tiny receipts finish in 1 round trip;
    //    if still running, return 202 so the client polls GET ?jobId=... (safe on Vercel Hobby).
    for (let attempt = 0; attempt < 3; attempt++) {
      await sleep(2000);
      const job = await checkReceiptParseJob(started.jobId);
      if (job.state === "failed") {
        return jsonError(workspace, 502, "DOC_AI_FAILED", job.message, rateHeaders);
      }
      if (job.state === "completed") {
        const extracted = await extractReceiptWithSarvam105B(job.markdown);
        const hiddenFeesTotalInr =
          Math.round(extracted.hiddenFees.reduce((sum, f) => sum + f.amountInr, 0) * 100) / 100;
        const scan = await saveReceiptScan(workspace.workspaceId, {
          fileHash,
          filename: safeFilename,
          mimeType: sniffedMime,
          merchant: extracted.merchant,
          receiptDate: extracted.receiptDate ?? null,
          category: extracted.category,
          items: extracted.items,
          hiddenFees: extracted.hiddenFees,
          hiddenFeesTotalInr,
          totalInr: Math.round(extracted.totalInr * 100) / 100,
          rawMarkdown: job.markdown.slice(0, 4000),
        });
        const body: ReceiptScanResponse = { status: "completed", cached: false, scan };
        const response = NextResponse.json(body, {
          status: 200,
          headers: { "Cache-Control": "no-store", ...rateHeaders },
        });
        return withWorkspaceCookie(response, workspace);
      }
    }

    const processing: ReceiptScanProcessingResponse = {
      status: "processing",
      jobId: started.jobId,
      fileHash,
      filename: safeFilename,
      mimeType: sniffedMime,
    };
    const response = NextResponse.json(processing, {
      status: 202,
      headers: { "Cache-Control": "no-store", ...rateHeaders },
    });
    return withWorkspaceCookie(response, workspace);
  } catch (error) {
    if (error instanceof SarvamServiceError) {
      return jsonError(workspace, error.status, error.code, error.message, rateHeaders);
    }
    console.error("[api/receipt-scan] POST failed:", error instanceof Error ? error.message : "unknown");
    return jsonError(workspace, 500, "INTERNAL_ERROR", "Could not start Document AI scan.", rateHeaders);
  }
}
