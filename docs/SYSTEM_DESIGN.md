# HisaabGuard — End-to-End System Design

> **Purpose:** Implementation-ready technical blueprint for building **HisaabGuard** solo in 5 days (Dec 25–30, 2026) using **one Next.js App Router codebase**, **5 live Sarvam AI APIs**, and zero extra microservices.
> **Companion docs:** [AGENTS.md](../AGENTS.md) · [RESEARCH_AND_ARCHITECTURE.md](RESEARCH_AND_ARCHITECTURE.md) · [STATUS.md](../STATUS.md)

---

## 1. High-Level Architecture (3 Layers, Zero Extra Microservices)

Keeping frontend UI, API route handlers, validation, caching, and Sarvam gateway calls inside **one Next.js App Router app on Vercel** eliminates CORS friction, removes separate backend hosting, and guarantees `SARVAM_API_KEY` stays strictly server-side.

```text
┌─────────────────────────────────────────────────────────────────────────┐
│  1. CLIENT LAYER (Mobile-First Next.js React UI — 375px & Desktop)      │
│  ├── /            Dashboard (Action Strip + Envelopes + Pain Meter)     │
│  ├── /scan        Camera/File Upload → Line Items & Hidden-Fee Alerts   │
│  ├── /impulse     Pre-Purchase Check → Prism Probability Bars + Save ₹  │
│  └── /briefing    Lang/Persona Picker → Bulbul Audio Player + Leaks     │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ HTTPS (JSON / multipart FormData)
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  2. SERVER LAYER (Next.js Route Handlers — src/app/api/*)               │
│  ├── Middleware Guard: Workspace Session Cookie + Sliding IP Rate Limit │
│  ├── Input Validation: Zod Schemas + MIME/Magic-Byte + File Size Caps   │
│  ├── Credit Shield:    SHA-256 Cache (Receipts & Briefings = 0 credits) │
│  └── Sarvam Gateway:   src/lib/sarvam.ts (Server-only SARVAM_API_KEY)   │
└──────────┬──────────────────────────────────────────┬───────────────────┘
           │ HTTPS (api-subscription-key)             │ SQL / Adapter
           ▼                                          ▼
┌────────────────────────────────────────┐ ┌──────────────────────────────┐
│  3. SARVAM AI CLOUD (5 Live APIs)      │ │  4. PERSISTENCE LAYER        │
│  1. POST /speech-to-text  (saaras:v4)  │ │  • Vercel Prod: Turso/libSQL │
│  2. POST /v2/chat/completions (105B)   │ │    or Supabase Postgres      │
│  3. POST /doc-ai/v1/job/* (vision)     │ │  • Local Dev/Clone: SQLite   │
│  4. POST /v2/systemone    (prism)      │ │    or local JSON fallback    │
│  5. POST /text-to-speech  (bulbul v4)  │ │  (Zero-config judge setup!)  │
└────────────────────────────────────────┘ └──────────────────────────────┘
```

### Verified Sarvam API Endpoints Summary

| # | Product | Model ID | Endpoint | Auth Header | Role |
|---|---|---|---|---|---|
| 1 | **Saaras** | `saaras:v4` | `POST https://api.sarvam.ai/speech-to-text` | `api-subscription-key` | Code-mixed Hinglish / Indic STT |
| 2 | **Sarvam 105B** | `sarvam-105b` | `POST https://api.sarvam.ai/v2/chat/completions` | `api-subscription-key` | JSON extraction, hidden fees, briefing script |
| 3 | **Document AI** | `sarvam-vision` | `POST /doc-ai/v1/job/parse` (or `extract`) | `api-subscription-key` | Async bill / kirana slip / PDF parsing |
| 4 | **Sarvam Prism** | `sarvam-prism` | `POST https://api.sarvam.ai/v2/systemone` | `api-subscription-key` | ~44 ms calibrated probability impulse decisions |
| 5 | **Bulbul** | `bulbul:v4-flash` | `POST https://api.sarvam.ai/text-to-speech` | `api-subscription-key` | Regional audio briefing (`output_audio_codec: "mp3"`) |

> **Implementation note:** Inspect installed `node_modules/sarvamai` TypeScript definitions first. If a newer endpoint (`sarvam-prism` `/v2/systemone` or `/doc-ai/v1/job/*`) is not exposed in the installed JS SDK version, call the documented REST endpoint directly with typed `fetch()` inside `src/lib/sarvam.ts`.

---

## 2. Step-by-Step Technical Flows

### Flow A — 2-Second Hinglish Voice Expense Logging (`POST /api/voice-log`)

1. **Browser Capture:**
   - Uses native Web `MediaRecorder` API with runtime MIME detection (`audio/webm;codecs=opus` → fallback `audio/mp4` for iOS Safari).
   - Auto-stops at **15 seconds**. Sends `multipart/form-data` (`audio`, optional `lang` hint).
2. **Server Guard:**
   - Rejects files **> 2 MB** (`413`), checks audio MIME allow-list (`400`), checks per-IP sliding-window rate limit (`429`).
3. **Sarvam Call #1 — Saaras (`POST https://api.sarvam.ai/speech-to-text`):**
   - `model: "saaras:v4"`
   - `mode: "codemix"`
   - `keyterms: ["Swiggy", "Zomato", "Zepto", "Blinkit", "UPI", "Kirana", "Rapido", "Uber", "Chai"]` (boosts Indian merchant accuracy in Hinglish utterances).
   - Returns `{ transcript, language_code }`.
4. **Sarvam Call #2 — Sarvam 105B (`POST https://api.sarvam.ai/v2/chat/completions`):**
   - `model: "sarvam-105b"`, low temperature (`0.1`), bounded `max_tokens: 300`.
   - Splits single utterances into multiple normalized rows:
     ```json
     [
       { "merchant": "Swiggy", "amountInr": 240, "category": "Food & Delivery", "paymentMode": "upi" },
       { "merchant": "Auto", "amountInr": 80, "category": "Commute", "paymentMode": "upi" }
     ]
     ```
5. **Validate & Persist:**
   - `zod.safeParse()` validates every field (rejects negative/NaN/out-of-bounds values; returns clean `502` or editable fallback on malformed LLM output).
   - Inserts rows into `transactions` with `workspace_id`, `source = "voice"`, and raw `transcript`.
   - Returns `{ transcript, transactions, savedIds }` so the dashboard envelopes refresh immediately.

---

### Flow B — Indian Bill & UPI PDF Scanner (`POST /api/receipt-scan`)

1. **Browser Upload:**
   - Phone camera (`<input type="file" accept="image/*,application/pdf" capture="environment">`) or drag-and-drop uploads bill (**≤ 5 MB**, **≤ 3 pages**).
2. **Server Guard & SHA-256 Cache:**
   - Checks file size (`413`), MIME + magic bytes (`400`), and per-IP rate limit (`429`).
   - Computes `sha256(fileBytes)` and checks `receipt_scans` scoped by `workspace_id` (or shared demo hash). **Cache hit returns immediately with `cached: true` (0 Indus credits).**
3. **Sarvam Call #3 — Document AI (`sarvam-vision`, `POST /doc-ai/v1/job/parse`):**
   - Runs as an **async job**: create job → submit file → poll status → retrieve parsed Markdown/HTML/JSON across 23 languages (handles printed & handwritten *kirana* slips, GST tables, UPI/bank PDFs).
   - **Vercel timeout handling:** Prefer returning `{ jobId, status: "processing" }` + client polling `GET /api/receipt-scan?jobId=...` if jobs exceed ~8s; alternatively configure `export const maxDuration = 60` on supported Vercel plans.
4. **Sarvam Call #4 — Sarvam 105B Extraction Pass:**
   - Sends parsed Markdown through `sarvam-105b` with strict Zod-checked schema:
     ```json
     {
       "merchant": "string",
       "date": "YYYY-MM-DD",
       "items": [{ "name": "string", "qty": 1, "amountInr": 0 }],
       "hiddenFees": [{ "label": "Platform fee", "amountInr": 12, "reason": "Added checkout charge" }],
       "totalInr": 0
     }
     ```
5. **Persist & Confirm:**
   - Saves extraction + `file_hash` in `receipt_scans`.
   - UI highlights sneaky charges (platform fee, packaging, surge, GST mismatch, duplicate subscription) and offers **1-Tap Save to Ledger** (`source = "receipt"`).

---

### Flow C — ~44 ms Impulse Spend Guardian (`POST /api/impulse-check`)

1. **Browser Input:**
   - User submits `{ itemName, amountInr, category, reason? }`.
2. **Deterministic Server Context (< 5 ms):**
   - Queries active month spend vs. budget envelope limit in `budgets` for the user's `workspace_id`.
   - Queries active `savings_goals` and calculates exact **Goal Delay Impact**:
     `delayDays = ceil(amountInr / dailySavingsRate)`.
   - Reads current time in **IST** (late-night signal).
   - Formats a compact state string **< 1.5 KB**.
3. **Sarvam Call #5 — Sarvam Prism (`POST https://api.sarvam.ai/v2/systemone`):**
   - `model: "sarvam-prism"` — **no free-form text generation**; returns calibrated probabilities in a single forward pass (~44 ms median).
   - Evaluates 3 typed questions:
     - `is_impulse`: yes/no probability
     - `budget_risk`: ordered scale (`low` / `medium` / `high`)
     - `recommended_action`: pick-one choice (`buy_now` / `wait_24h` / `skip` — probabilities sum to `1.0`)
4. **Persist & Gamify Saving:**
   - Records result + real measured `latency_ms` in `impulse_checks`.
   - UI displays calibrated probability bars + latency badge + goal delay warning.
   - Clicking **Wait 24h** or **Skip & Bank ₹X** triggers `PATCH` to set `user_decision`, incrementing the live **Total Saved by HisaabGuard** counter & updating `savings_goals`.

---

### Flow D — Spoken Weekly Audit & Leak Detector (`POST /api/weekly-briefing`)

1. **Deterministic Analytics (`src/lib/analytics.ts` — 0 credits):**
   - **Pain-of-Paying / UPI Velocity Score (0–100):** weighted by micro-spends (`< ₹500`), late-night taps (`10 PM–4 AM IST`), and rapid repeat merchant hits.
   - **Recurring Leak Detector:** groups near-identical amounts at recurring merchants across weeks/months (OTT, delivery passes, unused subscriptions).
   - **Envelope Overrun Projection:** compares current burn pace vs. monthly limit.
2. **Cache Check:**
   - Computes `ledgerHash` from anonymized weekly totals + leaks. Checks `weekly_briefings` by `(workspace_id, ledger_hash, language, persona)`.
   - **Cache hit returns script + base64 MP3 immediately (`cached: true`, 0 credits).**
3. **Sarvam Call #6 — Sarvam 105B Script Generation:**
   - Generates a **≤ 450-character script** in the requested `language` (`hi-IN`, `en-IN`, `ta-IN`, `te-IN`, `mr-IN`, etc.) and `persona` (`calm_coach` vs. `strict_dad`).
4. **Sarvam Call #7 — Bulbul (`POST https://api.sarvam.ai/text-to-speech`):**
   - `model: "bulbul:v4-flash"`
   - `language_code`: matching BCP-47 code
   - `speaker`: matching persona voice ID (verify valid v4-flash speaker IDs in `docs.sarvam.ai` before coding)
   - `output_audio_codec: "mp3"` (compact payload for fast mobile playback & DB caching vs. WAV)
   - Returns `{ audios: ["<base64>"] }`.
5. **Persist & Play:**
   - Stores script, leaks, and `audio_base64` in `weekly_briefings`.
   - Client plays via native HTML5 `<audio src="data:audio/mpeg;base64,...">` alongside transcript and leak cards.

---

## 3. Data Isolation & Zero-Config Persistence

### DB Adapter (`src/lib/db.ts`)
- **Production (Vercel):** Serverless filesystem is ephemeral, so when `process.env.DATABASE_URL` is set, connect to **Turso (libSQL)** (HTTP-native, free tier, instant setup) or **Supabase Postgres**.
- **Local Dev / Judge Clone:** When `DATABASE_URL` is unset, automatically fall back to a local SQLite or JSON store and seed a realistic Indian UPI demo dataset (`source = "seed"`, visibly labeled). Judges run `npm install && npm run dev` with zero DB provisioning.

### Lightweight Workspace Isolation (`OWASP API1 / BOLA`)
- On first request, issue an `HttpOnly`, `SameSite=Lax` signed cookie `hg_workspace_id` (random UUID).
- Scope **every** database query (`transactions`, `budgets`, `savings_goals`, `impulse_checks`, `receipt_scans`, `weekly_briefings`) with `WHERE workspace_id = ?`.
- User A can never access or delete User B's receipts or ledger rows — without blocking judges behind a login wall.

---

## 4. Key Engineering Risks & Built-in Mitigations

| Risk | Mitigation Built Into Design |
|---|---|
| **Draining 1,000 Indus credits during dev/judging** | SHA-256 caching on receipts & briefings, per-IP sliding-window rate limits, hard input caps (15s audio, 5 MB file, 450-char TTS, bounded `max_tokens`), and zero auto-fired AI calls on page load. |
| **Vercel serverless timeout (10s default on Hobby)** | Keep `Saaras`, `Prism`, `105B`, and `Bulbul` payloads small (MP3 audio). For async `Document AI` jobs, use `jobId` + client polling `GET /api/receipt-scan?jobId=...` (or `export const maxDuration = 60` when supported). |
| **iOS Safari `MediaRecorder` MIME mismatch** | Detect supported MIME dynamically (`audio/webm;codecs=opus` → fallback `audio/mp4`) and pass matching file extension/content-type to Saaras. |
| **Malformed / hallucinated JSON from `sarvam-105b`** | Low temperature (`0.1`), strict system prompt, JSON extraction helper, `zod.safeParse()`, clean `502` / editable manual fallback — UI never crashes. |
| **SDK vs. REST version drift on new v4/v2 models** | Verify `node_modules/sarvamai` types first; fall back cleanly to typed `fetch()` against documented official REST endpoints inside `src/lib/sarvam.ts`. |
| **Prompt injection from OCR / voice text** | Treat transcripts and receipt OCR text strictly as untrusted data; validate LLM output with Zod; never render with `dangerouslySetInnerHTML`. |
| **Secret leakage** | `SARVAM_API_KEY` exists only in server routes and `src/lib/sarvam.ts` (never `NEXT_PUBLIC_`, never committed, verified via `git grep` in Phase 4). |

---

## 5. Security Verification Checklist (Phase 4 Alignment)
- Maintain accurate `openapi.yaml` for all `/api/*` endpoints.
- Enforce `API1` (workspace cookie scoping), `API3` (Zod allow-lists, no sensitive field exposure), `API4` (rate limits + size/token caps + timeouts), `API5` (no unauthenticated prod reset/admin routes), `API8` (security headers in `next.config.*` + upload MIME/magic-byte checks).
- Run Strix (`api-security-testing` / `application-security-testing`) against local/staging if installed; otherwise execute deterministic `curl`/test checks and document coverage honestly.
