import type {
  CATEGORIES,
  PAYMENT_MODES,
  TRANSACTION_SOURCES,
  VOICE_LANGUAGE_CODES,
} from "./constants";

export type Category = (typeof CATEGORIES)[number];
export type PaymentMode = (typeof PAYMENT_MODES)[number];
export type TransactionSource = (typeof TRANSACTION_SOURCES)[number];
export type VoiceLanguageCode = (typeof VOICE_LANGUAGE_CODES)[number];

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
