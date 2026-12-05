# VaniMunim — Hackathon Submission Overview

**Track / Theme**: Theme 2 — Voice-Driven Agentic Workflow Automation (Build with Google Gemini)

## 1. Target User & Setting

- **Primary User**: Indian _kirana_ storekeeper or counter helper working during peak rush hours with noisy background chatter, hands busy weighing/packing groceries, and a shared counter phone or tablet.
- **Secondary User**: Shop owner operating from a second device/tab to review policy exceptions (such as over-credit-limit _udhaar_ requests) in real time.

## 2. Operational Friction

During rush hours, _udhaar_ (credit sales), cash recoveries, and stock adjustments are either scribbled into paper _bahi-khata_ notebooks or skipped entirely because typing into English-first POS/accounting apps is too slow and error-prone. Delayed or missing entries create unrecovered credit leakage, stock-outs on fast-moving staples, and customer balance disputes.

## 3. Why Voice

Voice removes the manual typing bottleneck without requiring English literacy: merchants naturally speak code-switched Hinglish, Hindi, Tanglish, Tamil, or English while keeping their eyes and hands on customers and inventory. Equally important, VaniMunim is **voice-first, never voice-only** — keyboard text fallback and one-tap controls ensure full WCAG 2.2 AA accessibility and noisy-counter reliability.

## 4. Action Execution Path

1. **Audio / Text Capture**: `AudioWorklet` streams 16 kHz mono PCM frames over an authenticated WebSocket (`ws` one-time ticket + Origin check).
2. **Gemini Live Understanding & Tool Calls**: Server-held Gemini Live adapter (`@google/genai@3.7.0`, Vertex AI `us-central1` default + API-key fallback) handles bilingual turn-taking, barge-in interruptions, and function calls.
3. **Server Validation & Policy Engine**: Untrusted model arguments are strictly `zod`-validated; `merchantId` and role are bound server-side; fuzzy `pg_trgm` matching resolves vernacular customer/item aliases; business rules check stock, duplicate windows, and credit limits (`money.ts` uses integer _paise_, never floats).
4. **Spoken Read-Back & Confirmation Gate**: `propose_*` creates a `DRAFT` -> `AWAITING_CONFIRMATION` workflow and speaks back items, total, and post-sale balance. Commits require `readback_delivered_at` plus post-readback affirmative transcript proof or tap confirmation (`CONFIRMATION_NOT_VERIFIED` otherwise).
5. **Human-in-the-Loop Escalation**: Over-limit transactions escalate to `AWAITING_APPROVAL`; only an authenticated `owner` can approve/reject from **Approvals**, which notifies the counter voice session immediately.
6. **Atomic Postgres Commit & Audit Visibility**: `SELECT ... FOR UPDATE` row locks update customer balance & stock alongside append-only `ledger_entries` and `stock_movements` rows plus full step-by-step `workflow_steps` telemetry.

## 5. Commercial Viability (Unit Economics & ROI)

Detailed unit economics are generated deterministically by `scripts/roi-model.ts` into [`docs/ROI.md`](./ROI.md):

- **Small Kirana (40 tx/day, 1,040 tx/mo)**: Cost ₹223/mo ($0.0025/tx incl. amortized Cloud Run/Cloud SQL), saves 9.0 hrs/mo, captures ₹3,600/mo benefit -> **16.1x gross ROI** (₹3,377 net/mo).
- **Busy Kirana (120 tx/day, 3,120 tx/mo)**: Cost ₹411/mo ($0.0015/tx), saves 27.7 hrs/mo, captures ₹15,500/mo benefit -> **37.7x gross ROI** (₹15,089 net/mo).
- **Wholesale Counter (300 tx/day, 7,800 tx/mo)**: Cost ₹887/mo ($0.0013/tx), saves 82.3 hrs/mo, captures ₹47,000/mo benefit -> **53.0x gross ROI** (₹46,113 net/mo).
