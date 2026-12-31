import type {
  Color,
  EngineLine,
  EngineScore,
  EngineWdl,
  ReviewDepthPreset,
  ReviewDepthPresetId,
} from './types.js';

export const REVIEW_DEPTH_PRESETS: Record<ReviewDepthPresetId, ReviewDepthPreset> = {
  fast: {
    id: 'fast',
    label: 'Fast',
    depth: 14,
    multiPv: 2,
    nodesCap: 1_500_000,
    approxTimeLabel: '~1 sec',
    ratingLabel: '3270 Rating',
    description: 'Quick pass ideal for phones and rapid review',
  },
  balanced: {
    id: 'balanced',
    label: 'Standard',
    depth: 18,
    multiPv: 2,
    nodesCap: 4_000_000,
    approxTimeLabel: '~5 sec',
    ratingLabel: '3430 Rating',
    description: 'Recommended accuracy and speed balance',
  },
  deep: {
    id: 'deep',
    label: 'Deep',
    depth: 22,
    multiPv: 3,
    nodesCap: 12_000_000,
    approxTimeLabel: '~20 sec',
    ratingLabel: '3500 Rating',
    description: 'Deeper tactical search for critical games',
  },
  maximum: {
    id: 'maximum',
    label: 'Maximum',
    depth: 26,
    multiPv: 3,
    nodesCap: 35_000_000,
    approxTimeLabel: '~1 min 30 sec',
    ratingLabel: '3560 Rating',
    description: 'Maximum strength search for decisive analysis',
  },
};

/**
 * Converts a Stockfish score (White's perspective) into White's expected win probability [0..100].
 * Uses the standard Lichess logistic scaling curve.
 */
export function evalToWinProbability(score: EngineScore): number {
  if (!Number.isFinite(score.value)) return 50;
  if (score.type === 'mate') {
    if (score.value > 0) return 100;
    if (score.value < 0) return 0;
    return 50;
  }
  const cp = Math.max(-2000, Math.min(2000, score.value));
  const prob = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
  return Math.max(0, Math.min(100, prob));
}

/**
 * Converts a White-perspective Stockfish WDL tuple (per-mille) into White's expected
 * score [0..100]: E = (W + 0.5 * D) / (W + D + L) * 100.
 * Falls back to `evalToWinProbability(fallbackScore)` when WDL is absent or invalid.
 */
export function wdlToWinProbability(wdl: EngineWdl | undefined, fallbackScore?: EngineScore): number {
  if (wdl) {
    const total = wdl.win + wdl.draw + wdl.loss;
    if (Number.isFinite(total) && total > 0) {
      return Math.max(0, Math.min(100, ((wdl.win + 0.5 * wdl.draw) / total) * 100));
    }
  }
  return fallbackScore ? evalToWinProbability(fallbackScore) : 50;
}

/**
 * Returns the vertical white-fill percentage [0..100] for the Evaluation Bar.
 * Checkmate locks cleanly to 100% (white wins) or 0% (black wins).
 */
export function evalToBarPercent(score: EngineScore): number {
  if (!Number.isFinite(score.value)) return 50;
  if (score.type === 'mate') {
    return score.value > 0 ? 100 : score.value < 0 ? 0 : 50;
  }
  const winProb = evalToWinProbability(score);
  return Math.max(4, Math.min(96, Math.round(winProb * 10) / 10));
}

/**
 * Formats an EngineScore (White's perspective) for display on the Eval Bar or move rows.
 */
export function formatScore(score: EngineScore): string {
  if (!Number.isFinite(score.value)) return '—';
  if (score.type === 'mate') {
    if (score.value === 0) return '#';
    return `${score.value > 0 ? '' : '-'}M${Math.abs(score.value)}`;
  }
  const pawns = score.value / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

/**
 * Converts a White-perspective score into the mover's perspective.
 */
export function scoreForColor(score: EngineScore, color: Color): EngineScore {
  return color === 'white' ? score : { type: score.type, value: -score.value };
}

/**
 * Converts a White-perspective win probability [0..100] into the mover's perspective.
 */
export function winProbForColor(whiteWinProb: number, color: Color): number {
  return color === 'white' ? whiteWinProb : 100 - whiteWinProb;
}

/**
 * Parses a UCI `info` line emitted by Stockfish and normalizes score and optional WDL to White's perspective.
 */
export function parseUciInfoLine(line: string, sideToMove: Color): EngineLine | null {
  if (!line.startsWith('info ') || !line.includes(' score ') || !line.includes(' pv ')) {
    return null;
  }
  // Ignore lowerbound/upperbound interim aspiration fail lines if a clean exact score follows
  if (line.includes(' lowerbound') || line.includes(' upperbound')) {
    return null;
  }

  const tokens = line.trim().split(/\s+/);
  let depth = 0;
  let multipv = 1;
  let nodes: number | undefined;
  let score: EngineScore | null = null;
  let wdl: EngineWdl | undefined;
  let pv: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === 'depth' && tokens[i + 1]) {
      const parsed = Number(tokens[i + 1]);
      if (Number.isFinite(parsed)) depth = parsed;
      i++;
    } else if (t === 'multipv' && tokens[i + 1]) {
      const parsed = Number(tokens[i + 1]);
      if (Number.isFinite(parsed)) multipv = parsed;
      i++;
    } else if (t === 'nodes' && tokens[i + 1]) {
      const parsed = Number(tokens[i + 1]);
      if (Number.isFinite(parsed)) nodes = parsed;
      i++;
    } else if (t === 'score' && tokens[i + 1] && tokens[i + 2]) {
      const kind = tokens[i + 1];
      const rawVal = Number(tokens[i + 2]);
      if ((kind === 'cp' || kind === 'mate') && Number.isFinite(rawVal)) {
        const whiteVal = sideToMove === 'white' ? rawVal : -rawVal;
        score = { type: kind, value: whiteVal === 0 ? 0 : whiteVal };
      }
      i += 2;
    } else if (t === 'wdl' && tokens[i + 1] && tokens[i + 2] && tokens[i + 3]) {
      const w = Number(tokens[i + 1]);
      const d = Number(tokens[i + 2]);
      const l = Number(tokens[i + 3]);
      if (Number.isFinite(w) && Number.isFinite(d) && Number.isFinite(l)) {
        wdl =
          sideToMove === 'white'
            ? { win: w, draw: d, loss: l }
            : { win: l, draw: d, loss: w };
      }
      i += 3;
    } else if (t === 'pv') {
      pv = tokens.slice(i + 1);
      break;
    }
  }

  if (!score || pv.length === 0) return null;
  return { multipv, depth, score, pv, nodes, ...(wdl ? { wdl } : {}) };
}
