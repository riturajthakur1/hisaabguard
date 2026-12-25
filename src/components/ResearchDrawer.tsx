"use client";

import { useState } from "react";
import { BookOpen, ChevronDown } from "lucide-react";

const CITATIONS = [
  {
    title: "NPCI / PIB (FY 2025–26 · Oct–Nov 2026)",
    detail:
      "UPI crossed 24,162 crore txns/yr (₹314 lakh crore) and peaked at 25.46B/month in Oct 2026 (~₹1,260 avg ticket) — making micro-spending effortless.",
  },
  {
    title: "Prelec & Loewenstein (1998) — Pain of Paying",
    detail:
      "Frictionless digital payments decouple consumption from cash loss. Our UPI Velocity Meter makes invisible small taps visible again.",
  },
  {
    title: "Thaler (1999) — Mental Accounting",
    detail:
      "Category budget envelopes restore self-control where a single flat bank balance hides discretionary bleed.",
  },
  {
    title: "Gollwitzer (1999) — Cooling-Off Friction",
    detail:
      "A brief pre-purchase pause curbs impulse buys. Sarvam Prism (~100 ms warm) flags risk before you scan the QR.",
  },
  {
    title: "Fogg (2009) — Behavior Model (B = MAP)",
    detail:
      "Manual trackers fail from high friction. 2-second Hinglish voice (Saaras) + bill photo scanning (Document AI) removes the barrier.",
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
          Why this works — verified research &amp; 5 Sarvam products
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
