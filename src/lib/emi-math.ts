import type { Category } from "./types";
import type { EmiBreakdown } from "./papapay-types";

/**
 * Deterministic Indian "No-Cost EMI" True-Cost Calculator.
 *
 * Exposes what retailers hide behind "0% EMI":
 *  - Banks STILL charge reducing-balance interest (retailer discounts it upfront)
 *  - You STILL pay 18% GST on every rupee of bank interest
 *  - Processing fee + 18% GST on the processing fee
 *  - Forfeited instant cash / bank card discount
 */
export function calculateNoCostEmiTrap(input: {
  stickerPriceInr: number;
  tenureMonths: number;
  annualInterestPct: number;
  processingFeeInr: number;
  forfeitedCashDiscountInr: number;
}): EmiBreakdown {
  const price = Math.max(1, input.stickerPriceInr);
  const months = Math.max(1, Math.min(60, Math.round(input.tenureMonths)));
  const r = Math.max(0, input.annualInterestPct) / 12 / 100;

  let principalLoan = price;
  let totalInterestInr = 0;

  if (r > 0) {
    // True No-Cost EMI solves: P_discounted = EMI * (1 - (1+r)^-n)/r
    // where retailer sets upfront discount so total (P_discounted + interest) == sticker price.
    const factor = (1 - Math.pow(1 + r, -months)) / r;
    const baseEmi = price / months;
    principalLoan = Math.min(price, baseEmi * factor);
    totalInterestInr = Math.max(0, price - principalLoan);
  }

  const gstOnInterestInr = totalInterestInr * 0.18;
  const processingFeeInr = Math.max(0, input.processingFeeInr);
  const gstOnProcessingFeeInr = processingFeeInr * 0.18;
  const forfeitedCashDiscountInr = Math.max(0, input.forfeitedCashDiscountInr);

  const hiddenExtraCostInr =
    gstOnInterestInr +
    processingFeeInr +
    gstOnProcessingFeeInr +
    forfeitedCashDiscountInr;

  const trueTotalCostInr = price + hiddenExtraCostInr;
  const monthlyOutflowInr = (price + gstOnInterestInr) / months;

  // Approximate annualized true effective extra cost % relative to upfront cash price.
  const cashPrice = Math.max(1, price - forfeitedCashDiscountInr);
  const effectiveExtraPct = ((trueTotalCostInr - cashPrice) / cashPrice) * 100;
  const approxEffectiveAprPct = (effectiveExtraPct / Math.max(months / 12, 0.25));

  return {
    stickerPriceInr: round2(price),
    tenureMonths: months,
    annualInterestPct: round2(input.annualInterestPct),
    upfrontDiscountedPrincipalInr: round2(principalLoan),
    monthlyEmiInr: round2(monthlyOutflowInr),
    totalBankInterestInr: round2(totalInterestInr),
    gstOnInterestInr: round2(gstOnInterestInr),
    processingFeeInr: round2(processingFeeInr),
    gstOnProcessingFeeInr: round2(gstOnProcessingFeeInr),
    forfeitedCashDiscountInr: round2(forfeitedCashDiscountInr),
    hiddenExtraCostInr: round2(hiddenExtraCostInr),
    trueTotalCostInr: round2(trueTotalCostInr),
    approxEffectiveAprPct: round2(Math.max(0, approxEffectiveAprPct)),
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface DemoScenario {
  id: string;
  badge: string;
  title: string;
  itemName: string;
  amountInr: number;
  category: Category;
  trapContext: string;
  sampleExcuses: string[];
}

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: "midnight-headphones",
    badge: "Impulse Classic",
    title: "₹2,499 Midnight Headphones",
    itemName: "Wireless headphones (flash sale)",
    amountInr: 2499,
    category: "Shopping",
    trapContext:
      "Flash sale countdown timer (false urgency) showing 50% off MRP ₹4,999. Late-night browse after 11 PM IST.",
    sampleExcuses: [
      "50% off sirf aaj raat ke liye hai!",
      "Office calls mein mic kharab ho raha hai",
      "Main next month Swiggy band kar dunga pakka",
    ],
  },
  {
    id: "zepto-drip",
    badge: "CCPA Drip Trap",
    title: "Zepto ₹399 Cart (+₹73 Hidden Fees)",
    itemName: "Late-night snacks & cold drink cart",
    amountInr: 472,
    category: "Food & Delivery",
    trapContext:
      "Drip pricing detected: ₹399 base items inflated to ₹472 via ₹15 handling fee, ₹20 small-cart fee, ₹28 rain/surge fee, and ₹10 platform fee (18.3% hidden markup).",
    sampleExcuses: [
      "Bas bhookh lagi hai aur bahar barish hai",
      "73 rupay hi toh extra hai, kya farak padta hai",
      "Kal se ghar ka khana hi khaunga",
    ],
  },
  {
    id: "no-cost-emi",
    badge: "EMI GST Trap",
    title: "₹24,999 \"No-Cost\" Phone EMI",
    itemName: "Smartphone upgrade on 6-mo No-Cost EMI",
    amountInr: 24999,
    category: "Shopping",
    trapContext:
      "6-month No-Cost EMI at 15% bank interest + ₹299 processing fee + forfeited ₹1,500 instant cash discount. Hidden extra cost = ~₹2,044 (18% GST on interest + fee + lost discount).",
    sampleExcuses: [
      "No-Cost EMI hai, zero interest lag raha hai",
      "Mahine ka sirf 4,200 hi toh dena hai",
      "Purane phone ki battery 1 din nahi chalti",
    ],
  },
  {
    id: "medicines",
    badge: "Genuine Need",
    title: "₹650 Monthly Medicines",
    itemName: "Prescription BP & vitamin refill",
    amountInr: 650,
    category: "Health",
    trapContext:
      "Planned monthly essential refill from pharmacy. No dark patterns detected.",
    sampleExcuses: [
      "Doctor ne monthly prescription diya hai",
      "Stock khatam hone wala hai, zaroori dawai hai",
      "Jan Aushadhi generic compare karke hi le raha hoon",
    ],
  },
];
