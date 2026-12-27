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

export function buildCoachPrompt(request: AiCoachRequest): string {
  const { game, move, analyzed, question } = request;
  const bestLine = analyzed.bestLineSan.join(' ');
  const refLine = analyzed.coach.refutationLineSan?.join(' ');
  const motifLines = (analyzed.coach.motifs ?? [])
    .slice(0, 5)
    .map((m) => `- [${m.source.toUpperCase()}] ${m.kind}: ${m.summary}`);

  return [
    `You are a concise, encouraging chess coach reviewing a game. Ground every claim strictly in the verified facts below.`,
    `Players: ${game.white.name} (${game.white.rating ?? '?'}) vs ${game.black.name} (${game.black.rating ?? '?'}).`,
    `Move ${move.moveNumber}${move.color === 'white' ? '.' : '...'} ${move.san} (${analyzed.classification.toUpperCase()}${analyzed.isDubiousBook ? ', DUBIOUS BOOK LINE' : ''}).`,
    `Eval before: ${formatScore(analyzed.evalBefore)}, after: ${formatScore(analyzed.evalAfter)}.`,
    analyzed.coach.clockNote ? `Clock context: ${analyzed.coach.clockNote}` : '',
    refLine ? `Opponent refutation line after ${move.san}: ${refLine}` : '',
    analyzed.bestMoveSan ? `Engine best move: ${analyzed.bestMoveSan}. Best line: ${bestLine}` : '',
    motifLines.length > 0 ? `Verified tactical/positional motifs:\n${motifLines.join('\n')}` : '',
    `FEN before: ${move.fenBefore}`,
    `FEN after: ${move.fenAfter}`,
    `Rules: Do NOT invent moves, pieces, squares, or threats not supported by the FENs, PV lines, or verified motifs.`,
    `Explain in 2-3 clear sentences why ${move.san} earned "${analyzed.classification}" and what idea the player should notice.`,
    question ? `Player follow-up question: ${question}` : '',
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

/**
 * Client-side BYOK (Bring Your Own Key) AI Coach adapter.
 * Calls the user's chosen LLM endpoint directly from the browser — zero backend cost.
 */
export function createByokCoachProvider(config: ByokConfig): AiCoachProvider {
  return {
    id: `byok-${config.provider}`,
    label: config.provider === 'gemini' ? 'Gemini (BYOK)' : 'OpenAI-Compatible (BYOK)',
    async explain(request: AiCoachRequest): Promise<string> {
      const key = config.apiKey.trim();
      if (!key) {
        throw new Error('Add an API key in Coach Settings to use optional AI explanations.');
      }
      const prompt = buildCoachPrompt(request);

      if (config.provider === 'gemini') {
        const model = config.model || 'gemini-2.0-flash';
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
        });
        if (!res.ok) {
          throw new Error(`Gemini request failed (${res.status}). Check your API key and model.`);
        }
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || 'No explanation returned.';
      }

      const url = config.endpointUrl || 'https://api.openai.com/v1/chat/completions';
      const model = config.model || 'gpt-4o-mini';
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.4,
          max_tokens: 220,
        }),
      });
      if (!res.ok) {
        throw new Error(`AI Coach request failed (${res.status}). Check your API key and endpoint.`);
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return data.choices?.[0]?.message?.content?.trim() || 'No explanation returned.';
    },
  };
}
