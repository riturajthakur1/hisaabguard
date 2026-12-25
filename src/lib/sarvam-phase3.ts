import "server-only";

import {
  SarvamAIClient,
  SarvamAIError,
  SarvamAITimeoutError,
  type SarvamAI,
} from "sarvamai";
import type { DetectedLeak, UpiVelocityMetrics } from "./analytics";
import { SarvamServiceError } from "./sarvam";

/**
 * Server-only Sarvam gateway for Phase 3:
 *   - Sarvam 105B (`client.chat.completionsV2`, reasoning_effort: "low") for <=450-char scripts
 *   - Bulbul (`client.textToSpeech.convert`, model: "bulbul:v4-flash", MP3 output)
 *
 * All speaker IDs verified directly against node_modules/sarvamai TextToSpeechSpeaker.
 */

export const BRIEFING_LANGUAGES = [
  { code: "hi-IN", label: "Hindi / Hinglish" },
  { code: "en-IN", label: "English (India)" },
  { code: "mr-IN", label: "Marathi" },
  { code: "ta-IN", label: "Tamil" },
  { code: "te-IN", label: "Telugu" },
  { code: "bn-IN", label: "Bengali" },
  { code: "kn-IN", label: "Kannada" },
  { code: "pa-IN", label: "Punjabi" },
] as const;

export type BriefingLanguageCode = (typeof BRIEFING_LANGUAGES)[number]["code"];
export type BriefingPersona = "calm_coach" | "strict_dad";

const SPEAKER_MAP: Record<
  BriefingLanguageCode,
  Record<BriefingPersona, SarvamAI.TextToSpeechSpeaker>
> = {
  "hi-IN": {
    calm_coach: "sanchita_hi_banking",
    strict_dad: "shubh_hi_recovery",
  },
  "en-IN": {
    calm_coach: "simran_en_therapist",
    strict_dad: "shubh_en_recovery",
  },
  "mr-IN": {
    calm_coach: "ishita_mr_conversational",
    strict_dad: "mukul_mr_stories",
  },
  "ta-IN": {
    calm_coach: "gokul_ta_narration",
    strict_dad: "aravind_ta_suspense",
  },
  "te-IN": {
    calm_coach: "kavitha_te_conversation",
    strict_dad: "tarun_te_narration",
  },
  "bn-IN": {
    calm_coach: "roopa_bn_conversational",
    strict_dad: "bimal_bn_suspense",
  },
  "kn-IN": {
    calm_coach: "chaitra_kn_conversation",
    strict_dad: "chetan_kn_conversation",
  },
  "pa-IN": {
    calm_coach: "anand_pa_conversation",
    strict_dad: "jaspal_pa_banking",
  },
};

const LANGUAGE_INSTRUCTIONS: Record<BriefingLanguageCode, string> = {
  "hi-IN": "Write in natural spoken Hindi using Devanagari script (you may keep brand names like Swiggy, Zomato, UPI, Zepto natural).",
  "en-IN": "Write in natural, crisp Indian English.",
  "mr-IN": "Write in natural spoken Marathi using Devanagari script.",
  "ta-IN": "Write in natural spoken Tamil using Tamil script.",
  "te-IN": "Write in natural spoken Telugu using Telugu script.",
  "bn-IN": "Write in natural spoken Bengali using Bengali script.",
  "kn-IN": "Write in natural spoken Kannada using Kannada script.",
  "pa-IN": "Write in natural spoken Punjabi using Gurmukhi script.",
};

let cachedClient: SarvamAIClient | null = null;
let cachedKey = "";

function getClient(): SarvamAIClient {
  const key = process.env.SARVAM_API_KEY?.trim();
  if (!key) {
    throw new SarvamServiceError(
      503,
      "SARVAM_NOT_CONFIGURED",
      "SARVAM_API_KEY is not configured on this server.",
    );
  }
  if (!cachedClient || cachedKey !== key) {
    cachedClient = new SarvamAIClient({
      apiSubscriptionKey: key,
      timeoutInSeconds: 25,
      maxRetries: 1,
    });
    cachedKey = key;
  }
  return cachedClient;
}

function mapError(error: unknown, label: string): SarvamServiceError {
  if (error instanceof SarvamServiceError) return error;
  if (error instanceof SarvamAITimeoutError) {
    return new SarvamServiceError(504, "SARVAM_TIMEOUT", `${label} timed out. Please retry.`);
  }
  if (error instanceof SarvamAIError) {
    console.warn(`[sarvam] ${label} failed status=${error.statusCode ?? "unknown"} requestId=${error.requestId ?? "n/a"}`);
    if (error.statusCode === 401 || error.statusCode === 403) {
      return new SarvamServiceError(503, "SARVAM_AUTH_FAILED", "Sarvam rejected the server API key.");
    }
    if (error.statusCode === 429) {
      return new SarvamServiceError(503, "SARVAM_BUSY", `${label} is rate-limiting right now.`);
    }
  }
  console.warn(`[sarvam] ${label} error: ${error instanceof Error ? error.message : "unknown"}`);
  return new SarvamServiceError(502, "SARVAM_UNAVAILABLE", `${label} is temporarily unavailable.`);
}

export async function generateBriefingScript(input: {
  language: BriefingLanguageCode;
  persona: BriefingPersona;
  velocity: UpiVelocityMetrics;
  leaks: DetectedLeak[];
  savedByGuardianInr: number;
}): Promise<string> {
  const client = getClient();
  const personaPrompt =
    input.persona === "strict_dad"
      ? "You are a REAL, stern, everyday Indian father genuinely frustrated with careless spending on your child's monthly UPI statement. Zero jokes, zero buzzwords, zero clichés (do NOT say 'cutting chai', 'chai-samosa', 'paise ped pe nahi ugte', or theatrical metaphors). Clearly state the exact ₹ amounts, late-night orders, and recurring leaks so the user immediately understands what you are scolding them about, and end with one firm rule."
      : "You are a calm, encouraging personal finance coach for young Indians. Be warm, concise, celebrate progress, call out the biggest spending leak, and suggest one practical rule for next week.";

  const systemPrompt = `${personaPrompt}
${LANGUAGE_INSTRUCTIONS[input.language]}
STRICT RULES:
- Return ONLY the spoken script text (no markdown, no emojis, no quotes, no stage directions like [sighs]).
- Maximum 400 characters total so it reads aloud in ~25 seconds.
- Use exact numbers from the provided summary; never invent transactions.`;

  const userSummary = JSON.stringify({
    monthly_spent_inr: Math.round(input.velocity.monthlySpentInr),
    upi_micro_spends_under_500: input.velocity.microSpendCount,
    late_night_orders: input.velocity.lateNightCount,
    pain_of_paying_velocity_score: `${input.velocity.score}/100`,
    top_category: input.velocity.topCategory,
    top_leaks: input.leaks.slice(0, 3).map((l) => ({
      merchant: l.merchant,
      count: l.count,
      total_inr: Math.round(l.totalInr),
    })),
    money_saved_by_skipping_impulse_buys_inr: Math.round(input.savedByGuardianInr),
  });

  try {
    const response = await client.chat.completions(
      {
        model: "sarvam-105b-conversations",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userSummary },
        ],
        temperature: input.persona === "strict_dad" ? 0.7 : 0.45,
        max_tokens: 320,
      },
      { timeoutInSeconds: 20, maxRetries: 1 },
    );
    const choice = response.choices?.[0];
    const text = (choice?.message?.content ?? "")
      .replace(/[*_`#"]/g, "")
      .trim()
      .slice(0, 450);

    if (!text) {
      console.warn(
        `[sarvam] briefing empty content finish_reason=${choice?.finish_reason ?? "unknown"} reasoning_len=${choice?.message?.reasoning_content?.length ?? 0}`,
      );
      throw new SarvamServiceError(
        502,
        "SARVAM_EMPTY_SCRIPT",
        "Sarvam 105B returned an empty briefing script. Please retry.",
      );
    }
    return text;
  } catch (error) {
    throw mapError(error, "Sarvam 105B briefing script");
  }
}

export async function synthesizeWithBulbul(input: {
  text: string;
  language: BriefingLanguageCode;
  persona: BriefingPersona;
}): Promise<{ audioBase64: string; speaker: string }> {
  const client = getClient();
  const speaker = SPEAKER_MAP[input.language][input.persona];

  try {
    const response = await client.textToSpeech.convert(
      {
        text: input.text.slice(0, 450),
        language_code: input.language,
        model: "bulbul:v4-flash",
        speaker,
        output_audio_codec: "mp3",
        speech_sample_rate: 22050,
        pace: input.persona === "strict_dad" ? 1.04 : 0.98,
        enable_preprocessing: true,
        enable_cached_responses: true,
      },
      { timeoutInSeconds: 25, maxRetries: 1 },
    );

    const audioBase64 = response.audios?.[0];
    if (!audioBase64) {
      throw new SarvamServiceError(
        502,
        "BULBUL_EMPTY_AUDIO",
        "Bulbul returned empty audio. Please try again.",
      );
    }
    return { audioBase64, speaker };
  } catch (error) {
    throw mapError(error, "Bulbul TTS");
  }
}
