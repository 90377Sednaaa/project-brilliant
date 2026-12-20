import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { ECO_OPENINGS } from './data/eco-openings.js';
import type { OpeningMatch } from './types.js';

export type ExplorerDatabase = 'masters' | 'lichess' | 'eco';

export interface ExplorerMoveStat {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  total: number;
  averageRating?: number;
  opening?: { eco: string; name: string };
  variationsCount?: number;
}

export interface ExplorerTopGame {
  id: string;
  white: { name: string; rating?: number };
  black: { name: string; rating?: number };
  winner: 'white' | 'black' | null;
  year?: number;
  month?: string;
}

export interface ExplorerResponse {
  white: number;
  draws: number;
  black: number;
  opening: { eco: string; name: string } | null;
  moves: ExplorerMoveStat[];
  topGames: ExplorerTopGame[];
}

interface ExplorerTrieNode {
  san?: string;
  opening?: { eco: string; name: string };
  variationsCount: number;
  children: Map<string, ExplorerTrieNode>;
}

let cachedExplorerTrie: ExplorerTrieNode | null = null;

function normalizeSanToken(token: string): string {
  const cleaned = token.trim().replace(/[!?+#]+$/g, '');
  if (cleaned === '0-0') return 'O-O';
  if (cleaned === '0-0-0') return 'O-O-O';
  return cleaned;
}

function getExplorerTrie(): ExplorerTrieNode {
  if (cachedExplorerTrie) return cachedExplorerTrie;
  const root: ExplorerTrieNode = { variationsCount: 0, children: new Map() };
  for (const [eco, name, movesStr] of ECO_OPENINGS) {
    const tokens = movesStr.split(' ').filter(Boolean);
    let node = root;
    node.variationsCount += 1;
    for (const raw of tokens) {
      const tok = normalizeSanToken(raw);
      let next = node.children.get(tok);
      if (!next) {
        next = { san: tok, variationsCount: 0, children: new Map() };
        node.children.set(tok, next);
      }
      next.variationsCount += 1;
      node = next;
    }
    node.opening = { eco, name };
  }
  cachedExplorerTrie = root;
  return root;
}

function normalizeCastlingUci(rawUci: string): string {
  const map: Record<string, string> = {
    e1h1: 'e1g1',
    e1a1: 'e1c1',
    e8h8: 'e8g8',
    e8a8: 'e8c8',
  };
  const base = rawUci.slice(0, 4);
  return map[base] ? `${map[base]}${rawUci.slice(4)}` : rawUci;
}

function findFirstDescendantOpening(node: ExplorerTrieNode): { eco: string; name: string } | undefined {
  if (node.opening) return node.opening;
  let bestChild: ExplorerTrieNode | undefined;
  for (const child of node.children.values()) {
    if (!bestChild || child.variationsCount > bestChild.variationsCount) {
      bestChild = child;
    }
  }
  return bestChild ? findFirstDescendantOpening(bestChild) : undefined;
}

/**
 * Walks the offline CC0 ECO trie along `sanMoves` and returns the deepest named opening
 * plus all known book continuations sorted by descendant variation count.
 */
export function getOfflineOpeningContinuations(
  sanMoves: readonly string[],
  currentFen: string
): { opening: OpeningMatch | null; moves: ExplorerMoveStat[] } {
  const root = getExplorerTrie();
  let node: ExplorerTrieNode | undefined = root;
  let bestOpening: OpeningMatch | null = null;

  for (let i = 0; i < sanMoves.length; i++) {
    const tok = normalizeSanToken(sanMoves[i] ?? '');
    node = node?.children.get(tok);
    if (!node) break;
    if (node.opening) {
      bestOpening = { eco: node.opening.eco, name: node.opening.name, ply: i + 1 };
    }
  }

  if (!node || node.children.size === 0) {
    return { opening: bestOpening, moves: [] };
  }

  const setupRes = parseFen(currentFen);
  const posRes = setupRes.isOk ? Chess.fromSetup(setupRes.value) : null;
  const pos = posRes && posRes.isOk ? posRes.value : null;

  const continuations: ExplorerMoveStat[] = [];
  for (const [sanKey, child] of node.children.entries()) {
    let uci = '';
    if (pos) {
      const move = parseSan(pos, sanKey);
      if (move && pos.isLegal(move)) {
        uci = normalizeCastlingUci(makeUci(move));
      } else {
        continue;
      }
    }
    const labelOpening = child.opening ?? findFirstDescendantOpening(child);
    continuations.push({
      uci,
      san: sanKey,
      white: 0,
      draws: 0,
      black: 0,
      total: child.variationsCount,
      variationsCount: child.variationsCount,
      opening: labelOpening,
    });
  }

  continuations.sort((a, b) => (b.variationsCount ?? 0) - (a.variationsCount ?? 0) || a.san.localeCompare(b.san));
  return { opening: bestOpening, moves: continuations };
}
