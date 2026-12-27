'use client';

import React, { useEffect } from 'react';
import { getPieceAssetUrl, type Color, type PieceSetId, type PromotionPiece } from '@project-brilliant/chess-core';
import { CloseIcon } from './NavIcons';

export interface PromotionPickerProps {
  color: Color;
  pieceSetId: PieceSetId;
  /** Destination square (e.g. "e8") to anchor the picker directly on the promotion file. */
  square?: string;
  orientation?: Color;
  onPick: (piece: PromotionPiece) => void;
  onCancel: () => void;
}

const CHOICES: Array<{ id: PromotionPiece; label: string; code: string; shortcut: string }> = [
  { id: 'q', label: 'Queen', code: 'Q', shortcut: 'Q' },
  { id: 'r', label: 'Rook', code: 'R', shortcut: 'R' },
  { id: 'b', label: 'Bishop', code: 'B', shortcut: 'B' },
  { id: 'n', label: 'Knight', code: 'N', shortcut: 'N' },
];

export function PromotionPicker({
  color,
  pieceSetId,
  square,
  orientation,
  onPick,
  onCancel,
}: PromotionPickerProps) {
  const prefix = color === 'white' ? 'w' : 'b';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
        return;
      }
      const lower = e.key.toLowerCase();
      if (lower === 'q' || lower === 'r' || lower === 'b' || lower === 'n') {
        e.preventDefault();
        onPick(lower);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onPick, onCancel]);

  let anchoredCol: number | null = null;
  let isTopEdge = true;
  if (square && square.length >= 2 && orientation) {
    const file = square.toLowerCase().charCodeAt(0) - 97;
    const rank = Number(square[1]) - 1;
    if (file >= 0 && file <= 7 && rank >= 0 && rank <= 7) {
      anchoredCol = orientation === 'white' ? file : 7 - file;
      isTopEdge = (orientation === 'white' && rank === 7) || (orientation === 'black' && rank === 0);
    }
  }

  if (anchoredCol !== null) {
    const orderedChoices = isTopEdge ? CHOICES : [...CHOICES].reverse();
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Choose promotion piece"
        onClick={onCancel}
        className="absolute inset-0 z-30 rounded-[7px] bg-black/28"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            left: `clamp(6px, ${anchoredCol * 12.5}%, calc(87.5% - 6px))`,
            width: '12.5%',
            ...(isTopEdge ? { top: 0 } : { bottom: 0 }),
          }}
          className="pb-promo-card absolute flex flex-col overflow-hidden rounded-[6px] border border-white/20 bg-[#f4f1ea] shadow-[0_10px_28px_rgba(0,0,0,0.55)]"
        >
          {!isTopEdge && (
            <button
              type="button"
              onClick={onCancel}
              aria-label="Cancel promotion"
              className="flex min-h-[44px] w-full items-center justify-center bg-[#262421] text-ink-muted hover:bg-[#35322e] hover:text-ink md:h-7 md:min-h-0"
            >
              <CloseIcon size={14} />
            </button>
          )}
          {orderedChoices.map((choice) => (
            <button
              key={choice.id}
              type="button"
              autoFocus={choice.id === 'q'}
              onClick={() => onPick(choice.id)}
              aria-label={`Promote to ${choice.label}`}
              title={`${choice.label} (${choice.shortcut})`}
              className="flex aspect-square w-full items-center justify-center p-[6%] transition-colors hover:bg-[#d8e8c0] focus-visible:bg-[#d8e8c0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4f7f24]"
            >
              <img
                src={getPieceAssetUrl(pieceSetId, `${prefix}${choice.code}`)}
                alt=""
                draggable={false}
                className="h-full w-full select-none object-contain"
              />
            </button>
          ))}
          {isTopEdge && (
            <button
              type="button"
              onClick={onCancel}
              aria-label="Cancel promotion"
              className="flex min-h-[44px] w-full items-center justify-center bg-[#262421] text-ink-muted hover:bg-[#35322e] hover:text-ink md:h-7 md:min-h-0"
            >
              <CloseIcon size={14} />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose promotion piece"
      onClick={onCancel}
      className="pb-fade-in absolute inset-0 z-30 flex items-center justify-center rounded-[7px] bg-black/62 p-3 md:backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="pb-panel pb-promo-card w-full max-w-[330px] rounded-[12px] p-3"
      >
        <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
          <span className="text-[12.5px] font-extrabold tracking-[-0.01em] text-ink">
            Promote pawn to
          </span>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel promotion"
            className="pb-btn-secondary relative flex h-6 w-6 items-center justify-center rounded-[6px] text-ink-muted before:absolute before:-inset-2.5 before:content-[''] hover:text-ink"
          >
            <CloseIcon size={15} />
          </button>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {CHOICES.map((choice, idx) => (
            <button
              key={choice.id}
              type="button"
              autoFocus={idx === 0}
              onClick={() => onPick(choice.id)}
              className="group flex flex-col items-center gap-1 rounded-[8px] border border-white/10 bg-[#302d29] p-2 transition-colors hover:border-[#81b64c] hover:bg-[#2a3323]"
            >
              <img
                src={getPieceAssetUrl(pieceSetId, `${prefix}${choice.code}`)}
                alt=""
                draggable={false}
                className="h-14 w-14 transition-transform duration-150 group-hover:scale-105"
              />
              <span className="text-[11px] font-bold text-ink-muted group-hover:text-ink">
                {choice.label}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
