import { Capacitor, CapacitorHttp } from '@capacitor/core';
import {
  PUZZLE_CATALOG,
  applyMoveToFen,
  parsePgnGame,
  type ChessLesson,
  type LessonStep,
  type LessonTrackId,
  type PromotionPiece,
} from '@project-brilliant/chess-core';
import { loadSeenPuzzleIds, markPuzzleIdSeen } from './puzzle-api';

const HF_BASE = 'https://datasets-server.huggingface.co';
const THEMES_DATASET = 'Lichess%2Fpuzzle-themes';
const PUZZLES_DATASET = 'Lichess%2Fchess-puzzles';
const ELITE_GAMES_DATASET = 'Q-bert%2FElite-Chess-Games';
const OPENINGS_RAW_BASE = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master';
const REQUEST_TIMEOUT_MS = 22_000;
const FAST_FALLBACK_TIMEOUT_MS = 10_000;
const THEMES_CACHE_KEY = 'pb_live_lesson_themes_v1';

export type LiveLessonCategory =
  | 'mates'
  | 'tactics'
  | 'strategy'
  | 'endgames'
  | 'openings'
  | 'masterclasses';

export type LiveLessonKind = 'theme' | 'opening-tag' | 'gm-game' | 'eco-repertoire';

export interface LiveLessonTopic {
  /** Unique topic key used for progress persistence (`live-${id}`). */
  id: string;
  kind: LiveLessonKind;
  /** Theme ID, OpeningTag, GM surname query, or ECO volume/name depending on `kind`. */
  query: string;
  /** Optional TSV volume letter ('a'..'e') for `eco-repertoire` topics. */
  ecoVolume?: 'a' | 'b' | 'c' | 'd' | 'e';
  title: string;
  description: string;
  category: LiveLessonCategory;
  track: LessonTrackId;
  accent: string;
  sourceLabel: string;
  drillLabel: string;
  offsetCap: number;
}

const CATEGORY_META: Record<
  LiveLessonCategory,
  { label: string; track: LessonTrackId; accent: string }
> = {
  mates: { label: 'Checkmates', track: 'beginner', accent: '#27c6bb' },
  tactics: { label: 'Tactics', track: 'intermediate', accent: '#5ba3e0' },
  strategy: { label: 'Attack & Strategy', track: 'advanced', accent: '#e58f2a' },
  endgames: { label: 'Endgames', track: 'intermediate', accent: '#7fbf45' },
  openings: { label: 'Openings', track: 'beginner', accent: '#c084fc' },
  masterclasses: { label: 'GM Masterclasses', track: 'advanced', accent: '#f2c230' },
};

export const LIVE_LESSON_CATEGORIES: ReadonlyArray<{
  id: LiveLessonCategory;
  label: string;
  accent: string;
}> = [
  { id: 'mates', label: 'Checkmates', accent: CATEGORY_META.mates.accent },
  { id: 'tactics', label: 'Tactics', accent: CATEGORY_META.tactics.accent },
  { id: 'openings', label: 'Openings', accent: CATEGORY_META.openings.accent },
  { id: 'masterclasses', label: 'GM Masterclasses', accent: CATEGORY_META.masterclasses.accent },
  { id: 'strategy', label: 'Attack & Strategy', accent: CATEGORY_META.strategy.accent },
  { id: 'endgames', label: 'Endgames', accent: CATEGORY_META.endgames.accent },
];

/** All 51 teachable themes from Lichess CC0 puzzle-themes. */
const THEME_CONFIG: Record<string, { title: string; category: LiveLessonCategory; offsetCap: number }> = {
  // Checkmates (15)
  mateIn1: { title: 'Mate in 1 Drills', category: 'mates', offsetCap: 35_000 },
  mateIn2: { title: 'Mate in 2 Combinations', category: 'mates', offsetCap: 35_000 },
  mateIn3: { title: 'Mate in 3 Attacks', category: 'mates', offsetCap: 12_000 },
  mateIn4: { title: 'Mate in 4 Sequences', category: 'mates', offsetCap: 3_000 },
  mateIn5: { title: 'Mate in 5 Masterpieces', category: 'mates', offsetCap: 800 },
  backRankMate: { title: 'Back-Rank Mate', category: 'mates', offsetCap: 16_000 },
  smotheredMate: { title: 'Smothered Mate', category: 'mates', offsetCap: 3_000 },
  anastasiaMate: { title: 'Anastasia’s Mate', category: 'mates', offsetCap: 1_500 },
  arabianMate: { title: 'Arabian Mate', category: 'mates', offsetCap: 1_500 },
  bodenMate: { title: 'Boden’s Mate', category: 'mates', offsetCap: 800 },
  doubleBishopMate: { title: 'Double Bishop Mate', category: 'mates', offsetCap: 800 },
  dovetailMate: { title: 'Dovetail Mate', category: 'mates', offsetCap: 1_000 },
  hookMate: { title: 'Hook Mate', category: 'mates', offsetCap: 1_200 },
  killBoxMate: { title: 'Kill Box Mate', category: 'mates', offsetCap: 1_000 },
  vukovicMate: { title: 'Vukovic Mate', category: 'mates', offsetCap: 800 },

  // Tactics (16)
  fork: { title: 'Forks', category: 'tactics', offsetCap: 35_000 },
  pin: { title: 'Pins', category: 'tactics', offsetCap: 25_000 },
  skewer: { title: 'Skewers', category: 'tactics', offsetCap: 10_000 },
  discoveredAttack: { title: 'Discovered Attacks', category: 'tactics', offsetCap: 20_000 },
  doubleCheck: { title: 'Double Check', category: 'tactics', offsetCap: 2_500 },
  deflection: { title: 'Deflection', category: 'tactics', offsetCap: 12_000 },
  attraction: { title: 'Attraction', category: 'tactics', offsetCap: 8_000 },
  clearance: { title: 'Clearance Sacrifice', category: 'tactics', offsetCap: 4_000 },
  interference: { title: 'Interference', category: 'tactics', offsetCap: 1_200 },
  intermezzo: { title: 'In-Between Move', category: 'tactics', offsetCap: 6_000 },
  xRayAttack: { title: 'X-Ray Attack', category: 'tactics', offsetCap: 1_800 },
  capturingDefender: { title: 'Remove the Defender', category: 'tactics', offsetCap: 10_000 },
  hangingPiece: { title: 'Hanging Pieces', category: 'tactics', offsetCap: 18_000 },
  trappedPiece: { title: 'Trapped Pieces', category: 'tactics', offsetCap: 6_000 },
  sacrifice: { title: 'Tactical Sacrifices', category: 'tactics', offsetCap: 20_000 },
  attackingF2F7: { title: 'Attacking f2 / f7', category: 'tactics', offsetCap: 12_000 },

  // Attack & Strategy (14)
  opening: { title: 'Opening Tactics', category: 'strategy', offsetCap: 25_000 },
  middlegame: { title: 'Middlegame Mastery', category: 'strategy', offsetCap: 40_000 },
  kingsideAttack: { title: 'Kingside Attacks', category: 'strategy', offsetCap: 20_000 },
  queensideAttack: { title: 'Queenside Attacks', category: 'strategy', offsetCap: 8_000 },
  exposedKing: { title: 'Exposed King', category: 'strategy', offsetCap: 12_000 },
  defensiveMove: { title: 'Defensive Resources', category: 'strategy', offsetCap: 15_000 },
  quietMove: { title: 'Quiet Moves', category: 'strategy', offsetCap: 10_000 },
  zugzwang: { title: 'Zugzwang', category: 'strategy', offsetCap: 2_000 },
  advancedPawn: { title: 'Advanced Passed Pawns', category: 'strategy', offsetCap: 12_000 },
  promotion: { title: 'Pawn Promotion', category: 'strategy', offsetCap: 10_000 },
  underPromotion: { title: 'Underpromotion', category: 'strategy', offsetCap: 500 },
  enPassant: { title: 'En Passant Tactics', category: 'strategy', offsetCap: 600 },
  castling: { title: 'Castling Tactics', category: 'strategy', offsetCap: 600 },
  endgame: { title: 'Mixed Endgame Tactics', category: 'endgames', offsetCap: 35_000 },

  // Endgames (6)
  pawnEndgame: { title: 'Pawn Endgames', category: 'endgames', offsetCap: 10_000 },
  rookEndgame: { title: 'Rook Endgames', category: 'endgames', offsetCap: 18_000 },
  bishopEndgame: { title: 'Bishop Endgames', category: 'endgames', offsetCap: 6_000 },
  knightEndgame: { title: 'Knight Endgames', category: 'endgames', offsetCap: 6_000 },
  queenEndgame: { title: 'Queen Endgames', category: 'endgames', offsetCap: 6_000 },
  queenRookEndgame: { title: 'Queen & Rook Endgames', category: 'endgames', offsetCap: 4_000 },
};

const FALLBACK_DESCRIPTIONS: Record<string, string> = {
  mateIn1: 'Checkmate your opponent in a single forcing move.',
  mateIn2: 'Find a two-move forced checkmate sequence.',
  mateIn3: 'Calculate a three-move mating net.',
  mateIn4: 'Execute a sharp four-move checkmate sequence.',
  mateIn5: 'Navigate a deep five-move mating attack.',
  backRankMate: 'Checkmate a king trapped behind its own pawns on the back rank.',
  smotheredMate: 'Trap the king with its own pieces and mate with a knight.',
  anastasiaMate: 'Pair a knight on e7/e2 with a rook or queen on the h-file.',
  arabianMate: 'Team up a knight and rook to corner the enemy king.',
  bodenMate: 'Crisscrossing bishops slice through the enemy king’s shelter.',
  doubleBishopMate: 'Two bishops slice adjacent diagonals to trap the king.',
  dovetailMate: 'Queen mates next to the king while friendly pieces block escape.',
  hookMate: 'Rook, knight, and pawn cooperate in a tight mating hook.',
  killBoxMate: 'Queen and rook box the king into an inescapable rectangle.',
  vukovicMate: 'Knight defends the rook against an edge-trapped king.',
  fork: 'Attack two or more targets at the same time to win material.',
  pin: 'Freeze a piece in front of a more valuable target behind it.',
  skewer: 'Force a valuable piece to move and capture the piece hiding behind it.',
  discoveredAttack: 'Move one piece to unleash a hidden attacker behind it.',
  doubleCheck: 'Deliver check with two pieces at once — only the king can move.',
  deflection: 'Lure an overworked defender away from its vital square.',
  attraction: 'Drag an enemy king or piece onto a vulnerable square.',
  clearance: 'Clear a square, file, or diagonal for a stronger follow-up.',
  interference: 'Block the communication line between two enemy defenders.',
  intermezzo: 'Play an unexpected check or threat before recapturing.',
  xRayAttack: 'Attack or defend a square right through an intervening piece.',
  capturingDefender: 'Eliminate the key piece guarding your target.',
  hangingPiece: 'Spot and capture undefended enemy pieces.',
  trappedPiece: 'Cut off every safe escape square of an enemy piece.',
  sacrifice: 'Give up material now for a crushing checkmate or bigger win.',
  attackingF2F7: 'Target the weakest opening pawn next to the uncastled king.',
  opening: 'Spot typical tactical shots in the opening phase.',
  middlegame: 'Find decisive plans and combinations in rich middlegames.',
  endgame: 'Sharpen your calculation when only a few pieces remain.',
  kingsideAttack: 'Launch a decisive attack against the castled king.',
  queensideAttack: 'Break through on the queenside to overwhelm the defense.',
  exposedKing: 'Punish a king caught in the open with forcing checks.',
  defensiveMove: 'Find the precise move that saves your position.',
  quietMove: 'Play a calm, non-checking move that sets up an unstoppable threat.',
  zugzwang: 'Force your opponent to worsen their position simply by moving.',
  advancedPawn: 'Push a dangerous passed pawn deep into enemy territory.',
  promotion: 'Convert a pawn into a new queen or decisive piece.',
  underPromotion: 'Promote to a knight or rook when a queen is not best.',
  enPassant: 'Exploit the special en passant pawn capture.',
  castling: 'Use castling defensively or as a surprise attacking weapon.',
  pawnEndgame: 'Convert king-and-pawn endgames accurately.',
  rookEndgame: 'Activate your rook and win practical rook endgames.',
  bishopEndgame: 'Master diagonal control in bishop endgames.',
  knightEndgame: 'Outplay your opponent with nimble knights in the endgame.',
  queenEndgame: 'Handle checks and passed pawns in queen endgames.',
  queenRookEndgame: 'Coordinate queen and rook to finish the game cleanly.',
};

/** 20 Opening-specific tactical lessons sourced from Lichess OpeningTags (hundreds of thousands of positions each). */
const OPENING_TAG_TOPICS: ReadonlyArray<{ tag: string; title: string; description: string; offsetCap: number }> = [
  { tag: 'Sicilian_Defense', title: 'Sicilian Defense', description: 'Tactical motifs from the sharp, fighting 1.e4 c5 battles.', offsetCap: 25_000 },
  { tag: 'French_Defense', title: 'French Defense', description: 'Breakthroughs and central strikes in 1.e4 e6 structures.', offsetCap: 25_000 },
  { tag: 'Caro-Kann_Defense', title: 'Caro-Kann Defense', description: 'Solid setups and punishing counter-punches after 1.e4 c6.', offsetCap: 25_000 },
  { tag: 'Italian_Game', title: 'Italian Game', description: 'Classic attacks against f7 and central tension after 1.e4 e5 2.Nf3 Nc6 3.Bc4.', offsetCap: 18_000 },
  { tag: 'Ruy_Lopez', title: 'Ruy Lopez (Spanish)', description: 'Positional squeezes and tactics from chess’s most famous opening.', offsetCap: 8_000 },
  { tag: 'Queens_Gambit_Declined', title: 'Queen’s Gambit Declined', description: 'Minority attacks and tactical breaks in 1.d4 d5 2.c4 e6.', offsetCap: 18_000 },
  { tag: 'London_System', title: 'London System', description: 'Typical kingside setups and traps from 1.d4 + Bf4.', offsetCap: 10_000 },
  { tag: 'Kings_Indian_Defense', title: 'King’s Indian Defense', description: 'Fierce opposite-wing attacks and f5/e4 pawn storms.', offsetCap: 25_000 },
  { tag: 'Scandinavian_Defense', title: 'Scandinavian Defense', description: 'Punishing early queen sorties and rapid development after 1.e4 d5.', offsetCap: 25_000 },
  { tag: 'Slav_Defense', title: 'Slav Defense', description: 'Dynamic queenside tension and traps after 1.d4 d5 2.c4 c6.', offsetCap: 25_000 },
  { tag: 'Scotch_Game', title: 'Scotch Game', description: 'Open-center tactics sparked by 1.e4 e5 2.Nf3 Nc6 3.d4.', offsetCap: 18_000 },
  { tag: 'Vienna_Game', title: 'Vienna Game', description: 'Aggressive f4 setups and rapid attacking strikes after 2.Nc3.', offsetCap: 18_000 },
  { tag: 'Kings_Gambit', title: 'King’s Gambit', description: 'Romantic-era sacrifices attacking Black’s f7 square immediately.', offsetCap: 18_000 },
  { tag: 'Nimzo-Indian_Defense', title: 'Nimzo-Indian Defense', description: 'Classic pin motifs and central pressure after 1.d4 Nf6 2.c4 e6 3.Nc3 Bb4.', offsetCap: 25_000 },
  { tag: 'Grunfeld_Defense', title: 'Grünfeld Defense', description: 'Razor-sharp counterplay against White’s broad pawn center.', offsetCap: 25_000 },
  { tag: 'Dutch_Defense', title: 'Dutch Defense', description: 'Aggressive kingside play and diagonal threats after 1.d4 f5.', offsetCap: 25_000 },
  { tag: 'Philidor_Defense', title: 'Philidor Defense', description: 'Exploiting cramped positions and countergambit traps.', offsetCap: 25_000 },
  { tag: 'English_Opening', title: 'English Opening', description: 'Flexible flank control and queenside combinations after 1.c4.', offsetCap: 20_000 },
  { tag: 'Pirc_Defense', title: 'Pirc Defense', description: 'Hypermodern setups inviting rapid central and kingside clashes.', offsetCap: 25_000 },
  { tag: 'Alekhine_Defense', title: 'Alekhine Defense', description: 'Provoking White’s pawns forward and exploiting overextension.', offsetCap: 25_000 },
  { tag: 'Modern_Defense', title: 'Modern Defense', description: 'Flexible g6/Bg7 structures bursting with surprise tactics.', offsetCap: 25_000 },
];

/** Interactive ECO Repertoire Mainline drills sourced straight from github.com/lichess-org/chess-openings (CC0 TSV). */
const ECO_REPERTOIRE_TOPICS: ReadonlyArray<{
  id: string;
  ecoVolume: 'a' | 'b' | 'c' | 'd' | 'e';
  ecoMatch: string;
  title: string;
  description: string;
}> = [
  { id: 'eco-italian', ecoVolume: 'c', ecoMatch: 'Italian Game: Giuoco Piano', title: 'Learn Italian Game Mainline', description: 'Play through the classic ECO C50–C54 moves step-by-step from the starting position.' },
  { id: 'eco-ruy', ecoVolume: 'c', ecoMatch: 'Ruy Lopez:', title: 'Learn Ruy Lopez Mainline', description: 'Master the opening moves of the timeless Spanish Opening straight from the CC0 ECO database.' },
  { id: 'eco-sicilian', ecoVolume: 'b', ecoMatch: 'Sicilian Defense: Najdorf', title: 'Learn Sicilian Najdorf', description: 'Step through the iconic fighting moves of the Sicilian Najdorf Variation.' },
  { id: 'eco-carokann', ecoVolume: 'b', ecoMatch: 'Caro-Kann Defense: Classical', title: 'Learn Caro-Kann Classical', description: 'Memorize the rock-solid Classical Caro-Kann mainline move by move.' },
  { id: 'eco-french', ecoVolume: 'c', ecoMatch: 'French Defense: Advance', title: 'Learn French Advance', description: 'Learn the key pawn chain setup and counterplay in the French Advance.' },
  { id: 'eco-qgd', ecoVolume: 'd', ecoMatch: "Queen's Gambit Declined:", title: 'Learn Queen’s Gambit Declined', description: 'Build your 1.d4 repertoire with the classical QGD mainline.' },
  { id: 'eco-london', ecoVolume: 'd', ecoMatch: 'London System', title: 'Learn London System Setup', description: 'Master the ultra-reliable Bf4 pyramid setup against Black’s center.' },
  { id: 'eco-kid', ecoVolume: 'e', ecoMatch: "King's Indian Defense:", title: 'Learn King’s Indian Setup', description: 'Memorize the classic fianchetto and central strike sequence of the KID.' },
  { id: 'eco-english', ecoVolume: 'a', ecoMatch: 'English Opening:', title: 'Learn English Opening', description: 'Control d5 from the flank with 1.c4 and classical development.' },
  { id: 'eco-nimzo', ecoVolume: 'e', ecoMatch: 'Nimzo-Indian Defense:', title: 'Learn Nimzo-Indian Setup', description: 'Step through the hypermodern Bb4 pin lines against 1.d4.' },
];

/** 12 Grandmaster Masterclasses sourced from Q-bert/Elite-Chess-Games (158k+ real 2600+ GM games). */
const GM_MASTERCLASS_TOPICS: ReadonlyArray<{
  id: string;
  query: string;
  title: string;
  description: string;
  offsetCap: number;
}> = [
  { id: 'gm-carlsen', query: 'Carlsen', title: 'Magnus Carlsen Masterclass', description: 'Guess decisive moves from real elite games played by Magnus Carlsen.', offsetCap: 150 },
  { id: 'gm-kasparov', query: 'Kasparov', title: 'Garry Kasparov Masterclass', description: 'Step into dynamic attacking decisions from real Garry Kasparov games.', offsetCap: 100 },
  { id: 'gm-fischer', query: 'Fischer', title: 'Bobby Fischer Masterclass', description: 'Practice razor-sharp classical precision from real Bobby Fischer games.', offsetCap: 60 },
  { id: 'gm-tal', query: 'Tal', title: 'Mikhail Tal Masterclass', description: 'Hunt for fearless attacking blows in real Mikhail Tal games.', offsetCap: 60 },
  { id: 'gm-nakamura', query: 'Nakamura', title: 'Hikaru Nakamura Masterclass', description: 'Find resourceful tactical moves from real Hikaru Nakamura games.', offsetCap: 150 },
  { id: 'gm-anand', query: 'Anand', title: 'Viswanathan Anand Masterclass', description: 'Play classical and attacking ideas from real Vishy Anand games.', offsetCap: 120 },
  { id: 'gm-caruana', query: 'Caruana', title: 'Fabiano Caruana Masterclass', description: 'Solve deep positional and tactical turns from Fabiano Caruana games.', offsetCap: 120 },
  { id: 'gm-ding', query: 'Ding', title: 'Ding Liren Masterclass', description: 'Navigate complex middlegames from real Ding Liren games.', offsetCap: 80 },
  { id: 'gm-karpov', query: 'Karpov', title: 'Anatoly Karpov Masterclass', description: 'Master prophylactic squeezes from real Anatoly Karpov games.', offsetCap: 100 },
  { id: 'gm-nepo', query: 'Nepomniachtchi', title: 'Ian Nepomniachtchi Masterclass', description: 'Attack with speed and accuracy in real Ian Nepomniachtchi games.', offsetCap: 100 },
  { id: 'gm-firouzja', query: 'Firouzja', title: 'Alireza Firouzja Masterclass', description: 'Spot creative tactical breakthroughs in real Alireza Firouzja games.', offsetCap: 80 },
  { id: 'gm-random', query: '', title: 'Random 2600+ GM Game', description: 'Drop into a random elite Grandmaster clash from the 158k+ game database.', offsetCap: 35_000 },
];

interface HfThemeRow {
  theme?: string;
  description?: string;
}

interface HfPuzzleRow {
  PuzzleId?: string;
  FEN?: string;
  Moves?: string;
  Rating?: number;
  Themes?: string[] | string;
  OpeningTags?: string | null;
}

interface HfEliteGameRow {
  white_player?: string;
  black_player?: string;
  white_elo?: number;
  black_elo?: number;
  event?: string;
  opening?: string;
  eco?: string;
  date?: string;
  result?: string;
  uci_moves?: string;
}

interface HfResponse<T> {
  rows?: Array<{ row?: T }>;
  num_rows_total?: number;
}

let cachedTopics: LiveLessonTopic[] | null = null;
let themesDescCache: Map<string, string> | null = null;
const tsvCache = new Map<string, string>();

async function fetchText(
  url: string,
  accept: string,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.get({
      url,
      headers: { Accept: accept },
      responseType: 'text',
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
    });
    if (res.status === 429) {
      throw new Error('The lesson API is temporarily busy (rate limit). Please wait a few seconds and try again.');
    }
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`HTTP ${res.status}`);
    }
    return typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
  }

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new Error('The live database took too long to respond.')),
    timeoutMs
  );
  try {
    const res = await fetch(url, {
      headers: { Accept: accept },
      signal: controller.signal,
    });
    if (res.status === 429) {
      throw new Error('The lesson API is temporarily busy (rate limit). Please wait a few seconds and try again.');
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error('The live database took too long to respond. Please try again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson<T>(url: string, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
  const txt = await fetchText(url, 'application/json', timeoutMs);
  return JSON.parse(txt) as T;
}

function buildAllTopics(descByTheme?: Map<string, string>): LiveLessonTopic[] {
  const themeTopics: LiveLessonTopic[] = Object.entries(THEME_CONFIG).map(([theme, cfg]) => {
    const meta = CATEGORY_META[cfg.category];
    return {
      id: theme,
      kind: 'theme',
      query: theme,
      title: cfg.title,
      description:
        descByTheme?.get(theme) ??
        FALLBACK_DESCRIPTIONS[theme] ??
        `Interactive drills focused on ${cfg.title.toLowerCase()}.`,
      category: cfg.category,
      track: meta.track,
      accent: meta.accent,
      sourceLabel: 'Lichess DB',
      drillLabel: '4 real-game drills',
      offsetCap: cfg.offsetCap,
    };
  });

  const openingTagTopics: LiveLessonTopic[] = OPENING_TAG_TOPICS.map((op) => ({
    id: `op-${op.tag}`,
    kind: 'opening-tag',
    query: op.tag,
    title: `${op.title} Tactics`,
    description: op.description,
    category: 'openings',
    track: 'beginner',
    accent: CATEGORY_META.openings.accent,
    sourceLabel: 'Lichess Openings',
    drillLabel: '4 opening drills',
    offsetCap: op.offsetCap,
  }));

  const ecoTopics: LiveLessonTopic[] = ECO_REPERTOIRE_TOPICS.map((op) => ({
    id: op.id,
    kind: 'eco-repertoire',
    query: op.ecoMatch,
    ecoVolume: op.ecoVolume,
    title: op.title,
    description: op.description,
    category: 'openings',
    track: 'fundamentals',
    accent: '#a9d874',
    sourceLabel: 'ECO GitHub CC0',
    drillLabel: 'Interactive mainline',
    offsetCap: 0,
  }));

  const gmTopics: LiveLessonTopic[] = GM_MASTERCLASS_TOPICS.map((gm) => ({
    id: gm.id,
    kind: 'gm-game',
    query: gm.query,
    title: gm.title,
    description: gm.description,
    category: 'masterclasses',
    track: 'advanced',
    accent: CATEGORY_META.masterclasses.accent,
    sourceLabel: 'Elite GM DB',
    drillLabel: '5 GM move challenges',
    offsetCap: gm.offsetCap,
  }));

  return [...themeTopics, ...ecoTopics, ...openingTagTopics, ...gmTopics];
}

export function getFallbackLiveTopics(): LiveLessonTopic[] {
  return buildAllTopics();
}

/**
 * Fetches official CC0 Lichess theme descriptions (cached in localStorage to avoid rate limits)
 * and merges all 3 live lesson sources (94 total interactive topics).
 */
export async function fetchLiveLessonTopics(): Promise<{
  topics: LiveLessonTopic[];
  source: 'lichess-api' | 'offline';
}> {
  if (cachedTopics) {
    return { topics: cachedTopics, source: 'lichess-api' };
  }

  // Try localStorage cache first
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(THEMES_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, string>;
        if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 20) {
          themesDescCache = new Map(Object.entries(parsed));
          cachedTopics = buildAllTopics(themesDescCache);
          return { topics: cachedTopics, source: 'lichess-api' };
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  try {
    const data = await fetchJson<HfResponse<HfThemeRow>>(
      `${HF_BASE}/rows?dataset=${THEMES_DATASET}&config=default&split=train&offset=0&length=100`
    );
    const descByTheme = new Map<string, string>();
    const obj: Record<string, string> = {};
    for (const item of data.rows ?? []) {
      const t = item.row?.theme?.trim();
      const d = item.row?.description?.trim();
      if (t && d) {
        descByTheme.set(t, d);
        obj[t] = d;
      }
    }
    themesDescCache = descByTheme;
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(THEMES_CACHE_KEY, JSON.stringify(obj));
      } catch {
        // ignore quota errors
      }
    }
    cachedTopics = buildAllTopics(descByTheme);
    return { topics: cachedTopics, source: 'lichess-api' };
  } catch {
    return { topics: buildAllTopics(), source: 'offline' };
  }
}

interface VerifiedDrill {
  id: string;
  fen: string;
  setupMove: string;
  solution: string[];
  rating: number;
  sideToMove: 'white' | 'black';
}

function buildOfflinePuzzleFallback(topic: LiveLessonTopic): ChessLesson {
  const matching =
    topic.kind === 'theme'
      ? PUZZLE_CATALOG.filter((p) => (p.themes as string[]).includes(topic.query))
      : [];
  const pool = matching.length >= 2 ? matching : PUZZLE_CATALOG;
  const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, 4);
  shuffled.sort((a, b) => a.rating - b.rating);

  const first = shuffled[0]!;
  const afterFirstSetup = applyMoveToFen(
    first.fen,
    first.moves[0]!.slice(0, 2),
    first.moves[0]!.slice(2, 4),
    first.moves[0]![4] as PromotionPiece | undefined
  )!;
  const firstSolUci = first.moves[1]!;

  const steps: LessonStep[] = [
    {
      id: `${topic.id}-offline-intro`,
      kind: 'explain',
      title: `Understanding ${topic.title}`,
      fen: afterFirstSetup.fen,
      coachText: `${topic.description} (The live database was slow, so we loaded ${shuffled.length} instant offline challenges for you!)`,
      arrows: [
        {
          orig: firstSolUci.slice(0, 2),
          dest: firstSolUci.slice(2, 4),
          brush: 'best',
        },
      ],
    },
    ...shuffled.map((p, idx): LessonStep => {
      const afterSetup = applyMoveToFen(
        p.fen,
        p.moves[0]!.slice(0, 2),
        p.moves[0]!.slice(2, 4),
        p.moves[0]![4] as PromotionPiece | undefined
      );
      const side = afterSetup && afterSetup.fen.split(/\s+/)[1] === 'b' ? 'Black' : 'White';
      const solution = p.moves.slice(1);
      return {
        id: `${topic.id}-offline-${p.id}`,
        kind: 'challenge',
        title: `Challenge ${idx + 1} · ${p.rating} Elo`,
        fen: p.fen,
        setupMove: p.moves[0],
        coachText: `${side} to move. ${p.title}!`,
        solution,
        hint: `Look closely at piece ${solution[0]!.slice(0, 2).toUpperCase()} — it starts the winning idea.`,
        wrongText: 'Not quite! Look for the most forcing move on the board.',
        successText: `Great find! ${p.title} (${p.rating} Elo) solved.`,
      };
    }),
  ];

  return {
    id: `live-${topic.id}`,
    track: topic.track,
    order: 1,
    title: topic.title,
    subtitle: `${topic.description} (Offline fallback)`,
    durationMin: Math.max(2, shuffled.length),
    orientation: afterFirstSetup.fen.split(/\s+/)[1] === 'b' ? 'black' : 'white',
    takeaways: [
      topic.description,
      `Solved ${shuffled.length} instant offline drills while the live API was slow.`,
      'Tap "New Live Set" anytime to retry the live database.',
    ],
    steps,
  };
}

async function buildPuzzleBasedLesson(topic: LiveLessonTopic): Promise<ChessLesson> {
  const seen = new Set(loadSeenPuzzleIds());
  const length = 40;
  const randomOffset = Math.floor(Math.random() * Math.max(10, Math.min(topic.offsetCap, 15_000)));

  const queryUrl = (offset: number, len = length) =>
    `${HF_BASE}/search?dataset=${PUZZLES_DATASET}&config=default&split=train&query=${encodeURIComponent(
      topic.query
    )}&offset=${offset}&length=${len}`;

  let data: HfResponse<HfPuzzleRow>;
  try {
    data = await fetchJson<HfResponse<HfPuzzleRow>>(queryUrl(randomOffset), REQUEST_TIMEOUT_MS);
    if (!data.rows || data.rows.length < 4) {
      data = await fetchJson<HfResponse<HfPuzzleRow>>(queryUrl(0, 25), FAST_FALLBACK_TIMEOUT_MS);
    }
  } catch {
    try {
      // Fast retry near offset 0 before falling back to offline catalog
      data = await fetchJson<HfResponse<HfPuzzleRow>>(queryUrl(0, 25), FAST_FALLBACK_TIMEOUT_MS);
    } catch {
      return buildOfflinePuzzleFallback(topic);
    }
  }

  const drills: VerifiedDrill[] = [];
  for (const item of data.rows ?? []) {
    const row = item.row;
    if (!row?.PuzzleId || !row.FEN || !row.Moves) continue;
    const id = `lc-${row.PuzzleId}`;
    if (seen.has(id)) continue;

    if (topic.kind === 'theme') {
      const rawThemes = Array.isArray(row.Themes)
        ? row.Themes
        : typeof row.Themes === 'string'
          ? row.Themes.split(/\s+/)
          : [];
      if (!rawThemes.includes(topic.query)) continue;
    } else if (topic.kind === 'opening-tag') {
      const tags = row.OpeningTags ?? '';
      if (!tags.toLowerCase().includes(topic.query.toLowerCase())) continue;
    }

    const tokens = row.Moves.trim().split(/\s+/).filter(Boolean);
    if (tokens.length < 2) continue;

    const setupMove = tokens[0]!;
    const solution = tokens.slice(1);
    const setupRes = applyMoveToFen(
      row.FEN,
      setupMove.slice(0, 2),
      setupMove.slice(2, 4),
      setupMove[4] as PromotionPiece | undefined
    );
    if (!setupRes) continue;

    let fenCursor = setupRes.fen;
    let legal = true;
    for (const uci of solution) {
      const r = applyMoveToFen(
        fenCursor,
        uci.slice(0, 2),
        uci.slice(2, 4),
        uci[4] as PromotionPiece | undefined
      );
      if (!r) {
        legal = false;
        break;
      }
      fenCursor = r.fen;
    }
    if (!legal) continue;

    drills.push({
      id,
      fen: row.FEN,
      setupMove,
      solution,
      rating: typeof row.Rating === 'number' && Number.isFinite(row.Rating) ? Math.round(row.Rating) : 1300,
      sideToMove: setupRes.fen.split(/\s+/)[1] === 'b' ? 'black' : 'white',
    });
  }

  if (drills.length === 0) {
    throw new Error(`No fresh ${topic.title.toLowerCase()} positions were returned. Please try again.`);
  }

  drills.sort((a, b) => a.rating - b.rating);
  const picked: VerifiedDrill[] = [];
  const targetCount = Math.min(4, drills.length);
  for (let i = 0; i < targetCount; i++) {
    const idx = Math.floor((i * (drills.length - 1)) / Math.max(1, targetCount - 1));
    const d = drills[idx]!;
    if (!picked.some((p) => p.id === d.id)) picked.push(d);
  }
  for (const d of drills) {
    if (picked.length >= 4) break;
    if (!picked.some((p) => p.id === d.id)) picked.push(d);
  }

  for (const d of picked) markPuzzleIdSeen(d.id);

  const first = picked[0]!;
  const afterFirstSetup = applyMoveToFen(
    first.fen,
    first.setupMove.slice(0, 2),
    first.setupMove.slice(2, 4),
    first.setupMove[4] as PromotionPiece | undefined
  )!;
  const firstSolUci = first.solution[0]!;

  const steps: LessonStep[] = [
    {
      id: `${topic.id}-intro`,
      kind: 'explain',
      title: `Understanding ${topic.title}`,
      fen: afterFirstSetup.fen,
      coachText: `${topic.description} In this live Lichess position (${first.rating} Elo), study the highlighted idea — then solve ${picked.length} progressive challenges from real games!`,
      arrows: [
        {
          orig: firstSolUci.slice(0, 2),
          dest: firstSolUci.slice(2, 4),
          brush: 'best',
        },
      ],
    },
    ...picked.map((drill, idx): LessonStep => {
      const playerMovesCount = Math.ceil(drill.solution.length / 2);
      return {
        id: `${topic.id}-${drill.id}`,
        kind: 'challenge',
        title: `Challenge ${idx + 1} · ${drill.rating} Elo`,
        fen: drill.fen,
        setupMove: drill.setupMove,
        coachText: `${drill.sideToMove === 'white' ? 'White' : 'Black'} to move. Spot the winning move${
          playerMovesCount > 1 ? ` (${playerMovesCount}-move sequence)` : ''
        }!`,
        solution: drill.solution,
        hint: `Look closely at piece ${drill.solution[0]!.slice(0, 2).toUpperCase()} — it starts the winning idea.`,
        wrongText: `Not quite! Keep the ${topic.title.toLowerCase()} theme in mind and look for the most forcing move.`,
        successText: `Nailed it! Real Lichess game #${drill.id.slice(3)} (${drill.rating} Elo) solved.`,
      };
    }),
  ];

  return {
    id: `live-${topic.id}`,
    track: topic.track,
    order: 1,
    title: topic.title,
    subtitle: topic.description,
    durationMin: Math.max(2, picked.length),
    orientation: first.sideToMove,
    takeaways: [
      topic.description,
      `Solved ${picked.length} real game examples drawn live from ${topic.sourceLabel}.`,
      'Tap "New Live Set" anytime to generate a brand-new set of non-repeating challenges.',
    ],
    steps,
  };
}

/**
 * Generates an interactive "Guess the GM Move" Masterclass straight from
 * Q-bert/Elite-Chess-Games (158,454+ real 2600+ GM games).
 */
async function buildGmMasterclassLesson(topic: LiveLessonTopic): Promise<ChessLesson> {
  const randomOffset = Math.floor(Math.random() * Math.max(5, Math.min(topic.offsetCap, 80)));
  const randomRowOffset = Math.floor(Math.random() * 25_000);
  const searchUrl = topic.query
    ? `${HF_BASE}/search?dataset=${ELITE_GAMES_DATASET}&config=default&split=train&query=${encodeURIComponent(
        topic.query
      )}&offset=${randomOffset}&length=15`
    : `${HF_BASE}/rows?dataset=${ELITE_GAMES_DATASET}&config=default&split=train&offset=${randomRowOffset}&length=15`;
  const fastRowsUrl = `${HF_BASE}/rows?dataset=${ELITE_GAMES_DATASET}&config=default&split=train&offset=${randomRowOffset}&length=15`;

  let data: HfResponse<HfEliteGameRow>;
  let usedFallback = false;
  try {
    data = await fetchJson<HfResponse<HfEliteGameRow>>(searchUrl, REQUEST_TIMEOUT_MS);
    if (!data.rows || data.rows.length === 0) {
      usedFallback = true;
      data = await fetchJson<HfResponse<HfEliteGameRow>>(fastRowsUrl, FAST_FALLBACK_TIMEOUT_MS);
    }
  } catch {
    // Hugging Face search can occasionally be slow or throttled — fall back to instant rows fetch
    usedFallback = true;
    data = await fetchJson<HfResponse<HfEliteGameRow>>(fastRowsUrl, FAST_FALLBACK_TIMEOUT_MS);
  }

  const candidates = (data.rows ?? [])
    .map((x) => x.row)
    .filter(
      (g): g is HfEliteGameRow =>
        Boolean(g?.uci_moves && g.result && (g.result === '1-0' || g.result === '0-1'))
    );

  // Filter for games matching the GM query and with at least 26 plies (13 full moves)
  const valid = candidates.filter((g) => {
    const plies = (g.uci_moves ?? '').trim().split(/\s+/).filter(Boolean).length;
    if (plies < 26) return false;
    if (!topic.query || usedFallback) return true;
    const q = topic.query.toLowerCase();
    return (
      (g.white_player ?? '').toLowerCase().includes(q) ||
      (g.black_player ?? '').toLowerCase().includes(q)
    );
  });

  const game = (valid.length > 0 ? valid : candidates)[
    Math.floor(Math.random() * Math.max(1, valid.length > 0 ? valid.length : candidates.length))
  ];
  if (!game?.uci_moves) {
    throw new Error(`Could not find a valid GM game for ${topic.title}. Try again in a moment.`);
  }

  const uciList = game.uci_moves.trim().split(/\s+/).filter(Boolean);
  const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  // Replay all moves to capture verified FEN snapshots
  const snapshots: Array<{ fenBefore: string; fenAfter: string; uci: string; san: string; color: 'white' | 'black'; isCapture: boolean; isCheck: boolean }> = [];
  let cursor = startFen;
  for (const uci of uciList) {
    if (uci.length < 4) break;
    const color: 'white' | 'black' = cursor.split(/\s+/)[1] === 'b' ? 'black' : 'white';
    const res = applyMoveToFen(
      cursor,
      uci.slice(0, 2),
      uci.slice(2, 4),
      uci[4] as PromotionPiece | undefined
    );
    if (!res) break;
    snapshots.push({
      fenBefore: cursor,
      fenAfter: res.fen,
      uci,
      san: res.san,
      color,
      isCapture: res.isCapture,
      isCheck: res.isCheck,
    });
    cursor = res.fen;
  }

  if (snapshots.length < 18) {
    throw new Error('Selected GM game was too short to build challenges. Please try again.');
  }

  // Play as the winning side!
  const winnerColor: 'white' | 'black' = game.result === '0-1' ? 'black' : 'white';
  const winnerName = winnerColor === 'white' ? game.white_player ?? 'White' : game.black_player ?? 'Black';
  const loserName = winnerColor === 'white' ? game.black_player ?? 'Black' : game.white_player ?? 'White';

  // Pick 5 interesting middlegame/attacking moves played by the winning GM (favoring captures/checks/active moves)
  const winnerMoves = snapshots
    .map((s, idx) => ({ ...s, idx }))
    .filter((s) => s.color === winnerColor && s.idx >= 12 && s.idx < snapshots.length - 1);

  const scored = winnerMoves.map((m) => ({
    ...m,
    priority: (m.isCheck ? 3 : 0) + (m.isCapture ? 2 : 0) + (m.idx >= 18 ? 1 : 0),
  }));
  const chosen: typeof scored = [];
  const stepGap = Math.max(2, Math.floor(winnerMoves.length / 5));
  for (let slot = 0; slot < 5 && chosen.length < 5; slot++) {
    const start = slot * stepGap;
    const end = Math.min(scored.length, start + stepGap);
    const bucket = scored.slice(start, end).sort((a, b) => b.priority - a.priority);
    if (bucket[0] && !chosen.some((c) => c.idx === bucket[0]!.idx)) {
      chosen.push(bucket[0]!);
    }
  }
  chosen.sort((a, b) => a.idx - b.idx);

  const introFen = snapshots[Math.min(11, snapshots.length - 1)]!.fenAfter;
  const steps: LessonStep[] = [
    {
      id: `${topic.id}-intro`,
      kind: 'explain',
      title: `${game.white_player ?? 'White'} vs. ${game.black_player ?? 'Black'}`,
      fen: introFen,
      coachText: `${game.opening ?? 'Grandmaster Game'}${game.eco ? ` (${game.eco})` : ''}${
        game.event ? ` · ${game.event}` : ''
      }. Play as ${winnerName} (${winnerColor === 'white' ? 'White' : 'Black'}) against ${loserName} and try to find ${chosen.length} key winning moves!`,
    },
    ...chosen.map((m, i): LessonStep => {
      const prevMove = snapshots[m.idx - 1];
      const moveNumber = Math.floor(m.idx / 2) + 1;
      return {
        id: `${topic.id}-step-${m.idx}`,
        kind: 'challenge',
        title: `Move ${moveNumber} · Find ${winnerName.split(',')[0]}’s Move`,
        fen: prevMove ? prevMove.fenBefore : m.fenBefore,
        setupMove: prevMove?.uci,
        coachText: `${winnerColor === 'white' ? 'White' : 'Black'} to move (Challenge ${i + 1}/${chosen.length}). What did the Grandmaster play here?`,
        solution: [m.uci],
        hint: `Look closely at the piece on ${m.uci.slice(0, 2).toUpperCase()}.`,
        wrongText: `Not the move played in the game! Look for ${winnerName.split(',')[0]}’s strongest active idea.`,
        successText: `Spot on! ${winnerName.split(',')[0]} played ${m.san} and went on to win (${game.result}).`,
      };
    }),
  ];

  return {
    id: `live-${topic.id}`,
    track: 'advanced',
    order: 1,
    title: topic.title,
    subtitle: `${game.white_player ?? 'White'} vs. ${game.black_player ?? 'Black'} · ${game.opening ?? 'Elite Game'}`,
    durationMin: 4,
    orientation: winnerColor,
    takeaways: [
      `Game: ${game.white_player ?? 'White'} (${Math.round(game.white_elo ?? 0)}) vs. ${game.black_player ?? 'Black'} (${Math.round(game.black_elo ?? 0)}).`,
      `Opening: ${game.opening ?? 'Standard'}${game.eco ? ` (${game.eco})` : ''} — Result: ${game.result}.`,
      'Tap "New Live Set" to load a completely different game from the 158,000+ GM database!',
    ],
    steps,
  };
}

/**
 * Generates an interactive ECO Opening Repertoire lesson straight from
 * github.com/lichess-org/chess-openings (CC0 TSV — zero rate limits!).
 */
async function buildEcoRepertoireLesson(topic: LiveLessonTopic): Promise<ChessLesson> {
  const vol = topic.ecoVolume ?? 'c';
  const url = `${OPENINGS_RAW_BASE}/${vol}.tsv`;
  let tsv = tsvCache.get(vol);
  if (!tsv) {
    tsv = await fetchText(url, 'text/plain');
    tsvCache.set(vol, tsv);
  }

  const lines = tsv.split(/\r?\n/).slice(1);
  const needle = topic.query.toLowerCase();
  const matches = lines
    .map((line) => line.split('\t'))
    .filter((cols) => cols.length >= 3 && (cols[1] ?? '').toLowerCase().includes(needle))
    .map((cols) => ({ eco: cols[0]!, name: cols[1]!, pgn: cols[2]! }));

  if (matches.length === 0) {
    throw new Error(`No ECO repertoire lines found for ${topic.title}.`);
  }

  // Prefer a crisp 4–8 move mainline so the interactive lesson feels punchy and rewarding
  const ideal = matches.filter((m) => {
    const tokens = m.pgn.replace(/\d+\.\s*/g, '').trim().split(/\s+/).filter(Boolean);
    return tokens.length >= 6 && tokens.length <= 14;
  });
  const pool = ideal.length > 0 ? ideal : matches;
  const chosen = pool[Math.floor(Math.random() * Math.min(pool.length, 20))]!;

  const parsed = parsePgnGame(`[Event "${chosen.name}"]\n[ECO "${chosen.eco}"]\n[Result "*"]\n\n${chosen.pgn} *`);
  if (parsed.moves.length < 4) {
    throw new Error(`Line for ${chosen.name} was too short.`);
  }

  const uciLine = parsed.moves.map((m) => m.uci);
  const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const playerColor: 'white' | 'black' =
    topic.title.toLowerCase().includes('sicilian') ||
    topic.title.toLowerCase().includes('caro') ||
    topic.title.toLowerCase().includes('king’s indian') ||
    topic.title.toLowerCase().includes('nimzo')
      ? 'black'
      : 'white';

  const firstMove = parsed.moves[0]!;
  const playerSequence = playerColor === 'white' ? uciLine : uciLine.slice(1);
  const startStepFen = playerColor === 'white' ? startFen : firstMove.fenBefore;

  const targetMove = parsed.moves[parsed.moves.length - 1]!;
  const steps: LessonStep[] = [
    {
      id: `${topic.id}-intro`,
      kind: 'explain',
      title: `${chosen.name} (${chosen.eco})`,
      fen: targetMove.fenAfter,
      coachText: `Official CC0 ECO Opening Line: ${chosen.pgn}. First study the target setup, then play through the ${playerColor === 'white' ? 'White' : 'Black'} moves from move 1!`,
      arrows: [
        {
          orig: targetMove.from,
          dest: targetMove.to,
          brush: 'best',
        },
      ],
    },
    {
      id: `${topic.id}-drill`,
      kind: 'challenge',
      title: `Play the ${chosen.eco} Mainline`,
      fen: startStepFen,
      setupMove: playerColor === 'black' ? firstMove.uci : undefined,
      coachText: `Execute the classic ${chosen.name} moves as ${playerColor === 'white' ? 'White' : 'Black'}! Use Hint anytime if you forget the next book move.`,
      solution: playerSequence,
      hint: `Start with ${playerSequence[0]!.slice(0, 2).toUpperCase()} → ${playerSequence[0]!.slice(2, 4).toUpperCase()}.`,
      wrongText: `Not the ${chosen.eco} book move — try again or tap Hint for a clue!`,
      successText: `Repertoire mastered! You completed ${chosen.name} (${chosen.eco}) cleanly.`,
    },
  ];

  return {
    id: `live-${topic.id}`,
    track: 'fundamentals',
    order: 1,
    title: topic.title,
    subtitle: `${chosen.name} (${chosen.eco})`,
    durationMin: 2,
    orientation: playerColor,
    takeaways: [
      `ECO Line (${chosen.eco}): ${chosen.pgn}`,
      'Sourced live from the open-source CC0 Lichess chess-openings repository on GitHub.',
      'Tap "New Live Set" to drill a different variation of this opening!',
    ],
    steps,
  };
}

/**
 * Unified entry point that builds a fresh interactive `ChessLesson` from whichever
 * public source backs the selected topic.
 */
export async function buildLiveLessonForTopic(topic: LiveLessonTopic): Promise<ChessLesson> {
  switch (topic.kind) {
    case 'gm-game':
      return buildGmMasterclassLesson(topic);
    case 'eco-repertoire':
      return buildEcoRepertoireLesson(topic);
    case 'opening-tag':
    case 'theme':
    default:
      return buildPuzzleBasedLesson(topic);
  }
}
