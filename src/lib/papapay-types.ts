import type { Category } from "./types";

export const PARENT_PERSONAS = ["strict_dad", "caring_mom", "baniya_uncle"] as const;
export type ParentPersona = (typeof PARENT_PERSONAS)[number];

export const COURTROOM_VERDICTS = ["active", "approved", "rejected"] as const;
export type CourtroomVerdict = (typeof COURTROOM_VERDICTS)[number];

export const PAPAPAY_LANGUAGES = [
  { code: "hi-IN", label: "Hindi / Hinglish" },
  { code: "en-IN", label: "English (India)" },
  { code: "mr-IN", label: "Marathi" },
  { code: "ta-IN", label: "Tamil" },
  { code: "te-IN", label: "Telugu" },
  { code: "bn-IN", label: "Bengali" },
  { code: "kn-IN", label: "Kannada" },
  { code: "pa-IN", label: "Punjabi" },
] as const;

export type PapaPayLanguage = (typeof PAPAPAY_LANGUAGES)[number]["code"];

export const PERSONA_META: Record<
  ParentPersona,
  { label: string; shortLabel: string; emoji: string; tagline: string }
> = {
  strict_dad: {
    label: "Strict Indian Dad",
    shortLabel: "Papa",
    emoji: "👨🏽",
    tagline: "Zero mercy for flash sales & ₹73 Zepto surge fees.",
  },
  caring_mom: {
    label: "Caring Indian Mom",
    shortLabel: "Mummy",
    emoji: "👩🏽",
    tagline: "Guilt-trips gently, asks if you ate ghar ka khana.",
  },
  baniya_uncle: {
    label: "Marwari Baniya Uncle",
    shortLabel: "Uncle ji",
    emoji: "🧔🏽",
    tagline: "Calculates compounding loss & opportunity cost in seconds.",
  },
};

export interface PrismTurnScore {
  approvalPct: number;
  approvalDelta: number;
  pImpulse: number;
  excuseQualityScore: number;
  recommendedVerdict: "reject" | "interrogate_more" | "approve";
  verdictProbabilities: {
    reject: number;
    interrogate_more: number;
    approve: number;
  };
  latencyMs: number;
}

export interface CourtroomTurn {
  turnNumber: number; // 0 = opening parent challenge, 1..3 = user excuse + parent reply
  role: "user" | "parent";
  text: string;
  source?: "voice" | "text" | "system";
  audioBase64?: string | null;
  speaker?: string | null;
  prism?: PrismTurnScore | null;
  createdAt: string;
}

export interface CourtroomSession {
  id: string;
  itemName: string;
  amountInr: number;
  category: Category;
  persona: ParentPersona;
  language: PapaPayLanguage;
  trapContext?: string | null;
  turns: CourtroomTurn[];
  approvalPct: number;
  pImpulse: number;
  verdict: CourtroomVerdict;
  amountSavedInr: number;
  roastQuote?: string | null;
  lastAudioBase64?: string | null;
  createdAt: string;
  updatedAt: string;
}

export const DARK_PATTERN_TYPES = [
  "drip_pricing",
  "basket_sneaking",
  "false_urgency",
  "confirm_shaming",
  "subscription_trap",
  "hidden_gst_interest",
] as const;

export type DarkPatternType = (typeof DARK_PATTERN_TYPES)[number];

export interface DarkPatternFlag {
  type: DarkPatternType;
  label: string;
  amountInr: number;
  evidence: string;
  ccpaNote: string;
}

export interface EmiBreakdown {
  stickerPriceInr: number;
  tenureMonths: number;
  annualInterestPct: number;
  upfrontDiscountedPrincipalInr: number;
  monthlyEmiInr: number;
  totalBankInterestInr: number;
  gstOnInterestInr: number;
  processingFeeInr: number;
  gstOnProcessingFeeInr: number;
  forfeitedCashDiscountInr: number;
  hiddenExtraCostInr: number;
  trueTotalCostInr: number;
  approxEffectiveAprPct: number;
}

export type TrapSeverity = "clean" | "mild_drip" | "dark_pattern" | "predatory";

export interface XrayAudit {
  id: string;
  mode: "emi" | "screenshot";
  fileHash?: string | null;
  title: string;
  stickerPriceInr: number;
  hiddenExtraInr: number;
  trueTotalInr: number;
  trapSeverity: TrapSeverity;
  trapProbabilities: Record<TrapSeverity, number>;
  darkPatterns: DarkPatternFlag[];
  emiBreakdown?: EmiBreakdown | null;
  complaintDraft?: string | null;
  rawMarkdown?: string | null;
  latencyMs: number;
  createdAt: string;
}
