import { ECO_OPENINGS } from './data/eco-openings.js';
import type { OpeningMatch } from './types.js';

interface TrieNode {
  opening?: { eco: string; name: string };
  children: Map<string, TrieNode>;
}

let cachedRoot: TrieNode | null = null;

function normalizeSanToken(token: string): string {
  const cleaned = token.trim().replace(/[!?+#]+$/g, '');
  if (cleaned === '0-0') return 'O-O';
  if (cleaned === '0-0-0') return 'O-O-O';
  return cleaned;
}

function getTrie(): TrieNode {
  if (cachedRoot) return cachedRoot;
  const root: TrieNode = { children: new Map() };
  for (const [eco, name, movesStr] of ECO_OPENINGS) {
    const tokens = movesStr.split(' ').filter(Boolean);
    let node = root;
    for (const raw of tokens) {
      const tok = normalizeSanToken(raw);
      let next = node.children.get(tok);
      if (!next) {
        next = { children: new Map() };
        node.children.set(tok, next);
      }
      node = next;
    }
    node.opening = { eco, name };
  }
  cachedRoot = root;
  return root;
}

/**
 * Matches a game's SAN move list against the offline CC0 ECO openings trie and returns
 * the deepest known named opening.
 */
export function matchOpening(sanMoves: string[]): OpeningMatch | null {
  const root = getTrie();
  let node: TrieNode | undefined = root;
  let best: OpeningMatch | null = null;

  for (let i = 0; i < sanMoves.length; i++) {
    const tok = normalizeSanToken(sanMoves[i] ?? '');
    node = node?.children.get(tok);
    if (!node) break;
    if (node.opening) {
      best = { eco: node.opening.eco, name: node.opening.name, ply: i + 1 };
    }
  }

  return best;
}

/**
 * Returns the maximum ply considered "book theory" for the given move list.
 */
export function getBookPlies(sanMoves: string[], maxBookPly = 16): number {
  const match = matchOpening(sanMoves);
  if (!match) return 0;
  return Math.min(match.ply, maxBookPly);
}
