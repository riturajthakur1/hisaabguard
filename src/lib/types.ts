import type {
  CATEGORIES,
  IMPULSE_ACTIONS,
  IMPULSE_DECISIONS,
  PAYMENT_MODES,
  TRANSACTION_SOURCES,
  VOICE_LANGUAGE_CODES,
} from "./constants";

export type Category = (typeof CATEGORIES)[number];
export type PaymentMode = (typeof PAYMENT_MODES)[number];
export type TransactionSource = (typeof TRANSACTION_SOURCES)[number];
export type VoiceLanguageCode = (typeof VOICE_LANGUAGE_CODES)[number];
export type ImpulseAction = (typeof IMPULSE_ACTIONS)[number];
export type ImpulseDecision = (typeof IMPULSE_DECISIONS)[number];

/** Transaction row as returned to the client (never includes the internal workspace id). */
export interface Transaction {
  id: string;
  merchant: string;
  amountInr: number;
  category: Category;
  paymentMode: PaymentMode;
  source: TransactionSource;
  transcript?: string | null;
  note?: string | null;
  spentAt: string;
  createdAt: string;
}

/** Validated shape accepted when inserting a ledger row. */
export interface TransactionInsert {
  merchant: string;
  amountInr: number;
  category: Category;
  paymentMode: PaymentMode;
  source: TransactionSource;
  transcript?: string | null;
  note?: string | null;
  spentAt?: string;
}

/** Shape the manual-entry API accepts before source/defaults are applied. */
export interface CreateTransactionInput {
  merchant: string;
  amountInr: number;
  category: Category;
  paymentMode: PaymentMode;
  note?: string;
  spentAt?: string;
}

/** Strict shape expected from Sarvam 105B after parsing a voice transcript. */
export interface ExtractedExpense {
  merchant: string;
  amountInr: number;
  category: Category;
  paymentMode: PaymentMode;
}

export interface LedgerSummary {
  monthLabel: string;
  todaySpentInr: number;
  monthlySpentInr: number;
  monthlyCount: number;
  upiMicroSpendCount: number;
  voiceLoggedCount: number;
  totalCount: number;
}

export type DbMode = "supabase" | "turso" | "local-json";

export interface HealthResponse {
  ok: true;
  dbMode: DbMode;
  sarvamConfigured: boolean;
  timestamp: string;
}

export interface TransactionsResponse {
  transactions: Transaction[];
  summary: LedgerSummary;
  dbMode: DbMode;
}

export interface DeleteTransactionResponse {
  deleted: true;
  id?: string;
  scope?: "all";
  deletedCount?: number;
}

export interface VoiceLogResponse {
  transcript: string;
  languageCode: string | null;
  transactions: Transaction[];
  savedIds: string[];
}

export interface ApiErrorBody {
  error: string;
  code: string;
  retryAfterSeconds?: number;
}

export interface ManualTransactionResponse {
  transaction: Transaction;
}

/* -------------------------------------------------------------------------- */
/*  Phase 2: Budgets, Goals, Impulse Guardian (Prism), Receipt Scan (Doc AI)  */
/* -------------------------------------------------------------------------- */

export interface Budget {
  id: string;
  category: Category;
  monthlyLimitInr: number;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetEnvelope extends Budget {
  spentInr: number;
  remainingInr: number;
  usedPct: number;
  status: "safe" | "warning" | "danger";
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetInr: number;
  savedInr: number;
  targetDate?: string | null;
  createdAt: string;
}

export interface BudgetsResponse {
  envelopes: BudgetEnvelope[];
  totalBudgetInr: number;
  totalSpentInr: number;
  dbMode: DbMode;
}

export interface GoalsResponse {
  goals: SavingsGoal[];
  totalSavedByGuardianInr: number;
  dbMode: DbMode;
}

export interface ImpulseCheck {
  id: string;
  itemName: string;
  amountInr: number;
  category: Category;
  reason?: string | null;
  pImpulse: number;
  budgetRiskScore: number;
  budgetRiskProbabilities: {
    low: number;
    medium: number;
    high: number;
    critical: number;
  };
  recommendedAction: ImpulseAction;
  actionProbabilities: Record<ImpulseAction, number>;
  actionConfidence: number;
  goalDelayDays: number;
  latencyMs: number;
  userDecision: ImpulseDecision;
  amountSavedInr: number;
  createdAt: string;
}

export interface ImpulseListResponse {
  checks: ImpulseCheck[];
  totalSavedInr: number;
  goal: SavingsGoal | null;
  dbMode: DbMode;
}

export interface ImpulseCheckResponse {
  check: ImpulseCheck;
  goalImpactLabel: string;
  envelopeRemainingAfterInr: number;
  envelopeLimitInr: number;
}

export interface ReceiptLineItem {
  name: string;
  qty: number;
  amountInr: number;
}

export interface ReceiptHiddenFee {
  label: string;
  amountInr: number;
  reason: string;
}

export interface ReceiptScan {
  id: string;
  fileHash: string;
  filename: string;
  mimeType: string;
  merchant: string;
  receiptDate?: string | null;
  category: Category;
  items: ReceiptLineItem[];
  hiddenFees: ReceiptHiddenFee[];
  hiddenFeesTotalInr: number;
  totalInr: number;
  rawMarkdown?: string | null;
  createdAt: string;
}

export interface ReceiptScanResponse {
  status: "completed";
  cached: boolean;
  scan: ReceiptScan;
}

export interface ReceiptScanProcessingResponse {
  status: "processing";
  jobId: string;
  fileHash: string;
  filename: string;
  mimeType: string;
}
