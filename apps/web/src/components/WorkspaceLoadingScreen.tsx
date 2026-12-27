'use client';

import React, { useEffect, useState } from 'react';
import { usePrefersReducedMotion } from '@/lib/use-reduced-motion';

/**
 * Workspace loading stage — a real 8x8 board where a white piece runs a closed,
 * legal loop across all 8 files and ranks. Each mount picks a random piece
 * (knight, bishop, rook, queen or king) with its own tour, motion style and
 * cadence; long loads hand the board to the next piece after every full loop.
 * Landings get the last-move highlight and leave a fading Brilliant-cyan
 * trail, so the board itself is the progress indicator.
 */

type PieceKind = 'knight' | 'bishop' | 'rook' | 'queen' | 'king';
type PieceMotion = 'jump' | 'glide' | 'step';

type Square = {
  name: string;
  file: number; // 0 = a .. 7 = h
  row: number; // 0 = rank 8 (top) .. 7 = rank 1 (bottom)
  index: number; // row * 8 + file
};

interface PieceRun {
  kind: PieceKind;
  label: string;
  image: string;
  motion: PieceMotion;
  /** Closed legal loop for this piece: every hop is legal and the last square returns to the first. */
  loop: readonly string[];
  /** Time between landings — always longer than the slowest move in the loop plus a short rest. */
  hopMs: number;
  /** Fixed move duration for jump/step pieces (glides scale with distance). */
  moveMs?: number;
  /** Composed still frame used for reduced-motion users. */
  staticTick: number;
}

const RUNS: readonly PieceRun[] = [
  {
    kind: 'knight',
    label: 'Knight',
    image: '/pieces/brilliant-hd/wN.webp',
    motion: 'jump',
    hopMs: 540,
    moveMs: 310,
    staticTick: 1,
    loop: ['e3', 'd5', 'f6', 'h5', 'g7', 'e8', 'c7', 'e6', 'd8', 'b7', 'a5', 'c6', 'a7', 'c8', 'd6', 'e4', 'c5', 'a4', 'b2', 'd1'],
  },
  {
    kind: 'bishop',
    label: 'Bishop',
    image: '/pieces/brilliant-hd/wB.webp',
    motion: 'glide',
    hopMs: 620,
    staticTick: 3,
    loop: ['a1', 'd4', 'a7', 'e3', 'h6', 'c1', 'f4', 'b8', 'e5'],
  },
  {
    kind: 'rook',
    label: 'Rook',
    image: '/pieces/brilliant-hd/wR.webp',
    motion: 'glide',
    hopMs: 650,
    staticTick: 3,
    loop: ['a1', 'h1', 'h4', 'd4', 'd8', 'a8', 'a5', 'e5', 'e1'],
  },
  {
    kind: 'queen',
    label: 'Queen',
    image: '/pieces/brilliant-hd/wQ.webp',
    motion: 'glide',
    hopMs: 680,
    staticTick: 2,
    loop: ['d1', 'd8', 'a5', 'e1', 'a1', 'h8', 'h1'],
  },
  {
    kind: 'king',
    label: 'King',
    image: '/pieces/brilliant-hd/wK.webp',
    motion: 'step',
    hopMs: 470,
    moveMs: 240,
    staticTick: 0,
    loop: ['d4', 'e5', 'f5', 'g5', 'g4', 'g3', 'f3', 'e3', 'd3'],
  },
];

/** Bishop still frame for reduced-motion users (central landing with a diagonal trail). */
const STATIC_RUN = 1;

interface ParsedRun extends PieceRun {
  path: [Square, ...Square[]];
  trailHops: number;
}

function parseSquare(name: string): Square {
  const file = name.charCodeAt(0) - 97;
  const row = 8 - Number(name[1]);
  return { name, file, row, index: row * 8 + file };
}

const PARSED = RUNS.map((run) => {
  const path = run.loop.map(parseSquare) as [Square, ...Square[]];
  return {
    ...run,
    path,
    // Short loops keep a shorter trail so the whole path never glows at once.
    trailHops: Math.min(5, Math.max(3, path.length - 3)),
  };
}) as [ParsedRun, ...ParsedRun[]];

const SQUARES = Array.from({ length: 64 }, (_, index) => {
  const row = Math.floor(index / 8);
  const file = index % 8;
  return { index, light: (file + (8 - row)) % 2 === 0 };
});

const TRAIL_ALPHA = 0.4;

/**
 * Cyan trail opacity for a path position at a given tick. Works across loop
 * boundaries: the square the piece just left keeps a full-strength cyan tint
 * under its last-move highlight, and each older square fades linearly until it
 * disappears after `trailHops`.
 */
function trailOpacityAt(pos: number, tick: number, len: number, trailHops: number): number {
  const lastVisit = pos + Math.floor((tick - pos) / len) * len;
  const age = tick - lastVisit;
  if (age < 1 || age > trailHops) return 0;
  const fade = 1 - (age - 1) / trailHops;
  return Math.round(TRAIL_ALPHA * fade * 100) / 100;
}

/** Gliding pieces scale their travel time with the distance of the move. */
function moveDurationMs(run: ParsedRun, from: Square, to: Square): number {
  if (run.motion !== 'glide') return run.moveMs ?? 300;
  const distance = Math.max(Math.abs(to.file - from.file), Math.abs(to.row - from.row));
  return Math.min(440, 190 + 36 * distance);
}

export function WorkspaceLoadingScreen() {
  const reducedMotion = usePrefersReducedMotion();
  const [step, setStep] = useState({ run: 0, tick: 0 });

  // Each mount picks a different piece and a random spot along its loop.
  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setStep({ run: STATIC_RUN, tick: PARSED[STATIC_RUN]?.staticTick ?? 0 });
      return;
    }
    const run = Math.floor(Math.random() * PARSED.length);
    const len = PARSED[run]?.path.length ?? 1;
    setStep({ run, tick: Math.floor(Math.random() * len) });
  }, []);

  // Advance one hop at the current piece's cadence; after a full loop, hand the board to the next piece.
  useEffect(() => {
    if (reducedMotion) return;
    const hopMs = PARSED[step.run]?.hopMs ?? 540;
    const id = window.setInterval(() => {
      setStep((prev) => {
        const len = PARSED[prev.run]?.path.length ?? 1;
        if (prev.tick + 1 >= len) {
          return { run: (prev.run + 1) % PARSED.length, tick: 0 };
        }
        return { run: prev.run, tick: prev.tick + 1 };
      });
    }, hopMs);
    return () => window.clearInterval(id);
  }, [reducedMotion, step.run]);

  const run = PARSED[step.run] ?? PARSED[0];
  const len = run.path.length;
  const currPos = ((step.tick % len) + len) % len;
  const prevPos = (currPos - 1 + len) % len;
  const curr = run.path[currPos] ?? run.path[0];
  const prev = run.path[prevPos] ?? run.path[0];
  const moveMs = moveDurationMs(run, prev, curr);

  const trail = new Map<number, number>();
  run.path.forEach((sq, pos) => {
    const opacity = trailOpacityAt(pos, step.tick, len, run.trailHops);
    if (opacity > 0) trail.set(sq.index, opacity);
  });

  const stepLabel = `${String(currPos + 1).padStart(2, '0')} / ${len}`;

  return (
    <div className="pb-loader">
      <div className="pb-loader-board" aria-hidden="true">
        <div className="pb-loader-grid">
          {SQUARES.map((sq) => {
            const isLast = sq.index === curr.index || sq.index === prev.index;
            const trailOpacity = trail.get(sq.index) ?? 0;
            return (
              <div
                key={sq.index}
                className={`pb-loader-sq ${sq.light ? 'pb-loader-sq-light' : 'pb-loader-sq-dark'}`}
              >
                {trailOpacity > 0 && (
                  <span className="pb-loader-trail" style={{ opacity: trailOpacity }} />
                )}
                {isLast && (
                  <span className={`pb-loader-last ${sq.light ? 'is-light' : 'is-dark'}`} />
                )}
                {sq.index === curr.index && (
                  <span
                    key={step.tick}
                    className="pb-loader-land"
                    style={{ animationDelay: `${Math.max(0, moveMs - 180)}ms` }}
                  />
                )}
              </div>
            );
          })}
        </div>
        <span
          key={run.kind}
          className="pb-loader-piece"
          data-motion={run.motion}
          style={{
            transform: `translate(${curr.file * 100}%, ${curr.row * 100}%)`,
            transitionDuration: `${moveMs}ms`,
          }}
        >
          <span
            key={`${run.kind}-${step.tick}`}
            className="pb-loader-piece-move"
            style={run.motion === 'glide' ? undefined : { animationDuration: `${moveMs}ms` }}
          >
            <img
              src={run.image}
              alt=""
              width={64}
              height={64}
              draggable={false}
              className={`pb-loader-piece-img${step.tick === 0 ? ' is-enter' : ''}`}
            />
          </span>
        </span>
      </div>

      <div className="pb-loader-copy" role="status" aria-live="polite">
        <p className="pb-loader-title">
          Loading workspace
          <span className="pb-loader-dots" aria-hidden="true">
            <i>.</i>
            <i>.</i>
            <i>.</i>
          </span>
        </p>
        <p className="pb-loader-readout" aria-hidden="true">
          <span className="pb-loader-coords">
            {run.label} {prev.name} → {curr.name}
          </span>
          <span className="pb-loader-sep" />
          <span className="pb-loader-step">{stepLabel}</span>
        </p>
      </div>
    </div>
  );
}
