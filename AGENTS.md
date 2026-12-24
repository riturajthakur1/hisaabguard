# AGENTS.md — HisaabGuard (Sarvam Year-End Hackathon 2026)

Canonical engineering handbook for **every AI coding agent** (Antigravity, Codex, Claude Code, Cursor, Gemini CLI, etc.) working on **HisaabGuard** — a solo entry for **Track 03: Save More Money** in the **Sarvam AI Year-End Hackathon (Dec 25–30, 2026)**.

> **Read order at session start (mandatory):**
> 1. `AGENTS.md` (this file — rules, contracts, constraints)
> 2. `STATUS.md` (exact current phase, points, links, credit usage, blockers)
> 3. The active file in `phases/` (today's scoped execution plan)
> 4. `docs/RESEARCH_AND_ARCHITECTURE.md` (evidence base, Mermaid architecture, DB schema, API specs)
> 5. `docs/SYSTEM_DESIGN.md` (implementation-ready flows, verified Sarvam endpoints, risks & mitigations)

---

## 1. Mission & Verified Hackathon Context

| Field | Value |
|---|---|
| **Project** | **HisaabGuard** — Evidence-backed, vernacular Indian UPI, receipt & impulse-spend guardian |
| **Track** | **Resolution 03: Save More Money** (*"Build a tool that helps people spend smarter and save more."*) |
| **Format** | Solo build · Online · Public GitHub repo |
| **Hackathon Window** | **Dec 25, 2026 12:00 AM IST → Dec 30, 2026 12:00 AM IST** (Dec 29 is the last full build day) |
| **Final Score Split** | **90% Judges' full review** + **10% Live Leaderboard** (max **100 pts**) |
| **Credits** | **1,000 Indus hackathon credits** (generate key at `https://indus.sarvam.ai/key-management`) |
| **Stack** | Next.js (App Router, TypeScript) + Tailwind CSS + DB abstraction (Turso/libSQL or Supabase Postgres on Vercel; local SQLite/JSON zero-config fallback) + `sarvamai` SDK + `zod` |

### Official Links (Verified)

| Resource | URL |
|---|---|
| Portal, Leaderboard & Update Forms | https://www.sarvam.ai/year-end-hackathon |
| FAQ | https://www.sarvam.ai/year-end-hackathon/faq |
| Indus API Keys (1,000 credits) | https://indus.sarvam.ai/key-management |
| Sarvam Docs | https://docs.sarvam.ai |
| Product Feedback Form (+10 pts, once) | https://tally.so/r/EqK2bo |
| Discord (submissions, rules, help) | https://discord.com/invite/5rAsykttcs |
| Luma Registration | https://luma.com/b6qvpfh5 |

---

## 2. Exact Leaderboard Points Formula (Target: 100 / 100)

Verified directly from `sarvam.ai/year-end-hackathon`. Review takes **~3 hours**; **no reviews 12:00 AM–8:00 AM IST**.

| Category | Formula | Max Pts | Verification Rule |
|---|---|---|---|
| **Progress Stage** | `none` 0 → `started` 5 → `building` 15 → `shipped` 25 | **25** | `started`: public repo calling ≥1 Sarvam API · `building`: working live link or demo clip · `shipped`: README with setup steps + working link/video |
| **Build with Sarvam** | `10 pts × max 3 products` | **30** | Public GitHub repo must **actually call** the APIs. We integrate **5 products** organically for maximum judge score |
| **Build Streak** | `3 pts × 5 days` | **15** | At least 1 meaningful commit on **every day**: Dec 25, 26, 27, 28, 29 |
| **Social Posts** | `10 pts × max 2 posts` | **20** | X, LinkedIn, Instagram, Threads, YouTube, Facebook, Bluesky, Reddit, Medium, DEV, or Hashnode; tag `@SarvamAI` & `@SarvamForDevs` + `#SarvamYearEndHackathon`; submit link via site's "Add a social post" form |
| **Product Feedback** | One detailed submission | **10** | Use registered Luma email at `https://tally.so/r/EqK2bo` (counts once) |
| **Total** | | **100** | **10% of final score** (judges determine track winner via the other **90%**) |

> **Important:** The "Send an update" form on the hackathon site only updates **leaderboard points**. Final hackathon submission instructions are posted on Discord before Dec 30.

---

## 3. Sarvam Product Integration Contract (5 Products)

Every route must execute **real server-side Sarvam API calls** using `process.env.SARVAM_API_KEY`. Never mock away Sarvam calls as the primary path.

| # | Product | Model / API | Next.js Route Handler | User-Facing Purpose | Credit Guardrail |
|---|---|---|---|---|---|
| 1 | **Saaras** | `saaras:v4` (STT) | `POST /api/voice-log` | 2-second Hinglish / Indic voice expense logging (*"240 ka Swiggy aur 80 auto"*) | Max 15s audio, max 2 MB, rate-limited per IP |
| 2 | **Sarvam 105B** | `sarvam-105b` (Chat/Reasoning) | `POST /api/voice-log`, `POST /api/weekly-briefing` | Structured JSON expense parsing from messy Hinglish/OCR text; recurring leak detection; weekly savings plan | `max_tokens` capped, strict JSON schema check via Zod, cache weekly report by ledger hash |
| 3 | **Document AI** | `sarvam-vision` (Parse/Extract) | `POST /api/receipt-scan` | Parse printed/handwritten kirana bills, restaurant receipts, UPI/bank PDF statements into line items + hidden fees | Max 5 MB image/PDF, max 3 pages/scan, SHA-256 response cache |
| 4 | **Sarvam Prism** | `sarvam-prism` (`POST /v2/systemone`) | `POST /api/impulse-check` | Real-time (~44 ms) calibrated probability **Impulse Spend Guardian**: `is_impulse`, `budget_risk`, `action` (`buy_now` / `wait_24h` / `skip`) | Tiny state payload (<2 KB), compact typed questions, rate-limited |
| 5 | **Bulbul** | `bulbul:v4-flash` (TTS) | `POST /api/weekly-briefing` | 30-second spoken weekly money briefing & impulse nudge in Indian languages (*Calm Coach* vs *Strict Indian Dad*) | Cap text at 450 chars, cache synthesized audio by `(ledgerHash, lang, persona)` |

> **SDK & API Safety:** Verify exact request/response signatures against `https://docs.sarvam.ai` and the installed `sarvamai` npm package types (`node_modules/sarvamai`) before calling an endpoint. Do not guess undocumented fields.

---

## 4. Non-Negotiable Engineering Rules

1. **Server-only secrets:** `SARVAM_API_KEY` must ONLY exist in server route handlers (`app/api/**`) and `lib/sarvam.ts`. Never prefix with `NEXT_PUBLIC_`, never commit `.env*`, always maintain `.env.example`.
2. **Evidence-first architecture:** Tie UX decisions to verified behavioral research in `docs/RESEARCH_AND_ARCHITECTURE.md` (NPCI/PIB 2025–2026 UPI data, Prelec & Loewenstein 1998, Thaler 1999, Gollwitzer 1999, Fogg Behavior Model). Never fabricate statistics.
3. **Protect the 1,000 Indus credits:** Cache expensive calls (Document AI, Bulbul audio, weekly LLM briefing), cap input sizes, and add per-IP rate limiting on every AI route. Seed realistic Indian demo data so judges experience the full dashboard immediately without burning credits on empty states.
4. **Zero-config judgeability + Vercel persistence:** Use Turso/libSQL or Supabase Postgres when env vars are set; gracefully fall back to a local SQLite/JSON store in dev/clone environments so judges can run the app in ≤3 commands.
5. **Strict validation:** Validate every API body, query param, and Sarvam JSON output with `zod`. Return clean HTTP `400`/`413`/`429`/`502` responses without leaking stack traces or keys.
6. **Honest states & graceful fallbacks:** Clearly badge any cached/sample/demo fallback data in the UI. Never silently fake a failed live Sarvam call as live.
7. **Mobile-first, sharp UI:** Design for 375px phone width first (UPI happens on phones) and clean desktop layout. No generic AI-template clutter; lead with one crisp action strip (*Speak · Scan · Check Impulse*).
8. **Scope discipline:** Stay strictly inside the active phase file (`phases/phase-N-*.md`). Log nice-to-have ideas in `STATUS.md` instead of drifting.
9. **Daily commit streak:** Every day (Dec 25–29 IST), ship at least one meaningful commit and push to the **public GitHub repo**.
10. **Workspace path pitfall:** The local directory path ends with a **trailing space**: `/Users/rituraj/Downloads/sarvam hackathon `. Always quote paths in shell commands and verify `pwd` so you never create a duplicate folder without the trailing space.

---

## 5. Security & Verification Standards

Modeled on the Strix AppSec / API Security workflows (`OWASP API Security Top 10:2023` & `OWASP Top 10:2025`):

- **Before Phase 4 finishes:** Maintain an accurate `openapi.yaml` covering every `/api/*` endpoint.
- **High-risk checks to enforce & verify:**
  - `API1` (BOLA/IDOR): Scope reads/writes to the active workspace/session token; prevent accessing another user's receipts or ledger IDs.
  - `API3` (Property-level authz): Explicit Zod allow-lists on `POST`/`PATCH` payloads; no mass assignment, no secret fields leaked in responses.
  - `API4` (Unrestricted resource consumption): Body/file size limits, audio duration limits, per-IP sliding-window rate limits, server timeouts.
  - `API5` (Function-level authz): Lock any admin/reset/seed routes out of production or gate behind a server secret.
  - `API8` (Security misconfiguration): Security headers in `next.config.*`, strict MIME sniffing check on uploads, no permissive CORS on mutating routes.
- **Optional Strix Scan (Phase 4):** If `strix` CLI is installed and authorized against local/staging, run:
  ```bash
  strix -n -t ./openapi.yaml -t http://localhost:3000 --max-budget 20 \
    --instruction "Focus: API1/BOLA, API3 mass assignment & over-exposure, API4 credit-burn/rate limits, API8 upload & header hardening. Do not flood external Sarvam APIs."
  ```
  Always state honestly what was **not** tested (e.g., if `strix` wasn't installed, if no staging auth exists, or if a scan truncated).
- **Required verification before claiming a task is done:**
  ```bash
  npm run lint && npx tsc --noEmit && npm run build
  ```
  Plus any API/unit test script added for the active phase. Never claim done from stale output or self-review alone.

---

## 6. Agent Handoff Protocol (Run Before Ending ANY Session)

Every agent must complete these steps before finishing:

1. **Verify:** Run the relevant lint/typecheck/build/smoke commands and confirm exact pass/fail output.
2. **Update `STATUS.md`:**
   - Move `Current Phase` / `Active Next Action` to the exact next unchecked task.
   - Check off completed Sarvam product / leaderboard / phase items.
   - Log any approximate Indus credit usage or API rough edges/bugs in the **Product Feedback Scratchpad** (feeds the +10 pt Tally form on Day 3).
   - Append a dated row to the **Session Handoff Log** (`Timestamp | Agent | What Changed | Verification Run | Next Step`).
3. **Git checkpoint:** If inside the initialized repo, stage scoped files cleanly and commit with a clear message (e.g., `phase-1: wire saaras voice logging route`). Do **not** force-push or commit `.env*`.
4. **Report plainly:** Tell the user what passed, what remains, any leaderboard action they must manually submit (update form, social post, Tally feedback), and any unverified claims or blockers.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
