# Phase 3 — Day 3 (Dec 27, 2026): Bulbul Audio Briefings, Leak Detector & Product Feedback

> **Target Cumulative Score:** **74 / 100 pts** (Day 3 streak +3 · Product Feedback Form +10)  
> **Stage:** `building` (all **5 / 5** Sarvam products live!)  
> **Focus:** Ship **Bulbul** spoken vernacular weekly briefings + recurring leak detector + Pain-of-Paying UPI Velocity dashboard, and cash in the **+10 pt Tally feedback form** using real friction discovered on Days 1–3.

---

## Build Tasks (In Order)

### 1. Recurring Leak Detector & UPI Velocity Analytics (`src/lib/analytics.ts`)
- Deterministic helpers over the user's `transactions` (no wasted LLM credits for basic math):
  - **Pain-of-Paying / UPI Velocity Score (0–100):** Tracks micro-transaction count (<₹500), late-night spends (10 PM–4 AM), and rapid repeat merchant hits (e.g., Swiggy/Zepto ≥3×/week).
  - **Recurring Charge & Subscription Detector:** Groups near-identical amounts at recurring merchants across weeks/months.
  - **Category Delta:** Compares current pace vs monthly envelope limit to project month-end overshoot/savings.

### 2. Bulbul Vernacular Weekly Briefing (`POST /api/weekly-briefing`)
- Input validated with Zod:
  - `language`: e.g., `hi-IN`, `en-IN`, `ta-IN`, `te-IN`, `mr-IN`, `bn-IN`, `kn-IN`
  - `persona`: `"calm_coach"` | `"strict_dad"`
- Compute `ledgerHash` from summary metrics; check `weekly_briefings` cache by `(workspace_id, ledger_hash, language, persona)` first (**0 credits on replay!**).
- On cache miss:
  1. Call **Sarvam 105B (`sarvam-105b`)** with anonymized summary numbers + detected leaks → generate a punchy, culturally authentic **≤450-character script** in the requested language & persona (e.g., *Strict Indian Dad* reacts to 6 late-night Swiggy orders; *Calm Coach* suggests 1 concrete rule for next week).
  2. Call **Bulbul (`bulbul:v4-flash`)** to synthesize natural Indian-language audio (verify exact voice/speaker IDs in `docs.sarvam.ai` before coding).
  3. Store script, leaks, and base64 audio in `weekly_briefings` and return `{ script, leaks, weeklyTotals, audioBase64, cached }`.
- Build `/briefing` page:
  - Language selector + Persona toggle (*Calm Financial Coach* vs *Strict Indian Dad*)
  - Clean audio player with waveform/play-state + full transcript card + **Top Leaks to Cancel** actionable cards + **Cached / Live** badge.

### 3. Home Dashboard Upgrade (Visual Proof of Savings)
- Add the **Pain-of-Paying UPI Velocity Meter**, **Total Saved via Impulse Pauses (₹)** hero stat, and a crisp weekly category bar breakdown (no bloated chart libraries if clean CSS/SVG bars look sharper and load faster).
- Cite the real research concisely in a collapsible **"Why this works (Research)"** drawer (NPCI 2025–2026 UPI data, Prelec & Loewenstein 1998, Thaler 1999, Gollwitzer 1999, Fogg Behavior Model) — judges love evidence-backed product rigor!

### 4. Submit Detailed Sarvam Product Feedback (+10 pts, Counts Once)
- Review every rough edge logged in `STATUS.md` §6 across **Saaras**, **Sarvam 105B**, **Document AI**, **Sarvam Prism**, and **Bulbul** (SDK types, docs gaps, error messages, latency, Indic voice quality, credit visibility).
- Submit **once** with your **exact registered Luma email** at:
  `https://tally.so/r/EqK2bo`
- Screenshot/note confirmation in `STATUS.md`.

### 5. Deploy & Commit
- Push Day 3 commits to public GitHub (**Day 3 streak**).
- Deploy to Vercel and verify cached + live audio playback works smoothly in mobile Safari/Chrome.

---

## Verification Commands
```bash
npm run lint && npx tsc --noEmit && npm run build
```
Manually test:
1. Generate 1 English *Calm Coach* briefing and 1 Hindi *Strict Indian Dad* briefing → confirm audio plays cleanly and sounds natural.
2. Replay the same `(language, persona)` → confirm `cached: true` and instant playback with **0 extra Sarvam credits spent**.
3. Check mobile layout (375px) on all 4 screens (`/`, `/scan`, `/impulse`, `/briefing`).

## Definition of Done
- [ ] All **5 / 5** Sarvam products (`Saaras`, `Sarvam 105B`, `Document AI`, `Sarvam Prism`, `Bulbul`) implemented, live-tested, and visible in public repo.
- [ ] Pain-of-Paying meter, leak detector, and *"Why this works"* research drawer live.
- [ ] Audio caching verified (`cached: true` on second call).
- [ ] Tally product feedback form submitted with registered email (+10 pts).
- [ ] Day 3 commit pushed, Vercel deployed, `STATUS.md` updated.
