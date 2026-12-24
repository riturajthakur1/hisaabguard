# Phase 2 — Day 2 (Dec 26, 2026): Document AI Bill Scanner & Sarvam Prism Impulse Guardian

> **Target Cumulative Score:** **61 / 100 pts** (`building` +10 → 15 · 3rd Sarvam product cap +10 → 30 · Day 2 streak +3 · Social Post #1 +10)  
> **Stage After Phase 2:** `building`  
> **Focus:** Ship the two wow-factor features judges remember — **Document AI** receipt/statement scanning and **Sarvam Prism** calibrated probability impulse checking — plus publish **Social Post #1**.

---

## Build Tasks (In Order)

### 1. SHA-256 Cache Helper
- Create `src/lib/cache.ts` (keyed by SHA-256 of uploaded file bytes / normalized request) so repeated scans of demo receipts cost **0 Indus credits**.

### 2. Document AI Bill & UPI Statement Scanner (`POST /api/receipt-scan`)
- Accepts `multipart/form-data` with `file` (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`; max **5 MB**, max **3 pages**).
- Compute SHA-256 hash; return cached extraction immediately (with `cached: true`) if already scanned.
- Call **Document AI (`sarvam-vision`)** to parse/extract printed or handwritten Indian *kirana* slips, restaurant bills, or UPI/bank statements (verify exact endpoint & SDK call in `docs.sarvam.ai` / `node_modules/sarvamai`).
- Pass extracted Markdown/fields through **Sarvam 105B** with strict Zod validation to isolate:
  - Merchant, date, total INR
  - Individual line items
  - **Hidden fees / sneaky charges** (convenience fee, packaging charge, surge, GST mismatch, duplicate subscription)
- Allow 1-click **"Save to Ledger"** into `transactions` with `source: "receipt"`.
- Build `/scan` page with drag-and-drop / phone camera upload, parsed line items table, hidden-fee highlight badges, and cached badge.

### 3. Sarvam Prism Impulse Spend Guardian (`POST /api/impulse-check`)
- Create `/api/impulse-check` calling **Sarvam Prism (`sarvam-prism`, `POST /v2/systemone`)** using live budget envelope state + active savings goal from DB.
- Keep state payload tight (<2 KB) with 3 calibrated typed questions:
  1. `is_impulse` (yes/no probability)
  2. `budget_risk` (ordered score probability)
  3. `recommended_action` (choice: `buy_now` / `wait_24h` / `skip` — probabilities sum to 1)
- Compute deterministic **Goal Delay Impact** (*"Spending ₹2,499 delays your Goa/Laptop goal by 4 days"*).
- Save check into `impulse_checks` and measure real server-side `latency_ms`.
- Build `/impulse` page featuring:
  - Quick form: item name, ₹ amount, category, optional reason (*"late night craving"*, *"flash sale"*, *"need it for work"*)
  - Animated **calibrated probability bars** (explicitly showing Prism's probability distribution + `~XX ms` latency badge)
  - Decision buttons: **"Wait 24h" / "Skip & Bank ₹X"** (increments live **Money Saved by HisaabGuard** hero counter & updates `savings_goals`) vs *"Buy Anyway"*.

### 4. Budget Envelopes & Savings Goals (Thaler Mental Accounting)
- Add `/api/budgets` (`GET`/`PUT`) and `/api/goals` (`GET`/`POST`/`PATCH`) scoped to `workspace_id`.
- Surface **Envelope Depletion Bars** (Food & Quick-Commerce, Commute, Bills/Kirana, Subscriptions, Wants) on the home dashboard with clear threshold warnings (75% amber, 90%+ coral).

### 5. Deploy, Update & Social Post #1
- Verify build and push Day 2 commits to public GitHub (**Day 2 streak**).
- Deploy updated build to Vercel.
- Confirm `/scan` and `/impulse` both run **real live Sarvam API calls** on production.

---

## Leaderboard & Social Actions (Day 2)
- [ ] Submit **Leaderboard Update #2** (morning/afternoon IST) with checked products: `Saaras`, `Sarvam 105B`, `Document AI`, `Sarvam Prism` + working live link (`building` stage = 15 pts; 3rd product completes 30/30 product cap!).
- [ ] Publish **Social Post #1** (X / LinkedIn / Instagram / Threads) showing a quick screenshot or 20–30s clip of **Sarvam Prism** catching an impulse spend with live probability bars.
  - **MUST include:** `@SarvamAI`, `@SarvamForDevs`, `#SarvamYearEndHackathon`
  - **MUST submit URL** via the site's **"Add a social post"** form (10 pts after ~3h review).
- [ ] Log any Document AI / Prism bugs or docs mismatches in `STATUS.md` §6 (for Day 3 Tally form!).

---

## Verification Commands
```bash
npm run lint && npx tsc --noEmit && npm run build
```
Manually test:
1. Upload 1 real receipt image → verify extracted line items & hidden fees → re-upload same image and confirm `cached: true`.
2. Run 2 impulse checks (1 essential grocery vs 1 ₹3,000 late-night gadget) → verify `Sarvam Prism` probabilities differ meaningfully and sum to ~1.0, and clicking **Skip & Bank** updates the saved counter.

## Definition of Done
- [ ] `Document AI` (`sarvam-vision`) + `Sarvam Prism` (`sarvam-prism`) wired, live, and visible in public repo (4/5 Sarvam products complete!).
- [ ] Budget envelopes + Wait-24h / Skip-to-Save counter work end-to-end.
- [ ] Day 2 commit pushed, Vercel updated, Leaderboard Update #2 submitted.
- [ ] Social Post #1 published & link submitted to the hackathon wall.
- [ ] `STATUS.md` updated with post URL, credit balance, feedback notes, and handoff row.
