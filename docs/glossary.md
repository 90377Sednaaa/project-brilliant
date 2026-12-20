# Project Brilliant — Domain Glossary

Core terms established during the design interview (`/grill-with-docs`).

- **Project Brilliant**: The open-source web and mobile chess platform inspired by Chess.com's layout and features, branded with the Brilliant (`!!`) symbol, built to offer Game Review, Bots, Puzzles, Lessons, and Play for free.
- **Game Review**: Automated post-game analysis evaluating every ply to compute per-player Accuracy %, classify moves (`Brilliant`, `Great`, `Best`, `Excellent`, `Good`, `Book`, `Inaccuracy`, `Mistake`, `Miss`, `Blunder`), graph evaluation swings, highlight key moments, provide coaching explanations, and allow retrying mistakes.
- **TCN (Two-Character Notation)**: Chess.com's proprietary 2-characters-per-ply coordinate move encoding returned by internal callback endpoints (`/callback/live/game/{id}` and `/callback/daily/game/{id}`). Must be decoded into standard moves (SAN/PGN) for display and engine evaluation.
- **Chess.com PubAPI**: Chess.com's official documented, read-only public API (`api.chess.com/pub/...`) used to fetch completed player monthly game archives and PGNs by username.
- **PGN & FEN**:
  - **PGN (Portable Game Notation)**: Plain-text format storing a complete game's move transcript and metadata headers (players, ratings, date, time control, opening/ECO, result).
  - **FEN (Forsyth-Edwards Notation)**: Single-line snapshot representing an exact board position, side to move, castling rights, en passant target, and move clocks.
- **EngineAdapter**: Abstraction layer (`AnalysisEngine` / `EngineAdapter`) isolating chess engine execution (client-side Stockfish WASM, mobile native Stockfish, or an optional future remote engine worker) from Game Review and Bot logic.
- **GameSession**: Transport-agnostic gameplay state machine managing the board position, move history, clocks, and game-over conditions consistently across modes.
- **GameTransport**: Abstraction layer separating `GameSession` from opponent communication so Local pass-and-play, Bot matches, and Phase 3 WebSocket multiplayer share the same UI and core rules flow.
- **Ply**: A single half-move (one turn taken by either White or Black).
- **Evaluation Bar**: Vertical white-and-black gauge alongside the board visually representing which side is ahead in centipawns (e.g., `+1.4`, `-3.2`) or forced mate (`M3`, `-M2`), scaled non-linearly and oriented with the board.
- **Move Classification**: Per-ply quality label (`Brilliant !!`, `Great !`, `Best`, `Excellent`, `Good`, `Book`, `Inaccuracy`, `Mistake`, `Miss`, `Blunder`) computed from win-probability loss and tactical heuristics.
- **Virtual Coach**: Deterministic rule-based tactical and strategic explainer (with an optional BYOK AI hook) that describes *why* a move was strong or flawed in plain language.
- **BYOK (Bring Your Own Key)**: Optional user-supplied AI provider key enabling deeper conversational coaching without incurring server hosting costs.
- **Maia Chess ONNX**: Open-source neural network models trained on real human games across Elo bands (1100–1900) runnable client-side via ONNX Runtime Web for human-like bot play.
- **BotEngine**: Interface abstracting bot move generation across Stockfish humanized profiles, opening books, and optional Maia ONNX models.
- **Lesson Pack**: Open JSON/PGN curriculum file defining interactive board walkthrough steps, visual annotations, interactive move challenges, and optional video references.
- **chessops**: Open-source TypeScript library from Lichess providing chess rules, PGN/FEN/SAN/UCI utilities, and Chess960/variant support.
- **chessground**: Open-source TypeScript chessboard UI engine from Lichess providing 60fps drag-and-drop, mobile touch controls, premoves, and board arrows/highlights.
- **ECO (Encyclopaedia of Chess Openings)**: Standardized alphanumeric classification codes (`A00`–`E99`) mapping opening move sequences to named chess openings (e.g., `B10` Caro-Kann Defense).
- **MultiPV**: Chess engine mode returning the top *N* principal variations (best lines) simultaneously, used to distinguish unique winning moves (`Great !`) and sacrifices (`Brilliant !!`).
- **SharedArrayBuffer / COOP-COEP**: Browser cross-origin isolation mechanism required for multi-threaded WASM workers; bypassed cleanly by defaulting to single-threaded Stockfish NNUE Lite WASM.
- **TtsAdapter**: Interface abstracting voiceover playback across instant OS/Web Speech TTS, opt-in local neural models (Kokoro-82M / Piper ONNX), and optional BYOK cloud TTS.
- **Kokoro-82M**: Open-weight (Apache-2.0) neural TTS model runnable client-side via ONNX Runtime Web / WebGPU for natural, non-robotic voiceovers at $0 server cost.
- **Piper ONNX**: Lightweight open-source neural TTS model (~20 MB) suited for fast client-side CPU synthesis on lower-powered mobile devices.
