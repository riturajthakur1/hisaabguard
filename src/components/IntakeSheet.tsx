"use client";

import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calculator,
  Camera,
  ClipboardPaste,
  Link2,
  LoaderCircle,
  ScanSearch,
  ShoppingBag,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import PersonaAvatar from "./PersonaAvatar";
import { CATEGORIES } from "@/lib/constants";
import { formatInr } from "@/lib/format";
import {
  PARENT_PERSONAS,
  PERSONA_META,
  type ParentPersona,
  type TrapSeverity,
  type XrayAudit,
} from "@/lib/papapay-types";
import type { Category } from "@/lib/types";

export type IntakeMode = "scan" | "link" | "emi";

export interface IntakeLaunchPayload {
  personaOverride: ParentPersona;
  xrayId?: string;
  itemName?: string;
  amountInr?: number;
  category?: Category;
  trapContext?: string;
}

interface IntakeSheetProps {
  mode: IntakeMode | null;
  onChangeMode: (mode: IntakeMode) => void;
  onClose: () => void;
  onStartCall: (payload: IntakeLaunchPayload) => void;
}

interface ParsedProduct {
  itemName: string;
  amountInr: number;
  category: Category;
  merchant: string | null;
  trapContext: string;
  priceFetched?: boolean;
  source: "auto-fetch" | "sarvam-105b" | "heuristic";
}

const SEVERITY_LABEL: Record<TrapSeverity, { label: string; cls: string }> = {
  clean: { label: "Clean", cls: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  mild_drip: { label: "Mild Drip", cls: "border-amber-200 bg-amber-50 text-amber-900" },
  dark_pattern: { label: "CCPA Dark Pattern", cls: "border-orange-300 bg-orange-50 text-orange-950" },
  predatory: { label: "Predatory Trap", cls: "border-red-300 bg-red-50 text-red-900" },
};

export default function IntakeSheet({
  mode,
  onChangeMode,
  onClose,
  onStartCall,
}: IntakeSheetProps) {
  // Link intake state
  const [linkText, setLinkText] = useState("");
  const [linkLoading, setLinkLoading] = useState(false);
  const [parsedProduct, setParsedProduct] = useState<ParsedProduct | null>(null);
  const [botBlocked, setBotBlocked] = useState(false);
  const [editItem, setEditItem] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editCategory, setEditCategory] = useState<Category>("Shopping");

  // EMI state
  const [emiTitle, setEmiTitle] = useState('iPhone "No-Cost" EMI');
  const [emiPrice, setEmiPrice] = useState("24999");
  const [emiTenure, setEmiTenure] = useState("6");
  const [emiRate, setEmiRate] = useState("15");
  const [emiFee, setEmiFee] = useState("299");
  const [emiDiscount, setEmiDiscount] = useState("1500");

  // Shared X-Ray audit state (Scan + EMI)
  const [xrayStatus, setXrayStatus] = useState<"idle" | "running" | "polling">("idle");
  const [audit, setAudit] = useState<XrayAudit | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!mode) return null;

  function switchTab(next: IntakeMode) {
    setError(null);
    onChangeMode(next);
  }

  async function parseSharedLink(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed) {
      setError("Paste an Amazon, Flipkart, or Myntra product link first.");
      return;
    }
    setError(null);
    setLinkLoading(true);
    try {
      const urlMatch = trimmed.match(/https?:\/\/\S+/i);
      const res = await fetch("/api/share-parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: trimmed,
          url: urlMatch ? urlMatch[0] : undefined,
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setError((data as { error?: string } | null)?.error ?? "Could not extract product.");
        return;
      }
      const typed = data as { product: ParsedProduct; botBlocked?: boolean };
      setParsedProduct(typed.product);
      setBotBlocked(Boolean(typed.botBlocked));
      setEditItem(typed.product.itemName);
      setEditPrice(typed.product.amountInr > 0 ? String(Math.round(typed.product.amountInr)) : "");
      setEditCategory(typed.product.category);
    } catch {
      setError("Network error while fetching product details.");
    } finally {
      setLinkLoading(false);
    }
  }

  async function handleClipboardPaste() {
    setError(null);
    if (!navigator.clipboard?.readText) {
      setError("Clipboard button unavailable here — paste manually in the box below.");
      return;
    }
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        setError("Your clipboard is empty — copy a product link from Amazon/Flipkart first.");
        return;
      }
      setLinkText(text);
      await parseSharedLink(text);
    } catch {
      setError("Clipboard access denied — paste the link directly into the box below.");
    }
  }

  async function runEmiCheck(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setAudit(null);
    setXrayStatus("running");
    try {
      const res = await fetch("/api/xray", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: emiTitle.trim() || "No-Cost EMI Offer",
          stickerPriceInr: Number(emiPrice),
          tenureMonths: Number(emiTenure),
          annualInterestPct: Number(emiRate),
          processingFeeInr: Number(emiFee),
          forfeitedCashDiscountInr: Number(emiDiscount),
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setError((data as { error?: string } | null)?.error ?? "EMI X-Ray failed.");
        return;
      }
      setAudit((data as { audit: XrayAudit }).audit);
    } catch {
      setError("Network error running EMI X-Ray.");
    } finally {
      setXrayStatus("idle");
    }
  }

  async function pollScan(jobId: string, fileHash: string) {
    setXrayStatus("polling");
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
        setXrayStatus("idle");
        return;
      }
      setAudit((data as { audit: XrayAudit }).audit);
      setXrayStatus("idle");
      return;
    }
    setError("Document AI is still processing — retry in a moment.");
    setXrayStatus("idle");
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("File must be under 5 MB.");
      return;
    }
    setError(null);
    setAudit(null);
    setXrayStatus("running");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/xray", { method: "POST", body: form });
      const data: unknown = await res.json().catch(() => null);
      if (res.status === 202 && data) {
        const j = data as { jobId: string; fileHash: string };
        await pollScan(j.jobId, j.fileHash);
        return;
      }
      if (!res.ok) {
        setError((data as { error?: string } | null)?.error ?? "Screenshot scan failed.");
        setXrayStatus("idle");
        return;
      }
      setAudit((data as { audit: XrayAudit }).audit);
      setXrayStatus("idle");
    } catch {
      setError("Network error uploading screenshot.");
      setXrayStatus("idle");
    }
  }

  function launchFromLink(personaId: ParentPersona) {
    const cleanAmt = Math.max(0, Math.round(Number(editPrice) || 0));
    onStartCall({
      personaOverride: personaId,
      itemName: editItem.trim() || "Shared product",
      amountInr: cleanAmt > 0 ? cleanAmt : undefined,
      category: editCategory,
      trapContext: parsedProduct?.trapContext || undefined,
    });
  }

  function launchFromAudit(personaId: ParentPersona) {
    if (!audit) return;
    onStartCall({
      personaOverride: personaId,
      xrayId: audit.id,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Check before you buy"
    >
      <button
        type="button"
        aria-label="Close sheet"
        onClick={onClose}
        className="pp-backdrop-in fixed inset-0 bg-ink/30 backdrop-blur-[2px]"
      />
      <div className="pp-sheet-up pp-sheet-shadow relative z-10 max-h-[86dvh] w-full max-w-md overflow-y-auto rounded-t-[32px] bg-paper px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 sm:max-w-lg">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-ink/15" aria-hidden="true" />

        {/* Header + Inline Mode Switcher */}
        <div className="flex items-center justify-between gap-2 pb-3">
          <div className="inline-flex rounded-full bg-surface p-1 ring-1 ring-line/70">
            {(
              [
                { id: "scan", label: "Scan Bill", icon: Camera },
                { id: "link", label: "Paste Link", icon: Link2 },
                { id: "emi", label: "EMI Trap", icon: Calculator },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => switchTab(id)}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11.5px] font-semibold transition ${
                  mode === id
                    ? "bg-white text-ink shadow-sm"
                    : "text-ink-soft hover:text-ink"
                }`}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface text-ink-soft hover:text-ink"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* =============================================================== */}
        {/*  TAB 1: PASTE / CLIPBOARD LINK (Amazon / Flipkart)              */}
        {/* =============================================================== */}
        {mode === "link" && (
          <div className="space-y-3">
            <button
              type="button"
              disabled={linkLoading}
              onClick={() => void handleClipboardPaste()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-surface px-4 py-3 text-xs font-semibold text-ink ring-1 ring-line transition hover:bg-black/[0.04] active:scale-[0.99] disabled:opacity-55"
            >
              {linkLoading ? (
                <LoaderCircle className="size-4 animate-spin text-ink" aria-hidden="true" />
              ) : (
                <ClipboardPaste className="size-4 text-sarvam-ochre" aria-hidden="true" />
              )}
              1-Tap Paste Copied Amazon / Flipkart Link
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void parseSharedLink(linkText);
              }}
              className="space-y-2"
            >
              <textarea
                rows={2}
                value={linkText}
                onChange={(e) => setLinkText(e.target.value)}
                placeholder="Or paste product link / text here…"
                className="w-full resize-none rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-xs text-ink outline-none focus:border-ink/40"
              />
              <button
                type="submit"
                disabled={linkLoading}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-ink px-4 py-2.5 text-xs font-semibold text-white transition active:scale-[0.98] disabled:opacity-55"
              >
                <Sparkles className="size-3.5" aria-hidden="true" />
                {linkLoading ? "Fetching price & details…" : "Fetch Price & Details"}
              </button>
            </form>

            {parsedProduct && (
              <div className="pp-fade-up space-y-3 rounded-2xl border border-line bg-surface/70 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <ShoppingBag className="size-3.5 text-sarvam-ochre" aria-hidden="true" />
                    {parsedProduct.merchant ?? "Shared Product"}
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] text-ink-soft ring-1 ring-line">
                    {parsedProduct.priceFetched ? "Price auto-fetched" : "Sarvam 105B"}
                  </span>
                </div>

                {Number(editPrice) <= 0 && (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950">
                    {botBlocked
                      ? `${parsedProduct.merchant ?? "Store"} blocked auto-price — enter ₹ once below.`
                      : "Enter the ₹ price once below so they can grill you accurately."}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={editItem}
                    onChange={(e) => setEditItem(e.target.value)}
                    placeholder="Product name"
                    className="col-span-2 rounded-xl border border-line bg-paper px-3 py-2 text-xs font-medium text-ink outline-none"
                  />
                  <input
                    type="number"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    placeholder="Price (₹)"
                    className="rounded-xl border border-line bg-paper px-3 py-2 font-mono text-xs text-ink outline-none"
                  />
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as Category)}
                    className="rounded-xl border border-line bg-paper px-2.5 py-2 text-xs text-ink outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <p className="text-[11px] font-semibold text-ink">
                  Start call immediately with:
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {PARENT_PERSONAS.map((pid) => (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => launchFromLink(pid)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-full px-2.5 py-2 text-[11px] font-semibold transition active:scale-95 ${
                        pid === "strict_dad"
                          ? "bg-sarvam-forest text-white"
                          : "bg-white text-ink ring-1 ring-line"
                      }`}
                    >
                      <PersonaAvatar persona={pid} size="sm" variant="circle" />
                      {PERSONA_META[pid].shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* =============================================================== */}
        {/*  TAB 2: SCAN CHECKOUT / BILL (Document AI + Prism)              */}
        {/* =============================================================== */}
        {mode === "scan" && (
          <div className="space-y-3">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-line bg-surface/60 px-4 py-6 text-center transition hover:border-ink/40">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                disabled={xrayStatus !== "idle"}
                onChange={handleFileSelect}
                className="sr-only"
              />
              {xrayStatus !== "idle" ? (
                <>
                  <LoaderCircle className="size-7 animate-spin text-ink" aria-hidden="true" />
                  <p className="mt-2.5 text-xs font-semibold text-ink">
                    {xrayStatus === "running"
                      ? "Uploading to Sarvam Document AI…"
                      : "Auditing hidden fees & scoring with Prism…"}
                  </p>
                </>
              ) : (
                <>
                  <span className="flex size-11 items-center justify-center rounded-2xl bg-ink text-white">
                    <Camera className="size-5" aria-hidden="true" />
                  </span>
                  <p className="mt-2.5 text-xs font-semibold text-ink">
                    Tap to pick Swiggy / Zepto / Amazon screenshot
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-soft">
                    Catches surge fees, basket sneaking &amp; GST traps (max 5 MB)
                  </p>
                </>
              )}
            </label>
          </div>
        )}

        {/* =============================================================== */}
        {/*  TAB 3: NO-COST EMI TRAP MATH                                   */}
        {/* =============================================================== */}
        {mode === "emi" && (
          <form onSubmit={runEmiCheck} className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <label className="col-span-2 text-[11px] font-medium text-ink-soft">
                Offer / item
                <input
                  type="text"
                  value={emiTitle}
                  onChange={(e) => setEmiTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink outline-none"
                />
              </label>
              <label className="text-[11px] font-medium text-ink-soft">
                Sticker price (₹)
                <input
                  type="number"
                  value={emiPrice}
                  onChange={(e) => setEmiPrice(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2 font-mono text-xs text-ink outline-none"
                />
              </label>
              <label className="text-[11px] font-medium text-ink-soft">
                Months
                <input
                  type="number"
                  value={emiTenure}
                  onChange={(e) => setEmiTenure(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2 font-mono text-xs text-ink outline-none"
                />
              </label>
              <label className="text-[11px] font-medium text-ink-soft">
                Lost cash discount (₹)
                <input
                  type="number"
                  value={emiDiscount}
                  onChange={(e) => setEmiDiscount(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2 font-mono text-xs text-ink outline-none"
                />
              </label>
              <label className="text-[11px] font-medium text-ink-soft">
                Processing fee (₹)
                <input
                  type="number"
                  value={emiFee}
                  onChange={(e) => setEmiFee(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2 font-mono text-xs text-ink outline-none"
                />
              </label>
            </div>
            <input type="hidden" value={emiRate} onChange={(e) => setEmiRate(e.target.value)} />
            <button
              type="submit"
              disabled={xrayStatus !== "idle"}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink px-5 py-2.5 text-xs font-semibold text-white transition active:scale-[0.98] disabled:opacity-60"
            >
              {xrayStatus !== "idle" ? (
                <>
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                  Calculating with Sarvam Prism…
                </>
              ) : (
                <>
                  <ScanSearch className="size-3.5" aria-hidden="true" />
                  Expose Hidden EMI Cost
                </>
              )}
            </button>
          </form>
        )}

        {error && (
          <p
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-danger"
          >
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}

        {/* Shared Compact X-Ray Result Card (for Scan + EMI tabs) */}
        {(mode === "scan" || mode === "emi") && audit && (
          <div className="pp-fade-up mt-3.5 space-y-3 rounded-2xl border border-line bg-surface/80 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${SEVERITY_LABEL[audit.trapSeverity].cls}`}
              >
                {SEVERITY_LABEL[audit.trapSeverity].label}
              </span>
              <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-ink-soft">
                <Zap className="size-3 text-amber-500" aria-hidden="true" />
                Prism {audit.latencyMs}ms
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded-xl bg-white p-2 ring-1 ring-line/60">
                <p className="text-[9.5px] uppercase text-ink-soft">Sticker</p>
                <p className="mt-0.5 font-mono text-xs font-bold text-ink">
                  {formatInr(audit.stickerPriceInr)}
                </p>
              </div>
              <div className="rounded-xl bg-red-50 p-2 ring-1 ring-red-200">
                <p className="text-[9.5px] uppercase text-danger">Hidden</p>
                <p className="mt-0.5 font-mono text-xs font-bold text-danger">
                  +{formatInr(audit.hiddenExtraInr)}
                </p>
              </div>
              <div className="rounded-xl bg-ink p-2 text-white">
                <p className="text-[9.5px] uppercase text-white/70">True Total</p>
                <p className="mt-0.5 font-mono text-xs font-bold">
                  {formatInr(audit.trueTotalInr)}
                </p>
              </div>
            </div>

            {audit.emiBreakdown && (
              <p className="text-center font-mono text-[11px] text-ink-soft">
                True annual rate:{" "}
                <strong className="text-danger">
                  ~{audit.emiBreakdown.approxEffectiveAprPct}% APR
                </strong>
              </p>
            )}

            {audit.darkPatterns.length > 0 && (
              <ul className="space-y-1">
                {audit.darkPatterns.slice(0, 3).map((dp, i) => (
                  <li
                    key={i}
                    className="flex items-center justify-between gap-2 rounded-xl bg-amber-50/80 px-2.5 py-1.5 text-[11px] text-amber-950"
                  >
                    <span className="flex items-center gap-1 truncate font-medium">
                      <AlertTriangle className="size-3 shrink-0 text-amber-700" aria-hidden="true" />
                      {dp.label}
                    </span>
                    <span className="shrink-0 font-mono font-semibold">
                      +{formatInr(dp.amountInr)}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <p className="text-[11px] font-semibold text-ink">
              Discuss these exact fees live with:
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {PARENT_PERSONAS.map((pid) => (
                <button
                  key={pid}
                  type="button"
                  onClick={() => launchFromAudit(pid)}
                  className={`inline-flex items-center justify-center gap-1 rounded-full px-2 py-2 text-[11px] font-semibold transition active:scale-95 ${
                    pid === "strict_dad"
                      ? "bg-sarvam-forest text-white"
                      : "bg-white text-ink ring-1 ring-line"
                  }`}
                >
                  <PersonaAvatar persona={pid} size="sm" variant="circle" />
                  <span>{PERSONA_META[pid].shortLabel}</span>
                  <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
