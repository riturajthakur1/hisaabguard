"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  Check,
  FileText,
  LoaderCircle,
  ShieldCheck,
  Upload,
} from "lucide-react";
import AppNav from "@/components/AppNav";
import { formatInr } from "@/lib/format";
import type {
  ReceiptScan,
  ReceiptScanProcessingResponse,
  ReceiptScanResponse,
} from "@/lib/types";

const DOC_LANGS = [
  { code: "en-IN", label: "English / Mixed" },
  { code: "hi-IN", label: "Hindi / Hinglish" },
  { code: "ta-IN", label: "Tamil" },
  { code: "te-IN", label: "Telugu" },
  { code: "mr-IN", label: "Marathi" },
  { code: "bn-IN", label: "Bengali" },
  { code: "kn-IN", label: "Kannada" },
] as const;

export default function ScanPage() {
  const [lang, setLang] = useState("en-IN");
  const [status, setStatus] = useState<"idle" | "uploading" | "polling">("idle");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReceiptScanResponse | null>(null);
  const [history, setHistory] = useState<ReceiptScan[]>([]);
  const [savingToLedger, setSavingToLedger] = useState(false);
  const [savedToLedgerId, setSavedToLedgerId] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch("/api/receipt-scan", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { scans?: ReceiptScan[] };
      setHistory(data.scans ?? []);
    } catch {
      // Ignore history fetch errors.
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/receipt-scan", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { scans?: ReceiptScan[] };
        if (!cancelled) setHistory(data.scans ?? []);
      } catch {
        // Ignore.
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function pollJob(job: ReceiptScanProcessingResponse) {
    setStatus("polling");
    for (let attempt = 0; attempt < 25; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      const params = new URLSearchParams({
        jobId: job.jobId,
        fileHash: job.fileHash,
        filename: job.filename,
        mimeType: job.mimeType,
      });
      const res = await fetch(`/api/receipt-scan?${params.toString()}`, {
        cache: "no-store",
      });
      const data: unknown = await res.json().catch(() => null);

      if (res.status === 202) continue;
      if (!res.ok) {
        setError(
          (data as { error?: string } | null)?.error ??
            `Scan failed (HTTP ${res.status}).`,
        );
        setStatus("idle");
        return;
      }

      setResult(data as ReceiptScanResponse);
      setStatus("idle");
      await loadHistory();
      return;
    }

    setError("Document AI is still processing this file. Please try again in a moment.");
    setStatus("idle");
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setError(null);
    setResult(null);
    setSavedToLedgerId(null);

    if (file.size > 5 * 1024 * 1024) {
      setError("File must be under 5 MB.");
      return;
    }

    setStatus("uploading");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("lang", lang);

      const res = await fetch("/api/receipt-scan", { method: "POST", body: form });
      const data: unknown = await res.json().catch(() => null);

      if (res.status === 202 && data) {
        await pollJob(data as ReceiptScanProcessingResponse);
        return;
      }

      if (!res.ok) {
        setError(
          (data as { error?: string } | null)?.error ??
            `Receipt scan failed (HTTP ${res.status}).`,
        );
        setStatus("idle");
        return;
      }

      setResult(data as ReceiptScanResponse);
      setStatus("idle");
      await loadHistory();
    } catch {
      setError("Network error while uploading the receipt.");
      setStatus("idle");
    }
  }

  async function saveScanToLedger(scan: ReceiptScan) {
    setSavingToLedger(true);
    setError(null);
    try {
      const note =
        scan.hiddenFeesTotalInr > 0
          ? `Scanned bill · ${formatInr(scan.hiddenFeesTotalInr)} extra/hidden fees`
          : `Scanned bill (${scan.items.length} items)`;
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchant: scan.merchant,
          amountInr: scan.totalInr,
          category: scan.category,
          paymentMode: "upi",
          note,
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          (data as { error?: string } | null)?.error ??
            "Could not save scanned bill to ledger.",
        );
        return;
      }
      setSavedToLedgerId(scan.id);
    } catch {
      setError("Network error — couldn't save to ledger.");
    } finally {
      setSavingToLedger(false);
    }
  }

  const busy = status !== "idle";

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 pb-14 pt-6 sm:px-6 sm:pt-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-xl bg-ink text-paper shadow-sm">
              <ShieldCheck className="size-4" aria-hidden="true" />
            </span>
            <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
              Bill &amp; Fee Scanner
            </h1>
          </div>
          <p className="mt-1 text-sm text-ink-soft">
            <span className="font-medium text-ink">Document AI</span> reads
            Indian bills &amp; PDFs.{" "}
            <span className="font-medium text-ink">Sarvam 105B</span> flags
            sneaky platform, surge &amp; packaging fees.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-violet-800">
          <FileText className="size-3" aria-hidden="true" />
          sarvam-vision-v1
        </span>
      </header>

      <AppNav active="xray" />

      {/* Upload Panel */}
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Upload kirana bill, receipt or UPI PDF
            </h2>
            <p className="mt-0.5 text-xs text-ink-soft">
              JPG, PNG, WebP or PDF · Max 5 MB · SHA-256 cached (re-scans cost 0
              credits)
            </p>
          </div>
          <select
            aria-label="Document language"
            value={lang}
            disabled={busy}
            onChange={(e) => setLang(e.target.value)}
            className="rounded-lg border border-line bg-paper px-2.5 py-1.5 text-xs font-medium text-ink outline-none focus:border-signal"
          >
            {DOC_LANGS.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </div>

        <label
          className={`mt-4 flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${
            busy
              ? "cursor-wait border-line bg-paper/40"
              : "cursor-pointer border-line bg-paper/60 hover:border-signal/60"
          }`}
        >
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            capture="environment"
            disabled={busy}
            onChange={handleFileChange}
            className="sr-only"
          />
          {busy ? (
            <>
              <LoaderCircle className="size-8 animate-spin text-signal" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-ink">
                {status === "uploading"
                  ? "Uploading to Document AI (sarvam-vision-v1)…"
                  : "Reading bill & auditing hidden fees with Sarvam 105B…"}
              </p>
              <p className="mt-1 text-xs text-ink-soft">
                Async job polling keeps this fast and reliable on serverless.
              </p>
            </>
          ) : (
            <>
              <span className="flex size-12 items-center justify-center rounded-2xl bg-ink text-paper shadow-sm">
                <Camera className="size-5" aria-hidden="true" />
              </span>
              <p className="mt-3 text-sm font-semibold text-ink">
                Tap to take a photo or choose a file
              </p>
              <p className="mt-1 inline-flex items-center gap-1 text-xs text-ink-soft">
                <Upload className="size-3" aria-hidden="true" />
                Printed &amp; handwritten Indian bills supported
              </p>
            </>
          )}
        </label>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Scan Result */}
      {result && (
        <section
          aria-live="polite"
          className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-ink">
                  {result.scan.merchant}
                </h2>
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                    result.cached
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-violet-200 bg-violet-50 text-violet-800"
                  }`}
                >
                  {result.cached ? "Cached · 0 credits" : "Live Document AI"}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-ink-soft">
                {result.scan.category}
                {result.scan.receiptDate ? ` · ${result.scan.receiptDate}` : ""}
                {" · "}
                {result.scan.filename}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-wide text-ink-soft">
                Total
              </p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-ink">
                {formatInr(result.scan.totalInr)}
              </p>
            </div>
          </div>

          {/* Hidden-Fee Forensics Callout */}
          <div
            className={`mt-4 rounded-xl border p-3.5 ${
              result.scan.hiddenFees.length > 0
                ? "border-amber-300 bg-amber-50/80"
                : "border-emerald-200 bg-emerald-50/60"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                {result.scan.hiddenFees.length > 0 ? (
                  <>
                    <AlertTriangle
                      className="size-4 text-amber-700"
                      aria-hidden="true"
                    />
                    Sneaky / extra fees found
                  </>
                ) : (
                  <>
                    <Check className="size-4 text-leaf" aria-hidden="true" />
                    No hidden fees spotted
                  </>
                )}
              </span>
              {result.scan.hiddenFeesTotalInr > 0 && (
                <span className="font-mono text-sm font-semibold text-amber-950">
                  {formatInr(result.scan.hiddenFeesTotalInr)}
                </span>
              )}
            </div>
            {result.scan.hiddenFees.length > 0 && (
              <ul className="mt-2 space-y-1.5">
                {result.scan.hiddenFees.map((fee, idx) => (
                  <li
                    key={`${fee.label}-${idx}`}
                    className="flex items-start justify-between gap-2 text-xs text-amber-950"
                  >
                    <span>
                      <strong>{fee.label}</strong> — {fee.reason}
                    </span>
                    <span className="shrink-0 font-mono font-semibold">
                      {formatInr(fee.amountInr)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Extracted line items */}
          {result.scan.items.length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
                Line items ({result.scan.items.length})
              </p>
              <ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-paper/40">
                {result.scan.items.map((item, idx) => (
                  <li
                    key={`${item.name}-${idx}`}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <span className="min-w-0 truncate text-ink">
                      {item.name}
                      {item.qty > 1 ? ` × ${item.qty}` : ""}
                    </span>
                    <span className="shrink-0 font-mono font-medium tabular-nums text-ink">
                      {formatInr(item.amountInr)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={savingToLedger || savedToLedgerId === result.scan.id}
              onClick={() => saveScanToLedger(result.scan)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-paper shadow-sm transition hover:bg-ink/90 disabled:opacity-60"
            >
              {savedToLedgerId === result.scan.id ? (
                <>
                  <Check className="size-3.5" aria-hidden="true" />
                  Saved to ledger
                </>
              ) : savingToLedger ? (
                <>
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                  Saving…
                </>
              ) : (
                `Save ${formatInr(result.scan.totalInr)} to ledger`
              )}
            </button>
          </div>
        </section>
      )}

      {/* History */}
      {history.length > 0 && (
        <section className="rounded-2xl border border-line bg-surface shadow-sm">
          <div className="border-b border-line px-4 py-3 sm:px-5">
            <h2 className="text-sm font-semibold text-ink">
              Cached receipts ({history.length})
            </h2>
          </div>
          <ul className="divide-y divide-line">
            {history.slice(0, 6).map((scan) => (
              <li
                key={scan.id}
                className="flex items-center justify-between gap-2 px-4 py-3 text-xs sm:px-5"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">
                    {scan.merchant}
                  </p>
                  <p className="text-ink-soft">
                    {scan.items.length} items
                    {scan.hiddenFeesTotalInr > 0
                      ? ` · ${formatInr(scan.hiddenFeesTotalInr)} extra fees`
                      : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setResult({ status: "completed", cached: true, scan })
                  }
                  className="shrink-0 rounded-lg border border-line bg-paper px-2.5 py-1 font-mono font-semibold text-ink hover:border-ink/25"
                >
                  {formatInr(scan.totalInr)}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
