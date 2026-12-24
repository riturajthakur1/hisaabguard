# Phase 1 — Day 1 (Dec 25, 2026): Foundation & Live Voice-to-Ledger Loop

> **Target Cumulative Score:** **28 / 100 pts** (`started` +5 · `Saaras` +10 · `Sarvam 105B` +10 · Day 1 streak +3)  
> **Stage After Phase 1:** `started`  
> **Focus:** Ship a real, deployed Next.js app that records Hinglish/Indic speech, transcribes with **Saaras**, extracts structured transactions with **Sarvam 105B**, and saves them to the ledger.

---

## Pre-Flight Checklist (Manual — 10 min)
- [ ] Confirm Luma registration email is on the leaderboard (`https://www.sarvam.ai/year-end-hackathon`).
- [ ] Generate Indus API key (1,000 hackathon credits) at `https://indus.sarvam.ai/key-management`.
- [ ] Create **public** GitHub repository (e.g., `hisaabguard`) and save its URL in `STATUS.md`.
- [ ] Join Discord (`https://discord.com/invite/5rAsykttcs`) and check `#rules`.

---

## Build Tasks (In Order)

### 1. Project Scaffold & Core Config
- Initialize Next.js (App Router, TypeScript, Tailwind CSS) inside `/Users/rituraj/Downloads/sarvam hackathon ` (verify `pwd` — trailing space!).
- Install dependencies: `sarvamai`, `zod`, `lucide-react` (and DB driver — `@libsql/client` for Turso or `@supabase/supabase-js` + local SQLite/JSON fallback).
- Create `.env.example` (never commit `.env.local`!):
  ```env
  SARVAM_API_KEY=
  DATABASE_URL=
  DATABASE_AUTH_TOKEN=
  ```
- Confirm `.gitignore` excludes `.env*` (except `.env.example`), `.next/`, `node_modules/`, and local temp DB files.

### 2. Server-Only Sarvam Client & Validation Layer
- `src/lib/sarvam.ts`: Initialize `SarvamAIClient` with `process.env.SARVAM_API_KEY` (check actual installed `node_modules/sarvamai` types first!). Add request timeout + clean error mapping.
- `src/lib/schemas.ts`: Zod schemas for transactions, budgets, savings goals, and strict structured JSON output from `sarvam-105b`.
- `src/lib/rate-limit.ts`: Lightweight sliding-window per-IP limiter (prevents accidental credit drain).
- `src/lib/db.ts` + `src/lib/seed.ts`: Persistent DB layer with local fallback + realistic Indian UPI demo seed dataset (Swiggy, Zomato, Zepto, Uber/Auto, Kirana, Jio/Netflix, SIP/Savings) clearly marked `source: "seed"`.

### 3. API Routes
- `GET /api/health` — Returns `{ ok, dbMode, sarvamConfigured }` (never exposes secret values).
- `GET /api/transactions`, `POST /api/transactions`, `DELETE /api/transactions` — Workspace-scoped CRUD + monthly totals.
- `POST /api/voice-log`:
  1. Accepts `multipart/form-data` with `audio` (validate MIME allow-list, ≤2 MB, ≤15s hint) and optional `lang` hint (`hi-IN`, `en-IN`, `ta-IN`, `te-IN`, `mr-IN`, `bn-IN`, etc.).
  2. Calls **Saaras (`saaras:v4`)** to transcribe code-mixed Hinglish / Indic speech.
  3. Calls **Sarvam 105B (`sarvam-105b`)** with bounded `max_tokens` to split multi-item utterances (e.g., *"240 ka Swiggy, 80 auto aur 150 Zepto"*) into validated JSON array `{ merchant, amountInr, category, paymentMode }[]`.
  4. Persists validated rows with `source: "voice"` and returns `{ transcript, transactions, savedIds }`.

### 4. Mobile-First UI (Clean V1)
- Top **Action Strip**: Primary **Speak Expense** button (MediaRecorder mic capture + live timer + 15s auto-stop + sample phrase chips) + tabs/nav placeholders for *Scan Bill* (Day 2), *Impulse Check* (Day 2), *Weekly Audio* (Day 3).
- Today's spend summary, **Monthly Spent**, **UPI Micro-Spend Count**, and clean Transaction Ledger showing voice transcripts & source badges (`voice` / `seed` / `manual`).
- Add clear inline error states (missing API key, mic denied, oversized clip, rate limited).

### 5. Deploy & Commit
- Push Day 1 commit to **public GitHub repo** (triggers Day 1 streak).
- Deploy to **Vercel** with `SARVAM_API_KEY` set in Vercel environment variables.
- Test `/api/health` and one **real** live voice expense log on the deployed URL.

---

## Leaderboard & Admin Action (Day 1)
- [ ] Submit **Leaderboard Update #1** on `https://www.sarvam.ai/year-end-hackathon` with:
  - Registered Luma email, public GitHub URL, live Vercel URL
  - Checked products: `Saaras`, `Sarvam 105B`
  - *(Submit before 11:00 PM IST; remember reviews take ~3h and pause 12 AM–8 AM IST.)*
- [ ] Log Indus credit usage and any SDK/API friction in `STATUS.md` §5 & §6.

---

## Verification Commands
```bash
npm run lint && npx tsc --noEmit && npm run build
curl -sS http://localhost:3000/api/health
```
Plus verify 1 real Hinglish voice recording converts to saved transaction rows (record screenshot/test note in `STATUS.md`).

## Definition of Done
- [ ] Public GitHub repo contains live `Saaras` + `Sarvam 105B` server-side calls (zero exposed keys).
- [ ] Live Vercel URL responds cleanly on `/api/health` and renders seeded dashboard at 375px & desktop.
- [ ] Real voice log tested end-to-end (capture → transcribe → parse → persist → visible in ledger).
- [ ] Day 1 commit pushed + Leaderboard Update #1 submitted.
- [ ] `STATUS.md` updated with repo URL, live URL, score target, credits, and handoff row.
