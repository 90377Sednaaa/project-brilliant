import { formatSpokenCoachMessage } from './tts.js';
import type {
  AiCoachProvider,
  AiCoachRequest,
  AnalyzedMove,
  CoachFeedback,
  ImportedGame,
  MoveClassification,
  ParsedMove,
} from './types.js';
import { formatScore } from './engine.js';

function describeMoveAction(move: ParsedMove): string {
  if (move.isCheckmate) return `Delivers checkmate on ${move.to}`;
  if (move.isCastle) return move.to === 'g1' || move.to === 'g8' ? 'Castles kingside to safeguard the king' : 'Castles queenside and activates the rook';
  if (move.isPromotion && move.promotion) return `Promotes on ${move.to}`;
  if (move.isCapture && move.capturedPiece) {
    return move.isCheck
      ? `Captures the ${move.capturedPiece} on ${move.to} with check`
      : `Captures the ${move.capturedPiece} on ${move.to}`;
  }
  if (move.isCheck) return `Gives check on ${move.to}`;
  return `Plays ${move.san}`;
}

export function buildCoachFeedback(
  move: ParsedMove,
  classification: MoveClassification,
  bestMoveSan: string | undefined,
  bestLineSan: string[],
  evalAfterStr: string,
  prevWasBlunder: boolean,
  openingName?: string
): CoachFeedback {
  const bestHint = bestMoveSan && bestMoveSan !== move.san ? `${bestMoveSan} was stronger here.` : '';
  const evalPhrase = `Evaluation is now ${evalAfterStr}.`;
  let headline = '';
  let explanation = '';
  let tacticalTag: string | undefined;

  switch (classification) {
    case 'book':
      headline = `${move.san} is a book move`;
      explanation = openingName
        ? `Standard theory in the ${openingName}.`
        : 'Follows established opening theory and develops cleanly.';
      tacticalTag = 'Opening Theory';
      break;
    case 'brilliant':
      headline = `${move.san} is brilliant!`;
      explanation = `A bold sacrifice that keeps the advantage intact. ${describeMoveAction(move)}. ${evalPhrase}`;
      tacticalTag = 'Sacrifice';
      break;
    case 'great':
      headline = `${move.san} is a great find!`;
      explanation = `${describeMoveAction(move)} — the only move that maintains the edge or turns the game around. ${evalPhrase}`;
      tacticalTag = 'Critical Move';
      break;
    case 'best':
      if (move.isCheckmate) {
        headline = `${move.san} is the best move`;
        explanation = `Game over! ${move.san} finishes the game with checkmate.`;
      } else if (bestMoveSan && bestMoveSan !== move.san) {
        headline = `${move.san} is one of the best moves`;
        explanation = `${describeMoveAction(move)} — an equally strong top choice alongside ${bestMoveSan}. ${evalPhrase}`;
      } else {
        headline = `${move.san} is the best move`;
        explanation = `${describeMoveAction(move)} and matches the engine's top choice. ${evalPhrase}`;
      }
      tacticalTag = move.isCheckmate ? 'Checkmate' : move.isCheck ? 'Check' : undefined;
      break;
    case 'excellent':
      headline = `${move.san} is excellent`;
      explanation = `${describeMoveAction(move)}, staying nearly equal to the top engine line. ${evalPhrase}`;
      break;
    case 'good':
      headline = `${move.san} is solid`;
      explanation = `A playable choice that keeps you in the game. ${bestHint || evalPhrase}`;
      break;
    case 'inaccuracy':
      headline = `${move.san} is an inaccuracy`;
      explanation = `Gives up a small slice of your advantage. ${bestHint} ${evalPhrase}`.trim();
      tacticalTag = 'Slight Slip';
      break;
    case 'mistake':
      headline = `${move.san} is a mistake`;
      explanation = `${bestHint || 'There was a much cleaner continuation.'} ${evalPhrase}`;
      tacticalTag = 'Turning Point';
      break;
    case 'miss':
      headline = `${move.san} is a miss`;
      explanation = prevWasBlunder
        ? `Your opponent left a tactical opening, and ${move.san} lets them off the hook. ${bestHint}`
        : `Misses a sharper tactical chance. ${bestHint} ${evalPhrase}`.trim();
      tacticalTag = 'Missed Chance';
      break;
    case 'blunder':
      headline = `${move.san} is a blunder`;
      explanation = `Drops significant material or walks into a decisive tactic. ${bestHint} ${evalPhrase}`.trim();
      tacticalTag = 'Critical Error';
      break;
  }

  return {
    headline,
    explanation,
    tacticalTag,
    bestMoveSan: bestMoveSan !== move.san ? bestMoveSan : undefined,
    bestLineSan,
    spokenText: formatSpokenCoachMessage(move.san, headline, explanation),
  };
}

export function buildCoachPrompt(request: AiCoachRequest): string {
  const { game, move, analyzed, question } = request;
  const line = analyzed.bestLineSan.join(' ');
  const userQ = question ? `\nPlayer follow-up question: ${question}` : '';
  return [
    `You are a concise, encouraging chess coach reviewing a game.`,
    `Players: ${game.white.name} (${game.white.rating ?? '?'}) vs ${game.black.name} (${game.black.rating ?? '?'}).`,
    `Move ${move.moveNumber}${move.color === 'white' ? '.' : '...'} ${move.san} (${analyzed.classification.toUpperCase()}).`,
    `Eval before: ${formatScore(analyzed.evalBefore)}, after: ${formatScore(analyzed.evalAfter)}.`,
    analyzed.bestMoveSan ? `Engine best move: ${analyzed.bestMoveSan}. Line: ${line}` : '',
    `FEN before: ${move.fenBefore}`,
    `Explain in 2-3 clear sentences why this move earned "${analyzed.classification}" and what idea the player should notice.${userQ}`,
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
