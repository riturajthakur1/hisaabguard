# HisaabGuard — Evidence-Backed Research & Architecture Blueprint

> **Track:** Resolution 03 — *Save More Money* (Sarvam AI Year-End Hackathon, Dec 25–30, 2026)  
> **Thesis:** Frictionless UPI has erased the psychological "pain of paying" across India. **HisaabGuard** restores smart spending control by combining **zero-friction vernacular capture** (Saaras + Document AI + Sarvam 105B), **sub-50 ms calibrated pre-purchase friction** (Sarvam Prism), and **emotionally resonant regional audio accountability** (Bulbul).

---

## 1. Evidence-Backed Problem Statement

### Verified Scale: India's Frictionless UPI Velocity (NPCI / PIB 2025–2026)
- **Annual Scale (FY 2025–26):** UPI crossed **24,162 crore transactions** totaling over **₹314 lakh crore** (PIB / NPCI FY 2025–26 summary).
- **Peak Monthly Volume (Oct 2026):** **25.46 billion transactions** in a single month (NPCI data).
- **Late 2026 Run Rate (Nov 2026):** **24.72 billion transactions** (~**824 million/day**, ~**9,500/second**) valued at **₹31.13 lakh crore**, with average ticket size falling to **~₹1,260** — confirming that UPI dominates small, frequent, habitual micro-spends (*chai*, quick-commerce, food delivery, autos, subscriptions).

### Behavioral Economics Foundation (Why People Overspend & Why Trackers Fail)

| Research Principle | Source | Real-World Failure Mode | HisaabGuard Product Mechanism |
|---|---|---|---|
| **Pain of Paying** | Prelec & Loewenstein (1998), *"The Red and the Black"*, *Marketing Science* | Digital QR/UPI decouples consumption from cash loss, numbing the psychological brake on micro-spending. | **UPI Velocity & Pain Meter** translates invisible small taps into weekly category burn rate + days-of-goal delayed. |
| **Mental Accounting** | Thaler (1999), *Journal of Behavioral Decision Making* | One flat bank balance hides which discretionary buckets are bleeding money. | **Live Budget Envelopes** (Food & Quick-Commerce, Commute, Bills/Kirana, Subscriptions, Wants) with instant depletion bars. |
| **Implementation Intentions & Cooling-Off Friction** | Gollwitzer (1999), *American Psychologist* | Pure post-hoc charts tell you *after* money is gone. Brief pre-purchase pauses curb impulse buys. | **Sarvam Prism Impulse Guardian** evaluates *"Should I buy this?"* in ~44 ms with calibrated probabilities (`buy_now` / `wait_24h` / `skip`) and logs every *"Wait 24h & Save ₹X"* win. |
| **Behavior Model (`B = MAP`)** | Fogg (2009), Stanford Behavior Design Lab | Manual spreadsheet/app expense trackers fail within 7 days because typing costs too much effort (*low Ability*). | **2-second Hinglish/Indic voice logging** (`Saaras`) + **1-tap bill/PDF scan** (`Document AI`) collapses capture friction to near zero. |
| **Salience & Narrative Feedback** | Karlan et al. (2016) / Behavioral Nudges | Cold tables rarely change behavior; memorable, culturally native reminders do. | **Bulbul 30-second weekly spoken briefing** in Indian languages with selectable persona (*Calm Coach* vs *Strict Indian Dad*). |

---

## 2. Why HisaabGuard Beats Generic Wrappers

| Dimension | Generic Expense App / LLM Wrapper | HisaabGuard (5 Sarvam Products) |
|---|---|---|
| Input language | English-only forms or rigid dropdowns | Code-mixed Hinglish & 22 scheduled Indian languages (`Saaras` `saaras:v4`) |
| Messy Indian bills | Breaks on handwritten *kirana* slips / multi-column GST receipts | `Document AI` (`sarvam-vision`) extracts line items, totals & hidden charges |
| Impulse prevention | Passive retrospective pie chart | Real-time calibrated probability gate (`Sarvam Prism` `/v2/systemone`, ~44 ms, probabilities sum to 1) |
| Leak & pattern insight | Basic keyword rules | `Sarvam 105B` parses messy transcripts, flags recurring/duplicate charges & writes action plans |
| Accountability delivery | Ignored push notification | `Bulbul` (`bulbul:v4-flash`) 30s spoken briefing in user's preferred Indian language & tone |
| Why it can't be replaced by a single ChatGPT prompt | Wrapper = 1 prompt | Orchestrates ASR + Vision OCR + Reasoning + System-1 Probability Decisions + Indic TTS over live budget state |

---

## 3. System Architecture

```mermaid
flowchart LR
    U["User (Mobile-First Next.js UI)"]
    U -->|"Audio clip (<=15s, <=2MB)"| VL["POST /api/voice-log"]
    U -->|"Bill image / UPI PDF (<=5MB)"| RS["POST /api/receipt-scan"]
    U -->|"Purchase query + amount"| IC["POST /api/impulse-check"]
    U -->|"Lang + persona choice"| WB["POST /api/weekly-briefing"]
    U -->|"CRUD / Filters"| TX["/api/transactions & /api/budgets & /api/goals"]

    VL -->|"STT"| SA["Saaras (saaras:v4)"]
    SA -->|"Transcript"| L1["Sarvam 105B (sarvam-105b)"]
    L1 -->|"Validated JSON txns"| DB[("DB: Turso/Supabase + Local SQLite Fallback")]

    RS -->|"Parse/Extract"| DOC["Document AI (sarvam-vision)"]
    DOC -->|"Structured items + fees"| L1

    IC -->|"Budget + goal context"| PR["Sarvam Prism (sarvam-prism /v2/systemone)"]
    PR -->|"Calibrated probabilities"| DB

    WB -->|"Ledger summary"| L1
    L1 -->|"<=450 char script"| BU["Bulbul (bulbul:v4-flash)"]
    BU -->|"Cached audio (base64/URL)"| U

    TX <--> DB
```

### Target Repository Layout (Created Starting Phase 1)

```text
/
├── AGENTS.md                        # Canonical handbook for all agents
├── agent.md                         # Quick-entry pointer file
├── CLAUDE.md                        # Claude Code pointer file
├── STATUS.md                        # Live phase, score, credit log & handoff baton
├── README.md                        # Judge-facing README (finalized in Phase 5)
├── openapi.yaml                     # API spec for Phase 4 Strix/OWASP audit
├── docs/
│   └── RESEARCH_AND_ARCHITECTURE.md # This file
├── phases/
│   ├── README.md                    # 5-day master schedule & score progression
│   ├── phase-1-day1-dec25.md
│   ├── phase-2-day2-dec26.md
│   ├── phase-3-day3-dec27.md
│   ├── phase-4-day4-dec28.md
│   └── phase-5-day5-dec29.md
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx                 # Dashboard: Action strip (Speak/Scan/Check) + Envelopes + Pain Meter
│   │   ├── impulse/page.tsx         # Sarvam Prism pre-purchase check & Wait-24h tracker
│   │   ├── scan/page.tsx            # Document AI bill & UPI statement scanner
│   │   ├── briefing/page.tsx        # Bulbul weekly audio briefing & leak detector
│   │   └── api/
│   │       ├── health/route.ts
│   │       ├── voice-log/route.ts
│   │       ├── receipt-scan/route.ts
│   │       ├── impulse-check/route.ts
│   │       ├── weekly-briefing/route.ts
│   │       ├── transactions/route.ts
│   │       ├── budgets/route.ts
│   │       └── goals/route.ts
│   ├── components/                  # Clean mobile-first UI modules
│   ├── lib/
│   │   ├── sarvam.ts                # Server-only Sarvam SDK & REST helpers + timeout/retry
│   │   ├── db.ts                    # DB abstraction (remote Turso/Supabase + local fallback)
│   │   ├── cache.ts                 # SHA-256 response & audio caching (credit saver)
│   │   ├── rate-limit.ts            # Sliding-window per-IP rate limiter
│   │   ├── schemas.ts               # Shared Zod schemas (inputs + Sarvam outputs)
│   │   ├── analytics.ts             # UPI velocity, Pain-of-Paying score, leak heuristics
│   │   └── seed.ts                  # Realistic Indian UPI demo dataset (labeled clearly)
│   └── types/
└── tests/                           # Unit & API validation tests (Phase 4)
```

---

## 4. Database Schema (Logical)

Every row carries `workspace_id` so multi-user / demo-session isolation prevents `API1` (BOLA/IDOR) bugs.

| Table | Key Columns | Purpose |
|---|---|---|
| `transactions` | `id`, `workspace_id`, `merchant`, `amount_inr`, `category`, `payment_mode` (`upi`/`card`/`cash`), `source` (`voice`/`receipt`/`manual`/`seed`), `raw_input`, `language`, `occurred_at`, `created_at` | Unified spend ledger |
| `budgets` | `id`, `workspace_id`, `category`, `monthly_limit_inr`, `alert_threshold_pct` | Thaler mental accounting envelopes |
| `savings_goals` | `id`, `workspace_id`, `name`, `target_inr`, `saved_inr`, `target_date` | Anchor for delay-cost & impulse checks |
| `impulse_checks` | `id`, `workspace_id`, `item_name`, `amount_inr`, `category`, `reason`, `p_impulse`, `p_budget_risk`, `action_choice` (`buy_now`/`wait_24h`/`skip`), `action_probs_json`, `latency_ms`, `user_decision`, `amount_saved_inr`, `created_at` | Sarvam Prism audit log & proven savings counter |
| `receipt_scans` | `id`, `workspace_id`, `file_hash`, `filename`, `mime_type`, `extracted_json`, `hidden_fees_json`, `total_inr`, `created_at` | Document AI SHA-256 cache + parsed receipts |
| `weekly_briefings` | `id`, `workspace_id`, `ledger_hash`, `language`, `persona`, `script_text`, `leaks_json`, `audio_base64`, `created_at` | Cached Sarvam 105B + Bulbul audio briefings |

---

## 5. API Route Contracts

| Route | Method | Input | Sarvam Product(s) | Output | Guardrails |
|---|---|---|---|---|---|
| `/api/health` | `GET` | — | None | `{ ok, dbMode, sarvamConfigured }` | Never reveals key values or env details |
| `/api/voice-log` | `POST` | `multipart/form-data`: `audio`, optional `lang` | `saaras:v4` + `sarvam-105b` | `{ transcript, transactions[], savedIds[] }` | ≤2 MB, ≤15s, audio MIME allow-list, rate limit |
| `/api/receipt-scan` | `POST` | `multipart/form-data`: `file` (PNG/JPG/WEBP/PDF) | `sarvam-vision` + `sarvam-105b` | `{ merchant, date, items[], hiddenFees[], totalInr, cached }` | ≤5 MB, SHA-256 cache, magic-byte/MIME check |
| `/api/impulse-check` | `POST` | JSON: `{ itemName, amountInr, category, reason? }` | `sarvam-prism` | `{ isImpulse, budgetRisk, recommendedAction, probabilities, latencyMs, goalImpactDays }` | Zod bounds (`amountInr > 0 && <= 10_000_000`), rate limit |
| `/api/weekly-briefing` | `POST` | JSON: `{ language, persona }` | `sarvam-105b` + `bulbul:v4-flash` | `{ script, leaks[], weeklyTotals, audioBase64, cached }` | Script ≤450 chars, cached by `(ledgerHash, lang, persona)` |
| `/api/transactions` | `GET`/`POST`/`DELETE` | Validated query / Zod body | None | Paginated ledger + envelope rollup | Scoped by `workspace_id` |
| `/api/budgets` | `GET`/`PUT` | Zod body | None | Monthly envelopes + spent/remaining | Scoped by `workspace_id` |
| `/api/goals` | `GET`/`POST`/`PATCH` | Zod body | None | Savings goals + progress | Scoped by `workspace_id` |

---

## 6. Indus 1,000-Credit Conservation Strategy

| Strategy | Why It Saves Credits |
|---|---|
| **SHA-256 Caching** | Re-scanning the same demo receipt or re-playing the same weekly audio briefing costs **0 additional credits**. |
| **Strict Input Caps** | Voice ≤15s, images/PDFs ≤5 MB (≤3 pages), TTS script ≤450 chars, LLM `max_tokens` bounded. |
| **Per-IP Rate Limits** | Prevents bots or judge-link spikes from draining the 1,000-credit pool during public demo exposure. |
| **Realistic Seed Dataset** | First load looks rich and convincing without firing LLM calls automatically on page mount. |
| **Single-Click Explicit Triggers** | Every Sarvam API call fires on intentional user click (*Record*, *Scan*, *Check Impulse*, *Play Briefing*), never in background polling loops. |

---

## 7. Mapping to Judging Score

- **10% Leaderboard (Target: 100/100):** Driven strictly by the verified checklist in `AGENTS.md` §2 and `STATUS.md` §2 (all 5 streak days, `shipped` stage, ≥3 verified Sarvam products, 2 approved social posts, Tally feedback form).
- **90% Judges' Review:**
  1. **Technical depth:** 5 distinct Sarvam APIs orchestrated end-to-end with calibrated `Sarvam Prism` probabilities, `Saaras` code-mixed voice, `Document AI` parsing, `Sarvam 105B` structured reasoning, and `Bulbul` Indic audio.
  2. **Evidence & India-first relevance:** Grounded in verified NPCI 2025–2026 UPI data and behavioral economics, designed directly for Hinglish/regional-language Indian UPI spending habits.
  3. **Polish & reliability:** Instant mobile-first UX, deterministic seed data clearly labeled, cached live demos, hardened OWASP-aligned API routes, clean 90s demo video & 3-command README.

---

## 8. References
1. **NPCI / PIB (FY 2025–26 & Oct–Nov 2026):** UPI monthly and annual transaction statistics (`24,162 crore` FY 2025–26; `25.46B` Oct 2026; `24.72B` / `~₹1,260` avg ticket Nov 2026).
2. **Prelec, D., & Loewenstein, G. (1998):** *The Red and the Black: Mental Accounting of Savings and Debt.* Marketing Science, 17(1), 4–28.
3. **Thaler, R. H. (1999):** *Mental Accounting Matters.* Journal of Behavioral Decision Making, 12(3), 183–206.
4. **Gollwitzer, P. M. (1999):** *Implementation Intentions: Strong Effects of Simple Plans.* American Psychologist, 54(7), 493–503.
5. **Fogg, B. J. (2009):** *A Behavior Model for Persuasive Design.* Proceedings of the 4th International Conference on Persuasive Technology.
6. **Sarvam AI Docs:** https://docs.sarvam.ai (`saaras:v4`, `sarvam-105b`, `sarvam-vision`, `sarvam-prism`, `bulbul:v4-flash`).
