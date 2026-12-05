# Manual Live Gemini Smoke Test

This document records the manual smoke test procedure for the real Gemini Live API (`GeminiLiveAdapter`) on Google Cloud Vertex AI (default) or Gemini Developer API key fallback.

## Prerequisites

1. Either:
   - **Vertex AI (recommended, uses GCP credits):**
     - `gcloud auth application-default login`
     - Set `GEMINI_BACKEND=vertex`, `GOOGLE_CLOUD_PROJECT=<your-project>`, `GOOGLE_CLOUD_LOCATION=us-central1`, `LIVE_ADAPTER=gemini`, `GEMINI_LIVE_MODEL=gemini-live-2.5-flash-native-audio`
   - **API Key fallback:**
     - Set `GEMINI_BACKEND=api_key`, `GEMINI_API_KEY=<key>`, `LIVE_ADAPTER=gemini`, `GEMINI_LIVE_MODEL=gemini-3.1-flash-live-preview`

## Smoke Steps

1. Start server & web client (`npm run dev`).
2. Log in with shopkeeper PIN (`1234`) -> open Counter screen -> start mic.
3. Speak S1 in Hinglish: _"Sharma ji ko do kilo chawal aur ek litre tel udhaar likh do."_
4. Verify live user & agent captions appear, agent reads back items & total (`₹325`), and proposal card enters `AWAITING_CONFIRMATION`.
5. Speak _"Haan, likh do"_ -> verify `COMMITTED` confirmation, updated balance & stock in Postgres, and spoken confirmation audio.
6. Test S3 barge-in: speak _"Ruko"_ mid-read-back -> verify agent audio stops immediately.

## Status in Current Workspace

- **Automated Scripted Verification:** `PASS` (`liveSession.int.test.ts` verified S1, S2, S3, S15 end-to-end over WebSocket + `ToolExecutor` + PGlite).
- **Live Vertex AI / API Key Execution:** `NOT RUN YET` (no `GEMINI_API_KEY` or `GOOGLE_APPLICATION_CREDENTIALS` configured in local environment).
