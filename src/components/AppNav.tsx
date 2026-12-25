"use client";

import Link from "next/link";
import { Camera, Mic, ShieldAlert, Volume2 } from "lucide-react";

export type NavTab = "speak" | "scan" | "impulse" | "briefing";

interface AppNavProps {
  active: NavTab;
}

const ITEMS: Array<{
  id: NavTab;
  href: string;
  label: string;
  icon: typeof Mic;
}> = [
  { id: "speak", href: "/", label: "Speak", icon: Mic },
  { id: "scan", href: "/scan", label: "Scan Bill", icon: Camera },
  { id: "impulse", href: "/impulse", label: "Impulse Check", icon: ShieldAlert },
  { id: "briefing", href: "/briefing", label: "Weekly Audio", icon: Volume2 },
];

export default function AppNav({ active }: AppNavProps) {
  return (
    <nav
      aria-label="HisaabGuard flows"
      className="flex items-center gap-2 overflow-x-auto pb-0.5"
    >
      {ITEMS.map(({ id, href, label, icon: Icon }) => {
        const isActive = id === active;
        return (
          <Link
            key={id}
            href={href}
            aria-current={isActive ? "page" : undefined}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal/35 ${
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
