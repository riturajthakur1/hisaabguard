"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Gavel, Link2, Lock, ScanSearch, Smartphone, Sparkles, X } from "lucide-react";
import PakkaLoonLogo from "./PakkaLoonLogo";

export type NavTab = "courtroom" | "xray" | "share" | "iphone" | "vault";

interface IosMenuDrawerProps {
  open: boolean;
  active: NavTab;
  onClose: () => void;
}

const ITEMS: Array<{
  id: NavTab;
  href: string;
  label: string;
  subtitle: string;
  icon: typeof Gavel;
}> = [
  {
    id: "courtroom",
    href: "/",
    label: "Courtroom",
    subtitle: "Live voice call with Papa, Mummy or Uncle",
    icon: Gavel,
  },
  {
    id: "xray",
    href: "/xray",
    label: "Trap X-Ray",
    subtitle: "Expose dark patterns & No-Cost EMI math",
    icon: ScanSearch,
  },
  {
    id: "share",
    href: "/share",
    label: "Share Link",
    subtitle: "Import Amazon / Flipkart product into call",
    icon: Link2,
  },
  {
    id: "iphone",
    href: "/iphone",
    label: "iPhone Back-Tap",
    subtitle: "Papa speaks right over Blinkit / Swiggy",
    icon: Smartphone,
  },
  {
    id: "vault",
    href: "/vault",
    label: "Papa's Vault",
    subtitle: "Blocked spend & saved roast cards",
    icon: Lock,
  },
];

export default function IosMenuDrawer({ open, active, onClose }: IosMenuDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="PakkaLu menu">
      <button
        type="button"
        aria-label="Close menu"
        onClick={onClose}
        className="pp-backdrop-in fixed inset-0 bg-ink/25 backdrop-blur-[2px]"
      />
      <aside className="pp-drawer-in relative z-10 flex h-full w-[min(82vw,310px)] flex-col bg-paper px-4 pb-6 pt-[max(1.25rem,env(safe-area-inset-top))] shadow-2xl">
        <div className="flex items-center justify-between px-1 pb-4">
          <div className="flex items-center gap-2.5">
            <PakkaLoonLogo size={26} className="text-ink" />
            <div>
              <p className="font-serif text-xl font-semibold leading-none tracking-tight text-ink">
                pakkalu
              </p>
              <p className="mt-0.5 text-[10.5px] text-ink-soft">by HisaabGuard</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="flex size-9 items-center justify-center rounded-full bg-surface text-ink-soft transition hover:text-ink"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <nav className="mt-2 flex flex-col gap-1.5" aria-label="Primary navigation">
          {ITEMS.map(({ id, href, label, subtitle, icon: Icon }) => {
            const isActive = id === active;
            return (
              <Link
                key={id}
                href={href}
                onClick={onClose}
                aria-current={isActive ? "page" : undefined}
                className={`flex items-center gap-3 rounded-2xl px-3.5 py-3 transition ${
                  isActive
                    ? "bg-surface text-ink ring-1 ring-line"
                    : "text-ink hover:bg-surface/70"
                }`}
              >
                <span
                  className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${
                    isActive ? "bg-ink text-white" : "bg-surface text-ink"
                  }`}
                >
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className="block truncate text-[11px] text-ink-soft">
                    {subtitle}
                  </span>
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto rounded-2xl bg-surface p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <Sparkles className="size-3.5 text-signal" aria-hidden="true" />
            5 Sarvam AI APIs Live
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">
            Saaras v4 · Sarvam 105B · Document AI · Sarvam Prism · Bulbul v4 Flash
          </p>
        </div>
      </aside>
    </div>
  );
}
