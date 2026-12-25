"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calculator,
  Camera,
  Check,
  Copy,
  Equal,
  Gavel,
  LoaderCircle,
  Lock,
  ScanSearch,
  Zap,
} from "lucide-react";
import IosMenuDrawer from "@/components/IosMenuDrawer";
import PersonaAvatar from "@/components/PersonaAvatar";
import { formatInr } from "@/lib/format";
import {
  PAPAPAY_LANGUAGES,
  PARENT_PERSONAS,
  PERSONA_META,
  type PapaPayLanguage,
  type TrapSeverity,
  type XrayAudit,
} from "@/lib/papapay-types";

const SEVERITY_META: Record<TrapSeverity, { label: string; badge: string }> = {
  clean: {
    label: "Clean & Transparent",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  mild_drip: {
    label: "Mild Drip Fee",
    badge: "border-amber-200 bg-amber-50 text-amber-900",
  },
  dark_pattern: {
    label: "CCPA Dark Pattern",
    badge: "border-orange-300 bg-orange-50 text-orange-950",
  },
  predatory: {
    label: "Predatory Trap",
    badge: "border-red-300 bg-red-50 text-red-900",
  },
};

export default function XrayPage() {
  const [mode, setMode] = useState<"emi" | "screenshot">("emi");

  // EMI fields
  const [title, setTitle] = useState('iPhone / Smartphone "No-Cost" EMI');
  const [stickerPrice, setStickerPrice] = useState("24999");
  const [tenure, setTenure] = useState("6");
  const [interestPct, setInterestPct] = useState("15");
  const [processingFee, setProcessingFee] = useState("299");
  const [cashDiscount, setCashDiscount] = useState("1500");

  const [status, setStatus] = useState<"idle" | "running" | "polling">("idle");
  const [error, setError] = useState<string | null>(null);
  const [audit, setAudit] = useState<XrayAudit | null>(null);
  const [cached, setCached] = useState(false);
  const [copiedComplaint, setCopiedComplaint] = useState(false);
  const [handoffLang, setHandoffLang] = useState<PapaPayLanguage>("hi-IN");
  const [menuOpen, setMenuOpen] = useState(false);

  async function runEmiAudit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setAudit(null);
    setStatus("running");
    try {
      const res = await fetch("/api/xray", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || "No-Cost EMI Offer",
          stickerPriceInr: Number(stickerPrice),
          tenureMonths: Number(tenure),
          annualInterestPct: Number(interestPct),
          processingFeeInr: Number(processingFee),
          forfeitedCashDiscountInr: Number(cashDiscount),
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setError((data as { error?: string } | null)?.error ?? "EMI audit failed.");
        return;
      }
      const typed = data as { audit: XrayAudit; cached: boolean };
      setAudit(typed.audit);
      setCached(typed.cached);
    } catch {
      setError("Network error while running EMI X-Ray.");
    } finally {
      setStatus("idle");
    }
  }

  async function pollScreenshot(jobId: string, fileHash: string) {
    setStatus("polling");
    for (let i = 0; i < 25; i++) {
      await new Promise((r) => setTimeout(r, 2500));
      const res = await fetch(
        `/api/xray?jobId=${encodeURIComponent(jobId)}&fileHash=${encodeURIComponent(fileHash)}`,
        { cache: "no-store" },
      );
      const data: unknown = await res.json().catch(() => null);
      if (res.status === 202) continue;
      if (!res.ok) {
        setError((data as { error?: string } | null)?.error ?? "Screenshot scan failed.");
        setStatus("idle");
        return;
      }
      const typed = data as { audit: XrayAudit; cached: boolean };
      setAudit(typed.audit);
      setCached(typed.cached);
      setStatus("idle");
      return;
    }
    setError("Document AI is still processing. Retry in a moment.");
    setStatus("idle");
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("File must be under 5 MB.");
      return;
    }
    setError(null);
    setAudit(null);
    setStatus("running");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/xray", { method: "POST", body: form });
      const data: unknown = await res.json().catch(() => null);
      if (res.status === 202 && data) {
        const j = data as { jobId: string; fileHash: string };
        await pollScreenshot(j.jobId, j.fileHash);
        return;
      }
      if (!res.ok) {
        setError((data as { error?: string } | null)?.error ?? "Screenshot X-Ray failed.");
        setStatus("idle");
        return;
      }
      const typed = data as { audit: XrayAudit; cached: boolean };
      setAudit(typed.audit);
      setCached(typed.cached);
      setStatus("idle");
    } catch {
      setError("Network error while uploading screenshot.");
      setStatus("idle");
    }
  }

  async function copyComplaint() {
    if (!audit?.complaintDraft) return;
    await navigator.clipboard.writeText(audit.complaintDraft).catch(() => undefined);
    setCopiedComplaint(true);
    setTimeout(() => setCopiedComplaint(false), 2500);
  }

  function courtroomHrefFor(personaId: (typeof PARENT_PERSONAS)[number]): string {
    if (!audit) return "/";
    const params = new URLSearchParams({
      xrayId: audit.id,
      persona: personaId,
      language: handoffLang,
    });
    return `/?${params.toString()}`;
  }

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col bg-paper sm:max-w-lg sm:shadow-[0_0_60px_-15px_rgba(17,19,24,0.12)]">
      <div
        aria-hidden="true"
        className="pp-glow-drift pp-glow-dad pointer-events-none fixed inset-x-0 bottom-0 h-[44vh]"
      />

      {/* iOS Floating Top Bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between bg-paper/85 px-4 pb-2.5 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-xl">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open menu"
          className="pp-ios-circle flex size-10 items-center justify-center rounded-full text-ink transition active:scale-95"
        >
          <Equal className="size-[18px]" aria-hidden="true" />
        </button>

        <h1 className="font-serif text-[19px] font-semibold tracking-tight text-ink">
          Trap X-Ray
        </h1>

        <Link
          href="/vault"
          aria-label="Open Papa's Vault"
          className="pp-ios-circle flex size-10 items-center justify-center rounded-full text-ink transition active:scale-95"
        >
          <Lock className="size-4" aria-hidden="true" />
        </Link>
      </header>

      <main className="relative z-10 flex flex-1 flex-col gap-4 px-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-2">
        <p className="text-center text-xs text-ink-soft">
          Expose CCPA Dark Patterns &amp; &ldquo;No-Cost EMI&rdquo; 18% GST traps.
        </p>

      {/* Mode Switch */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-line bg-surface p-1.5 shadow-sm">
        <button
          type="button"
          onClick={() => setMode("emi")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
            mode === "emi" ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"
          }`}
        >
          <Calculator className="size-3.5" aria-hidden="true" />
          No-Cost EMI Trap Math
        </button>
        <button
          type="button"
          onClick={() => setMode("screenshot")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
            mode === "screenshot"
              ? "bg-ink text-paper"
              : "text-ink-soft hover:text-ink"
          }`}
        >
          <Camera className="size-3.5" aria-hidden="true" />
          Scan Checkout / Bill
        </button>
      </div>

      {/* EMI Calculator */}
      {mode === "emi" ? (
        <form
          onSubmit={runEmiAudit}
          className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5"
        >
          <h2 className="text-base font-semibold text-ink">
            Expose the true cost of &ldquo;0% No-Cost EMI&rdquo;
          </h2>
          <p className="mt-0.5 text-xs text-ink-soft">
            Banks still charge interest (masked via discount) — you still pay{" "}
            <strong>18% GST on interest</strong>, processing fee + GST, and lose
            instant cash discounts.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="col-span-2 text-xs font-medium text-ink-soft">
              Offer / item name
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-signal"
              />
            </label>
            <label className="text-xs font-medium text-ink-soft">
              Sticker price (₹)
              <input
                type="number"
                value={stickerPrice}
                onChange={(e) => setStickerPrice(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 font-mono text-sm text-ink outline-none focus:border-signal"
              />
            </label>
            <label className="text-xs font-medium text-ink-soft">
              Tenure (months)
              <input
                type="number"
                value={tenure}
                onChange={(e) => setTenure(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 font-mono text-sm text-ink outline-none focus:border-signal"
              />
            </label>
            <label className="text-xs font-medium text-ink-soft">
              Bank interest rate (% p.a.)
              <input
                type="number"
                step="0.5"
                value={interestPct}
                onChange={(e) => setInterestPct(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 font-mono text-sm text-ink outline-none focus:border-signal"
              />
            </label>
            <label className="text-xs font-medium text-ink-soft">
              Processing fee (₹)
              <input
                type="number"
                value={processingFee}
                onChange={(e) => setProcessingFee(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 font-mono text-sm text-ink outline-none focus:border-signal"
              />
            </label>
            <label className="col-span-2 text-xs font-medium text-ink-soft">
              Lost instant bank / cash discount (₹)
              <input
                type="number"
                value={cashDiscount}
                onChange={(e) => setCashDiscount(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 font-mono text-sm text-ink outline-none focus:border-signal"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={status !== "idle"}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-signal px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-signal-ink disabled:opacity-60 sm:w-auto"
          >
            {status !== "idle" ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Scoring trap with Sarvam Prism…
              </>
            ) : (
              <>
                <ScanSearch className="size-4" aria-hidden="true" />
                X-Ray This EMI Trap
              </>
            )}
          </button>
        </form>
      ) : (
        /* Screenshot / PDF Scanner */
        <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5">
          <h2 className="text-base font-semibold text-ink">
            Upload Swiggy / Zepto / Amazon checkout screenshot or bill
          </h2>
          <p className="mt-0.5 text-xs text-ink-soft">
            <strong>Document AI (`sarvam-vision-v1`)</strong> reads the fine
            print · <strong>Sarvam 105B</strong> flags CCPA 2023 Dark Patterns ·{" "}
            <strong>SHA-256 cached</strong> (0 credits on re-upload).
          </p>

          <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line bg-paper/60 px-4 py-8 text-center transition hover:border-signal/60">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              disabled={status !== "idle"}
              onChange={handleFile}
              className="sr-only"
            />
            {status !== "idle" ? (
              <>
                <LoaderCircle className="size-8 animate-spin text-signal" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-ink">
                  {status === "running"
                    ? "Uploading to Document AI…"
                    : "Auditing CCPA dark patterns & scoring with Sarvam Prism…"}
                </p>
              </>
            ) : (
              <>
                <span className="flex size-12 items-center justify-center rounded-2xl bg-ink text-paper">
                  <Camera className="size-5" aria-hidden="true" />
                </span>
                <p className="mt-3 text-sm font-semibold text-ink">
                  Tap to upload checkout screenshot or PDF (max 5 MB)
                </p>
                <p className="mt-1 text-xs text-ink-soft">
                  Catches drip pricing, basket sneaking, surge fees &amp; GST
                  traps
                </p>
              </>
            )}
          </label>
        </section>
      )}

      {error && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      {/* Audit Result */}
      {audit && (
        <section className="pp-fade-up rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase ${SEVERITY_META[audit.trapSeverity].badge}`}
                >
                  {SEVERITY_META[audit.trapSeverity].label}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-line bg-paper px-2 py-0.5 font-mono text-[10px] text-ink-soft">
                  <Zap className="size-3 text-amber-600" aria-hidden="true" />
                  Prism {audit.latencyMs}ms
                </span>
                {cached && (
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                    Cached · 0 credits
                  </span>
                )}
              </div>
              <h2 className="mt-2 text-lg font-semibold text-ink">
                {audit.title}
              </h2>
            </div>
          </div>

          {/* Big Numbers */}
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-line bg-paper/60 p-3">
              <p className="text-[10px] font-medium uppercase text-ink-soft">
                Sticker price
              </p>
              <p className="mt-1 font-mono text-base font-semibold text-ink">
                {formatInr(audit.stickerPriceInr)}
              </p>
            </div>
            <div className="rounded-xl border border-red-200 bg-red-50 p-3">
              <p className="text-[10px] font-medium uppercase text-red-900">
                Hidden extra
              </p>
              <p className="mt-1 font-mono text-base font-semibold text-red-900">
                +{formatInr(audit.hiddenExtraInr)}
              </p>
            </div>
            <div className="rounded-xl bg-ink p-3 text-paper">
              <p className="text-[10px] font-medium uppercase text-paper/65">
                True cost
              </p>
              <p className="mt-1 font-mono text-base font-semibold">
                {formatInr(audit.trueTotalInr)}
              </p>
            </div>
          </div>

          {audit.emiBreakdown && (
            <p className="mt-2.5 text-center font-mono text-xs text-ink-soft">
              Effective hidden annual cost:{" "}
              <strong className="text-signal-ink">
                ~{audit.emiBreakdown.approxEffectiveAprPct}% APR
              </strong>{" "}
              (not 0%!)
            </p>
          )}

          {/* Flagged Dark Patterns */}
          {audit.darkPatterns.length > 0 && (
            <ul className="mt-4 space-y-2">
              {audit.darkPatterns.map((fp, i) => (
                <li
                  key={`${fp.label}-${i}`}
                  className="rounded-xl border border-amber-300 bg-amber-50/70 p-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-semibold text-amber-950">
                      <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                      {fp.label}
                    </span>
                    <span className="shrink-0 font-mono font-semibold text-amber-950">
                      +{formatInr(fp.amountInr)}
                    </span>
                  </div>
                  <p className="mt-1 text-amber-900/90">{fp.evidence}</p>
                  <p className="mt-1 text-[11px] text-ink-soft">{fp.ccpaNote}</p>
                </li>
              ))}
            </ul>
          )}

          {/* Actions — Full-Context Handoff to Courtroom */}
          <div className="mt-5 rounded-xl border border-line bg-paper/70 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Gavel className="size-4 text-signal" aria-hidden="true" />
                <h3 className="text-xs font-semibold text-ink sm:text-sm">
                  Discuss this X-Ray in Courtroom
                </h3>
              </div>
              <select
                aria-label="Courtroom language"
                value={handoffLang}
                onChange={(e) => setHandoffLang(e.target.value as PapaPayLanguage)}
                className="rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink outline-none focus:border-signal"
              >
                {PAPAPAY_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
            <p className="mt-1 text-[11px] text-ink-soft">
              Carries the exact sticker price, hidden fees, EMI math &amp; dark
              patterns straight into your voice call so they can break it down
              with you.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {PARENT_PERSONAS.map((personaId) => {
                const meta = PERSONA_META[personaId];
                const isPrimary = personaId === "strict_dad";
                return (
                  <Link
                    key={personaId}
                    href={courtroomHrefFor(personaId)}
                    className={`inline-flex items-center justify-center gap-2 rounded-full px-3 py-2 text-xs font-semibold transition ${
                      isPrimary
                        ? "bg-sarvam-forest text-white shadow-sm hover:bg-[#1f2c12]"
                        : "border border-line bg-surface text-ink hover:border-ink/30"
                    }`}
                  >
                    <PersonaAvatar persona={personaId} size="sm" variant="circle" />
                    <span>Talk to {meta.shortLabel}</span>
                    <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
                  </Link>
                );
              })}
            </div>
          </div>

          {audit.complaintDraft && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void copyComplaint()}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper px-4 py-2.5 text-xs font-semibold text-ink hover:border-ink/25"
              >
                {copiedComplaint ? (
                  <>
                    <Check className="size-3.5 text-leaf" aria-hidden="true" />
                    Copied NCH 1915 Draft
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5" aria-hidden="true" />
                    Copy NCH 1915 Complaint Draft
                  </>
                )}
              </button>
            </div>
          )}
        </section>
      )}
      </main>
      <IosMenuDrawer open={menuOpen} active="xray" onClose={() => setMenuOpen(false)} />
    </div>
  );
}
