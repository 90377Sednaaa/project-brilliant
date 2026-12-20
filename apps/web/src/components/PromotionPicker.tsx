'use client';

import React, { useEffect } from 'react';
import { getPieceAssetUrl, type Color, type PieceSetId, type PromotionPiece } from '@project-brilliant/chess-core';
import { CloseIcon } from './NavIcons';

interface PromotionPickerProps {
  color: Color;
  pieceSetId: PieceSetId;
  onPick: (piece: PromotionPiece) => void;
  onCancel: () => void;
}

const CHOICES: Array<{ id: PromotionPiece; label: string; code: string; shortcut: string }> = [
  { id: 'q', label: 'Queen', code: 'Q', shortcut: 'Q' },
  { id: 'r', label: 'Rook', code: 'R', shortcut: 'R' },
  { id: 'b', label: 'Bishop', code: 'B', shortcut: 'B' },
  { id: 'n', label: 'Knight', code: 'N', shortcut: 'N' },
];

export function PromotionPicker({ color, pieceSetId, onPick, onCancel }: PromotionPickerProps) {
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose promotion piece"
      onPointerDown={onCancel}
      className="pb-fade-in absolute inset-0 z-30 flex items-center justify-center rounded-[7px] bg-black/62 p-3 md:backdrop-blur-[2px]"
    >
      <div
        onPointerDown={(e) => e.stopPropagation()}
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
            className="pb-btn-secondary flex h-6 w-6 items-center justify-center rounded-[6px] text-ink-muted hover:text-ink"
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
              <span className="text-[10.5px] font-bold text-ink-muted group-hover:text-ink">
                {choice.label}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
