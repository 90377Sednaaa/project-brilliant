'use client';

import React, { useEffect, useRef } from 'react';
import { CLASSIFICATION_META, type AnalyzedMove, type Color, type ParsedMove } from '@project-brilliant/chess-core';
import { ClassificationBadge } from './ClassificationBadge';

interface MoveListProps {
  moves: ParsedMove[];
  analyzedByPly: Map<number, AnalyzedMove>;
  currentPly: number;
  onSelectPly: (ply: number) => void;
  result?: string;
}

const WHITE_FIGURINES: Record<string, string> = {
  K: '♔',
  Q: '♕',
  R: '♖',
  B: '♗',
  N: '♘',
};

const BLACK_FIGURINES: Record<string, string> = {
  K: '♚',
  Q: '♛',
  R: '♜',
  B: '♝',
  N: '♞',
};

function renderFigurineSan(san: string, color: Color): React.ReactNode {
  const first = san[0];
  if (!first || !(first in WHITE_FIGURINES)) return san;
  const glyph = color === 'white' ? WHITE_FIGURINES[first] : BLACK_FIGURINES[first];
  return (
    <>
      <span aria-hidden="true" className="mr-[2px] text-[16px] leading-none align-[-1px]">
        {glyph}
      </span>
      <span>{san.slice(1)}</span>
    </>
  );
}

function formatElapsed(sec?: number): string {
  if (sec === undefined || !Number.isFinite(sec)) return '';
  if (sec < 10) return `${sec.toFixed(1)}s`;
  if (sec < 60) return `${Math.round(sec)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m${s > 0 ? s : ''}`;
}

/**
 * Chess.com-familiar two-column move list with figurine notation, alternating
 * dark rows, neutral active-ply highlight chip, classification badges, and elapsed-time bars.
 */
export function MoveList({
  moves,
  analyzedByPly,
  currentPly,
  onSelectPly,
  result,
}: MoveListProps) {
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    if (currentPly === 0) {
      scroller.scrollTop = 0;
      return;
    }
    const active = activeRef.current;
    if (!active) return;
    const raf = requestAnimationFrame(() => {
      const scrollerRect = scroller.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      if (activeRect.top < scrollerRect.top + 4) {
        scroller.scrollTop -= scrollerRect.top + 4 - activeRect.top;
      } else if (activeRect.bottom > scrollerRect.bottom - 4) {
        scroller.scrollTop += activeRect.bottom - scrollerRect.bottom + 4;
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [currentPly]);

  const rows: Array<{ moveNumber: number; white?: ParsedMove; black?: ParsedMove }> = [];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (!m) continue;
    if (m.color === 'white') {
      rows.push({ moveNumber: m.moveNumber, white: m });
    } else {
      const last = rows[rows.length - 1];
      if (last && last.moveNumber === m.moveNumber && !last.black) {
        last.black = m;
      } else {
        rows.push({ moveNumber: m.moveNumber, black: m });
      }
    }
  }

  let maxElapsed = 1;
  let hasClocks = false;
  for (const m of moves) {
    if (m.clockElapsedSec !== undefined && Number.isFinite(m.clockElapsedSec)) {
      hasClocks = true;
      if (m.clockElapsedSec > maxElapsed) maxElapsed = m.clockElapsedSec;
    }
  }

  const renderMoveCell = (move?: ParsedMove) => {
    if (!move) return <div className="flex-1" />;
    const active = move.ply === currentPly;
    const analyzed = analyzedByPly.get(move.ply);
    const classificationLabel = analyzed ? `, ${CLASSIFICATION_META[analyzed.classification].label}` : '';

    return (
      <button
        ref={active ? activeRef : undefined}
        type="button"
        onClick={() => onSelectPly(move.ply)}
        aria-current={active ? 'step' : undefined}
        aria-label={`Move ${move.moveNumber} ${move.color}: ${move.san}${classificationLabel}`}
        className={`group relative flex min-h-[40px] flex-1 items-center gap-2 rounded-[6px] border px-2.5 py-[6px] text-left transition-[background-color,border-color,color] duration-150 ${
          active
            ? 'pb-active-ply border-white/20 bg-[#524f49] text-white'
            : 'border-transparent text-[#dedad1] hover:bg-white/[0.065]'
        }`}
      >
        {active && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-[4px] left-0 w-[2.5px] rounded-r-full bg-[#81b64c]"
          />
        )}
        {analyzed ? (
          <ClassificationBadge classification={analyzed.classification} size="sm" animate={active} />
        ) : (
          <span aria-hidden="true" className="h-[22px] w-[22px] shrink-0" />
        )}
        <span className={`truncate text-[14.5px] leading-tight tracking-[-0.015em] tabular-nums ${active ? 'font-extrabold' : 'font-semibold'}`}>
          {renderFigurineSan(move.san, move.color)}
        </span>
      </button>
    );
  };

  const showResult = Boolean(result && result !== '*' && rows.length > 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.05] px-3.5 pt-2 pb-1.5">
        <span className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-dim">
          Moves
        </span>
        <span className="font-mono text-[10.5px] font-semibold tabular-nums text-ink-dim">
          {rows.length} {rows.length === 1 ? 'move' : 'moves'}
        </span>
      </div>
      <div
        ref={scrollerRef}
        className="pb-move-scroll overscroll-contain relative flex-1 overflow-y-auto px-3.5 py-1.5"
      >
        {rows.length === 0 ? (
          <div className="px-4 py-8 text-center text-[13px] text-ink-muted">
            No moves in this position yet. Use the board or Import Hub to load a game.
          </div>
        ) : (
          <div className="space-y-[2px]">
            {rows.map((row, idx) => {
              const wClk = row.white?.clockElapsedSec;
              const bClk = row.black?.clockElapsedSec;
              const wValid = wClk !== undefined && Number.isFinite(wClk);
              const bValid = bClk !== undefined && Number.isFinite(bClk);
              const rowKey = row.white?.ply ?? row.black?.ply ?? `${row.moveNumber}-${idx}`;
              return (
                <div
                  key={rowKey}
                  className={`flex items-center gap-1 rounded-[5px] px-1 py-[3px] ${
                    idx % 2 === 0 ? 'bg-[#2b2926]' : 'bg-[#262421]'
                  }`}
                >
                  <span className="w-7 shrink-0 text-center font-mono text-[12px] font-bold tabular-nums text-ink-dim">
                    {row.moveNumber}.
                  </span>
                  <div className="flex min-w-0 flex-1 items-center gap-1">
                    {renderMoveCell(row.white)}
                    {renderMoveCell(row.black)}
                  </div>
                  {hasClocks && (
                    <div
                      title="Time spent on each move (White above, Black below)"
                      aria-hidden="true"
                      className="hidden w-[54px] shrink-0 flex-col items-end justify-center gap-[3px] pl-1 pr-0.5 sm:flex"
                    >
                      <div className="flex h-[11px] w-full items-center justify-end gap-1">
                        {wValid && (
                          <>
                            <span
                              className="h-[4px] rounded-full bg-[#d9d4c9]"
                              style={{
                                width:
                                  wClk > 0
                                    ? `${Math.max(4, Math.min(26, (wClk / maxElapsed) * 26))}px`
                                    : '0px',
                              }}
                            />
                            <span className="w-[27px] text-right font-mono text-[9.5px] font-semibold tabular-nums text-ink-dim">
                              {formatElapsed(wClk)}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="flex h-[11px] w-full items-center justify-end gap-1">
                        {bValid && (
                          <>
                            <span
                              className="h-[4px] rounded-full bg-[#6e685f]"
                              style={{
                                width:
                                  bClk > 0
                                    ? `${Math.max(4, Math.min(26, (bClk / maxElapsed) * 26))}px`
                                    : '0px',
                              }}
                            />
                            <span className="w-[27px] text-right font-mono text-[9.5px] font-semibold tabular-nums text-ink-dim">
                              {formatElapsed(bClk)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {showResult && (
              <div className="mt-1.5 flex items-center justify-center rounded-[5px] bg-[#1f1e1c] py-1.5 font-mono text-[12px] font-extrabold tracking-[0.06em] text-ink-muted">
                {result}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
