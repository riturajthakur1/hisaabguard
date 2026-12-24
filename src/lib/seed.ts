import { startOfIstDay, startOfIstMonth } from "./ist";
import type { Category, PaymentMode, TransactionInsert } from "./types";

interface SeedTemplate {
  merchant: string;
  amountInr: number;
  category: Category;
  paymentMode: PaymentMode;
  hoursAgo: number;
  /** Ensure this sample falls on today's IST date even just after midnight. */
  today?: boolean;
  note?: string;
}

/**
 * Realistic Indian UPI / cash demo ledger. Every row is inserted with
 * source: "seed" and is visibly badged as demo data in the UI.
 */
const SEED_TEMPLATES: readonly SeedTemplate[] = [
  {
    merchant: "Swiggy",
    amountInr: 240,
    category: "Food & Delivery",
    paymentMode: "upi",
    hoursAgo: 1.2,
    today: true,
    note: "Demo seed · dinner order",
  },
  {
    merchant: "Auto",
    amountInr: 80,
    category: "Commute",
    paymentMode: "upi",
    hoursAgo: 3.5,
    today: true,
    note: "Demo seed · last-mile ride",
  },
  {
    merchant: "Chai",
    amountInr: 30,
    category: "Chai & Snacks",
    paymentMode: "cash",
    hoursAgo: 5,
    today: true,
    note: "Demo seed · evening chai",
  },
  {
    merchant: "Zepto",
    amountInr: 356,
    category: "Groceries",
    paymentMode: "upi",
    hoursAgo: 26,
    note: "Demo seed · 10-min groceries",
  },
  {
    merchant: "Jio Recharge",
    amountInr: 299,
    category: "Bills & Recharge",
    paymentMode: "upi",
    hoursAgo: 30,
    note: "Demo seed · monthly prepaid pack",
  },
  {
    merchant: "Rapido",
    amountInr: 64,
    category: "Commute",
    paymentMode: "upi",
    hoursAgo: 52,
    note: "Demo seed · bike taxi",
  },
  {
    merchant: "Zomato",
    amountInr: 310,
    category: "Food & Delivery",
    paymentMode: "upi",
    hoursAgo: 74,
    note: "Demo seed · lunch bowl",
  },
  {
    merchant: "Blinkit",
    amountInr: 214,
    category: "Groceries",
    paymentMode: "upi",
    hoursAgo: 100,
    note: "Demo seed · milk & eggs",
  },
  {
    merchant: "Netflix",
    amountInr: 199,
    category: "Entertainment",
    paymentMode: "upi",
    hoursAgo: 132,
    note: "Demo seed · monthly subscription",
  },
  {
    merchant: "Apollo Pharmacy",
    amountInr: 185,
    category: "Health",
    paymentMode: "upi",
    hoursAgo: 154,
    note: "Demo seed · medicines",
  },
  {
    merchant: "Amazon",
    amountInr: 649,
    category: "Shopping",
    paymentMode: "upi",
    hoursAgo: 194,
    note: "Demo seed · household order",
  },
  {
    merchant: "Kirana Store",
    amountInr: 420,
    category: "Groceries",
    paymentMode: "cash",
    hoursAgo: 228,
    note: "Demo seed · monthly staples",
  },
  {
    merchant: "Swiggy",
    amountInr: 198,
    category: "Food & Delivery",
    paymentMode: "upi",
    hoursAgo: 293,
    note: "Demo seed · repeat order",
  },
  {
    merchant: "Uber",
    amountInr: 156,
    category: "Commute",
    paymentMode: "upi",
    hoursAgo: 346,
    note: "Demo seed · airport drop",
  },
];

/**
 * Build the demo ledger relative to `now` so a freshly cloned app always shows
 * relevant "Today" / "This month" numbers regardless of when judges run it.
 */
export function buildSeedTransactions(now: Date = new Date()): TransactionInsert[] {
  const nowMs = now.getTime();
  const monthStartMs = startOfIstMonth(now).getTime();
  const todayStartMs = startOfIstDay(now).getTime();

  return SEED_TEMPLATES.map((template, index) => {
    let ts = nowMs - template.hoursAgo * 60 * 60 * 1000;

    // Keep all seed rows inside the current IST month.
    if (ts < monthStartMs) {
      ts = monthStartMs + (index + 1) * 60 * 1000;
    }

    // Keep the "today" samples inside today's IST day even at 00:05 IST.
    if (template.today && ts < todayStartMs) {
      ts = Math.min(nowMs, todayStartMs + (index + 1) * 60 * 1000);
    }

    // Never place demo data in the future.
    if (ts > nowMs) {
      ts = nowMs - (index + 1) * 1000;
    }

    return {
      merchant: template.merchant,
      amountInr: template.amountInr,
      category: template.category,
      paymentMode: template.paymentMode,
      source: "seed",
      transcript: null,
      note: template.note ?? "Demo seed data",
      spentAt: new Date(ts).toISOString(),
    };
  });
}

/** Default envelopes for Phase 2 — amounts in INR, tuned to the demo ledger. */
export const SEED_BUDGETS: readonly { category: Category; monthlyLimitInr: number }[] = [
  { category: "Food & Delivery", monthlyLimitInr: 3000 },
  { category: "Groceries", monthlyLimitInr: 4000 },
  { category: "Commute", monthlyLimitInr: 1500 },
  { category: "Entertainment", monthlyLimitInr: 800 },
  { category: "Shopping", monthlyLimitInr: 2500 },
];

/** Default savings goals for Phase 3. */
export const SEED_SAVINGS_GOALS: readonly {
  name: string;
  targetInr: number;
  savedInr: number;
}[] = [
  { name: "Emergency Fund", targetInr: 50_000, savedInr: 12_500 },
  { name: "Goa Trip", targetInr: 20_000, savedInr: 4_000 },
];
