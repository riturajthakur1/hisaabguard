/**
 * Shared, client-safe constants for HisaabGuard.
 * Keep this file free of Node/server imports so UI components can use it too.
 */

export const CATEGORIES = [
  "Food & Delivery",
  "Groceries",
  "Commute",
  "Bills & Recharge",
  "Shopping",
  "Entertainment",
  "Health",
  "Chai & Snacks",
  "Other",
] as const;

export const PAYMENT_MODES = ["upi", "cash", "card", "other"] as const;

export const TRANSACTION_SOURCES = ["seed", "voice", "manual", "receipt"] as const;

export const VOICE_LANGUAGE_CODES = [
  "unknown",
  "hi-IN",
  "en-IN",
  "mr-IN",
  "ta-IN",
  "te-IN",
  "bn-IN",
  "gu-IN",
  "kn-IN",
  "ml-IN",
  "pa-IN",
  "od-IN",
  "ur-IN",
] as const;

export const VOICE_LANGUAGE_LABELS: Record<(typeof VOICE_LANGUAGE_CODES)[number], string> = {
  unknown: "Auto detect",
  "hi-IN": "Hindi / Hinglish",
  "en-IN": "English (India)",
  "mr-IN": "Marathi",
  "ta-IN": "Tamil",
  "te-IN": "Telugu",
  "bn-IN": "Bengali",
  "gu-IN": "Gujarati",
  "kn-IN": "Kannada",
  "ml-IN": "Malayalam",
  "pa-IN": "Punjabi",
  "od-IN": "Odia",
  "ur-IN": "Urdu",
};

/** Model IDs verified against node_modules/sarvamai (v1.1.25). */
export const SARVAM_MODELS = {
  stt: "saaras:v4",
  chat: "sarvam-105b",
  decisions: "sarvam-prism",
  // Document AI Parse uses sarvam-vision-v1 as default (passing "sarvam-vision" returns 400 MODEL_INVALID).
  docAi: "sarvam-vision-v1",
} as const;

/** Merchant/brand hints passed to Saaras v4 `keyterms` (max 50 items, 64 chars each). */
export const VOICE_KEYTERMS = [
  "Swiggy",
  "Zomato",
  "Zepto",
  "Blinkit",
  "Instamart",
  "BigBasket",
  "Kirana",
  "Chai",
  "Dhaba",
  "Rapido",
  "Uber",
  "Ola",
  "Auto",
  "Metro",
  "Jio",
  "Airtel",
  "Vi",
  "Netflix",
  "Prime Video",
  "Hotstar",
  "Amazon",
  "Flipkart",
  "Myntra",
  "Nykaa",
  "Apollo Pharmacy",
  "PharmEasy",
  "UPI",
  "GPay",
  "PhonePe",
  "Paytm",
  "SIP",
  "EMI",
] as const;

/** Raw inputs: kept here so server routes and UI guards agree. */
export const LIMITS = {
  minAmountInr: 0.5,
  maxAmountInr: 10_000_000,
  maxMerchantChars: 80,
  maxNoteChars: 200,
  maxJsonBodyBytes: 8 * 1024,
  maxAudioBytes: 2 * 1024 * 1024,
  /** Slightly above 2 MB to allow multipart boundary/field overhead before the exact file check. */
  maxMultipartBodyBytes: 2 * 1024 * 1024 + 64 * 1024,
  maxAudioDurationMs: 15_000,
  audioDurationGraceMs: 1_000,
  /** Receipt / bill upload cap for Document AI (max 5 MB). */
  maxReceiptBytes: 5 * 1024 * 1024,
  maxReceiptMultipartBodyBytes: 5 * 1024 * 1024 + 64 * 1024,
  /** Cap on OCR text passed to Sarvam 105B for line-item & hidden-fee extraction. */
  maxOcrTextChars: 12_000,
  maxReceiptParseTokens: 1600,
  /** UPI payment below this value counts as a "micro-spend". */
  microSpendThresholdInr: 500,
  workspaceCookieMaxAgeSeconds: 60 * 60 * 24 * 365,
  /** Cap on transcript text sent to Sarvam 105B (credit + prompt-injection guard). */
  maxTranscriptChars: 1500,
  /** Bounded output tokens for the expense-extraction call (includes sarvam-105b reasoning tokens). */
  maxParseTokens: 1200,
} as const;

export const RECEIPT_RATE_LIMIT = {
  limit: 8,
  windowMs: 5 * 60 * 1000,
} as const;

export const IMPULSE_RATE_LIMIT = {
  limit: 20,
  windowMs: 5 * 60 * 1000,
} as const;

export const RECEIPT_MIME_ALLOWLIST = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export const IMPULSE_ACTIONS = ["buy_now", "wait_24h", "skip"] as const;
export const IMPULSE_DECISIONS = ["pending", "bought", "wait_24h", "skipped"] as const;

export const VOICE_RATE_LIMIT = {
  limit: 6,
  windowMs: 5 * 60 * 1000,
} as const;

/** Base MIME types accepted for Saaras (parameters such as ;codecs=opus are stripped first). */
export const AUDIO_MIME_ALLOWLIST = [
  "audio/webm",
  "audio/ogg",
  "audio/opus",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/aac",
  "audio/flac",
  "audio/3gpp",
  "audio/amr",
] as const;

export const WORKSPACE_COOKIE = "hg_workspace_id";
