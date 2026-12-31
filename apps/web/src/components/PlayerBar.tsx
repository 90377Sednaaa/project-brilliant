'use client';

import React from 'react';
import { getPieceAssetUrl, type Color, type PieceRole, type PieceSetId, type PlayerInfo } from '@project-brilliant/chess-core';
import { Clock } from 'lucide-react';

interface PlayerBarProps {
  player: PlayerInfo;
  color: Color;
  pieceSetId: PieceSetId;
  capturedPieces?: Array<Exclude<PieceRole, 'king'>>;
  materialAdvantage?: number;
  clockSec?: number;
  isActive?: boolean;
  accuracy?: number;
  isWinner?: boolean;
  avatar?: React.ReactNode;
  /** Compact 28px single-row layout for zero-scroll mobile Game Review. */
  compact?: boolean;
  /** Rotate 180deg so an opponent sitting across the table reads the bar right-side-up. */
  mirrored?: boolean;
}

const ROLE_TO_CODE: Record<Exclude<PieceRole, 'king'>, string> = {
  pawn: 'P',
  knight: 'N',
  bishop: 'B',
  rook: 'R',
  queen: 'Q',
};

function getInitials(name: string): string {
  const clean = name.replace(/[^\p{L}\p{N}\s_-]/gu, ' ').trim();
  if (!clean) return '?';
  const parts = clean.split(/[\s_-]+/).filter(Boolean);
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

export function formatClock(sec?: number): string {
  if (sec === undefined || !Number.isFinite(sec)) return '--:--';
  const clamped = Math.max(0, sec);
  const totalTenths = Math.floor(clamped * 10 + 1e-9);
  const totalSecs = Math.floor(totalTenths / 10);
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  if (clamped < 20) {
    const tenths = totalTenths % 10;
    return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const PlayerBar = React.memo(function PlayerBar({
  player,
  color,
  pieceSetId,
  capturedPieces = [],
  materialAdvantage = 0,
  clockSec,
  isActive = false,
  accuracy,
  isWinner = false,
  avatar,
  compact = false,
  mirrored = false,
}: PlayerBarProps) {
  const capturedColor = color === 'white' ? 'b' : 'w';
  const lowTime = isActive && clockSec !== undefined && clockSec < 20;
  const criticalTime = isActive && clockSec !== undefined && clockSec < 10;
  const initials = getInitials(player.name);

  if (compact) {
    return (
      <div data-player-bar="true" className={`flex h-7 w-full shrink-0 items-center justify-between gap-2${mirrored ? ' rotate-180' : ''}`}>
        <div className="flex min-w-0 items-center gap-1.5">
          {avatar ? (
            <div
              className={`h-5 w-5 shrink-0 overflow-hidden rounded-[5px] border ${
                isActive ? 'border-[#81b64c]' : 'border-white/10'
              }`}
            >
              {avatar}
            </div>
          ) : (
            <div
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border text-[11px] font-extrabold leading-none ${
                isActive
                  ? 'border-[#81b64c] ' +
                    (color === 'white'
                      ? 'bg-[#f0ece2] text-[#262421]'
                      : 'bg-[#2d2b28] text-[#f3f0e9]')
                  : color === 'white'
                    ? 'border-[#d8d2c6] bg-[#f0ece2] text-[#262421]'
                    : 'border-[#4a4640] bg-[#2d2b28] text-[#f3f0e9]'
              }`}
            >
              {initials}
            </div>
          )}
          <span className="truncate text-[12px] font-bold leading-none text-ink">
            {player.name}
          </span>
          {player.rating !== undefined && (
            <span className="shrink-0 text-[11px] font-semibold tabular-nums text-ink-muted">
              ({player.rating})
            </span>
          )}
          {isWinner && (
            <span className="inline-flex shrink-0 items-center rounded-[4px] bg-[#4f7f24] px-1 py-[1px] text-[11px] font-extrabold tracking-[0.04em] text-white">
              WIN
            </span>
          )}
          {accuracy !== undefined && (
            <span className="inline-flex shrink-0 items-center rounded-[4px] bg-[#1c3432] px-1 py-[1px] font-mono text-[11px] font-bold tabular-nums text-[#8df5ed]">
              {accuracy.toFixed(1)}%
            </span>
          )}
          {materialAdvantage > 0 && (
            <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums text-[#a9d874]">
              +{materialAdvantage}
            </span>
          )}
        </div>
        {clockSec !== undefined && (
          <div
            className={`flex shrink-0 items-center gap-1 rounded-[5px] border px-1.5 py-[2px] font-mono text-[11.5px] font-bold tabular-nums leading-none ${
              lowTime
                ? 'border-[#b54540] bg-[#8a2c29] text-white'
                : isActive
                  ? color === 'white'
                    ? 'border-[#d8d2c6] bg-[#f0eee9] text-[#24221f]'
                    : 'border-[#4d4943] bg-[#302e2b] text-[#f4f1ea]'
                  : 'border-white/8 bg-[#24221f] text-ink-muted'
            } ${criticalTime ? 'pb-clock-pulse' : ''}`}
          >
            <Clock size={11} className={isActive ? 'opacity-80' : 'opacity-55'} />
            <span>{formatClock(clockSec)}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div data-player-bar="true" className={`flex h-[50px] shrink-0 items-center justify-between gap-3${mirrored ? ' rotate-180' : ''}`}>
      <div className="flex items-center gap-2.5 min-w-0">
        {/* Flat portrait or initials tile */}
        {avatar ? (
          <div
            className={`h-9 w-9 shrink-0 overflow-hidden rounded-[7px] border-2 transition-colors ${
              isActive ? 'border-[#81b64c]' : 'border-white/10'
            }`}
          >
            {avatar}
          </div>
        ) : (
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[7px] border-2 text-[13px] font-extrabold tracking-tight transition-colors ${
              isActive
                ? 'border-[#81b64c] ' +
                  (color === 'white'
                    ? 'bg-[#f0ece2] text-[#262421]'
                    : 'bg-[#2d2b28] text-[#f3f0e9]')
                : color === 'white'
                  ? 'border-[#d8d2c6] bg-[#f0ece2] text-[#262421]'
                  : 'border-[#4a4640] bg-[#2d2b28] text-[#f3f0e9]'
            }`}
          >
            {initials}
          </div>
        )}

        <div className="flex min-w-0 flex-col justify-center">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[15px] font-bold leading-none text-ink">
              {player.name}
            </span>
            {player.rating !== undefined && (
              <span className="shrink-0 text-[13px] font-semibold leading-none text-ink-muted tabular-nums">
                ({player.rating})
              </span>
            )}
            {isWinner && (
              <span className="inline-flex shrink-0 items-center rounded-[5px] bg-[#4f7f24] px-1.5 py-[2px] text-[11px] font-extrabold tracking-[0.05em] text-white">
                WIN
              </span>
            )}
            {accuracy !== undefined && (
              <span className="inline-flex shrink-0 items-center rounded-[5px] bg-[#1c3432] px-1.5 py-[2px] font-mono text-[11px] font-bold text-[#8df5ed] tabular-nums">
                {accuracy.toFixed(1)}%
              </span>
            )}
          </div>

          {(capturedPieces.length > 0 || materialAdvantage > 0) && (
            <div className="mt-1 flex h-[20px] flex-nowrap items-center gap-1 overflow-hidden">
              {capturedPieces.length > 0 && (
                <span className="inline-flex shrink-0 items-center gap-0 rounded-[5px] bg-white/[0.04] px-1 py-0.5">
                  {capturedPieces.slice(0, 15).map((role, idx) => (
                    <img
                      key={`${role}-${idx}`}
                      src={getPieceAssetUrl(pieceSetId, `${capturedColor}${ROLE_TO_CODE[role]}`)}
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                      className="-ml-1 h-[18px] w-[18px] shrink-0 first:ml-0"
                    />
                  ))}
                </span>
              )}
              {materialAdvantage > 0 && (
                <span className="ml-1 shrink-0 font-mono text-[12px] font-bold leading-none tabular-nums text-[#a9d874]">
                  +{materialAdvantage}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {clockSec !== undefined && (
        <div
          className={`flex min-w-[86px] items-center justify-end gap-1.5 rounded-[8px] px-2.5 py-1.5 font-mono text-[15.5px] font-bold tabular-nums shrink-0 border transition-colors ${
            lowTime
              ? 'border-[#b54540] bg-[#8a2c29] text-white'
              : isActive
                ? color === 'white'
                  ? 'border-[#d8d2c6] bg-[#f0eee9] text-[#24221f]'
                  : 'border-[#4d4943] bg-[#302e2b] text-[#f4f1ea]'
                : 'border-white/8 bg-[#24221f] text-ink-muted'
          } ${criticalTime ? 'pb-clock-pulse' : ''}`}
        >
          <Clock size={15} className={isActive ? 'opacity-80' : 'opacity-55'} />
          <span>{formatClock(clockSec)}</span>
        </div>
      )}
    </div>
  );
});
