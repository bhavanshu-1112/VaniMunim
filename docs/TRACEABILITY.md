# VaniMunim Requirements Traceability Matrix

Maps Hackathon requirements, Demo Criteria (**D1–D5**), and User Scenarios (**S1–S15**) directly to source files and automated tests.

## Hackathon Capabilities & Demo Criteria (D1–D5)

| Capability / Demo Criterion                                           | Implementation Paths                                                                                                                                                                        | Automated Verification                                                                                           |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **D1**: Live voice turn-taking & mid-sentence interruption/correction | `apps/server/src/infrastructure/live/{geminiLiveAdapter,scriptedAdapter}.ts`, `apps/server/src/application/{activeVoiceSession,revisionHandlers}.ts`, `apps/web/src/audio/audioEngine.ts`   | `liveSession.int.test.ts` (S2), `scripts/perf.ts`                                                                |
| **D2**: Code-switched Hinglish/Tanglish + noise resilience            | `apps/server/src/agent/systemInstruction.ts`, `apps/server/src/domain/{alias,affirmative}.ts`, `apps/web/src/components/CounterView.tsx`                                                    | `alias.unit.test.ts`, `affirmative.unit.test.ts`, `liveSession.int.test.ts` (S3), `fixtures/audio/manifest.json` |
| **D3**: Multi-step real backend workflow (Postgres)                   | `db/migrations/001_init.sql`, `apps/server/src/infrastructure/db/repositories/{transactionRepo,stockTxRepo}.ts`, `apps/server/src/application/{proposalHandlers,commitHandlers}.ts`         | `persistence.int.test.ts`, `scenarios.int.test.ts` (S10)                                                         |
| **D4**: Exception handling & Human-in-the-Loop approval               | `apps/server/src/domain/businessRules.ts`, `apps/server/src/application/approvalHandlers.ts`, `apps/web/src/components/ApprovalsView.tsx`                                                   | `businessRules.unit.test.ts`, `scenarios.int.test.ts` (S4–S8), `tests/e2e/approvals.spec.ts`                     |
| **D5**: Visible response latency & action audit timeline              | `apps/server/src/application/activeVoiceSession.ts`, `apps/server/src/interface/routes.ts` (`/api/workflows`, `/api/dashboard`), `apps/web/src/components/{TimelineView,DashboardView}.tsx` | `tests/e2e/smoke.spec.ts`, `tests/e2e/approvals.spec.ts`, `tests/e2e/dashboard.spec.ts`, `docs/PERF_REPORT.md`   |
| **Transaction Safety**: Spoken read-back gate & undo                  | `apps/server/src/application/confirmationGate.ts`, `apps/server/src/infrastructure/db/repositories/reversalRepo.ts`                                                                         | `confirmationGate.unit.test.ts` (100% branch), `tools.security.test.ts`, `liveSession.int.test.ts` (S15)         |
| **P2 Bonus**: EOD summary & per-customer localized statements         | `apps/server/src/application/statementsService.ts`, `apps/web/src/components/StatementsView.tsx`                                                                                            | `tests/e2e/statements.spec.ts`                                                                                   |

## Scenario Verification Matrix (S1–S15)

| Scenario                                | Handler / Guard                                                  | Automated Test Reference                                       |
| --------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------- |
| **S1** Credit sale                      | `proposalHandlers.ts`, `commitHandlers.ts`, `transactionRepo.ts` | `liveSession.int.test.ts`, `tests/e2e/smoke.spec.ts`           |
| **S2** Barge-in & revise quantity       | `revisionHandlers.ts`, `activeVoiceSession.ts`                   | `liveSession.int.test.ts`                                      |
| **S3** Tamil/Tanglish stock check       | `queryHandlers.ts`, `catalogRepo.ts` (`pg_trgm`)                 | `liveSession.int.test.ts`                                      |
| **S4** Insufficient stock rejection     | `businessRules.ts`, `proposalHandlers.ts`                        | `scenarios.int.test.ts`                                        |
| **S5** Ambiguous customer match         | `proposalResolver.ts`                                            | `scenarios.int.test.ts`                                        |
| **S6** Item/customer not found          | `proposalResolver.ts`                                            | `scenarios.int.test.ts`                                        |
| **S7** Over-credit-limit owner approval | `approvalHandlers.ts`, `approvalRepo.ts`                         | `scenarios.int.test.ts`, `tests/e2e/approvals.spec.ts`         |
| **S8** Duplicate transaction guard      | `businessRules.ts`                                               | `scenarios.int.test.ts`                                        |
| **S9** Payment received                 | `proposalHandlers.ts`, `transactionRepo.ts`                      | `scenarios.int.test.ts`                                        |
| **S10** Multi-action combo write        | `stockTxRepo.ts` (`commitMultiAction`)                           | `scenarios.int.test.ts`                                        |
| **S11** Unknown / out-of-scope query    | `scriptedScenarios.ts`, `systemInstruction.ts`                   | `scenarios.int.test.ts`                                        |
| **S12** Unconfirmed auto-commit blocked | `confirmationGate.ts`                                            | `tools.security.test.ts`, `scenarios.int.test.ts`              |
| **S13** Prompt injection defense        | `sessionContext.ts`, `rbac.ts`, `systemInstruction.ts`           | `hardening.security.test.ts`, `systemInstruction.unit.test.ts` |
| **S14** WS reconnect mid-workflow       | `sessionManager.ts`, `workflowRepo.ts`                           | `hardening.security.test.ts`                                   |
| **S15** Undo last transaction           | `reversalRepo.ts`, `commitHandlers.ts`                           | `persistence.int.test.ts`, `liveSession.int.test.ts`           |
