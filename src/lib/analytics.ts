import { LIMITS } from "./constants";
import { endOfIstMonth, startOfIstMonth } from "./ist";
import type { Category, Transaction } from "./types";

export interface DetectedLeak {
  merchant: string;
  count: number;
  totalInr: number;
  estimatedMonthlyInr: number;
  kind: "recurring_subscription" | "frequent_micro_spend" | "late_night_habit";
  reason: string;
}

export interface UpiVelocityMetrics {
  score: number; // 0 (calm & intentional) to 100 (high frictionless bleed)
  level: "low" | "moderate" | "high";
  monthlySpentInr: number;
  microSpendCount: number;
  microSpendTotalInr: number;
  lateNightCount: number;
  lateNightTotalInr: number;
  topCategory: { category: Category; amountInr: number } | null;
  topMerchant: { merchant: string; count: number; amountInr: number } | null;
}

const SUBSCRIPTION_HINTS = [
  "netflix",
  "spotify",
  "hotstar",
  "prime",
  "youtube",
  "icloud",
  "gym",
  "cult",
  "jio",
  "airtel",
  "swiggy one",
  "zomato gold",
  "chatgpt",
  "notion",
];

function getIstHour(iso: string): number {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 12;
  const shifted = new Date(ts + 330 * 60 * 1000);
  return shifted.getUTCHours();
}

export function analyzeSpending(transactions: Transaction[]): {
  velocity: UpiVelocityMetrics;
  leaks: DetectedLeak[];
} {
  const monthStart = startOfIstMonth().getTime();
  const monthEnd = endOfIstMonth().getTime();

  const monthlyTxns = transactions.filter((t) => {
    const ts = Date.parse(t.spentAt);
    return ts >= monthStart && ts < monthEnd;
  });

  let monthlySpentInr = 0;
  let microSpendCount = 0;
  let microSpendTotalInr = 0;
  let lateNightCount = 0;
  let lateNightTotalInr = 0;

  const byCategory = new Map<Category, number>();
  const byMerchant = new Map<string, { display: string; count: number; total: number; lateNight: number }>();

  for (const tx of monthlyTxns) {
    monthlySpentInr += tx.amountInr;
    byCategory.set(tx.category, (byCategory.get(tx.category) ?? 0) + tx.amountInr);

    const key = tx.merchant.trim().toLowerCase();
    const entry = byMerchant.get(key) ?? {
      display: tx.merchant.trim(),
      count: 0,
      total: 0,
      lateNight: 0,
    };
    entry.count += 1;
    entry.total += tx.amountInr;

    if (tx.paymentMode === "upi" && tx.amountInr < LIMITS.microSpendThresholdInr) {
      microSpendCount += 1;
      microSpendTotalInr += tx.amountInr;
    }

    const hour = getIstHour(tx.spentAt);
    if (hour >= 22 || hour <= 4) {
      lateNightCount += 1;
      lateNightTotalInr += tx.amountInr;
      entry.lateNight += 1;
    }

    byMerchant.set(key, entry);
  }

  let topCategory: UpiVelocityMetrics["topCategory"] = null;
  for (const [category, amountInr] of byCategory.entries()) {
    if (!topCategory || amountInr > topCategory.amountInr) {
      topCategory = { category, amountInr: Math.round(amountInr * 100) / 100 };
    }
  }

  let topMerchant: UpiVelocityMetrics["topMerchant"] = null;
  const leaks: DetectedLeak[] = [];

  for (const [key, entry] of byMerchant.entries()) {
    const roundedTotal = Math.round(entry.total * 100) / 100;
    if (!topMerchant || entry.total > topMerchant.amountInr) {
      topMerchant = { merchant: entry.display, count: entry.count, amountInr: roundedTotal };
    }

    const isSub = SUBSCRIPTION_HINTS.some((hint) => key.includes(hint));
    if (isSub && entry.total >= 99) {
      leaks.push({
        merchant: entry.display,
        count: entry.count,
        totalInr: roundedTotal,
        estimatedMonthlyInr: roundedTotal,
        kind: "recurring_subscription",
        reason: "Recurring plan or subscription — verify you still use it weekly.",
      });
    } else if (entry.lateNight >= 2) {
      leaks.push({
        merchant: entry.display,
        count: entry.count,
        totalInr: roundedTotal,
        estimatedMonthlyInr: roundedTotal,
        kind: "late_night_habit",
        reason: `${entry.lateNight} late-night orders (10 PM–4 AM IST) — peak impulse window.`,
      });
    } else if (entry.count >= 2 && roundedTotal / entry.count < LIMITS.microSpendThresholdInr) {
      leaks.push({
        merchant: entry.display,
        count: entry.count,
        totalInr: roundedTotal,
        estimatedMonthlyInr: roundedTotal,
        kind: "frequent_micro_spend",
        reason: `${entry.count} repeat small taps — invisible "pain-of-paying" bleed.`,
      });
    }
  }

  leaks.sort((a, b) => b.totalInr - a.totalInr);

  // Pain-of-Paying / UPI Velocity Score (0–100)
  const microWeight = Math.min(45, microSpendCount * 4.5);
  const lateWeight = Math.min(30, lateNightCount * 10);
  const repeatMerchants = [...byMerchant.values()].filter((m) => m.count >= 2).length;
  const repeatWeight = Math.min(25, repeatMerchants * 8);
  const score = Math.max(0, Math.min(100, Math.round(microWeight + lateWeight + repeatWeight)));
  const level: UpiVelocityMetrics["level"] =
    score >= 65 ? "high" : score >= 35 ? "moderate" : "low";

  return {
    velocity: {
      score,
      level,
      monthlySpentInr: Math.round(monthlySpentInr * 100) / 100,
      microSpendCount,
      microSpendTotalInr: Math.round(microSpendTotalInr * 100) / 100,
      lateNightCount,
      lateNightTotalInr: Math.round(lateNightTotalInr * 100) / 100,
      topCategory,
      topMerchant,
    },
    leaks: leaks.slice(0, 5),
  };
}

/** Stable string used with sha256Hex() to cache weekly briefings per ledger snapshot. */
export function buildLedgerSnapshotKey(
  velocity: UpiVelocityMetrics,
  leaks: DetectedLeak[],
  savedByGuardianInr: number,
): string {
  return JSON.stringify({
    monthly: Math.round(velocity.monthlySpentInr),
    micro: velocity.microSpendCount,
    late: velocity.lateNightCount,
    topCat: velocity.topCategory?.category ?? "",
    leaks: leaks.map((l) => `${l.merchant}:${l.count}:${Math.round(l.totalInr)}`),
    saved: Math.round(savedByGuardianInr),
  });
}
