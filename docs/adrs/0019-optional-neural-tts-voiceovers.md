# ADR 0019: Optional Local Neural TTS Voiceovers

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Users want natural, non-robotic voiceovers for Virtual Coach explanations in Game Review, Interactive Lesson narration, optional Bot banter, and optional spoken move announcements. Paid server-side TTS violates the $0/mo free-tier baseline ([ADR 0001](0001-open-source-free-tier-architecture.md)), while forcing every visitor to download an ~80 MB voice model on first load would degrade initial startup and mobile data usage.

## Decision

Implement voiceovers behind a unified **`TtsAdapter`** interface with strictly **opt-in local neural downloads**:

1. **Zero-Download Instant Default:** Use browser Web Speech API (`speechSynthesis`) on web and native OS TTS (`@capacitor-community/text-to-speech`) on mobile—automatically selecting the best available natural OS voice—so voiceovers work immediately with `0 MB` extra download.
2. **Optional Opt-In Local Neural TTS:** Let users explicitly choose whether to download and cache high-quality neural voices locally in `IndexedDB`, with clear download size indicators and delete/manage storage controls:
   - **Kokoro-82M** (quantized ONNX, ~80 MB, Apache-2.0) as the natural, human-sounding primary local voice, using WebGPU acceleration when available and WASM fallback with background pre-fetching of the next Game Review / Lesson line.
   - **Piper ONNX** (~20 MB) as a lighter, faster CPU neural option suited for lower-powered phones.
3. **Optional BYOK Cloud TTS:** Allow users who supply their own API key (e.g., Gemini, OpenAI, or ElevenLabs) to plug into the same `TtsAdapter` interface.
4. **Playback UX:** Place a speaker button on every Virtual Coach card and Lesson step, plus an **Auto-Read toggle** (off by default on first visit so audio never surprises users in public), voice selector, and playback speed control.

## Consequences

- **Positive:** Zero forced initial download, $0 server TTS costs, natural human-sounding narration for users who opt in, offline playback once cached, and transparent storage management.
- **Negative:** Requires managing ONNX model download progress, cancellation, `IndexedDB` caching, and background pre-generation cleanly.
