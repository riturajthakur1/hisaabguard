"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Equal,
  Link2,
  LoaderCircle,
  Lock,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import IosMenuDrawer from "@/components/IosMenuDrawer";
import PersonaAvatar from "@/components/PersonaAvatar";
import { CATEGORIES } from "@/lib/constants";
import {
  PAPAPAY_LANGUAGES,
  PARENT_PERSONAS,
  PERSONA_META,
  type PapaPayLanguage,
} from "@/lib/papapay-types";
import type { Category } from "@/lib/types";

interface ParsedProduct {
  itemName: string;
  amountInr: number;
  category: Category;
  merchant: string | null;
  trapContext: string;
  priceFetched?: boolean;
  source: "auto-fetch" | "sarvam-105b" | "heuristic";
}

function ShareTargetContent() {
  const searchParams = useSearchParams();
  const initialTitle = searchParams.get("title") ?? "";
  const initialText = searchParams.get("text") ?? "";
  const initialUrl = searchParams.get("url") ?? "";
  const hasIncomingShare = Boolean(initialTitle || initialText || initialUrl);

  const [menuOpen, setMenuOpen] = useState(false);
  const [rawInput, setRawInput] = useState(() =>
    [initialTitle, initialText, initialUrl].filter(Boolean).join("\n"),
  );
  const [parsing, setParsing] = useState(hasIncomingShare);
  const [error, setError] = useState<string | null>(null);

  const [product, setProduct] = useState<ParsedProduct | null>(null);
  const [botBlocked, setBotBlocked] = useState(false);
  const [itemName, setItemName] = useState("");
  const [amountStr, setAmountStr] = useState("");
  const [category, setCategory] = useState<Category>("Shopping");
  const [trapContext, setTrapContext] = useState("");
  const [language, setLanguage] = useState<PapaPayLanguage>("hi-IN");
  const autoRanRef = useRef(false);

  async function runParse(payload: { title?: string; text?: string; url?: string }) {
    setError(null);
    setParsing(true);
    try {
      const res = await fetch("/api/share-parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setError((data as { error?: string } | null)?.error ?? "Could not read product details.");
        return;
      }
      const parsedRes = data as { product: ParsedProduct; botBlocked?: boolean };
      const p = parsedRes.product;
      setProduct(p);
      setBotBlocked(Boolean(parsedRes.botBlocked));
      setItemName(p.itemName);
      setAmountStr(p.amountInr > 0 ? String(Math.round(p.amountInr)) : "");
      setCategory(p.category);
      setTrapContext(p.trapContext);
    } catch {
      setError("Network error while reading the shared product.");
    } finally {
      setParsing(false);
    }
  }

  // Auto-parse when opened directly from Amazon / Flipkart Share Sheet!
  useEffect(() => {
    if (!hasIncomingShare || autoRanRef.current) return;
    autoRanRef.current = true;
    void runParse({
      title: initialTitle || undefined,
      text: initialText || undefined,
      url: initialUrl || undefined,
    });
  }, [hasIncomingShare, initialTitle, initialText, initialUrl]);

  function handlePasteSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = rawInput.trim();
    if (!trimmed) {
      setError("Paste an Amazon/Flipkart link or shared product text first.");
      return;
    }
    const urlMatch = trimmed.match(/https?:\/\/\S+/i);
    void runParse({
      text: trimmed,
      url: urlMatch ? urlMatch[0] : undefined,
    });
  }

  function courtroomHref(personaId: (typeof PARENT_PERSONAS)[number]): string {
    const cleanAmt = Math.max(0, Math.round(Number(amountStr) || 0));
    const params = new URLSearchParams({
      persona: personaId,
      language,
      item: itemName.trim() || "Shared product",
      amount: String(cleanAmt > 0 ? cleanAmt : 999),
      category,
    });
    if (trapContext.trim()) {
      params.set("trap", trapContext.trim().slice(0, 500));
    }
    return `/?${params.toString()}`;
  }

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col bg-paper sm:max-w-lg sm:shadow-[0_0_60px_-15px_rgba(17,19,24,0.12)]">
      <div
        aria-hidden="true"
        className="pp-glow-drift pp-glow-dad pointer-events-none fixed inset-x-0 bottom-0 h-[44vh]"
      />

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
          Share to PakkaLoon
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
          Share from <strong>Amazon / Flipkart</strong> (Android Share Sheet) or
          paste a product link below.
        </p>

        {/* Paste Product Link / Text Form */}
        <form
          onSubmit={handlePasteSubmit}
          className="rounded-3xl border border-line bg-surface p-4 shadow-sm"
        >
          <label className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <Link2 className="size-3.5 text-ink-soft" aria-hidden="true" />
            Product link or shared text
          </label>
          <textarea
            rows={3}
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder="Paste from Amazon / Flipkart — e.g. Sony WH-CH520 Headphones ₹4,490 https://amzn.in/..."
            className="mt-2 w-full resize-none rounded-2xl border border-line bg-paper px-3.5 py-2.5 text-xs text-ink outline-none focus:border-ink/40"
          />
          <button
            type="submit"
            disabled={parsing}
            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink px-5 py-2.5 text-xs font-semibold text-white transition active:scale-[0.98] disabled:opacity-60"
          >
            {parsing ? (
              <>
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                Reading product details…
              </>
            ) : (
              <>
                <Sparkles className="size-3.5" aria-hidden="true" />
                Extract &amp; Prep Courtroom
              </>
            )}
          </button>
        </form>

        {error && (
          <p
            role="alert"
            className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-danger"
          >
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}

        {/* Parsed Product Review + 1-Tap Handoff to Papa / Mummy / Uncle */}
        {product && (
          <section className="pp-fade-up space-y-3 rounded-3xl border border-line bg-paper p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                <ShoppingBag className="size-3.5 text-sarvam-ochre" aria-hidden="true" />
                {product.merchant ?? "Shared Product"}
              </span>
              <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[10px] font-medium text-ink-soft">
                {product.priceFetched
                  ? "Price auto-fetched"
                  : product.source === "sarvam-105b"
                    ? "Sarvam 105B"
                    : "Quick parse"}
              </span>
            </div>

            {product.amountInr <= 0 && (
              <p className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-950">
                {botBlocked
                  ? `${product.merchant ?? "This store"} blocked automated price lookup (CAPTCHA/bot-check) — enter the ₹ price once below or scan a screenshot in Trap X-Ray.`
                  : "No ₹ price was found on that link — enter it once below or scan a screenshot in Trap X-Ray."}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <label className="col-span-2 text-[11px] font-medium text-ink-soft">
                Item name
                <input
                  type="text"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-ink/40"
                />
              </label>
              <label className="text-[11px] font-medium text-ink-soft">
                Price (₹)
                <input
                  type="number"
                  value={amountStr}
                  placeholder="Enter price"
                  onChange={(e) => setAmountStr(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2 font-mono text-sm text-ink outline-none focus:border-ink/40"
                />
              </label>
              <label className="text-[11px] font-medium text-ink-soft">
                Category
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as Category)}
                  className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink outline-none focus:border-ink/40"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex items-center justify-between pt-1">
              <p className="text-xs font-semibold text-ink">
                Defend this purchase to:
              </p>
              <select
                aria-label="Language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as PapaPayLanguage)}
                className="rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink outline-none"
              >
                {PAPAPAY_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {PARENT_PERSONAS.map((personaId) => {
                const meta = PERSONA_META[personaId];
                const isPrimary = personaId === "strict_dad";
                return (
                  <Link
                    key={personaId}
                    href={courtroomHref(personaId)}
                    className={`inline-flex items-center justify-center gap-2 rounded-full px-3 py-2.5 text-xs font-semibold transition active:scale-[0.98] ${
                      isPrimary
                        ? "bg-sarvam-forest text-white shadow-sm hover:bg-[#1f2c12]"
                        : "border border-line bg-surface text-ink hover:border-ink/30"
                    }`}
                  >
                    <PersonaAvatar persona={personaId} size="sm" variant="circle" />
                    <span>{meta.shortLabel}</span>
                    <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </main>

      <IosMenuDrawer open={menuOpen} active="share" onClose={() => setMenuOpen(false)} />
    </div>
  );
}

export default function SharePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-paper text-xs text-ink-soft">
          Opening PakkaLoon Share…
        </div>
      }
    >
      <ShareTargetContent />
    </Suspense>
  );
}
