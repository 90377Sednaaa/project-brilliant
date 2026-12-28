/**
 * Splits arbitrary coach text into natural, speakable chunks for chunked neural TTS.
 *
 * Goals:
 *  - Keep every chunk at or below ~220 characters so synthesis latency stays bounded.
 *  - Split on sentence boundaries (`.?!` + whitespace), newlines, then `;`/`:`/`,`/spaces
 *    only for sentences that are still too long.
 *  - Never split inside chess notation (SAN/UCI like `Qxd5+`, `O-O`, `e2e4`, move numbers
 *    like `12.`), decimals (`1.5`), or common abbreviations (`e.g.`, `i.e.`).
 *  - Preserve punctuation and merge tiny fragments ("Yes!", "Exactly.") with a neighbour.
 */

export const SPEECH_CHUNK_MAX_CHARS = 220;

/** Shorter cap for the very first chunk so local neural TTS starts playing faster. */
export const SPEECH_FIRST_CHUNK_MAX_CHARS = 88;

/** Fragments shorter than this (characters) are merged with an adjacent chunk. */
const TINY_FRAGMENT_CHARS = 24;

const ABBREVIATIONS = new Set([
  'e.g',
  'i.e',
  'eg',
  'ie',
  'vs',
  'etc',
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'st',
  'no',
  'approx',
  'cf',
  'fig',
  'ch',
  'vol',
  'pp',
  'p',
  'inc',
  'ltd',
  'jr',
  'sr',
  'u.s',
  'u.k',
  'a.m',
  'p.m',
]);

const CLOSING_CHARS = new Set(['"', "'", '”', '’', ')', ']', '}']);

function isNewSentenceStart(ch: string): boolean {
  if (!ch) return true;
  if (ch === '\n' || ch === '\r') return true;
  if (ch >= 'A' && ch <= 'Z') return true;
  if (ch >= '0' && ch <= '9') return true;
  return ch === '"' || ch === "'" || ch === '“' || ch === '‘' || ch === '(' || ch === '[' || ch === '¡' || ch === '¿';
}

function isLowerLetter(ch: string): boolean {
  return ch >= 'a' && ch <= 'z';
}

/**
 * Decides whether a single `.` at `dotIndex` ends a sentence.
 * `runEnd` is the index just past the punctuation run, `afterClosers` skips trailing quotes.
 */
function isSentencePeriod(text: string, dotIndex: number, runEnd: number, afterClosers: number): boolean {
  // Ellipsis ("...") or repeated punctuation always ends a sentence.
  if (runEnd - dotIndex > 1) return true;

  // Token immediately before the period (letters, digits and internal dots, e.g. "e.g").
  let wordStart = dotIndex;
  while (wordStart > 0 && /[A-Za-z0-9.]/.test(text[wordStart - 1]!)) wordStart--;
  const token = text.slice(wordStart, dotIndex);
  if (token) {
    const lower = token.toLowerCase();
    if (ABBREVIATIONS.has(lower)) return false;
    // Initials such as "J. Smith".
    if (token.length === 1 && /[A-Za-z]/.test(token)) return false;
    // Chess move number: "12. Nf3".
    if (/^\d+$/.test(token)) return false;
  }

  let m = afterClosers;
  while (m < text.length && (text[m] === ' ' || text[m] === '\t')) m++;
  if (m >= text.length) return true;
  const next = text[m]!;
  if (next === '\n' || next === '\r') return true;
  // "e.g. the move", "etc. and so on" — lowercase continuation is not a new sentence.
  if (isLowerLetter(next)) return false;
  if (isNewSentenceStart(next)) return true;
  return false;
}

function splitSentences(text: string): string[] {
  const out: string[] = [];
  const n = text.length;
  let start = 0;
  let i = 0;

  const push = (end: number) => {
    const piece = text.slice(start, end).trim();
    if (piece) out.push(piece);
  };

  while (i < n) {
    const ch = text[i]!;
    if (ch === '\n') {
      push(i);
      start = i + 1;
      i++;
      continue;
    }
    if (ch === '.' || ch === '!' || ch === '?') {
      let runEnd = i;
      while (runEnd < n && (text[runEnd] === '.' || text[runEnd] === '!' || text[runEnd] === '?')) runEnd++;
      let afterClosers = runEnd;
      while (afterClosers < n && CLOSING_CHARS.has(text[afterClosers]!)) afterClosers++;
      const next = afterClosers < n ? text[afterClosers]! : '';
      const followedBySpace = afterClosers >= n || /\s/.test(next);

      if (followedBySpace) {
        let boundary = false;
        if (ch === '.') {
          boundary = isSentencePeriod(text, i, runEnd, afterClosers);
        } else {
          // `!`/`?`: only a boundary when what follows looks like a new sentence.
          // This keeps chess annotations like "Qxd5! is winning" intact.
          let m = afterClosers;
          while (m < n && (text[m] === ' ' || text[m] === '\t')) m++;
          if (m >= n) boundary = true;
          else {
            const after = text[m]!;
            if (after === '\n' || after === '\r') boundary = true;
            else if (isNewSentenceStart(after) && !isLowerLetter(after)) boundary = true;
          }
        }
        if (boundary) {
          push(afterClosers);
          let m = afterClosers;
          while (m < n && (text[m] === ' ' || text[m] === '\t')) m++;
          start = m;
          i = m;
          continue;
        }
      }
      i = runEnd;
      continue;
    }
    i++;
  }
  push(n);
  return out;
}

/** Splits `text` after each match of `separator`, keeping the separator on the left piece. */
function splitAfter(text: string, separator: RegExp): string[] {
  const parts: string[] = [];
  const re = new RegExp(separator.source, 'g');
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const end = match.index + match[0].length;
    const piece = text.slice(last, end).trim();
    if (piece) parts.push(piece);
    last = end;
    if (match[0].length === 0) re.lastIndex++;
  }
  const tail = text.slice(last).trim();
  if (tail) parts.push(tail);
  return parts;
}

function hardSplit(text: string, maxLen: number): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > maxLen) {
    let cut = rest.lastIndexOf(' ', maxLen);
    if (cut < Math.floor(maxLen * 0.4)) cut = maxLen;
    const piece = rest.slice(0, cut).trim();
    if (piece) out.push(piece);
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/**
 * Splits a single over-long sentence using progressively weaker break points:
 * 0 = `;`/`:`, 1 = `,`, 2 = whitespace, 3+ = hard cut at maxLen.
 */
function splitLongPart(part: string, maxLen: number, level: number): string[] {
  if (part.length <= maxLen) return [part];
  if (level === 0) return packParts(splitAfter(part, /[;:]\s+/), maxLen, 1);
  if (level === 1) return packParts(splitAfter(part, /,\s+/), maxLen, 2);
  if (level === 2) return packParts(splitAfter(part, /\s+/), maxLen, 3);
  return hardSplit(part, maxLen);
}

function packParts(parts: string[], maxLen: number, nextLevel: number): string[] {
  const out: string[] = [];
  let current = '';
  const flush = () => {
    if (current) {
      out.push(current);
      current = '';
    }
  };
  for (const raw of parts) {
    const part = raw.trim();
    if (!part) continue;
    if (part.length > maxLen) {
      flush();
      out.push(...splitLongPart(part, maxLen, nextLevel));
      continue;
    }
    if (!current) {
      current = part;
      continue;
    }
    if (current.length + 1 + part.length <= maxLen) {
      current = `${current} ${part}`;
    } else {
      flush();
      current = part;
    }
  }
  flush();
  return out;
}

export function chunkTextForSpeech(
  text: string,
  maxLen: number = SPEECH_CHUNK_MAX_CHARS,
  firstChunkMaxLen?: number
): string[] {
  if (typeof text !== 'string') return [];
  const normalized = text.replace(/\r\n?/g, '\n').replace(/[ \t\f\v]+/g, ' ').trim();
  if (!normalized) return [];
  const limit = Math.max(40, Math.floor(maxLen));
  const firstLimit =
    typeof firstChunkMaxLen === 'number' && Number.isFinite(firstChunkMaxLen)
      ? Math.max(36, Math.min(limit, Math.floor(firstChunkMaxLen)))
      : limit;

  const units: string[] = [];
  let isFirstSentence = true;
  for (const sentence of splitSentences(normalized)) {
    const activeLimit = isFirstSentence ? firstLimit : limit;
    if (sentence.length > activeLimit) {
      const split = splitLongPart(sentence, activeLimit, 0);
      // If the opening clause was split short for TTFA, re-pack the remainder at the normal limit.
      if (isFirstSentence && firstLimit < limit && split.length > 1) {
        units.push(split[0]!);
        const rest = split.slice(1).join(' ');
        units.push(...(rest.length > limit ? splitLongPart(rest, limit, 0) : [rest]));
      } else {
        units.push(...split);
      }
    } else {
      units.push(sentence);
    }
    isFirstSentence = false;
  }

  const chunks: string[] = [];
  let current = '';
  for (const unit of units) {
    if (!current) {
      current = unit;
      continue;
    }
    const activeLimit = chunks.length === 0 ? firstLimit : limit;
    const tiny = unit.length < TINY_FRAGMENT_CHARS || current.length < TINY_FRAGMENT_CHARS;
    if (tiny && current.length + 1 + unit.length <= activeLimit) {
      current = `${current} ${unit}`;
    } else {
      chunks.push(current);
      current = unit;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
