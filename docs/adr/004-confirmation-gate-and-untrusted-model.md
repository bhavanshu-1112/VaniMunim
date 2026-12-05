# ADR-004: Confirmation Gate & Untrusted Model Boundaries

**Date:** 2026-12-05
**Status:** Accepted

## Context

Voice-driven LLM agents are vulnerable to speech misrecognition, noisy transcripts, hallucinations, and prompt-injection attacks (both spoken and stored inside customer/item names or notes). A kirana merchant's ledger and stock must never be mutated based solely on an unverified model tool call.

## Decision

1. **Model as Untrusted Client**:
   - Every tool argument from Gemini Live is validated with strict `zod` schemas.
   - `merchantId`, `userId`, `role`, and `sessionId` are always derived from the authenticated server session; model-supplied identifiers for tenant/actor are never trusted.
   - Hard numeric caps (`maxLinesPerProposal`, `maxQtyMilliPerLine`, `maxTotalPaise`) are enforced server-side.
2. **Server-Authoritative Confirmation Gate**:
   - All writes go through a proposal phase (`DRAFT` -> read-back delivered -> `AWAITING_CONFIRMATION`).
   - `confirm_proposal` succeeds ONLY when:
     a) the proposal exists for the active `sessionId` & `merchantId` in `AWAITING_CONFIRMATION`,
     b) the server has recorded `readbackDeliveredAt`, AND
     c) either a final user transcript segment arrived strictly _after_ `readbackDeliveredAt` whose intent classifies as `AFFIRMATIVE`, OR the user pressed the authenticated `tapConfirm` UI fallback after `readbackDeliveredAt`.
   - Otherwise the server rejects with `CONFIRMATION_NOT_VERIFIED`.
3. **Owner Approval Isolation**:
   - No `approve_proposal` tool is exposed to the model.
   - Only an authenticated `owner` user calling the HTTP approval endpoint can approve or reject `AWAITING_APPROVAL` workflows.
4. **Prompt Injection Defense**:
   - DB-sourced strings returned in tool payloads are tagged as untrusted data (`untrustedDbData: true`) and never interpolated as instructions.

## Consequences

- Even if the model hallucinates or is tricked into calling `confirm_proposal` prematurely, the server refuses to commit without verified post-readback user consent.
- Even if a shopkeeper or spoken injection attempts owner approval, RBAC and tool allowlisting prevent privilege escalation.
