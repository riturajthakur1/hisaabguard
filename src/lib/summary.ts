import { LIMITS } from "./constants";
import { DAY_MS, endOfIstMonth, istMonthLabel, startOfIstDay, startOfIstMonth } from "./ist";
import type { LedgerSummary, Transaction } from "./types";

function roundRupees(amount: number): number {
  return Math.round(amount * 100) / 100;
}

/**
 * Deterministic ledger summary in IST (0 network calls, 0 credits).
 * - todaySpentInr: sum of spends on today's IST calendar day
 * - monthlySpentInr: sum of spends in the current IST calendar month
 * - upiMicroSpendCount: current-month UPI spends below ₹500
 */
export function summarizeLedger(transactions: Transaction[], now: Date = new Date()): LedgerSummary {
  const nowMs = now.getTime();
  const dayStart = startOfIstDay(now).getTime();
  const dayEnd = dayStart + DAY_MS;
  const monthStart = startOfIstMonth(now).getTime();
  const monthEnd = endOfIstMonth(now).getTime();

  let todaySpent = 0;
  let monthlySpent = 0;
  let monthlyCount = 0;
  let upiMicroSpendCount = 0;
  let voiceLoggedCount = 0;

  for (const transaction of transactions) {
    const ts = Date.parse(transaction.spentAt);
    if (Number.isNaN(ts)) continue;

    if (ts >= dayStart && ts < dayEnd && ts <= nowMs + 60_000) {
      todaySpent += transaction.amountInr;
    }

    if (ts >= monthStart && ts < monthEnd) {
      monthlySpent += transaction.amountInr;
      monthlyCount += 1;
      if (
        transaction.paymentMode === "upi" &&
        transaction.amountInr < LIMITS.microSpendThresholdInr
      ) {
        upiMicroSpendCount += 1;
      }
    }

    if (transaction.source === "voice") voiceLoggedCount += 1;
  }

  return {
    monthLabel: istMonthLabel(now),
    todaySpentInr: roundRupees(todaySpent),
    monthlySpentInr: roundRupees(monthlySpent),
    monthlyCount,
    upiMicroSpendCount,
    voiceLoggedCount,
    totalCount: transactions.length,
  };
}
