# agent.md — Quick Entry Point for AI Agents

> **Canonical specification:** Always read [AGENTS.md](AGENTS.md) as the single source of truth. Do not duplicate or diverge rules here.

## What We Are Building
**HisaabGuard** — a solo entry for the **Sarvam AI Year-End Hackathon** (**Track 03: Save More Money**, **Dec 25–30, 2026**).
An evidence-backed, vernacular Indian UPI, receipt, and impulse-spend guardian combining **5 Sarvam AI products**:
- **Saaras (`saaras:v4`)** — Hinglish/Indic voice expense logging
- **Sarvam 105B (`sarvam-105b`)** — Transaction parsing, leak detection & weekly savings plans
- **Document AI (`sarvam-vision`)** — Printed/handwritten bill & UPI PDF extraction
- **Sarvam Prism (`sarvam-prism`)** — ~44 ms calibrated probability impulse-spend guardian
- **Bulbul (`bulbul:v4-flash`)** — Spoken vernacular weekly briefing (*Calm Coach* / *Strict Dad*)

## Session Startup Checklist
1. Read [AGENTS.md](AGENTS.md) (rules, verified point system, security & handoff protocol).
2. Read [STATUS.md](STATUS.md) (exact current phase, leaderboard score, links, blockers).
3. Open the active daily plan in [phases/README.md](phases/README.md).
4. Reference [docs/RESEARCH_AND_ARCHITECTURE.md](docs/RESEARCH_AND_ARCHITECTURE.md) for data citations, API contracts, and DB schema, and [docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md) for step-by-step technical flows, verified Sarvam endpoints, and edge-case mitigations.

## 5-Day Phase Map
| Phase | Date (IST) | Focus | Cumulative Target Score |
|---|---|---|---|
| 1 | Dec 25 | Repo, scaffold, DB, `Saaras` + `Sarvam 105B` voice-to-ledger, first deploy | 28 / 100 |
| 2 | Dec 26 | `Document AI` bill scan, `Sarvam Prism` impulse guardian, Social Post #1 | 61 / 100 |
| 3 | Dec 27 | `Bulbul` audio briefings, leak detector, Tally feedback (+10 pts) | 74 / 100 |
| 4 | Dec 28 | Security hardening (Strix + OWASP), tests, visual QA, Social Post #2 | 87 / 100 |
| 5 | Dec 29 | 90s demo video, judge README, incognito check, final submission (<5 PM) | **100 / 100** |

## Before You Stop
Run `AGENTS.md` §6 (**Agent Handoff Protocol**): verify with real commands, update [STATUS.md](STATUS.md), note Sarvam API bugs for the feedback form, and leave a clear next step.
