# Phase 4 — Day 4 (Dec 28, 2026): Security Hardening (Strix + OWASP), Testing & Polish

> **Target Cumulative Score:** **87 / 100 pts** (Day 4 streak +3 · Social Post #2 +10)  
> **Stage:** `building` (production-hardened & demo-ready)  
> **Focus:** Harden every API route against **OWASP API Security Top 10 (2023)** & credit-burn abuse (incorporating the Strix `SKILL.md` methodology), run tests & visual QA, fix rough edges, and publish **Social Post #2**.

---

## 1. API Schema & Security Hardening (OWASP + Strix Methodology)

### A. Generate `openapi.yaml`
Document every route in `src/app/api/**` (`health`, `voice-log`, `receipt-scan`, `impulse-check`, `weekly-briefing`, `transactions`, `budgets`, `goals`) with exact schemas, size caps, auth/workspace assumptions, and error codes (`400`, `404`, `413`, `429`, `502`).

### B. Enforce Every High-Impact Control
| OWASP Class | Control to Implement & Verify |
|---|---|
| **API1: BOLA / IDOR** | Every read/write/delete checks `workspace_id` ownership (reject cross-workspace access with `404`). |
| **API3: Property-Level Authz** | Strict Zod allow-lists on all `POST`/`PUT`/`PATCH` routes; reject unknown/privileged fields; never return `api_key`, raw stack traces, or internal env values. |
| **API4: Resource Consumption** | Per-IP sliding-window rate limits on all 4 Sarvam-calling routes; audio ≤2 MB, receipt ≤5 MB, TTS text ≤450 chars, LLM `max_tokens` bounded, `fetch` timeouts set. |
| **API5: Function-Level Authz** | Confirm no unauthenticated admin/wipe/re-seed endpoint is exposed in production (`NODE_ENV === "production"` blocks or requires secret token). |
| **API8: Misconfiguration** | Add security headers in `next.config.*` (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, sensible CSP). Verify upload magic bytes/MIME types before forwarding to Document AI / Saaras. |
| **Prompt / Output Safety** | Treat OCR text and voice transcripts strictly as untrusted data; validate all `sarvam-105b` JSON outputs with Zod before DB insert or rendering; never use `dangerouslySetInnerHTML`. |

### C. Run Strix Scan (If Installed) — Or Execute Honest Manual Verification
First check if `strix` CLI is available locally:
```bash
strix --version
```
- **If `strix` IS installed and configured:** Run against local server (do **not** flood external Sarvam endpoints):
  ```bash
  strix -n -t ./openapi.yaml -t http://localhost:3000 --max-budget 20 \
    --instruction "Focus: API1 BOLA across workspace IDs, API3 mass assignment & over-exposure, API4 rate-limit/upload-size enforcement, API5 unsafe reset routes, API8 security headers & MIME validation. Out of scope: live external Sarvam API exhaustion."
  ```
  Read `strix_runs/<run>/penetration_test_report.md` and replay any reported PoC before fixing and re-testing.
- **If `strix` is NOT installed:** Execute deterministic `curl` / script verification tests for every row in the OWASP table above (oversized upload → `413`, invalid payload → `400`, rate-limit trip → `429`, cross-workspace ID → `404`, header check, secret grep across repo & client bundle).
- **Be honest about coverage:** Record plainly in `STATUS.md` and `README.md` what was tested vs. what was *not* tested (e.g., whether Strix ran, auth depth, staging limits).

---

## 2. Automated Tests & Visual QA
- Add lightweight tests (Vitest or Node test runner) covering:
  - Zod schema validation (valid + malformed inputs, negative amounts, oversized strings)
  - `analytics.ts` (Pain-of-Paying score, recurring leak detection, goal delay math)
  - SHA-256 cache hit/miss behavior
  - Rate-limiter enforcement
- Inspect all 4 pages (`/`, `/scan`, `/impulse`, `/briefing`) at **375×812 (mobile)** and **1440×900 (desktop)** via browser QA:
  - Zero console errors, zero horizontal overflow, clean loading/error states, clear contrast.
  - Polish micro-copy, icons, and empty states so a first-time judge immediately understands what to click within 3 seconds.

---

## 3. Social Post #2 & Git/Deploy Checkpoint
- [ ] Capture a crisp 20–40s screen recording or GIF showing the full flow (*Speak in Hinglish → Scan Kirana Bill → Prism Impulse Check → Strict Dad Audio Briefing*).
- [ ] Publish **Social Post #2** tagging `@SarvamAI` and `@SarvamForDevs` with `#SarvamYearEndHackathon` + live link.
- [ ] Submit post URL via **"Add a social post"** on `https://www.sarvam.ai/year-end-hackathon` (completes **20 / 20** social points!).
- [ ] Push Day 4 commits (**Day 4 streak**) and deploy hardened production build to Vercel.
- [ ] Confirm Discord announcements for the **Final Submission Form** link.

---

## Verification Commands
```bash
npm run lint && npx tsc --noEmit && npm run build
npm test
# Secret leak sanity check
git grep -n "SARVAM_API_KEY" -- ':!.env.example' ':!*.md' ':!docs/*' ':!phases/*'
```

## Definition of Done
- [ ] `openapi.yaml` created and accurate.
- [ ] All OWASP API Top 10 checks enforced and verified (Strix or documented manual/script tests — coverage reported honestly).
- [ ] Zero client-side secret leaks; rate limits and upload caps active on Vercel.
- [ ] Automated unit tests pass + desktop/mobile QA clean (zero console errors).
- [ ] Social Post #2 published & submitted (+10 pts → **87 / 100** target).
- [ ] Day 4 commit pushed, Vercel deployed, `STATUS.md` updated.
