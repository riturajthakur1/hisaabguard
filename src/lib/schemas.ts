import { z } from "zod";
import {
  CATEGORIES,
  LIMITS,
  PAYMENT_MODES,
  TRANSACTION_SOURCES,
  VOICE_LANGUAGE_CODES,
} from "./constants";

/* -------------------------------------------------------------------------- */
/*  Primitives                                                                */
/* -------------------------------------------------------------------------- */

const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const MAX_PAST_MS = 366 * 24 * 60 * 60 * 1000;

export const categorySchema = z.enum(CATEGORIES);
export const paymentModeSchema = z.enum(PAYMENT_MODES);
export const transactionSourceSchema = z.enum(TRANSACTION_SOURCES);
export const voiceLanguageSchema = z.enum(VOICE_LANGUAGE_CODES);

export const merchantSchema = z
  .string({ error: "merchant must be a string" })
  .trim()
  .min(1, "merchant is required")
  .max(LIMITS.maxMerchantChars, `merchant must be at most ${LIMITS.maxMerchantChars} characters`);

export const amountInrSchema = z
  .number({ error: "amountInr must be a number" })
  .finite("amountInr must be a finite number")
  .min(LIMITS.minAmountInr, `amountInr must be at least ₹${LIMITS.minAmountInr}`)
  .max(LIMITS.maxAmountInr, `amountInr must be at most ₹${LIMITS.maxAmountInr}`);

/**
 * Models sometimes return amounts as strings ("₹240", "1,200", "240 rupees").
 * Accept those safely while still rejecting booleans, objects and non-positive values.
 */
const flexibleAmountInrSchema = z.preprocess((value) => {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const cleaned = value
      .replace(/[₹,\s]/g, "")
      .replace(/(?:rs\.?|inr|rupees?)/gi, "");
    if (cleaned === "") return Number.NaN;
    return Number(cleaned);
  }
  return value;
}, amountInrSchema);

const isoDateTimeSchema = z.iso.datetime({ offset: true });

const spentAtSchema = isoDateTimeSchema
  .optional()
  .superRefine((value, ctx) => {
    if (!value) return;
    const ts = Date.parse(value);
    const now = Date.now();
    if (Number.isNaN(ts)) {
      ctx.addIssue({ code: "custom", message: "spentAt must be a valid ISO-8601 timestamp" });
      return;
    }
    if (ts > now + MAX_FUTURE_SKEW_MS) {
      ctx.addIssue({ code: "custom", message: "spentAt cannot be in the future" });
    }
    if (ts < now - MAX_PAST_MS) {
      ctx.addIssue({ code: "custom", message: "spentAt is too far in the past" });
    }
  });

/* -------------------------------------------------------------------------- */
/*  Transactions                                                              */
/* -------------------------------------------------------------------------- */

/** Body for POST /api/transactions (manual entry). Strict: no mass assignment. */
export const createTransactionSchema = z
  .strictObject({
    merchant: merchantSchema,
    amountInr: amountInrSchema,
    category: categorySchema,
    paymentMode: paymentModeSchema.default("upi"),
    note: z
      .string()
      .trim()
      .max(LIMITS.maxNoteChars, `note must be at most ${LIMITS.maxNoteChars} characters`)
      .optional(),
    spentAt: spentAtSchema,
  })
  .strict();

/** Full transaction row returned by the API. */
export const transactionSchema = z.object({
  id: z.uuid(),
  merchant: merchantSchema,
  amountInr: amountInrSchema,
  category: categorySchema,
  paymentMode: paymentModeSchema,
  source: transactionSourceSchema,
  transcript: z.string().max(4000).nullable().optional(),
  note: z.string().max(LIMITS.maxNoteChars).nullable().optional(),
  spentAt: isoDateTimeSchema,
  createdAt: isoDateTimeSchema,
});

export const transactionsListResponseSchema = z.object({
  transactions: z.array(transactionSchema),
  summary: z.object({
    monthLabel: z.string(),
    todaySpentInr: z.number().nonnegative(),
    monthlySpentInr: z.number().nonnegative(),
    monthlyCount: z.number().int().nonnegative(),
    upiMicroSpendCount: z.number().int().nonnegative(),
    voiceLoggedCount: z.number().int().nonnegative(),
    totalCount: z.number().int().nonnegative(),
  }),
  dbMode: z.enum(["supabase", "turso", "local-json"]),
});

/** Query string for DELETE /api/transactions: exactly one of ?id=<uuid> or ?scope=all. */
export const deleteTransactionsQuerySchema = z
  .strictObject({
    id: z.uuid("id must be a valid UUID").optional(),
    scope: z.literal("all").optional(),
  })
  .refine((value) => Boolean(value.id) !== Boolean(value.scope), {
    message: "Provide exactly one of id=<uuid> or scope=all",
  });

/* -------------------------------------------------------------------------- */
/*  Sarvam 105B structured output                                             */
/* -------------------------------------------------------------------------- */

/**
 * One parsed expense item from Sarvam 105B.
 * Category / paymentMode fall back gracefully instead of failing the whole
 * recording when the model drifts; merchant and amount stay strict.
 */
export const llmExpenseItemSchema = z.object({
  merchant: merchantSchema,
  amountInr: flexibleAmountInrSchema,
  category: z.enum(CATEGORIES).catch("Other"),
  paymentMode: z.enum(PAYMENT_MODES).catch("upi"),
});

/** 1..12 items from one short (<= 15s) voice note. */
export const llmExpenseArraySchema = z
  .array(llmExpenseItemSchema)
  .min(1)
  .max(12)
  .refine(
    (items) => items.some((item) => item.amountInr > 0),
    { message: "At least one item must have a positive amount" },
  );

/* -------------------------------------------------------------------------- */
/*  Voice-log hints                                                           */
/* -------------------------------------------------------------------------- */

export const voiceLogDurationHintSchema = z
  .number({ error: "durationMs must be a number" })
  .finite()
  .min(0)
  .max(LIMITS.maxAudioDurationMs + LIMITS.audioDurationGraceMs, "Recording is longer than 15 seconds");

/* -------------------------------------------------------------------------- */
/*  Budgets & savings goals (schemas ready for Phase 2/3)                     */
/* -------------------------------------------------------------------------- */

export const budgetSchema = z.object({
  id: z.uuid(),
  category: categorySchema,
  monthlyLimitInr: z.number().finite().positive().max(100_000_000),
  createdAt: isoDateTimeSchema,
});

export const upsertBudgetSchema = z
  .strictObject({
    category: categorySchema,
    monthlyLimitInr: z.number().finite().positive().max(100_000_000),
  })
  .strict();

export const savingsGoalSchema = z
  .object({
    id: z.uuid(),
    name: z.string().trim().min(1).max(80),
    targetInr: z.number().finite().positive().max(1_000_000_000),
    savedInr: z.number().finite().min(0).max(1_000_000_000),
    targetDate: z.iso.date().optional(),
    createdAt: isoDateTimeSchema,
  })
  .refine((goal) => goal.savedInr <= goal.targetInr, {
    message: "savedInr cannot exceed targetInr",
    path: ["savedInr"],
  });

export const createSavingsGoalSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(80),
    targetInr: z.number().finite().positive().max(1_000_000_000),
    savedInr: z.number().finite().min(0).max(1_000_000_000).default(0),
    targetDate: z.iso.date().optional(),
  })
  .refine((goal) => goal.savedInr <= goal.targetInr, {
    message: "savedInr cannot exceed targetInr",
    path: ["savedInr"],
  });

/* -------------------------------------------------------------------------- */
/*  API envelopes                                                             */
/* -------------------------------------------------------------------------- */

export const apiErrorSchema = z.object({
  error: z.string(),
  code: z.string(),
  retryAfterSeconds: z.number().int().positive().optional(),
});

/* -------------------------------------------------------------------------- */
/*  Phase 2: Impulse Check (Sarvam Prism) & Receipt Scan (Document AI)        */
/* -------------------------------------------------------------------------- */

export const impulseCheckRequestSchema = z
  .strictObject({
    itemName: z.string().trim().min(1, "Enter what you're thinking of buying").max(100),
    amountInr: amountInrSchema,
    category: categorySchema,
    reason: z.string().trim().max(240).optional(),
  })
  .strict();

export const impulseDecisionPatchSchema = z
  .strictObject({
    id: z.uuid("id must be a valid UUID"),
    decision: z.enum(["bought", "wait_24h", "skipped"]),
  })
  .strict();

export const receiptLineItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  qty: z.preprocess((v) => {
    const n = typeof v === "string" ? Number(v) : v;
    return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 1;
  }, z.number().positive().max(1000)).catch(1),
  amountInr: flexibleAmountInrSchema.catch(0),
});

export const receiptHiddenFeeSchema = z.object({
  label: z.string().trim().min(1).max(80),
  amountInr: flexibleAmountInrSchema.catch(0),
  reason: z.string().trim().min(1).max(180).catch("Extra fee detected on bill"),
});

export const llmReceiptExtractionSchema = z.object({
  merchant: z.string().trim().min(1).max(80).catch("Unknown Merchant"),
  receiptDate: z.string().trim().max(40).nullable().optional().catch(null),
  category: z.enum(CATEGORIES).catch("Other"),
  items: z.array(receiptLineItemSchema).max(60).catch([]),
  hiddenFees: z.array(receiptHiddenFeeSchema).max(20).catch([]),
  totalInr: flexibleAmountInrSchema,
});

export const patchGoalSchema = z
  .strictObject({
    id: z.uuid("id must be a valid UUID"),
    name: z.string().trim().min(1).max(80).optional(),
    targetInr: z.number().finite().positive().max(1_000_000_000).optional(),
    savedInr: z.number().finite().min(0).max(1_000_000_000).optional(),
  })
  .strict();

export type CreateTransactionInputParsed = z.infer<typeof createTransactionSchema>;
export type LlmExpenseItem = z.infer<typeof llmExpenseItemSchema>;
export type LlmReceiptExtraction = z.infer<typeof llmReceiptExtractionSchema>;
