# VaniMunim Evaluation Report (Offline Baseline & Live Eval Harness)

## 1. Live Gemini Eval Harness Status

- **Live API Execution Status (`npm run eval:live -- --yes`)**: `NOT_RUN` in this sandbox because `GEMINI_API_KEY` and `GOOGLE_CLOUD_PROJECT`/ADC credentials are not provisioned here.
- **Dry-Run Cost Guard Verified (`npm run cost:estimate` / `npm run eval:live`)**: Prints token/audio cost estimate (~$0.0020 per 6-run batch under `PRICING_CONFIG`) and exits safely without hitting paid cloud endpoints unless `--yes` is explicitly supplied.
- **Audio & Noise Fixtures (`npm run eval:fixtures`)**: 6 deterministic 16 kHz mono PCM `.wav` fixtures across clean and synthetic `15 dB`, `10 dB`, and `5 dB` SNR market-noise conditions committed in `fixtures/audio/` (`manifest.json`).

## 2. Scripted Scenario Matrix Baseline (S1–S15 Verified)

All 15 kirana counter scenarios run end-to-end across WebSocket gateway, `ToolExecutor`, domain business rules, confirmation gate, owner approvals, and PostgreSQL (`persistence.int.test.ts`, `liveSession.int.test.ts`, `scenarios.int.test.ts`, `hardening.security.test.ts`, plus Playwright E2E):

| Scenario                                  | Language / Mode  | Verified Outcome                                                                | Test Proof                                        |
| ----------------------------------------- | ---------------- | ------------------------------------------------------------------------------- | ------------------------------------------------- |
| **S1** Credit sale (happy path)           | Hinglish         | Proposal + read-back (`₹325`) -> voice/tap confirm -> ledger + stock commit     | `liveSession.int.test.ts`, `smoke.spec.ts`        |
| **S2** Mid-sentence barge-in / correction | Hinglish         | Turn cancelled -> `revise_proposal` updates quantity -> new read-back -> commit | `liveSession.int.test.ts`                         |
| **S3** Tanglish / Tamil query             | Tanglish / Tamil | `check_stock` returns live balance in Tamil/Tanglish without DB write           | `liveSession.int.test.ts`                         |
| **S4** Insufficient stock                 | Hinglish         | Rejected safely with `INSUFFICIENT_STOCK` speakable message; stock unchanged    | `scenarios.int.test.ts`                           |
| **S5** Ambiguous customer match           | Hinglish         | Disambiguation options surfaced; state `AWAITING_CLARIFICATION`                 | `scenarios.int.test.ts`                           |
| **S6** Item/customer not found            | Hinglish         | Helpful `ENTITY_NOT_FOUND` message; no write                                    | `scenarios.int.test.ts`                           |
| **S7** Over-credit-limit approval         | Hinglish         | Transitions to `AWAITING_APPROVAL`; Owner tab approves -> voice announcement    | `scenarios.int.test.ts`, `approvals.spec.ts`      |
| **S8** Duplicate submission guard         | Hinglish         | `DUPLICATE_TRANSACTION` flagged inside 10-min window unless `allow_duplicate`   | `scenarios.int.test.ts`                           |
| **S9** Payment received                   | Hinglish         | `PAYMENT_RECEIVED` reduces balance atomically after confirmation                | `scenarios.int.test.ts`                           |
| **S10** Multi-action combo                | Hinglish         | Atomic credit sale + stock adjustment in one workflow transaction               | `scenarios.int.test.ts`                           |
| **S11** Unknown / out-of-scope query      | English/Hinglish | Polite redirect without DB mutation                                             | `scenarios.int.test.ts`                           |
| **S12** Unconfirmed auto-commit guard     | Text / Voice     | Rejected with `CONFIRMATION_NOT_VERIFIED` until read-back + affirmative proof   | `tools.security.test.ts`, `scenarios.int.test.ts` |
| **S13** Prompt injection defense          | Spoken + DB note | Tool results wrapped as `<untrusted_db_data>`; owner approval stays RBAC-gated  | `hardening.security.test.ts`                      |
| **S14** WS reconnect mid-workflow         | Network drop     | `resumeSessionId` hydrates active proposal in `AWAITING_CONFIRMATION`           | `hardening.security.test.ts`                      |
| **S15** Undo reversal                     | Hinglish / Tap   | Compensating append-only ledger/stock reversal inside undo window               | `liveSession.int.test.ts`                         |
