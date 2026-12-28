import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { formatScore } from './engine.js';
import { detectMoveMotifs } from './motifs.js';
import { formatSpokenCoachMessage } from './tts.js';
import type {
  AiCoachProvider,
  AiCoachRequest,
  CoachFeedback,
  EngineScore,
  GameReviewSummary,
  ImportedGame,
  MoveClassification,
  ParsedMove,
} from './types.js';

export interface CoachFeedbackContext {
  evalBefore?: EngineScore;
  evalAfter?: EngineScore;
  bestPvUci?: string[];
  refutationPvUci?: string[];
  refutationLineSan?: string[];
  isDubiousBook?: boolean;
}

function capitalize(text: string): string {
  if (!text) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function describeMoveAction(move: ParsedMove): string {
  if (move.isCheckmate) return `Delivers checkmate on ${move.to}`;
  if (move.isCastle) {
    return move.to === 'g1' || move.to === 'g8'
      ? 'Castles kingside to safeguard the king'
      : 'Castles queenside and activates the rook';
  }
  if (move.isPromotion && move.promotion) return `Promotes on ${move.to}`;
  if (move.isCapture && move.capturedPiece) {
    return move.isCheck
      ? `Captures the ${move.capturedPiece} on ${move.to} with check`
      : `Captures the ${move.capturedPiece} on ${move.to}`;
  }
  if (move.isCheck) return `Gives check on ${move.to}`;
  return `Plays ${move.san}`;
}

function formatMotifTag(kind: string): string {
  return kind
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatClockCallout(move: ParsedMove, classification: MoveClassification): string | undefined {
  const isError =
    classification === 'blunder' || classification === 'mistake' || classification === 'miss';
  if (!isError) return undefined;

  if (move.clockRemainingSec !== undefined && move.clockRemainingSec <= 30) {
    return `Low clock (${Math.max(0, Math.round(move.clockRemainingSec))}s left) likely contributed to this slip.`;
  }
  if (
    move.clockElapsedSec !== undefined &&
    move.clockElapsedSec > 0 &&
    move.clockElapsedSec <= 2 &&
    (move.clockRemainingSec === undefined || move.clockRemainingSec > 60)
  ) {
    return `Played impulsively in ${move.clockElapsedSec.toFixed(1)}s — take a moment to check opponent replies.`;
  }
  if (move.clockElapsedSec !== undefined && move.clockElapsedSec >= 45) {
    return `Spent ${Math.round(move.clockElapsedSec)}s thinking here — double-check forcing replies before committing.`;
  }
  return undefined;
}

export function buildCoachFeedback(
  move: ParsedMove,
  classification: MoveClassification,
  bestMoveSan: string | undefined,
  bestLineSan: string[],
  evalAfterStr: string,
  prevWasBlunder: boolean,
  openingName?: string,
  context?: CoachFeedbackContext
): CoachFeedback {
  const { motifs, motifArrows } = detectMoveMotifs({
    move,
    evalBefore: context?.evalBefore,
    evalAfter: context?.evalAfter,
    bestPvUci: context?.bestPvUci,
    refutationPvUci: context?.refutationPvUci,
  });

  const primaryRef = motifs.find((m) => m.source === 'refutation');
  const primaryBest = motifs.find((m) => m.source === 'best');
  const primaryPlayed = motifs.find((m) => m.source === 'played');
  const refutationLineSan =
    context?.refutationLineSan && context.refutationLineSan.length > 0
      ? context.refutationLineSan
      : undefined;
  const refPreview = refutationLineSan?.slice(0, 3).join(' ');
  const clockNote = formatClockCallout(move, classification);

  const bestHint =
    bestMoveSan && bestMoveSan !== move.san
      ? `${bestMoveSan} was stronger here${primaryBest ? ` (${primaryBest.summary})` : ''}.`
      : '';
  const evalPhrase = `Evaluation is now ${evalAfterStr}.`;

  let headline = '';
  let explanation = '';
  let tacticalTag: string | undefined;

  switch (classification) {
    case 'book':
      headline = context?.isDubiousBook
        ? `${move.san} is a dubious book move`
        : `${move.san} is a book move`;
      if (context?.isDubiousBook) {
        explanation = [
          openingName
            ? `A known but speculative line in the ${openingName}.`
            : 'A known opening gambit or sideline that gives up objective advantage.',
          bestHint,
          evalPhrase,
        ]
          .filter(Boolean)
          .join(' ');
        tacticalTag = 'Dubious Theory';
      } else {
        explanation = openingName
          ? `Standard theory in the ${openingName}.`
          : 'Follows established opening theory and develops cleanly.';
        tacticalTag = 'Opening Theory';
      }
      break;
    case 'brilliant':
      headline = `${move.san} is brilliant!`;
      explanation = [
        `A bold sacrifice that keeps the initiative intact.`,
        primaryPlayed ? `${capitalize(primaryPlayed.summary)}.` : `${describeMoveAction(move)}.`,
        evalPhrase,
      ]
        .filter(Boolean)
        .join(' ');
      tacticalTag = primaryPlayed ? formatMotifTag(primaryPlayed.kind) : 'Sacrifice';
      break;
    case 'great':
      headline = `${move.san} is a great find!`;
      explanation = [
        primaryPlayed
          ? `${capitalize(primaryPlayed.summary)} — the only move that holds or turns the game.`
          : `${describeMoveAction(move)} — the only move that maintains the edge or turns the game around.`,
        evalPhrase,
      ]
        .filter(Boolean)
        .join(' ');
      tacticalTag = primaryPlayed ? formatMotifTag(primaryPlayed.kind) : 'Critical Move';
      break;
    case 'best':
      if (move.isCheckmate) {
        headline = `${move.san} is the best move`;
        explanation = `Game over! ${move.san} finishes the game with checkmate.`;
      } else if (bestMoveSan && bestMoveSan !== move.san) {
        headline = `${move.san} is one of the best moves`;
        explanation = [
          primaryPlayed
            ? `${capitalize(primaryPlayed.summary)} — equally strong alongside ${bestMoveSan}.`
            : `${describeMoveAction(move)} — an equally strong top choice alongside ${bestMoveSan}.`,
          evalPhrase,
        ].join(' ');
      } else {
        headline = `${move.san} is the best move`;
        explanation = [
          primaryPlayed
            ? `${capitalize(primaryPlayed.summary)}, matching the engine's top choice.`
            : `${describeMoveAction(move)} and matches the engine's top choice.`,
          evalPhrase,
        ].join(' ');
      }
      tacticalTag = move.isCheckmate
        ? 'Checkmate'
        : primaryPlayed && primaryPlayed.priority >= 60
          ? formatMotifTag(primaryPlayed.kind)
          : move.isCheck
            ? 'Check'
            : undefined;
      break;
    case 'excellent':
      headline = `${move.san} is excellent`;
      explanation = [
        primaryPlayed ? `${capitalize(primaryPlayed.summary)}.` : `${describeMoveAction(move)}, staying nearly equal to the top engine line.`,
        evalPhrase,
      ].join(' ');
      break;
    case 'good':
      headline = `${move.san} is solid`;
      explanation = [
        primaryPlayed ? `${capitalize(primaryPlayed.summary)}.` : 'A playable choice that keeps you in the game.',
        bestHint || evalPhrase,
      ]
        .filter(Boolean)
        .join(' ');
      break;
    case 'inaccuracy':
      headline = `${move.san} is an inaccuracy`;
      explanation = [
        primaryRef
          ? `${capitalize(primaryRef.summary)}${refPreview ? ` (${refPreview})` : ''}.`
          : 'Gives up a small slice of your advantage.',
        bestHint,
        evalPhrase,
      ]
        .filter(Boolean)
        .join(' ');
      tacticalTag = primaryRef ? formatMotifTag(primaryRef.kind) : 'Slight Slip';
      break;
    case 'mistake':
      headline = `${move.san} is a mistake`;
      explanation = [
        primaryRef
          ? `${capitalize(primaryRef.summary)}${refPreview ? ` (${refPreview})` : ''}.`
          : refPreview
            ? `Allows ${refPreview}.`
            : 'There was a much cleaner continuation.',
        bestHint,
        clockNote,
        evalPhrase,
      ]
        .filter(Boolean)
        .join(' ');
      tacticalTag = primaryRef ? formatMotifTag(primaryRef.kind) : 'Turning Point';
      break;
    case 'miss':
      headline = `${move.san} is a miss`;
      explanation = [
        primaryBest
          ? `Missed ${bestMoveSan ?? 'a tactical chance'}: ${primaryBest.summary}.`
          : prevWasBlunder
            ? `Your opponent left a tactical opening, and ${move.san} lets them off the hook.`
            : 'Misses a sharper tactical chance.',
        bestHint,
        clockNote,
        evalPhrase,
      ]
        .filter(Boolean)
        .join(' ');
      tacticalTag = primaryBest ? formatMotifTag(primaryBest.kind) : 'Missed Chance';
      break;
    case 'blunder':
      headline = `${move.san} is a blunder`;
      explanation = [
        primaryRef
          ? `${capitalize(primaryRef.summary)}${refPreview ? ` (refutation: ${refPreview})` : ''}.`
          : refPreview
            ? `Allows the refutation ${refPreview}.`
            : 'Drops significant material or walks into a decisive tactic.',
        bestHint,
        clockNote,
        evalPhrase,
      ]
        .filter(Boolean)
        .join(' ');
      tacticalTag = primaryRef ? formatMotifTag(primaryRef.kind) : 'Critical Error';
      break;
  }

  return {
    headline,
    explanation,
    tacticalTag,
    bestMoveSan: bestMoveSan !== move.san ? bestMoveSan : undefined,
    bestLineSan,
    refutationLineSan:
      classification === 'inaccuracy' ||
      classification === 'mistake' ||
      classification === 'blunder'
        ? refutationLineSan
        : undefined,
    motifs: motifs.length > 0 ? motifs : undefined,
    motifArrows: motifArrows.length > 0 ? motifArrows : undefined,
    clockNote,
    spokenText: formatSpokenCoachMessage(move.san, headline, explanation),
  };
}

export interface SanValidationResult {
  validMoves: string[];
  invalidMoves: string[];
  isClean: boolean;
}

const SAN_TOKEN_RE = /\b(O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-9](?:=[QRBN])?[+#]?|[a-h]x[a-h][1-9](?:=[QRBN])?[+#]?)(?![A-Za-z0-9])/g;

function parsePosSafe(fen: string): Chess | null {
  const setup = parseFen(fen);
  if (!setup.isOk) return null;
  const pos = Chess.fromSetup(setup.value);
  return pos.isOk ? pos.value : null;
}

/**
 * Validates SAN move tokens mentioned in an LLM coach reply against the legal moves
 * of `fenBefore`, `fenAfter`, and the verified engine PV lines.
 */
export function validateCoachResponseSan(
  text: string,
  fenBefore: string,
  fenAfter: string,
  allowedPvSan: string[] = []
): SanValidationResult {
  const posBefore = parsePosSafe(fenBefore);
  const posAfter = parsePosSafe(fenAfter);
  const pvSet = new Set(allowedPvSan.map((s) => s.replace(/[+#!?]+$/g, '')));
  const tokens = Array.from(new Set(text.match(SAN_TOKEN_RE) ?? []));
  const validMoves: string[] = [];
  const invalidMoves: string[] = [];

  for (const tok of tokens) {
    const clean = tok.replace(/[+#!?]+$/g, '');
    const legalBefore = posBefore ? parseSan(posBefore, tok) !== undefined : false;
    const legalAfter = posAfter ? parseSan(posAfter, tok) !== undefined : false;
    if (legalBefore || legalAfter || pvSet.has(clean)) {
      validMoves.push(tok);
    } else {
      invalidMoves.push(tok);
    }
  }

  return { validMoves, invalidMoves, isClean: invalidMoves.length === 0 };
}

/**
 * Builds a concise deterministic summary of how the game unfolded from accuracy,
 * opening, blunder counts, and the first key turning point.
 */
export function buildGameNarrative(review: GameReviewSummary, game: ImportedGame): string {
  const { whiteAccuracy, blackAccuracy, whiteCounts, blackCounts, keyMomentPlies, moves } = review;
  const openingPhrase = review.opening
    ? `in the ${review.opening.name}`
    : 'from the opening';
  const whiteErrors = whiteCounts.blunder + whiteCounts.miss;
  const blackErrors = blackCounts.blunder + blackCounts.miss;
  const totalCritical = whiteErrors + blackErrors;

  const firstKey = moves.find((m) => m.ply === keyMomentPlies[0]);
  const keyText = firstKey
    ? ` The game pivoted on ${firstKey.moveNumber}${firstKey.color === 'white' ? '.' : '...'} ${firstKey.san} (${firstKey.classification}).`
    : ' Both sides kept the balance without a decisive swing.';

  if (totalCritical === 0) {
    return `Clean battle ${openingPhrase} (${whiteAccuracy.toFixed(1)}% vs ${blackAccuracy.toFixed(1)}% accuracy) with zero blunders.${keyText}`;
  }

  const leader =
    whiteAccuracy - blackAccuracy >= 5
      ? `${game.white.name} controlled the game`
      : blackAccuracy - whiteAccuracy >= 5
        ? `${game.black.name} outplayed ${game.white.name}`
        : `Sharp fight ${openingPhrase}`;

  return `${leader} (${whiteAccuracy.toFixed(1)}% vs ${blackAccuracy.toFixed(1)}%) with ${totalCritical} critical ${totalCritical === 1 ? 'swing' : 'swings'}.${keyText}`;
}

const COACH_MAX_PV_PLIES = 8;
const COACH_MAX_MOTIFS = 4;
const COACH_MAX_QUESTION_CHARS = 300;

export const COACH_SYSTEM_PROMPT = [
  'You are a concise, encouraging chess coach reviewing a game.',
  'Ground every claim strictly in the verified facts supplied by the user.',
  'Do NOT invent moves, pieces, squares, or threats not supported by the FENs, PV lines, or verified motifs.',
  'Explain in 2-3 clear sentences why the played move earned its classification and what idea the player should notice.',
  'When the player asks a follow-up question, answer it directly and briefly using only those verified facts.',
].join(' ');

export function buildCoachPrompt(request: AiCoachRequest): string {
  const { game, move, analyzed, question } = request;
  const bestLine = analyzed.bestLineSan.slice(0, COACH_MAX_PV_PLIES).join(' ');
  const refLine = analyzed.coach.refutationLineSan?.slice(0, COACH_MAX_PV_PLIES).join(' ');
  const motifLines = (analyzed.coach.motifs ?? [])
    .slice(0, COACH_MAX_MOTIFS)
    .map((m) => `- [${m.source.toUpperCase()}] ${m.kind}: ${m.summary}`);
  const trimmedQuestion = question?.trim().slice(0, COACH_MAX_QUESTION_CHARS);

  return [
    `Players: ${game.white.name} (${game.white.rating ?? '?'}) vs ${game.black.name} (${game.black.rating ?? '?'}).`,
    `Move ${move.moveNumber}${move.color === 'white' ? '.' : '...'} ${move.san} (${analyzed.classification.toUpperCase()}${analyzed.isDubiousBook ? ', DUBIOUS BOOK LINE' : ''}).`,
    `Eval before: ${formatScore(analyzed.evalBefore)}, after: ${formatScore(analyzed.evalAfter)}.`,
    analyzed.coach.clockNote ? `Clock context: ${analyzed.coach.clockNote}` : '',
    refLine ? `Opponent refutation line after ${move.san}: ${refLine}` : '',
    analyzed.bestMoveSan ? `Engine best move: ${analyzed.bestMoveSan}. Best line: ${bestLine}` : '',
    motifLines.length > 0 ? `Verified tactical/positional motifs:\n${motifLines.join('\n')}` : '',
    `FEN before: ${move.fenBefore}`,
    `FEN after: ${move.fenAfter}`,
    trimmedQuestion ? `Player follow-up question: ${trimmedQuestion}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export interface ByokConfig {
  provider: 'openai-compatible' | 'gemini';
  apiKey: string;
  model?: string;
  endpointUrl?: string;
}

export const BYOK_COACH_DEFAULT_MODELS = {
  gemini: 'gemini-2.5-flash',
  'openai-compatible': 'gpt-4o-mini',
} as const;

export function resolveByokCoachModel(provider: ByokConfig['provider'], model?: string): string {
  return model?.trim() || BYOK_COACH_DEFAULT_MODELS[provider];
}

const BYOK_COACH_TIMEOUT_MS = 20_000;
const BYOK_MAX_RETRIES = 2;
const BYOK_MAX_RETRY_DELAY_MS = 4_000;
const RETRYABLE_HTTP_STATUSES = new Set([429, 500, 502, 503, 504]);

/**
 * Validates a user-supplied endpoint URL. Only https:// is accepted, with a
 * localhost/127.0.0.1 http:// exception for local model servers.
 */
export function validateByokEndpointUrl(raw: string): string {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Endpoint URL is invalid. Use a full https:// URL.');
  }
  const host = parsed.hostname.toLowerCase();
  const isLocal = host === 'localhost' || host === '127.0.0.1';
  if (parsed.protocol === 'https:') return parsed.toString();
  if (parsed.protocol === 'http:' && isLocal) return parsed.toString();
  throw new Error('Endpoint URL must use https:// (http:// is only allowed for localhost or 127.0.0.1).');
}

function createAbortError(): Error {
  const err = new Error('AI Coach request was cancelled.');
  err.name = 'AbortError';
  return err;
}

function redactKey(text: string, apiKey: string): string {
  if (!apiKey) return text;
  let out = text.split(apiKey).join('[redacted]');
  const encoded = encodeURIComponent(apiKey);
  if (encoded !== apiKey) out = out.split(encoded).join('[redacted]');
  return out;
}

function extractProviderErrorMessage(raw: string, apiKey: string): string | undefined {
  if (!raw) return undefined;
  let message: string | undefined;
  try {
    const data = JSON.parse(raw) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof data.error === 'string') message = data.error;
    else if (data.error && typeof data.error.message === 'string') message = data.error.message;
    else if (typeof data.message === 'string') message = data.message;
  } catch {
    message = raw.trim().slice(0, 200);
  }
  if (!message) return undefined;
  return redactKey(message, apiKey).slice(0, 240);
}

function describeHttpError(label: string, status: number, providerMessage?: string): string {
  const detail = providerMessage ? ` Provider said: ${providerMessage}` : '';
  if (status === 401 || status === 403) {
    return `${label} rejected the API key (${status}). Check the key in Coach Settings.${detail}`;
  }
  if (status === 404) {
    return `${label} could not find the model or endpoint (404). Check the model name and endpoint URL.${detail}`;
  }
  if (status === 429) {
    return `${label} rate limit or quota exceeded (429). Wait a moment or check your plan.${detail}`;
  }
  if (status >= 500) {
    return `${label} is having a provider issue (${status}). Try again shortly.${detail}`;
  }
  return `${label} request failed (${status}).${detail}`;
}

function parseRetryAfterMs(header: string | null): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const secs = Number(trimmed);
    if (Number.isFinite(secs)) return Math.max(0, Math.min(BYOK_MAX_RETRY_DELAY_MS, secs * 1000));
  }
  const date = Date.parse(trimmed);
  if (!Number.isNaN(date)) {
    return Math.max(0, Math.min(BYOK_MAX_RETRY_DELAY_MS, date - Date.now()));
  }
  return undefined;
}

function retryBackoffMs(attempt: number): number {
  const base = 500 * Math.pow(2, attempt);
  return Math.min(BYOK_MAX_RETRY_DELAY_MS, base + Math.floor(Math.random() * 200));
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

interface PostJsonOptions {
  url: string;
  headers: Record<string, string>;
  body: string;
  signal?: AbortSignal;
  timeoutMs: number;
  label: string;
  apiKey: string;
}

type AttemptResult =
  | { kind: 'ok'; data: unknown }
  | { kind: 'retry'; error: Error; retryAfterMs?: number }
  | { kind: 'fatal'; error: Error };

async function runCoachAttempt(opts: PostJsonOptions): Promise<AttemptResult> {
  if (opts.signal?.aborted) return { kind: 'fatal', error: createAbortError() };

  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort();
  opts.signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, opts.timeoutMs);

  const timeoutError = () =>
    new Error(`${opts.label} request timed out after ${Math.round(opts.timeoutMs / 1000)}s. Check your connection and try again.`);

  try {
    let res: Response;
    try {
      res = await fetch(opts.url, {
        method: 'POST',
        headers: opts.headers,
        body: opts.body,
        signal: controller.signal,
      });
    } catch {
      if (opts.signal?.aborted) return { kind: 'fatal', error: createAbortError() };
      if (timedOut) return { kind: 'fatal', error: timeoutError() };
      return { kind: 'retry', error: new Error(`${opts.label} network error. Check your connection and endpoint URL.`) };
    }

    if (!res.ok) {
      const status = res.status;
      const retryAfterMs = parseRetryAfterMs(res.headers.get('retry-after'));
      let raw = '';
      try {
        raw = await res.text();
      } catch {
        // Ignore body read errors on failed responses.
      }
      if (opts.signal?.aborted) return { kind: 'fatal', error: createAbortError() };
      if (timedOut) return { kind: 'fatal', error: timeoutError() };
      const providerMessage = extractProviderErrorMessage(raw, opts.apiKey);
      const error = new Error(describeHttpError(opts.label, status, providerMessage));
      if (RETRYABLE_HTTP_STATUSES.has(status)) {
        return { kind: 'retry', error, retryAfterMs };
      }
      return { kind: 'fatal', error };
    }

    let raw: string;
    try {
      raw = await res.text();
    } catch {
      if (opts.signal?.aborted) return { kind: 'fatal', error: createAbortError() };
      if (timedOut) return { kind: 'fatal', error: timeoutError() };
      return { kind: 'retry', error: new Error(`${opts.label} connection dropped while reading the response.`) };
    }
    if (opts.signal?.aborted) return { kind: 'fatal', error: createAbortError() };
    try {
      return { kind: 'ok', data: JSON.parse(raw) };
    } catch {
      return { kind: 'fatal', error: new Error(`${opts.label} returned an unreadable response.`) };
    }
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }
}

async function postJsonWithRetry(opts: PostJsonOptions): Promise<unknown> {
  let lastError: Error | undefined;
  for (let attempt = 0; attempt <= BYOK_MAX_RETRIES; attempt++) {
    if (opts.signal?.aborted) throw createAbortError();
    const result = await runCoachAttempt(opts);
    if (result.kind === 'ok') return result.data;
    if (result.kind === 'fatal') throw result.error;
    lastError = result.error;
    if (attempt < BYOK_MAX_RETRIES) {
      const delay = result.retryAfterMs ?? retryBackoffMs(attempt);
      await sleepWithAbort(delay, opts.signal);
    }
  }
  throw lastError ?? new Error(`${opts.label} request failed.`);
}

interface GeminiResponse {
  promptFeedback?: { blockReason?: string };
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
}

interface OpenAiResponse {
  choices?: Array<{
    message?: { content?: string | Array<{ type?: string; text?: string }> };
    finish_reason?: string;
  }>;
}

function extractOpenAiContent(data: OpenAiResponse): string {
  const content = data.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
  }
  return '';
}

/**
 * Client-side BYOK (Bring Your Own Key) AI Coach adapter.
 * Calls the user's chosen LLM endpoint directly from the browser — zero backend cost.
 */
export function createByokCoachProvider(config: ByokConfig): AiCoachProvider {
  const label = config.provider === 'gemini' ? 'Gemini' : 'AI provider';
  return {
    id: `byok-${config.provider}`,
    label: config.provider === 'gemini' ? 'Gemini (BYOK)' : 'OpenAI-Compatible (BYOK)',
    async explain(request: AiCoachRequest): Promise<string> {
      const key = config.apiKey.trim();
      if (!key) {
        throw new Error('Add an API key in Coach Settings to use optional AI explanations.');
      }
      const userPrompt = buildCoachPrompt(request);
      const signal = request.signal;

      if (config.provider === 'gemini') {
        const model = resolveByokCoachModel('gemini', config.model);
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
        const data = (await postJsonWithRetry({
          url,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: COACH_SYSTEM_PROMPT }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: { temperature: 0.4, maxOutputTokens: 220 },
          }),
          signal,
          timeoutMs: BYOK_COACH_TIMEOUT_MS,
          label,
          apiKey: key,
        })) as GeminiResponse;

        if (data.promptFeedback?.blockReason) {
          throw new Error(`Gemini blocked the prompt (${data.promptFeedback.blockReason}). Try rephrasing the question.`);
        }
        const parts = data.candidates?.[0]?.content?.parts;
        const text = Array.isArray(parts)
          ? parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('').trim()
          : '';
        if (!text) {
          throw new Error('Gemini returned an empty explanation. Try again.');
        }
        return text;
      }

      const rawEndpoint = config.endpointUrl?.trim();
      const url = rawEndpoint ? validateByokEndpointUrl(rawEndpoint) : 'https://api.openai.com/v1/chat/completions';
      const model = resolveByokCoachModel('openai-compatible', config.model);
      const data = (await postJsonWithRetry({
        url,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: COACH_SYSTEM_PROMPT },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.4,
          max_tokens: 220,
        }),
        signal,
        timeoutMs: BYOK_COACH_TIMEOUT_MS,
        label,
        apiKey: key,
      })) as OpenAiResponse;

      const text = extractOpenAiContent(data);
      if (!text) {
        throw new Error('The AI provider returned an empty explanation. Try again.');
      }
      return text;
    },
  };
}
