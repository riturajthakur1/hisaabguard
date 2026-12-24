# Phase 5 — Day 5 (Dec 29, 2026): Demo Video, Judge README & Final Submission

> **Target Cumulative Score:** **100 / 100 pts LOCKED** (`shipped` +10 → 25 · Day 5 streak +3)  
> **Hard Cutoff:** **Dec 30, 2026, 12:00 AM IST** (submit final leaderboard update by **5:00 PM IST Dec 29** to safely clear the ~3h review window before reviews pause at 12 AM IST!).  
> **Focus:** **No big new features.** Turn our working, hardened app into an unmistakable track winner for the **90% judges' review**.

---

## 1. Record the 90-Second Judge Demo Video (Beat-by-Beat Script)

Keep it tight, fast, clear audio, real live calls, zero fluff. Upload to YouTube (Unlisted/Public) or Loom with public access.

| Timestamp | Visual | What to Say / Prove |
|---|---|---|
| `0:00–0:12` | Home dashboard (`/`), Pain-of-Paying meter | *"UPI crossed 25 billion transactions a month — making spending painless. HisaabGuard brings smart friction back for Indian spenders using 5 Sarvam AI products."* |
| `0:12–0:28` | Tap **Speak Expense**, say *"280 ka Swiggy aur 60 auto"* | Show **Saaras (`saaras:v4`)** Hinglish transcript + **Sarvam 105B (`sarvam-105b`)** splitting into 2 clean ledger rows instantly. |
| `0:28–0:44` | `/scan` — upload Indian receipt/bill | Show **Document AI (`sarvam-vision`)** extracting items + flagging hidden/convenience fees + saving to ledger. |
| `0:44–1:02` | `/impulse` — enter *"₹2,499 flash-sale headphones"* | Show **Sarvam Prism (`sarvam-prism`)** ~44 ms calibrated probability bars (`is_impulse`, `budget_risk`, `wait_24h` / `skip`). Click **Skip & Bank ₹2,499** → hero Saved Counter jumps live! |
| `1:02–1:20` | `/briefing` — play Hindi *Strict Indian Dad* audio | Play 8–10 seconds of **Bulbul (`bulbul:v4-flash`)** audio reacting to weekly leaks. Memorable smile moment for judges! |
| `1:20–1:30` | Quick flash of mobile view + architecture diagram + GitHub | *"5 Sarvam products, evidence-backed behavioral design, hardened APIs, live on Vercel. That's HisaabGuard."* |

---

## 2. Write Judge-Winning `README.md`

Ensure the root `README.md` is scannable in 20 seconds and hits every rubric requirement for **`shipped`**:
- Project title, 1-line pitch, **Track 03: Save More Money**, Live Vercel URL badge, Demo Video link/thumbnail, GIF preview.
- **Evidence & Problem** (concise NPCI FY 2025–26 / Oct–Nov 2026 numbers + Prelec & Loewenstein 1998, Thaler 1999, Gollwitzer 1999, Fogg Behavior Model citations).
- **5 Sarvam AI Products Used** table (Product · Model ID · Exact File Path · User Impact).
- **Architecture Diagram** (Mermaid from `docs/RESEARCH_AND_ARCHITECTURE.md`).
- **3-Command Local Setup** (clearly tested in a clean shell):
  ```bash
  npm install
  cp .env.example .env.local   # add SARVAM_API_KEY
  npm run dev
  ```
- **Security & Testing Summary** (honest coverage statement from Phase 4 — OWASP checks, rate limits, Strix scan status, automated tests).
- **Indus Credit Protection Note** (caching, size caps, rate limiting).

---

## 3. Clean Incognito Smoke Test (Pre-Submission Gate)
Open the **production Vercel URL** in an **incognito window** (desktop + mobile viewport):
- [ ] Dashboard loads fast with zero console errors or 404s.
- [ ] `/api/health` returns `{ ok: true, sarvamConfigured: true }`.
- [ ] All 4 pages navigate cleanly (`/`, `/scan`, `/impulse`, `/briefing`).
- [ ] Cached demo flows (receipt re-scan, briefing replay) AND live Impulse Check both work cleanly.
- [ ] GitHub repo is **Public**, README renders cleanly, video link plays without login, zero `.env` / secrets committed.

---

## 4. Final Submissions (DEADLINE BUFFER: Before 5:00 PM IST Dec 29)
- [ ] Final clean commit pushed to public GitHub (**Day 5 streak** → 15/15 pts).
- [ ] Submit **Final Leaderboard Update** on `https://www.sarvam.ai/year-end-hackathon` with:
  - Registered Luma email
  - Public GitHub repo URL
  - Live Vercel URL
  - Public Demo Video URL
  - All 5 Sarvam products checked (`Saaras`, `Sarvam 105B`, `Document AI`, `Sarvam Prism`, `Bulbul`)
  - Confirm `shipped` rubric is met (README with setup steps + working link + demo video → **25 / 25 pts**).
- [ ] Submit **Official Final Hackathon Submission Form** (link shared on Discord!) — double-check:
  - Solo participant details / name
  - Problem statement
  - Selected Track: **Save More Money (Resolution 03)**
  - Repo, live URL, demo video URL
- [ ] Verify leaderboard score hits **100 / 100** (or confirm all items pending final review window).

---

## Final Verification Commands
```bash
npm run lint && npx tsc --noEmit && npm run build && npm test
git status && git log --oneline -n 10
```

## Final Definition of Done
- [ ] Demo video recorded, uploaded, publicly playable.
- [ ] `README.md` complete with setup steps, live link, demo link, research & 5-product table.
- [ ] Incognito smoke test passed on live Vercel URL.
- [ ] Final Leaderboard Update submitted (<5:00 PM IST Dec 29).
- [ ] Official Discord Final Submission Form completed and confirmed.
- [ ] `STATUS.md` updated to **`shipped` — Submission Complete**.
