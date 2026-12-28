'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useMobileBack } from '@/lib/mobile-back';
import { BackIcon, CloseIcon } from './NavIcons';

type PagePhase = 'closed' | 'open' | 'closing';

interface MobileFullPageProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  /** Accessible label for the back button on mobile. */
  backLabel?: string;
  /** Right-aligned header action slot (mobile). */
  headerRight?: React.ReactNode;
  /** Renders as a centered Material 3 dialog on `md+` screens while staying a full-screen page on phones. */
  desktopModal?: boolean;
  /** Extra classes for the scrollable body container. */
  bodyClassName?: string;
  children: React.ReactNode;
}

/**
 * Full-screen pushed page for mobile viewports (`<768px`) with a native 52px
 * top app bar (back chevron + title) and safe-area insets. Optionally renders
 * as a centered dialog on desktop (`md+`) when `desktopModal` is true.
 */
export function MobileFullPage({
  open,
  onClose,
  title,
  subtitle,
  backLabel,
  headerRight,
  desktopModal = false,
  bodyClassName = '',
  children,
}: MobileFullPageProps) {
  const [phase, setPhase] = useState<PagePhase>(open ? 'open' : 'closed');
  const swipeRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    triggered: boolean;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setPhase('open');
      return;
    }
    setPhase((prev) => (prev === 'closed' || prev === 'closing' ? prev : 'closing'));
  }, [open]);

  useEffect(() => {
    if (phase !== 'closing') return;
    const timer = window.setTimeout(() => setPhase('closed'), 170);
    return () => window.clearTimeout(timer);
  }, [phase]);

  const mounted = phase !== 'closed';
  const closing = phase === 'closing';

  useEffect(() => {
    if (!mounted) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mounted]);

  // Native back gesture closes the pushed page before navigating.
  useMobileBack(() => {
    onClose();
    return true;
  }, open);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!mounted) return null;

  const panelAnimClass = closing ? 'pb-page-exit' : 'pb-page-enter';
  const backdropAnimClass = closing ? 'pb-backdrop-exit' : 'pb-backdrop-enter';

  const handleEdgePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (closing) return;
    if (desktopModal && typeof window !== 'undefined' && window.innerWidth >= 768) return;
    if (e.clientX > 24) return;
    swipeRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      triggered: false,
    };
  };

  const handleEdgePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const swipe = swipeRef.current;
    if (!swipe || swipe.triggered || swipe.pointerId !== e.pointerId) return;
    const dx = e.clientX - swipe.startX;
    const dy = e.clientY - swipe.startY;
    if (dx > 72 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swipe.triggered = true;
      swipeRef.current = null;
      onClose();
    } else if (dx < -12 || (Math.abs(dy) > 24 && Math.abs(dx) < Math.abs(dy))) {
      swipeRef.current = null;
    }
  };

  const handleEdgePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (swipeRef.current?.pointerId === e.pointerId) {
      swipeRef.current = null;
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={desktopModal ? onClose : undefined}
      className={`fixed inset-0 z-50 flex flex-col ${
        desktopModal
          ? `md:items-center md:justify-center md:bg-black/65 md:p-4 md:backdrop-blur-[2px] ${backdropAnimClass}`
          : ''
      }`}
    >
      <div
        onClick={desktopModal ? (e) => e.stopPropagation() : undefined}
        onPointerDown={handleEdgePointerDown}
        onPointerMove={handleEdgePointerMove}
        onPointerUp={handleEdgePointerEnd}
        onPointerCancel={handleEdgePointerEnd}
        className={`flex h-full min-h-0 w-full flex-col bg-[#262421] ${
          desktopModal
            ? 'pb-page-desktop-dialog md:h-auto md:max-h-[84dvh] md:max-w-[440px] md:overflow-hidden md:rounded-[28px] md:border md:border-white/[0.12] md:shadow-[0_24px_64px_rgba(0,0,0,0.68)]'
            : ''
        } ${panelAnimClass}`}
      >
        <header className="shrink-0 border-b border-white/8 bg-[#22211f] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] md:pl-0 md:pr-0 md:pt-0">
          <div className="flex h-[52px] items-center justify-between gap-2 pl-2 pr-2 md:pl-5 md:pr-3">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                aria-label={backLabel ?? `Back from ${title}`}
                className={`pb-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink active:bg-white/10 ${
                  desktopModal ? 'md:hidden' : ''
                }`}
              >
                <BackIcon size={22} />
              </button>
              <div className="min-w-0">
                <h2 className="truncate text-[18px] font-extrabold leading-tight tracking-[-0.02em] text-ink md:text-[16px]">
                  {title}
                </h2>
                {subtitle && (
                  <p className="truncate text-[11.5px] font-medium text-ink-muted">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              {headerRight}
              {desktopModal && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={`Close ${title}`}
                  className="pb-m3-state hidden h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-dim hover:bg-white/[0.08] hover:text-ink md:flex"
                >
                  <CloseIcon size={20} />
                </button>
              )}
            </div>
          </div>
        </header>

        <div
          className={`pb-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:pl-0 md:pr-0 ${bodyClassName}`}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
