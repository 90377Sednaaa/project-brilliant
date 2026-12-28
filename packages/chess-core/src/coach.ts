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

export type ByokThinkingLevel = 'default' | 'off' | 'minimal' | 'low' | 'medium' | 'high';

export type ByokProviderPresetId =
  | 'gemini'
  | 'openrouter'
  | 'groq'
  | 'cerebras'
  | 'openai'
  | 'deepseek'
  | 'mistral'
  | 'ollama'
  | 'custom';

export interface ByokModelOption {
  id: string;
  label: string;
  free?: boolean;
  reasoning?: boolean;
}

export interface ByokProviderPreset {
  id: ByokProviderPresetId;
  name: string;
  provider: 'gemini' | 'openai-compatible';
  /** Default chat completions URL (OpenAI-compatible) or base API URL (Gemini). */
  endpointUrl: string;
  /** Optional endpoint used to fetch live model IDs from the provider. */
  modelsUrl?: string;
  /** Short badge/hint shown on preset cards. */
  badge?: string;
  hasFreeTier: boolean;
  keyUrl?: string;
  keyHint?: string;
  apiKeyOptional?: boolean;
  supportsThinking: boolean;
  defaultModel: string;
  models: readonly ByokModelOption[];
}

export const BYOK_THINKING_LEVELS: readonly {
  id: ByokThinkingLevel;
  label: string;
  hint: string;
}[] = [
  { id: 'default', label: 'Default', hint: 'Provider default (works on every model).' },
  { id: 'off', label: 'Off', hint: 'Fastest replies; disables extra reasoning where supported.' },
  { id: 'minimal', label: 'Minimal', hint: 'Light reasoning with very low latency.' },
  { id: 'low', label: 'Low', hint: 'Quick reasoning for everyday move notes.' },
  { id: 'medium', label: 'Medium', hint: 'Balanced reasoning depth and speed.' },
  { id: 'high', label: 'High', hint: 'Deepest reasoning; slower and uses more tokens.' },
] as const;

export const BYOK_PROVIDER_PRESETS: readonly ByokProviderPreset[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    provider: 'gemini',
    endpointUrl: 'https://generativelanguage.googleapis.com/v1beta',
    modelsUrl: 'https://generativelanguage.googleapis.com/v1beta/models',
    badge: 'Free tier',
    hasFreeTier: true,
    keyUrl: 'https://aistudio.google.com/apikey',
    keyHint: 'Free API key from Google AI Studio (no card required).',
    supportsThinking: true,
    defaultModel: 'gemini-2.5-flash',
    models: [
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Default · Fast)', free: true, reasoning: true },
      { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (Fastest)', free: true, reasoning: true },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Strongest)', reasoning: true },
      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Free tier)', free: true, reasoning: true },
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Free tier)', free: true, reasoning: true },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    provider: 'openai-compatible',
    endpointUrl: 'https://openrouter.ai/api/v1/chat/completions',
    modelsUrl: 'https://openrouter.ai/api/v1/models',
    badge: 'Free models',
    hasFreeTier: true,
    keyUrl: 'https://openrouter.ai/keys',
    keyHint: 'Access many free & paid models with one key.',
    supportsThinking: true,
    defaultModel: 'openrouter/free',
    models: [
      { id: 'openrouter/free', label: 'OpenRouter Free Router (Auto)', free: true },
      { id: 'google/gemma-3-27b-it:free', label: 'Gemma 3 27B IT', free: true },
      { id: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Llama 3.3 70B Instruct', free: true },
      { id: 'nvidia/nemotron-nano-9b-v2:free', label: 'Nemotron Nano 9B v2', free: true, reasoning: true },
      { id: 'qwen/qwen3-coder:free', label: 'Qwen3 Coder', free: true, reasoning: true },
      { id: 'openai/gpt-4o-mini', label: 'GPT-4o mini (Low cost)' },
      { id: 'anthropic/claude-sonnet-4', label: 'Claude Sonnet 4' },
    ],
  },
  {
    id: 'groq',
    name: 'Groq',
    provider: 'openai-compatible',
    endpointUrl: 'https://api.groq.com/openai/v1/chat/completions',
    modelsUrl: 'https://api.groq.com/openai/v1/models',
    badge: 'Free · Ultra fast',
    hasFreeTier: true,
    keyUrl: 'https://console.groq.com/keys',
    keyHint: 'Generous free tier with ultra-low latency.',
    supportsThinking: true,
    defaultModel: 'llama-3.3-70b-versatile',
    models: [
      { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile', free: true },
      { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant (Fastest)', free: true },
      { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B (Reasoning)', free: true, reasoning: true },
      { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B (Fast reasoning)', free: true, reasoning: true },
      { id: 'qwen/qwen3-32b', label: 'Qwen3 32B', free: true, reasoning: true },
    ],
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    provider: 'openai-compatible',
    endpointUrl: 'https://api.cerebras.ai/v1/chat/completions',
    modelsUrl: 'https://api.cerebras.ai/v1/models',
    badge: 'Free tier',
    hasFreeTier: true,
    keyUrl: 'https://cloud.cerebras.ai/',
    keyHint: 'Very fast free-tier inference.',
    supportsThinking: true,
    defaultModel: 'llama-3.3-70b',
    models: [
      { id: 'llama-3.3-70b', label: 'Llama 3.3 70B', free: true },
      { id: 'llama3.1-8b', label: 'Llama 3.1 8B (Fastest)', free: true },
      { id: 'gpt-oss-120b', label: 'GPT-OSS 120B (Reasoning)', free: true, reasoning: true },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    provider: 'openai-compatible',
    endpointUrl: 'https://api.openai.com/v1/chat/completions',
    modelsUrl: 'https://api.openai.com/v1/models',
    hasFreeTier: false,
    keyUrl: 'https://platform.openai.com/api-keys',
    keyHint: 'Requires OpenAI API billing credits.',
    supportsThinking: true,
    defaultModel: 'gpt-4o-mini',
    models: [
      { id: 'gpt-4o-mini', label: 'GPT-4o mini (Default · Low cost)' },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini (Balanced)' },
      { id: 'gpt-5-mini', label: 'GPT-5 mini (Reasoning)', reasoning: true },
      { id: 'gpt-5', label: 'GPT-5 (Strongest)', reasoning: true },
      { id: 'o4-mini', label: 'o4-mini (Reasoning)', reasoning: true },
    ],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    provider: 'openai-compatible',
    endpointUrl: 'https://api.deepseek.com/v1/chat/completions',
    modelsUrl: 'https://api.deepseek.com/v1/models',
    hasFreeTier: false,
    keyUrl: 'https://platform.deepseek.com/api_keys',
    keyHint: 'Low-cost API key from DeepSeek Platform.',
    supportsThinking: true,
    defaultModel: 'deepseek-chat',
    models: [
      { id: 'deepseek-chat', label: 'DeepSeek Chat (Fast)' },
      { id: 'deepseek-reasoner', label: 'DeepSeek Reasoner (Thinking)', reasoning: true },
    ],
  },
  {
    id: 'mistral',
    name: 'Mistral',
    provider: 'openai-compatible',
    endpointUrl: 'https://api.mistral.ai/v1/chat/completions',
    modelsUrl: 'https://api.mistral.ai/v1/models',
    badge: 'Free tier',
    hasFreeTier: true,
    keyUrl: 'https://console.mistral.ai/api-keys/',
    keyHint: 'Free Experiment plan available in La Plateforme.',
    supportsThinking: true,
    defaultModel: 'mistral-small-latest',
    models: [
      { id: 'mistral-small-latest', label: 'Mistral Small (Fast)', free: true },
      { id: 'mistral-medium-latest', label: 'Mistral Medium (Balanced)', free: true },
      { id: 'magistral-small-latest', label: 'Magistral Small (Reasoning)', free: true, reasoning: true },
    ],
  },
  {
    id: 'ollama',
    name: 'Ollama (Local)',
    provider: 'openai-compatible',
    endpointUrl: 'http://localhost:11434/v1/chat/completions',
    modelsUrl: 'http://localhost:11434/v1/models',
    badge: 'Free · Local',
    hasFreeTier: true,
    keyHint: 'Runs locally on your PC — no real key needed (use "ollama").',
    apiKeyOptional: true,
    supportsThinking: true,
    defaultModel: 'llama3.2',
    models: [
      { id: 'llama3.2', label: 'Llama 3.2 (Local · Fast)', free: true },
      { id: 'qwen3:8b', label: 'Qwen3 8B (Local · Reasoning)', free: true, reasoning: true },
      { id: 'gemma3:4b', label: 'Gemma 3 4B (Local · Light)', free: true },
    ],
  },
  {
    id: 'custom',
    name: 'Custom Endpoint',
    provider: 'openai-compatible',
    endpointUrl: 'https://api.openai.com/v1/chat/completions',
    hasFreeTier: false,
    keyHint: 'Any OpenAI-compatible /v1/chat/completions endpoint (https:// or localhost).',
    supportsThinking: true,
    defaultModel: 'gpt-4o-mini',
    models: [],
  },
] as const;

export function getByokProviderPreset(id?: ByokProviderPresetId | string): ByokProviderPreset {
  return BYOK_PROVIDER_PRESETS.find((p) => p.id === id) ?? BYOK_PROVIDER_PRESETS[0]!;
}

/** Infers the matching preset ID from saved provider + endpoint URL (for upgrading older configs). */
export function inferByokProviderPreset(config?: {
  presetId?: ByokProviderPresetId;
  provider?: 'openai-compatible' | 'gemini';
  endpointUrl?: string;
}): ByokProviderPresetId {
  if (config?.presetId && BYOK_PROVIDER_PRESETS.some((p) => p.id === config.presetId)) {
    return config.presetId;
  }
  if (!config || config.provider === 'gemini') return 'gemini';
  const raw = (config.endpointUrl ?? '').trim().toLowerCase();
  if (!raw) return 'openai';
  if (raw.includes('openrouter.ai')) return 'openrouter';
  if (raw.includes('api.groq.com')) return 'groq';
  if (raw.includes('api.cerebras.ai')) return 'cerebras';
  if (raw.includes('api.openai.com')) return 'openai';
  if (raw.includes('api.deepseek.com')) return 'deepseek';
  if (raw.includes('api.mistral.ai')) return 'mistral';
  if (raw.includes('localhost:11434') || raw.includes('127.0.0.1:11434')) return 'ollama';
  return 'custom';
}

export interface ByokConfig {
  provider: 'openai-compatible' | 'gemini';
  apiKey: string;
  model?: string;
  endpointUrl?: string;
  presetId?: ByokProviderPresetId;
  thinkingLevel?: ByokThinkingLevel;
}

export const BYOK_COACH_DEFAULT_MODELS = {
  gemini: 'gemini-2.5-flash',
  'openai-compatible': 'gpt-4o-mini',
} as const;

export function resolveByokCoachModel(
  provider: ByokConfig['provider'],
  model?: string,
  endpointUrl?: string,
  presetId?: ByokProviderPresetId
): string {
  const trimmed = model?.trim();
  if (trimmed) return trimmed;
  if (presetId || endpointUrl) {
    const inferred = inferByokProviderPreset({ presetId, provider, endpointUrl });
    if (inferred !== 'custom') {
      return getByokProviderPreset(inferred).defaultModel;
    }
  }
  return BYOK_COACH_DEFAULT_MODELS[provider];
}

const THINKING_BUDGET_BY_LEVEL: Record<Exclude<ByokThinkingLevel, 'default'>, number> = {
  off: 0,
  minimal: 256,
  low: 1024,
  medium: 4096,
  high: 8192,
};

const THINKING_MAX_OUTPUT_TOKENS: Record<Exclude<ByokThinkingLevel, 'default' | 'off'>, number> = {
  minimal: 512,
  low: 1024,
  medium: 2048,
  high: 4096,
};

const GEMINI_LEVEL_MAP: Record<Exclude<ByokThinkingLevel, 'default'>, 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH'> = {
  off: 'MINIMAL',
  minimal: 'MINIMAL',
  low: 'LOW',
  medium: 'MEDIUM',
  high: 'HIGH',
};

const OPENAI_EFFORT_MAP: Record<Exclude<ByokThinkingLevel, 'default'>, 'none' | 'minimal' | 'low' | 'medium' | 'high'> = {
  off: 'none',
  minimal: 'minimal',
  low: 'low',
  medium: 'medium',
  high: 'high',
};

/** Detects models/routers that commonly spend hidden reasoning tokens even on default settings. */
export function isLikelyReasoningModel(model: string, endpointUrl?: string): boolean {
  const m = model.trim().toLowerCase();
  const ep = (endpointUrl ?? '').trim().toLowerCase();
  if (m === 'openrouter/free' || m.endsWith(':free')) return true;
  if (ep.includes('openrouter.ai') && !/^openai\/gpt-4o-mini$/.test(m)) return true;
  return /(?:^|\/|-)(?:o1|o3|o4|gpt-5|gpt-oss|qwen3|nemotron|deepseek-r1|deepseek-reasoner|magistral|thinking|reasoner)(?:$|\/|-|:)/i.test(m);
}

/** Returns Gemini `thinkingConfig` + token budget tailored to the target model generation. */
export function buildGeminiThinkingParams(
  model: string,
  level?: ByokThinkingLevel
): { thinkingConfig?: Record<string, unknown>; maxOutputTokens: number } {
  if (!level || level === 'default') return { maxOutputTokens: 220 };
  const isGemini25 = /^gemini-2\.5/i.test(model.trim());
  const maxOutputTokens = level === 'off' ? 220 : THINKING_MAX_OUTPUT_TOKENS[level];
  if (isGemini25) {
    return {
      thinkingConfig: { thinkingBudget: THINKING_BUDGET_BY_LEVEL[level] },
      maxOutputTokens,
    };
  }
  return {
    thinkingConfig: { thinkingLevel: GEMINI_LEVEL_MAP[level] },
    maxOutputTokens,
  };
}

/** Returns OpenAI-compatible `reasoning_effort`, token cap, and whether to omit `temperature`. */
export function buildOpenAiThinkingParams(
  model: string,
  level?: ByokThinkingLevel,
  endpointUrl?: string
): {
  reasoningEffort?: string;
  openRouterReasoning?: Record<string, unknown>;
  maxTokens: number;
  omitTemperature: boolean;
} {
  const isOpenRouter = (endpointUrl ?? '').trim().toLowerCase().includes('openrouter.ai');
  const reasoningModel = isLikelyReasoningModel(model, endpointUrl);
  if (!level || level === 'default') {
    return { maxTokens: reasoningModel ? 1200 : 220, omitTemperature: false };
  }
  const normalized = model.trim().toLowerCase();
  const omitTemperature =
    /(?:^|\/)(?:o1|o3|o4|gpt-5|deepseek-reasoner)/i.test(normalized) && level !== 'off';
  const maxTokens = level === 'off' ? 220 : THINKING_MAX_OUTPUT_TOKENS[level];
  if (isOpenRouter) {
    return {
      openRouterReasoning:
        level === 'off' ? { enabled: false } : { effort: OPENAI_EFFORT_MAP[level] },
      maxTokens,
      omitTemperature,
    };
  }
  return {
    reasoningEffort: OPENAI_EFFORT_MAP[level],
    maxTokens,
    omitTemperature,
  };
}

const BYOK_COACH_TIMEOUT_MS = 30_000;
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
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    finishReason?: string;
  }>;
}

interface OpenAiResponse {
  choices?: Array<{
    text?: string;
    message?: {
      content?: string | Array<{ type?: string; text?: string }> | null;
      reasoning?: string | null;
      reasoning_content?: string | null;
    };
    finish_reason?: string | null;
  }>;
}

function stripThinkBlocks(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

function extractGeminiText(data: GeminiResponse): { text: string; finishReason?: string } {
  const candidate = data.candidates?.[0];
  const parts = candidate?.content?.parts;
  const text = Array.isArray(parts)
    ? parts
        .filter((p) => !p?.thought)
        .map((p) => (typeof p?.text === 'string' ? p.text : ''))
        .join('')
        .trim()
    : '';
  return { text: stripThinkBlocks(text), finishReason: candidate?.finishReason };
}

function extractOpenAiContent(data: OpenAiResponse): string {
  const choice = data.choices?.[0];
  const content = choice?.message?.content;
  if (typeof content === 'string') return stripThinkBlocks(content);
  if (Array.isArray(content)) {
    const joined = content
      .filter((part) => part?.type !== 'thinking' && part?.type !== 'reasoning')
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('');
    return stripThinkBlocks(joined);
  }
  if (typeof choice?.text === 'string') return stripThinkBlocks(choice.text);
  return '';
}

function hasOpenAiReasoning(data: OpenAiResponse): boolean {
  const msg = data.choices?.[0]?.message;
  return Boolean(
    (typeof msg?.reasoning === 'string' && msg.reasoning.trim()) ||
      (typeof msg?.reasoning_content === 'string' && msg.reasoning_content.trim())
  );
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
        const model = resolveByokCoachModel('gemini', config.model, undefined, config.presetId);
        const thinking = buildGeminiThinkingParams(model, config.thinkingLevel);
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;

        const sendGemini = async (maxOutputTokens: number): Promise<GeminiResponse> => {
          const generationConfig: Record<string, unknown> = {
            temperature: 0.4,
            maxOutputTokens,
          };
          if (thinking.thinkingConfig) {
            generationConfig.thinkingConfig = thinking.thinkingConfig;
          }
          return (await postJsonWithRetry({
            url,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: COACH_SYSTEM_PROMPT }] },
              contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
              generationConfig,
            }),
            signal,
            timeoutMs: BYOK_COACH_TIMEOUT_MS,
            label,
            apiKey: key,
          })) as GeminiResponse;
        };

        let data = await sendGemini(thinking.maxOutputTokens);
        if (data.promptFeedback?.blockReason) {
          throw new Error(`Gemini blocked the prompt (${data.promptFeedback.blockReason}). Try rephrasing the question.`);
        }
        let extracted = extractGeminiText(data);
        if (!extracted.text && extracted.finishReason === 'MAX_TOKENS' && thinking.maxOutputTokens < 2048) {
          data = await sendGemini(2048);
          extracted = extractGeminiText(data);
        }
        if (!extracted.text) {
          if (extracted.finishReason === 'MAX_TOKENS') {
            throw new Error('Gemini ran out of tokens while thinking. Set Thinking level to Off or pick a faster model.');
          }
          throw new Error('Gemini returned an empty explanation. Try again.');
        }
        return extracted.text;
      }

      const rawEndpoint = config.endpointUrl?.trim();
      const url = rawEndpoint ? validateByokEndpointUrl(rawEndpoint) : 'https://api.openai.com/v1/chat/completions';
      const model = resolveByokCoachModel('openai-compatible', config.model, rawEndpoint, config.presetId);
      const thinking = buildOpenAiThinkingParams(model, config.thinkingLevel, url);

      const sendOpenAi = async (maxTokens: number): Promise<OpenAiResponse> => {
        const payload: Record<string, unknown> = {
          model,
          messages: [
            { role: 'system', content: COACH_SYSTEM_PROMPT },
            { role: 'user', content: userPrompt },
          ],
          max_tokens: maxTokens,
        };
        if (!thinking.omitTemperature) {
          payload.temperature = 0.4;
        }
        if (thinking.openRouterReasoning) {
          payload.reasoning = thinking.openRouterReasoning;
        } else if (thinking.reasoningEffort) {
          payload.reasoning_effort = thinking.reasoningEffort;
        }
        return (await postJsonWithRetry({
          url,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${key}`,
          },
          body: JSON.stringify(payload),
          signal,
          timeoutMs: BYOK_COACH_TIMEOUT_MS,
          label,
          apiKey: key,
        })) as OpenAiResponse;
      };

      let data = await sendOpenAi(thinking.maxTokens);
      let text = extractOpenAiContent(data);
      const finishReason = data.choices?.[0]?.finish_reason;
      // Free/reasoning models (e.g. OpenRouter routers, Qwen3, Nemotron, GPT-OSS) often burn a small
      // token cap inside hidden reasoning tokens and return empty content with finish_reason="length".
      if (!text && (finishReason === 'length' || hasOpenAiReasoning(data)) && thinking.maxTokens < 2048) {
        data = await sendOpenAi(2048);
        text = extractOpenAiContent(data);
      }
      if (!text) {
        const finalReason = data.choices?.[0]?.finish_reason;
        if (finalReason === 'length' || hasOpenAiReasoning(data)) {
          throw new Error(
            'The model spent its token limit thinking before writing an answer. Try setting Thinking level to Off or pick a non-reasoning model.'
          );
        }
        if (finalReason === 'content_filter') {
          throw new Error('The AI provider filtered this response. Try another model.');
        }
        throw new Error('The AI provider returned an empty explanation. Try again or pick another model.');
      }
      return text;
    },
  };
}
