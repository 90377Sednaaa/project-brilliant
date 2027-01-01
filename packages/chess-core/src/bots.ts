import { Chess } from 'chessops/chess';
import { chessgroundDests } from 'chessops/compat';
import { parseFen } from 'chessops/fen';
import { BOT_ROSTER } from './data/bot-roster.js';
import { resolveLegalUciMove } from './session.js';
import type {
  BotBanterTrigger,
  BotEngine,
  BotProfile,
  BotRecord,
  BotStars,
  BotStatsMap,
  BotTierId,
  Color,
  EngineAdapter,
  EngineLine,
  EngineScore,
} from './types.js';

export { BOT_ROSTER };

export interface BotTierMeta {
  id: BotTierId;
  label: string;
  eloRange: string;
}

export const BOT_TIERS: BotTierMeta[] = [
  { id: 'beginner', label: 'Beginner', eloRange: '250–650' },
  { id: 'intermediate', label: 'Intermediate', eloRange: '750–1300' },
  { id: 'advanced', label: 'Advanced', eloRange: '1400–1950' },
  { id: 'master', label: 'Master', eloRange: '2050–2550' },
  { id: 'engine', label: 'Engine', eloRange: '2650–3200' },
];

/**
 * Computes stars earned for defeating a bot based on total hints + undos used:
 * - 3 stars: 0 hints & 0 undos
 * - 2 stars: 1–2 hints/undos
 * - 1 star: 3+ hints/undos
 */
export function computeBotWinStars(hintsUsed: number, undosUsed: number): 1 | 2 | 3 {
  const totalAssists = Math.max(0, hintsUsed) + Math.max(0, undosUsed);
  if (totalAssists === 0) return 3;
  if (totalAssists <= 2) return 2;
  return 1;
}

/**
 * Returns a bot's best earned star rating (0–3), migrating legacy beaten flags cleanly.
 */
export function getBotBestStars(record?: BotRecord): BotStars {
  if (!record) return 0;
  if (typeof record.bestStars === 'number' && Number.isFinite(record.bestStars)) {
    const n = Math.floor(record.bestStars);
    if (n >= 3) return 3;
    if (n === 2) return 2;
    if (n === 1) return 1;
    return 0;
  }
  if (record.beatenChallenge) return 3;
  if (record.beatenFriendly) return 2;
  return 0;
}

export function getBotTierStarSummary(
  tierId: BotTierId,
  stats: BotStatsMap
): { earned: number; max: number; beaten: number; total: number } {
  const bots = BOT_ROSTER.filter((b) => b.tier === tierId);
  let earned = 0;
  let beaten = 0;
  for (const bot of bots) {
    const stars = getBotBestStars(stats[bot.id]);
    earned += stars;
    if (stars > 0) beaten++;
  }
  return { earned, max: bots.length * 3, beaten, total: bots.length };
}

export function getTotalBotStars(
  stats: BotStatsMap
): { earned: number; max: number; beaten: number; total: number } {
  let earned = 0;
  let beaten = 0;
  for (const bot of BOT_ROSTER) {
    const stars = getBotBestStars(stats[bot.id]);
    earned += stars;
    if (stars > 0) beaten++;
  }
  return { earned, max: BOT_ROSTER.length * 3, beaten, total: BOT_ROSTER.length };
}

export const BOT_MAP: Record<string, BotProfile> = Object.fromEntries(
  BOT_ROSTER.map((bot) => [bot.id, bot])
);

export function getBotProfile(id: string): BotProfile {
  return BOT_MAP[id] ?? BOT_MAP['clara'] ?? BOT_ROSTER[0]!;
}

function getAllLegalMoves(fen: string): string[] {
  const setupRes = parseFen(fen);
  if (!setupRes.isOk) return [];
  const posRes = Chess.fromSetup(setupRes.value);
  if (!posRes.isOk) return [];
  const pos = posRes.value;
  const dests = chessgroundDests(pos) as Map<string, string[]>;
  const out: string[] = [];

  for (const [orig, targets] of dests.entries()) {
    const file = orig.charCodeAt(0) - 97;
    const rank = Number(orig[1]) - 1;
    const sq = rank * 8 + file;
    const isPawn = pos.board.getRole(sq) === 'pawn';
    for (const dest of targets) {
      const destRank = Number(dest[1]);
      const raw = isPawn && (destRank === 1 || destRank === 8) ? `${orig}${dest}q` : `${orig}${dest}`;
      const resolved = resolveLegalUciMove(pos, raw);
      if (resolved) out.push(resolved.displayUci);
    }
  }
  return out;
}

function normalizeCandidateUci(fen: string, rawUci: string): string | null {
  const setupRes = parseFen(fen);
  if (!setupRes.isOk) return null;
  const posRes = Chess.fromSetup(setupRes.value);
  if (!posRes.isOk) return null;
  const resolved = resolveLegalUciMove(posRes.value, rawUci);
  return resolved ? resolved.displayUci : null;
}

function scoreToMoverCp(score: EngineScore, mover: Color): number {
  const sign = mover === 'white' ? 1 : -1;
  if (score.type === 'mate') {
    const mateVal = score.value * sign;
    if (mateVal === 0) return 0;
    const mag = 3000 - Math.min(20, Math.abs(mateVal)) * 50;
    return mateVal > 0 ? mag : -mag;
  }
  return score.value * sign;
}

function pickWeightedIndex(weights: number[], rng: () => number): number {
  const total = weights.reduce((acc, w) => acc + w, 0);
  if (!Number.isFinite(total) || total <= 0) return 0;
  let r = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i]!;
    if (r <= 0) return i;
  }
  return weights.length - 1;
}

/**
 * Selects a legal opening-book move for the bot when still within `bookDepth`.
 */
export function pickBookMove(
  profile: BotProfile,
  fen: string,
  moveHistoryUci: string[],
  rng: () => number = Math.random
): string | null {
  if (!profile.bookLines || profile.bookLines.length === 0) return null;
  const ply = moveHistoryUci.length;
  if (ply >= profile.bookDepth) return null;

  const candidates = new Set<string>();
  for (const line of profile.bookLines) {
    if (line.length <= ply) continue;
    let matches = true;
    for (let i = 0; i < ply; i++) {
      if ((moveHistoryUci[i] ?? '').toLowerCase() !== (line[i] ?? '').toLowerCase()) {
        matches = false;
        break;
      }
    }
    if (!matches) continue;
    const raw = line[ply];
    if (!raw) continue;
    const legal = normalizeCandidateUci(fen, raw);
    if (legal) candidates.add(legal);
  }

  const list = Array.from(candidates);
  if (list.length === 0) return null;
  const idx = Math.floor(rng() * list.length);
  return list[Math.min(list.length - 1, Math.max(0, idx))] ?? null;
}

/**
 * Chooses a move from Stockfish MultiPV lines using the bot's blunder rate and
 * temperature (softmax over centipawn loss). Always returns a legal UCI move.
 */
export function selectHumanizedMove(
  profile: BotProfile,
  fen: string,
  lines: EngineLine[],
  rng: () => number = Math.random
): string {
  const legalMoves = getAllLegalMoves(fen);
  const sideToMove: Color = fen.split(' ')[1] === 'b' ? 'black' : 'white';

  const seen = new Set<string>();
  const validCandidates: Array<{ uci: string; cp: number }> = [];
  for (const line of [...lines].sort((a, b) => a.multipv - b.multipv)) {
    const first = line.pv[0];
    if (!first) continue;
    const uci = normalizeCandidateUci(fen, first);
    if (!uci || seen.has(uci)) continue;
    seen.add(uci);
    validCandidates.push({ uci, cp: scoreToMoverCp(line.score, sideToMove) });
  }

  if (validCandidates.length === 0) {
    return legalMoves[0] ?? '';
  }

  // Sort strongest to weakest from mover's perspective
  validCandidates.sort((a, b) => b.cp - a.cp);

  if (profile.blunderRate <= 0 && profile.temperatureCp <= 0) {
    return validCandidates[0]!.uci;
  }

  const temp = Math.max(10, profile.temperatureCp);

  // Blunder roll: occasionally make a suboptimal or casual mistake for lower Elo bots
  if (profile.blunderRate > 0 && rng() < profile.blunderRate) {
    if (profile.rating < 600 && legalMoves.length > 1 && rng() < 0.35) {
      const idx = Math.floor(rng() * legalMoves.length);
      return legalMoves[Math.min(legalMoves.length - 1, Math.max(0, idx))]!;
    }
    if (validCandidates.length > 1) {
      const rest = validCandidates.slice(1);
      const bestRestCp = rest[0]!.cp;
      const weights = rest.map((c) => Math.exp(Math.max(-20, (c.cp - bestRestCp) / temp)));
      return rest[pickWeightedIndex(weights, rng)]!.uci;
    }
  }

  // Softmax sample across ranked engine candidates
  const bestCp = validCandidates[0]!.cp;
  const weights = validCandidates.map((c) => Math.exp(Math.max(-20, (c.cp - bestCp) / temp)));
  return validCandidates[pickWeightedIndex(weights, rng)]!.uci;
}

export function pickBotBanter(
  profile: BotProfile,
  trigger: BotBanterTrigger,
  rng: () => number = Math.random
): string {
  const pool = profile.banter[trigger];
  if (!pool || pool.length === 0) return profile.tagline;
  const idx = Math.floor(rng() * pool.length);
  return pool[Math.min(pool.length - 1, Math.max(0, idx))] ?? profile.tagline;
}

/**
 * Default zero-bloat BotEngine backed by client-side Stockfish + opening books +
 * humanized MultiPV sampling.
 */
export class HumanizedStockfishBot implements BotEngine {
  constructor(
    readonly profile: BotProfile,
    private engine: EngineAdapter,
    private rng: () => number = Math.random
  ) {}

  async init(): Promise<void> {
    await this.engine.init();
  }

  async selectMove(fen: string, moveHistoryUci: string[], signal?: AbortSignal): Promise<string> {
    if (signal?.aborted) throw new Error('Bot move cancelled');
    const bookMove = pickBookMove(this.profile, fen, moveHistoryUci, this.rng);
    if (bookMove) return bookMove;

    const useNativeUciElo = this.profile.rating >= 1320 && this.profile.rating <= 3190;
    const res = await this.engine.analyze({
      fen,
      depth: this.profile.searchDepth,
      multiPv: useNativeUciElo && this.profile.blunderRate === 0 && this.profile.temperatureCp === 0
        ? 1
        : this.profile.multiPv,
      skillLevel: useNativeUciElo ? this.profile.skillLevel : 20,
      limitStrength: useNativeUciElo,
      uciElo: useNativeUciElo ? this.profile.rating : undefined,
      signal,
    });
    if (signal?.aborted) throw new Error('Bot move cancelled');

    // When Stockfish's native UCI_LimitStrength / UCI_Elo produced a legal bestmove,
    // honor it directly (respecting any optional blunder roll for lower-master humanized bots).
    if (useNativeUciElo && res.bestMoveUci) {
      const normalized = normalizeCandidateUci(fen, res.bestMoveUci);
      if (normalized) {
        if (this.profile.blunderRate <= 0 || this.rng() >= this.profile.blunderRate) {
          return normalized;
        }
      }
    }

    return selectHumanizedMove(this.profile, fen, res.lines, this.rng);
  }

  dispose(): void {
    this.engine.dispose();
  }
}
