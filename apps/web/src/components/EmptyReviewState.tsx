'use client';

import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Download, Sparkles, Upload } from 'lucide-react';
import { RELEASES_PAGE_URL, REPO_URL } from '@/lib/app-update';
import { triggerHaptic } from '@/lib/haptics';
import { BrilliantLogo } from './BrilliantLogo';
import { HistoryIcon, PlayGlyphIcon } from './NavIcons';

export interface EmptyReviewStateProps {
  compact?: boolean;
  savedCount: number;
  onImportGame: () => void;
  onPlayBots: () => void;
  onOpenHistory: () => void;
  onLoadSample: () => void;
}

/**
 * Clean, zero-scroll Empty Review State shown when Game Review opens with no loaded game.
 * Gives direct entry points to Import a Game, Play vs Bots, Game History, or Try Sample Game.
 */
export function EmptyReviewState({
  compact = false,
  savedCount,
  onImportGame,
  onPlayBots,
  onOpenHistory,
  onLoadSample,
}: EmptyReviewStateProps) {
  const [isNative, setIsNative] = useState(false);

  useEffect(() => {
    setIsNative(Capacitor.isNativePlatform());
  }, []);

  return (
    <div
      data-empty-review="true"
      className={`flex w-full flex-col items-center ${
        compact
          ? 'h-full overflow-y-auto px-3 py-2.5 pb-[max(0.75rem,var(--pb-safe-bottom,env(safe-area-inset-bottom)))]'
          : 'min-h-[calc(100dvh-110px)] justify-center overflow-y-auto px-4 py-3 md:min-h-[calc(100dvh-2rem)] md:px-6 md:py-8'
      }`}
    >
      <div
        className={`relative my-auto w-full shrink-0 overflow-hidden rounded-[18px] border border-white/10 bg-[#262421] shadow-[0_24px_60px_rgba(0,0,0,0.45)] ${
          compact ? 'max-w-[380px] p-4 sm:p-5' : 'max-w-[540px] p-8'
        }`}
      >
        {/* Subtle decorative chess grid backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-10 grid h-36 w-36 grid-cols-4 opacity-[0.07] rotate-12"
        >
          {Array.from({ length: 16 }).map((_, idx) => {
            const dark = (Math.floor(idx / 4) + (idx % 4)) % 2 === 1;
            return (
              <span
                key={idx}
                className={dark ? 'bg-[#81b64c]' : 'bg-[#f1ede4]'}
              />
            );
          })}
        </div>

        <div className="relative flex flex-col items-center text-center">
          <div
            className={`flex items-center justify-center rounded-[16px] border border-white/10 bg-[#1e1d1a] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ${
              compact ? 'mb-2.5 h-12 w-12 sm:mb-3.5 sm:h-14 sm:w-14' : 'mb-3.5 h-16 w-16'
            }`}
          >
            <BrilliantLogo size={compact ? 34 : 44} compact />
          </div>

          {compact ? (
            <h2 className="text-[20px] font-extrabold tracking-[-0.025em] text-ink">
              No game loaded yet
            </h2>
          ) : (
            <h1 className="text-[25px] font-extrabold tracking-[-0.025em] text-ink">
              No game loaded yet
            </h1>
          )}
          <p
            className={`mt-1.5 max-w-[36ch] text-balance text-ink-muted ${
              compact ? 'text-[13px] leading-[1.45]' : 'text-[14px] leading-[1.55]'
            }`}
          >
            Import from Chess.com, Lichess, or PGN for local Stockfish review.
          </p>

          {/* Primary CTA */}
          <div className={`w-full ${compact ? 'mt-3 space-y-2 sm:mt-4 sm:space-y-2.5' : 'mt-6 space-y-3'}`}>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onImportGame();
              }}
              className="pb-btn-primary inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] px-5 py-3 text-[15.5px] font-black tracking-[-0.01em]"
            >
              <Upload size={18} strokeWidth={2.4} />
              <span>Import a Game</span>
            </button>

            {/* Secondary 2-up row */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onPlayBots();
                }}
                className="pb-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-3 py-2.5 text-[13.5px] font-bold"
              >
                <PlayGlyphIcon size={18} />
                <span>Play Bots</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onOpenHistory();
                }}
                className="pb-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-3 py-2.5 text-[13.5px] font-bold"
              >
                <HistoryIcon size={18} />
                <span>
                  History{savedCount > 0 ? ` (${savedCount})` : ''}
                </span>
              </button>
            </div>
          </div>

          {/* Subtle tertiary sample loader + repo/download links */}
          <div className={`flex w-full flex-wrap items-center justify-center gap-x-1 gap-y-1 border-t border-white/8 sm:gap-x-3 ${compact ? 'mt-3 pt-2.5 sm:mt-4 sm:pt-3' : 'mt-5 pt-4'}`}>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onLoadSample();
              }}
              aria-label="Try sample game"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[8px] px-2 py-1.5 text-[12px] font-bold text-ink-muted transition-colors hover:bg-white/[0.05] hover:text-ink sm:px-2.5 sm:text-[12.5px]"
            >
              <Sparkles size={14} className="text-[#81b64c]" />
              <span className="sm:hidden">Sample</span>
              <span className="hidden sm:inline">Try sample game</span>
            </button>
            {!isNative && (
              <>
                <span aria-hidden="true" className="hidden h-3.5 w-px bg-white/10 sm:inline-block" />
                <a
                  href={RELEASES_PAGE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[8px] px-2 py-1.5 text-[12px] font-bold text-[#a9d874] transition-colors hover:bg-[#2a3324] sm:px-2.5 sm:text-[12.5px]"
                >
                  <Download size={14} />
                  <span>Android APK</span>
                </a>
              </>
            )}
            <span aria-hidden="true" className="hidden h-3.5 w-px bg-white/10 sm:inline-block" />
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[8px] px-2 py-1.5 text-[12px] font-bold text-ink-muted transition-colors hover:bg-white/[0.05] hover:text-ink sm:px-2.5 sm:text-[12.5px]"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
              </svg>
              <span>GitHub</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
