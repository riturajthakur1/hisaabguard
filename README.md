<p align="center">
  <img src="public/pakkaloon-logo.jpg" alt="PakkaLoon logo" width="88" />
</p>

<h1 align="center">pakkaloon</h1>

<p align="center">
  <strong>Ask Before You Pay.</strong><br/>
  Charts don't stop impulse buys. Explaining it to Papa, Mummy, or Uncle ji does.<br/>
  <sub>Track 03: <em>Save More Money</em> · Sarvam AI Year-End Hackathon 2026 (Solo Build)</sub>
</p>

**Live App:** https://hisaabguard.vercel.app  
**GitHub Repo:** https://github.com/riturajthakur1/pakkaloon  
**API Spec:** [openapi.yaml](openapi.yaml)  
**Demo Video:** `[ADD 90s YOUTUBE / LOOM LINK BEFORE FINAL SUBMIT]`

---

## The Unique Selling Point (USP)

Before you scan a UPI QR code or tap **"No-Cost EMI"**, **PakkaLoon** hits you with two uniquely Indian defenses powered by **all 5 Sarvam AI products**:

1. **Trap X-Ray (`/xray`):** Upload any Swiggy / Zepto / Amazon checkout screenshot or enter a "No-Cost EMI" offer. Exposes **CCPA 2023 Dark Patterns** (*drip pricing*, *basket sneaking*, *false urgency*) and **hidden 18% GST on EMI bank interest + processing fee + lost cash discount**, scores severity with **Sarvam Prism**, drafts a **National Consumer Helpline (1915)** complaint, and hands off the full audit directly into the Voice Courtroom for **Papa**, **Mummy**, or **Uncle ji**.
2. **Hands-Free Voice Courtroom (`/`):** To unlock a Spend Pass, survive a **hands-free 3-turn Hinglish/regional voice call** with your **Strict Indian Dad** *(or Caring Mom / Marwari Baniya Uncle)* — live photorealistic avatars crossfade as they speak! Mic unlocks automatically with Web Audio silence detection (VAD), **Saaras** transcribes your excuse, **Sarvam Prism** moves your **Approval Meter (`0–100%`)** in ~100 ms, and **Sarvam 105B Conversations + Bulbul v4 Flash** replies aloud in 8 Indian languages! Weak excuses lock your ₹ straight into **Papa's Vault (`/vault`)** as a shareable **Roast Card**.

---

## Evidence Base (Why This Actually Changes Behavior)

| Evidence / Regulation | Verified Finding | PakkaLoon Mechanism |
|---|---|---|
| **Ashraf, Karlan & Yin (2006, *QJE*)** | Commitment savings devices lifted real savings balances by **81 percentage points** over 12 months | **3-Turn Voice Commitment Courtroom** + **Vault Savings Lock** |
| **NPCI / PIB (FY 2025–26) + Prelec & Loewenstein (1998)** | UPI peaked at **25.46B txns/month** (~₹1,260 avg ticket), erasing the "pain of paying" | Social/family friction (*"Pakka loon?"*) restores conscious evaluation |
| **CCPA India Dark Patterns Guidelines (2023–26)** | Outlaws **13 deceptive UI patterns** (Zepto fined ₹7L for drip pricing & basket sneaking; Swiggy/Zomato/Blinkit audited) | **Trap X-Ray** flags violations & drafts **NCH 1915** complaints |
| **RBI "No-Cost EMI" Reality** | Retailers discount bank interest upfront, **but 18% GST on interest, processing fee + GST, and forfeited discounts remain hidden** | Deterministic **True-Cost APR Calculator** + **Sarvam Prism** severity score |

---

## All 5 Sarvam AI Products Working Together

| # | Sarvam Product | Model ID | Role in PakkaLoon |
|---|---|---|---|
| 1 | **Saaras** (STT) | `saaras:v4` (`mode: "codemix"`) | Hands-free Hinglish / regional voice defense in every courtroom turn |
| 2 | **Sarvam 105B** (LLM + Conversations) | `sarvam-105b` & `sarvam-105b-conversations` | Extracts CCPA dark patterns from OCR text (`105B`) and generates crisp, cliché-free parent comebacks (`105B Conversations`) |
| 3 | **Document AI** (Vision) | `sarvam-vision-v1` (async Parse) | Reads checkout screenshots, food delivery bills & PDFs across Indian languages (SHA-256 cached) |
| 4 | **Sarvam Prism** (Decisions) | `sarvam-prism` (`/v2/systemone`) | Real-time calibrated probabilities driving the **Approval Meter (`0–100%`)** turn-by-turn AND **Trap Severity** classification |
| 5 | **Bulbul** (TTS) | `bulbul:v4-flash` (MP3) | Speaks Papa / Mummy / Baniya Uncle aloud in **8 Indian languages** |

---

## Local Setup (3 Commands)

```bash
npm install
cp .env.example .env.local   # add SARVAM_API_KEY (Supabase vars optional locally)
npm run dev
```

Open http://localhost:3000 — zero DB config required locally (falls back to `.data/` JSON store). For hosted persistence on Vercel, run [docs/supabase-phase2.sql](docs/supabase-phase2.sql), [docs/supabase-phase3.sql](docs/supabase-phase3.sql), and [docs/supabase-papapay.sql](docs/supabase-papapay.sql) in Supabase SQL Editor.

---

## Chrome Extension — *"Papa Peeks"* (15-Second Install)

When you browse **Amazon.in, Flipkart, Myntra, Ajio, Croma, Nykaa, Meesho, Swiggy, Zomato, Zepto, or Blinkit**, Papa / Mummy / Uncle ji peeks up from the bottom-right corner with the exact live `₹` price and caught EMI/fee hints — and nudges you on your first **Buy Now / Proceed to Checkout** click (always bypassable with 1 click):

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the **`extension/`** folder from this repo.
4. Click **Baat Karo** on any shopping page to open a floating `420×780` live voice-call window beside the tab!

---

## Security & Verification

```bash
npm run lint && npx tsc --noEmit && npm run build
TEST_BASE_URL=https://hisaabguard.vercel.app npm test
```

Enforces OWASP API Top 10 controls (`API1` `hg_workspace_id` cookie BOLA isolation, `API3` strict Zod allow-lists, `API4` per-IP sliding-window rate limits + file/payload caps, `API8` security headers + magic-byte upload sniffing + path-traversal rejection). *Honest coverage note: `strix` CLI was not installed locally, so automated checks run via our deterministic `node --test` smoke suite in [tests/security-smoke.mjs](tests/security-smoke.mjs).*

- API Spec: [openapi.yaml](openapi.yaml)
- Research & Architecture: [docs/RESEARCH_AND_ARCHITECTURE.md](docs/RESEARCH_AND_ARCHITECTURE.md)
- System Design: [docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md)
- Live Build Log: [STATUS.md](STATUS.md)
