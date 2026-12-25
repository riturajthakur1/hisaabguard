"use client";

import Link from "next/link";
import { Gavel, Lock, ScanSearch } from "lucide-react";

export type NavTab = "courtroom" | "xray" | "vault";

interface AppNavProps {
  active: NavTab;
}

const ITEMS: Array<{
  id: NavTab;
  href: string;
  label: string;
  icon: typeof Gavel;
}> = [
  { id: "courtroom", href: "/", label: "Courtroom", icon: Gavel },
  { id: "xray", href: "/xray", label: "Trap X-Ray", icon: ScanSearch },
  { id: "vault", href: "/vault", label: "Papa's Vault", icon: Lock },
];

export default function AppNav({ active }: AppNavProps) {
  return (
    <nav
      aria-label="PakkaLoon navigation"
      className="flex items-center gap-2 overflow-x-auto pb-0.5"
    >
      {ITEMS.map(({ id, href, label, icon: Icon }) => {
        const isActive = id === active;
        return (
          <Link
            key={id}
            href={href}
            aria-current={isActive ? "page" : undefined}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal/35 ${
              isActive
                ? "bg-signal text-white shadow-sm"
                : "border border-line bg-surface text-ink hover:border-ink/25"
            }`}
          >
            <Icon className="size-3.5" aria-hidden="true" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
