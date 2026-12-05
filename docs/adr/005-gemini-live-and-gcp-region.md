# ADR-005: Gemini Live API Integration, Audio Formats, and GCP Region

**Date:** 2026-12-05
**Status:** Accepted

## Context

VaniMunim requires bidirectional real-time audio streaming with automatic voice activity detection (VAD), barge-in interruption, input/output transcriptions, synchronous function calling, context compression, and session resumption across network drops.

## Decision

1. **SDK & Exact Version**: Pin `@google/genai@3.7.0`.
2. **Backend Selection (`GEMINI_BACKEND`)**:
   - `vertex` (default): initializes `new GoogleGenAI({ vertexai: true, project, location })` using Application Default Credentials (ADC). No service-account key files are stored in the repository or container images.
   - `api_key` (fallback): initializes `new GoogleGenAI({ apiKey })` when `GEMINI_BACKEND=api_key`.
   - `scripted`: uses `ScriptedLiveAdapter` for deterministic CI, unit/E2E testing, and offline demo fallback.
3. **Model ID**: Configured via `GEMINI_LIVE_MODEL` (default `gemini-live-2.5-flash-native-audio` for Vertex AI; overridden via env if using `gemini-3.1-flash-live-preview`). Never hardcoded inside business logic.
4. **Audio Formats (verified from `@google/genai@3.7.0` docs & types)**:
   - Input: Raw 16-bit PCM, little-endian, mono, 16 kHz (`audio/pcm;rate=16000`) via `session.sendRealtimeInput({ audio: { data, mimeType } })`.
   - Output: Raw 16-bit PCM, little-endian, mono, 24 kHz from `serverContent.modelTurn.parts[].inlineData.data`.
5. **Live Session Features**:
   - `inputAudioTranscription: {}` and `outputAudioTranscription: {}` enabled for live accessible captions and server-side confirmation-gate transcript verification.
   - `realtimeInputConfig`: automatic activity detection enabled, `activityHandling: ActivityHandling.START_OF_ACTIVITY_INTERRUPTS` for natural barge-in (`serverContent.interrupted`).
   - `sessionResumption: { transparent: true, handle? }` and `contextWindowCompression: { slidingWindow: {} }` for long counter shifts and network reconnects.
6. **Region**: Default `GOOGLE_CLOUD_LOCATION=us-central1` (co-locating Cloud Run and Vertex AI Live endpoint in the same region to minimize server-to-Gemini RTT; if Mumbai `asia-south1` supports the Live model in the target project, `GOOGLE_CLOUD_LOCATION` can be switched via env without code changes).

## Consequences

- Browser never connects directly to Gemini or sees credentials; all audio and tool calls pass through our server WebSocket gateway.
- Switching between `scripted`, `vertex`, and `api_key` requires zero changes to domain, application, or frontend code.
