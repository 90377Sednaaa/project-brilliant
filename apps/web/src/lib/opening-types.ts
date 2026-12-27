import type { Color } from '@project-brilliant/chess-core';

export type OpeningDifficulty = 'beginner' | 'intermediate' | 'advanced';
export type OpeningCategory = 'opening' | 'gambit';

export interface OpeningLessonStep {
  /** Move in Standard Algebraic Notation, e.g. "e4" or "O-O". */
  san: string;
  /** Short coach heading for this move. */
  title: string;
  /** Plain-English explanation of why this move is played and how it supports the plan. */
  explanation: string;
}

export interface OpeningLesson {
  id: string;
  name: string;
  eco: string;
  /** Which side this opening is primarily learned for (orients the board & practice prompts). */
  side: Color;
  /** 'opening' for classical/positional setups, 'gambit' for sacrificial/attacking lines. */
  category?: OpeningCategory;
  difficulty: OpeningDifficulty;
  /** One-sentence pitch shown on the Guide card. */
  tagline: string;
  /** Core strategic idea of the opening. */
  keyIdea: string;
  /** 3 practical plans to follow after finishing the opening line. */
  plans: [string, string, string];
  /** Common mistake or trap to watch out for. */
  watchOutFor: string;
  /** Exact main-line move sequence with move-by-move coaching. */
  steps: OpeningLessonStep[];
}

export interface ResolvedOpeningStep extends OpeningLessonStep {
  ply: number;
  uci: string;
  from: string;
  to: string;
  color: Color;
  fenBefore: string;
  fenAfter: string;
  isCapture: boolean;
  isCheck: boolean;
  isCastle: boolean;
}

export interface ChallengeSpec {
  /** Use a custom verified SAN sequence from the starting position (last move = winning answer). */
  line?: string[];
  /** Or point at a specific 0-based index in the opening lesson's main line. */
  stepIdx?: number;
  tag: string;
  title: string;
  situation: string;
  prompt: string;
  hint: string;
  explanation: string;
  followUp?: string;
  avoid?: string;
}

export interface RealGameChallengeEntry {
  id: string;
  fen: string;
  /** UCI move sequence from Lichess/chess-puzzles: moves[0] is opponent's last move, moves[1] is the winning answer. */
  moves: string[];
  rating: number;
  themes: string[];
  openingTag: string;
}

export interface ResolvedOpeningChallenge {
  id: string;
  /** 'scenario' = curated handcrafted scenario, 'real-game' = Stockfish-verified Lichess game. */
  source?: 'scenario' | 'real-game';
  /** Approximate puzzle rating for real-game challenges. */
  rating?: number;
  /** Short scenario badge shown above the prompt, e.g. "Punish Blunder" or "Tactical Trap". */
  tag: string;
  /** Fullmove number of the critical decision. */
  moveNumber: number;
  /** Opponent's immediately preceding move in SAN (e.g. "Bg4", "Nxd5"). */
  lastOppSan?: string;
  title: string;
  /** Detailed 1–2 sentence real-game context describing threats, weaknesses, and stakes. */
  situation: string;
  /** Concise prompt inside the coach speech bubble. */
  prompt: string;
  /** Conceptual nudge pointing at the motif or target square without giving away the answer. */
  hint: string;
  /** Thorough explanation shown once solved or revealed. */
  explanation: string;
  /** Expected real-game follow-up line after the winning move. */
  followUp?: string;
  /** Common tempting mistake or passive move to avoid in this scenario. */
  avoid?: string;
  san: string;
  uci: string;
  from: string;
  to: string;
  color: Color;
  fenBefore: string;
  fenAfter: string;
  lastOppMove?: [string, string];
  isCapture: boolean;
  isCheck: boolean;
  isCastle: boolean;
}
