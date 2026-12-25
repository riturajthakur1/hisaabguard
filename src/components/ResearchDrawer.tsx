"use client";

import { useState } from "react";
import { BookOpen, ChevronDown } from "lucide-react";

const CITATIONS = [
  {
    title: "Ashraf, Karlan & Yin (2006, QJE) — 81% Commitment Savings Lift",
    detail:
      "Behavioral commitment devices increased real savings balances by 81 percentage points in 12 months. PakkaLoon turns family accountability into a friction-smart commitment device.",
  },
  {
    title: "NPCI / PIB (FY 2025–26) + Prelec & Loewenstein (1998)",
    detail:
      "UPI peaked at 25.46B txns/month (~₹1,260 avg ticket), erasing the 'pain of paying'. Facing a 3-turn Strict Indian Dad cross-examination restores conscious spending friction.",
  },
  {
    title: "CCPA India Dark Patterns Guidelines (2023–26)",
    detail:
      "Outlaws 13 deceptive UI patterns including drip pricing & basket sneaking (Zepto ₹7 lakh penalty; Swiggy, Zomato & Blinkit audits). Trap X-Ray flags them automatically & drafts NCH 1915 complaints.",
  },
  {
    title: "RBI Warnings — The \"No-Cost EMI\" 18% GST Trap",
    detail:
      "Banks still charge interest masked via upfront discount — consumers pay 18% GST on interest, processing fee + GST, and lose instant bank discounts.",
  },
] as const;

export default function ResearchDrawer() {
  const [open, setOpen] = useState(false);

  return (
    <section className="rounded-2xl border border-line bg-surface shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left text-xs font-semibold text-ink transition hover:bg-paper/60 sm:px-5"
      >
        <span className="flex items-center gap-2">
          <BookOpen className="size-3.5 text-ink-soft" aria-hidden="true" />
          Evidence &amp; behavioral science behind PakkaLoon
        </span>
        <ChevronDown
          className={`size-4 text-ink-soft transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <ul className="space-y-2.5 border-t border-line px-4 py-3.5 text-xs sm:px-5">
          {CITATIONS.map((c) => (
            <li key={c.title}>
              <p className="font-semibold text-ink">{c.title}</p>
              <p className="mt-0.5 text-ink-soft">{c.detail}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
