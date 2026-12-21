import { applyMoveToFen } from './pgn.js';
import type { Color, PromotionPiece } from './types.js';

export type LessonTrackId = 'fundamentals' | 'beginner' | 'intermediate' | 'advanced';

export interface LessonTrackMeta {
  id: LessonTrackId;
  label: string;
  subtitle: string;
  accent: string;
  ratingRange: string;
}

export const LESSON_TRACKS: readonly LessonTrackMeta[] = [
  {
    id: 'fundamentals',
    label: 'New to Chess',
    subtitle: 'Piece movement, checkmate basics, and opening principles.',
    accent: '#7fbf45',
    ratingRange: '0–800',
  },
  {
    id: 'beginner',
    label: 'Beginner',
    subtitle: 'Essential checkmates and winning tactical patterns.',
    accent: '#27c6bb',
    ratingRange: '800–1200',
  },
  {
    id: 'intermediate',
    label: 'Intermediate',
    subtitle: 'Multi-move combinations, sacrifices, and key endgames.',
    accent: '#5ba3e0',
    ratingRange: '1200–1600',
  },
  {
    id: 'advanced',
    label: 'Advanced',
    subtitle: 'Positional mastery, rook activity, and classic attacks.',
    accent: '#e58f2a',
    ratingRange: '1600+',
  },
] as const;

export interface LessonArrow {
  orig: string;
  dest: string;
  brush?: 'best' | 'alt' | 'warn';
}

export interface LessonStep {
  id: string;
  /** 'explain' = coach demonstrates concept with arrows; 'challenge' = student plays move(s) on the board. */
  kind: 'explain' | 'challenge';
  /** Short step heading shown in the coach bubble. */
  title: string;
  /** Board FEN at the start of this step (before optional setupMove). */
  fen: string;
  /** Optional opponent setup move (UCI) animated when the step opens. */
  setupMove?: string;
  /** Coach explanation or prompt shown before the student solves. */
  coachText: string;
  /** Optional arrows to illustrate threats, lines, or key squares during the step. */
  arrows?: LessonArrow[];
  /**
   * For 'challenge' steps: alternating UCI moves starting with the student's move:
   * `solution[0]` = student's 1st move, `solution[1]` = opponent reply, `solution[2]` = student's 2nd move, etc.
   */
  solution?: string[];
  /** Additional legal UCI first moves that should also be accepted as correct (e.g. alternate winning move). */
  acceptedFirstMoves?: string[];
  /** Hint text shown when the student taps Hint (first tap shows text, second tap draws the arrow). */
  hint?: string;
  /** Coach feedback shown if the student plays a wrong move. */
  wrongText?: string;
  /** Coach celebration shown when the student completes the challenge step. */
  successText?: string;
}

export interface ChessLesson {
  id: string;
  track: LessonTrackId;
  order: number;
  title: string;
  subtitle: string;
  durationMin: number;
  orientation: Color;
  /** Concise takeaways shown on the completion summary card. */
  takeaways: string[];
  steps: LessonStep[];
}

export interface LessonProgressRecord {
  completed: boolean;
  /** 1..3 stars based on mistakes/hints used. */
  stars: 1 | 2 | 3;
  completedAt: number;
}

export type LessonProgressMap = Record<string, LessonProgressRecord>;

export interface LessonMoveCheck {
  correct: boolean;
  isAlternateMate?: boolean;
  resultingFen?: string;
  san?: string;
  isCheck?: boolean;
  isCheckmate?: boolean;
  isCapture?: boolean;
  isCastle?: boolean;
}

const CASTLING_MAP: Record<string, string> = {
  e1h1: 'e1g1',
  e1a1: 'e1c1',
  e8h8: 'e8g8',
  e8a8: 'e8c8',
};

function normalizeUci(uci: string): string {
  const clean = uci.trim().toLowerCase();
  const base = clean.slice(0, 4);
  return CASTLING_MAP[base] ? `${CASTLING_MAP[base]}${clean.slice(4)}` : clean;
}

/**
 * Validates a student's move in a lesson challenge step.
 * Supports accepted alternative first moves and any alternate immediate checkmate.
 */
export function validateLessonMove(
  fen: string,
  expectedUci: string,
  from: string,
  to: string,
  promotion?: PromotionPiece,
  acceptedAlternatives?: readonly string[]
): LessonMoveCheck {
  const played = applyMoveToFen(fen, from, to, promotion);
  if (!played) return { correct: false };

  const normPlayed = normalizeUci(`${from}${to}${promotion ?? ''}`);
  const normExpected = normalizeUci(expectedUci);
  const isCastle = played.san.startsWith('O-O');

  const matchesDirect =
    normPlayed === normExpected ||
    Boolean(acceptedAlternatives?.some((alt) => normalizeUci(alt) === normPlayed));

  if (matchesDirect) {
    return {
      correct: true,
      resultingFen: played.fen,
      san: played.san,
      isCheck: played.isCheck,
      isCheckmate: played.isCheckmate,
      isCapture: played.isCapture,
      isCastle,
    };
  }

  // Also accept any alternate immediate checkmate if the expected move delivers checkmate
  const expRes = applyMoveToFen(
    fen,
    normExpected.slice(0, 2),
    normExpected.slice(2, 4),
    normExpected[4] as PromotionPiece | undefined
  );
  if (expRes?.isCheckmate && played.isCheckmate) {
    return {
      correct: true,
      isAlternateMate: true,
      resultingFen: played.fen,
      san: played.san,
      isCheck: played.isCheck,
      isCheckmate: true,
      isCapture: played.isCapture,
      isCastle,
    };
  }

  return {
    correct: false,
    resultingFen: played.fen,
    san: played.san,
    isCheck: played.isCheck,
    isCheckmate: played.isCheckmate,
    isCapture: played.isCapture,
    isCastle,
  };
}

/** Computes 1–3 stars for a finished lesson based on mistakes and hints used. */
export function computeLessonStars(mistakes: number, hintsUsed: number): 1 | 2 | 3 {
  const penalty = mistakes + hintsUsed;
  if (penalty === 0) return 3;
  if (penalty <= 2) return 2;
  return 1;
}
