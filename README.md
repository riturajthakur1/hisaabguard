# HisaabGuard

> **Evidence-backed, vernacular Indian UPI, receipt & impulse-spend guardian — powered by all 5 core Sarvam AI products.**  
> **Track:** Resolution 03 — *Save More Money* · **Sarvam AI Year-End Hackathon 2026** (Solo Build)

**Live App:** https://hisaabguard.vercel.app  
**GitHub Repo:** https://github.com/riturajthakur1/hisaabguard  
**API Spec:** [openapi.yaml](openapi.yaml)  
**Demo Video:** `[ADD 90s YOUTUBE / LOOM LINK BEFORE FINAL SUBMIT]`

---

## Why HisaabGuard Exists (Evidence Base)

India's UPI crossed **24,162 crore annual transactions (₹314 lakh crore)** in FY 2025–26 (PIB/NPCI) and peaked at **25.46 billion transactions/month** in Oct 2026 (~824M/day, average ticket shrinking to **~₹1,260**). Scanning a QR code for ₹80 *chai*, ₹240 Swiggy, or ₹150 Zepto has become completely painless.

| Behavioral Science Principle | Source | How HisaabGuard Fixes It |
|---|---|---|
| **Pain of Paying** | Prelec & Loewenstein (1998) | **UPI Velocity Meter (0–100)** turns invisible `<₹500` taps & late-night orders into a clear bleed score |
| **Mental Accounting** | Thaler (1999) | **Live Budget Envelopes** (green / amber / coral) replace a flat bank balance |
| **Cooling-Off Friction** | Gollwitzer (1999) | **Sarvam Prism** ~100 ms pre-purchase gate (`buy_now` / `wait_24h` / `skip`) + **Skip & Bank ₹X** counter |
| **Behavior Model (`B = MAP`)** | Fogg (2009) | **2-second Hinglish voice logging** (`Saaras`) + **1-tap bill scanning** (`Document AI`) removes manual friction |

---

## 5 Sarvam AI Products — Integrated End-to-End

| # | Product | Model ID | Route / File | What It Does |
|---|---|---|---|---|
| 1 | **Saaras** (STT) | `saaras:v4` (`mode: "codemix"`) | [src/app/api/voice-log/route.ts](src/app/api/voice-log/route.ts) | Transcribes Hinglish & 12 Indian languages with merchant `keyterms` (*Swiggy, Zomato, Zepto, Kirana, Auto, UPI*) |
| 2 | **Sarvam 105B** (LLM) | `sarvam-105b` & `sarvam-105b-conversations` | [src/lib/sarvam.ts](src/lib/sarvam.ts), [src/lib/sarvam-phase2.ts](src/lib/sarvam-phase2.ts), [src/lib/sarvam-phase3.ts](src/lib/sarvam-phase3.ts) | Splits voice utterances into structured ledger rows, audits OCR bills for **sneaky hidden fees**, and writes spoken weekly scripts |
| 3 | **Document AI** (Vision) | `sarvam-vision-v1` (async Parse) | [src/app/api/receipt-scan/route.ts](src/app/api/receipt-scan/route.ts) | Reads printed/handwritten Indian *kirana* bills & UPI PDFs with async job polling + SHA-256 caching |
| 4 | **Sarvam Prism** (Decisions) | `sarvam-prism` (`/v2/systemone`) | [src/app/api/impulse-check/route.ts](src/app/api/impulse-check/route.ts) | Real-time calibrated probability **Impulse Spend Guardian** (*e.g., ₹2,499 flash-sale headphones → `94.1%` impulse, `skip 87.8%` vs. ₹650 medicines → `2.6%` impulse, `buy_now 97.0%`*) |
| 5 | **Bulbul** (TTS) | `bulbul:v4-flash` (MP3) | [src/app/api/weekly-briefing/route.ts](src/app/api/weekly-briefing/route.ts) | 25-second spoken weekly audit in **8 Indian languages × 2 personas** (*Strict Indian Dad* vs. *Calm Financial Coach*), cached by ledger hash |

---

## Architecture

```mermaid
flowchart LR
    U["Mobile-First Next.js UI (/, /scan, /impulse, /briefing)"]
    U -->|"Audio <=2MB"| VL["POST /api/voice-log"]
    U -->|"Image/PDF <=5MB"| RS["POST/GET /api/receipt-scan"]
    U -->|"Purchase + Budget"| IC["POST /api/impulse-check"]
    U -->|"Lang + Persona"| WB["POST /api/weekly-briefing"]

    VL --> SA["Saaras (saaras:v4)"] --> L1["Sarvam 105B"] --> DB[("Supabase Postgres / Turso / Local JSON")]
    RS --> DOC["Document AI (sarvam-vision-v1)"] --> L1
    IC --> PR["Sarvam Prism (/v2/systemone)"] --> DB
    WB --> LC["Sarvam 105B Conversations"] --> BU["Bulbul (bulbul:v4-flash)"] --> U
```

- **Server-only secrets:** `SARVAM_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are only ever read inside `import "server-only"` modules under `src/lib/`.
- **Zero-config fallback:** Uses **Supabase Postgres** (or Turso/libSQL) when env vars are set; automatically falls back to an auto-seeded local JSON store in `.data/` when run locally without DB env vars.
- **Indus Credit Shield:** SHA-256 caching on scanned receipts & Bulbul MP3 audio briefings (`cached: true` = **0 credits** on replay), per-IP sliding-window rate limits, input size/duration caps, and `sarvam-105b-conversations` for short dialogue scripts.

---

## Local Setup (3 Commands)

```bash
npm install
cp .env.example .env.local   # add your SARVAM_API_KEY (Supabase vars optional locally)
npm run dev
```

Open http://localhost:3000 (auto-seeds 14 clearly labeled `seed · demo` Indian UPI rows so you can explore every screen immediately).

### Optional Supabase Setup (Production Persistence)
1. Run the SQL files in order inside **Supabase → SQL Editor**:
   - `workspace_meta` & `transactions` (with RLS + `service_role` grants)
   - [docs/supabase-phase2.sql](docs/supabase-phase2.sql) (`budgets`, `savings_goals`, `impulse_checks`, `receipt_scans`)
   - [docs/supabase-phase3.sql](docs/supabase-phase3.sql) (`weekly_briefings` audio cache)
2. Add `DATABASE_URL` and `DATABASE_AUTH_TOKEN` (or `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`) to `.env.local` and Vercel Environment Variables.

---

## Security & Verification

Run the build & deterministic OWASP API Top 10 smoke suite:

```bash
npm run lint && npx tsc --noEmit && npm run build
TEST_BASE_URL=http://localhost:3000 npm test
```

Enforced controls (see [openapi.yaml](openapi.yaml) & [tests/security-smoke.mjs](tests/security-smoke.mjs)):
- **API1 (BOLA/IDOR):** `HttpOnly`, `SameSite=Lax` `hg_workspace_id` cookie scopes every DB read/write/delete. Cross-workspace deletes return `404`.
- **API3 (Mass Assignment):** Strict Zod allow-lists (`z.strictObject`) reject extra/privileged fields (`400`).
- **API4 (Resource Consumption):** Per-IP rate limits, 8 KB JSON cap (`413`), 2 MB / 15s audio cap, 5 MB receipt cap, bounded LLM tokens & request timeouts.
- **API8 (Headers & Uploads):** `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, magic-byte MIME sniffing on uploads, and path-traversal rejection on `jobId`.
- **Honest Coverage Note:** `strix` CLI was not installed locally, so automated verification uses our deterministic Node `node --test` smoke suite (8/8 PASS) plus `git grep` secret checks rather than a Strix autonomous scan.

---

## Docs & Build Log

- [AGENTS.md](AGENTS.md) — Canonical engineering handbook & verified scoring breakdown
- [docs/RESEARCH_AND_ARCHITECTURE.md](docs/RESEARCH_AND_ARCHITECTURE.md) — Research citations, schema, API contracts
- [docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md) — Step-by-step technical flows & risk mitigations
- [phases/README.md](phases/README.md) — 5-day execution plan
- [STATUS.md](STATUS.md) — Live handoff log & Sarvam SDK feedback notes
