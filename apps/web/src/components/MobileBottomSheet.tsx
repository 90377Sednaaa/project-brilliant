'use client';

import React, { useEffect, useRef, useState } from 'react';
import { triggerHaptic } from '@/lib/haptics';
import { useMobileBack } from '@/lib/mobile-back';
import { CloseIcon } from './NavIcons';

type SheetPhase = 'closed' | 'entering' | 'open' | 'dragging' | 'dismissing' | 'closing';

interface MobileBottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  maxHeightClass?: string;
  /** Renders as a centered Material 3 dialog on `md+` screens while staying a bottom sheet on phones. */
  desktopModal?: boolean;
  /** Optional custom header slot replacing the default title row. */
  header?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Material 3 Modal Bottom Sheet with emphasized decelerate/accelerate motion,
 * dynamic drag handle, body scroll lock, scrim fade synced to drag distance,
 * and glitch-free drag-to-dismiss (from header OR top of scroll body).
 */
export function MobileBottomSheet({
  open,
  onClose,
  title,
  subtitle,
  maxHeightClass = 'max-h-[84dvh]',
  desktopModal = false,
  header,
  children,
}: MobileBottomSheetProps) {
  const [phase, setPhase] = useState<SheetPhase>(open ? 'entering' : 'closed');

  const backdropRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startY: number;
    lastY: number;
    lastTime: number;
    velocity: number;
    sheetHeight: number;
    fromScrollBody: boolean;
    engaged: boolean;
  } | null>(null);
  const dragYRef = useRef(0);
  const snapBackTimerRef = useRef<number | null>(null);

  const clearSnapBackTimer = () => {
    if (snapBackTimerRef.current !== null) {
      window.clearTimeout(snapBackTimerRef.current);
      snapBackTimerRef.current = null;
    }
  };

  const applyDragTransform = (y: number, sheetHeight?: number) => {
    clearSnapBackTimer();
    dragYRef.current = y;
    const sheet = sheetRef.current;
    if (sheet) {
      sheet.style.transition = 'none';
      sheet.style.willChange = 'transform';
      sheet.style.transform = `translate3d(0, ${y}px, 0)`;
    }
    const backdrop = backdropRef.current;
    if (backdrop) {
      const h = sheetHeight ?? sheet?.offsetHeight ?? 420;
      backdrop.style.transition = 'none';
      backdrop.style.opacity = String(
        Math.max(0.12, 1 - Math.max(0, y) / Math.max(260, h))
      );
    }
  };

  const resetDragTransform = () => {
    clearSnapBackTimer();
    dragYRef.current = 0;
    const sheet = sheetRef.current;
    if (sheet) {
      sheet.style.transition = '';
      sheet.style.willChange = '';
      sheet.style.transform = '';
    }
    const backdrop = backdropRef.current;
    if (backdrop) {
      backdrop.style.transition = '';
      backdrop.style.opacity = '';
    }
  };

  const snapBackFromDrag = () => {
    clearSnapBackTimer();
    dragYRef.current = 0;
    const sheet = sheetRef.current;
    const backdrop = backdropRef.current;
    if (sheet) {
      sheet.style.transition = 'transform 260ms var(--m3-ease-emphasized-decel)';
      sheet.style.transform = 'translate3d(0, 0, 0)';
    }
    if (backdrop) {
      backdrop.style.transition = 'opacity 220ms ease-out';
      backdrop.style.opacity = '1';
    }
    setPhase('open');
    snapBackTimerRef.current = window.setTimeout(() => {
      snapBackTimerRef.current = null;
      resetDragTransform();
    }, 270);
  };

  useEffect(() => () => clearSnapBackTimer(), []);

  // Open / close lifecycle driven by the `open` prop
  useEffect(() => {
    if (open) {
      resetDragTransform();
      setPhase((prev) => (prev === 'closed' || prev === 'closing' || prev === 'dismissing' ? 'entering' : prev));
      return;
    }
    setPhase((prev) =>
      prev === 'closed' || prev === 'dismissing' || prev === 'closing' ? prev : 'closing'
    );
  }, [open]);

  // Transition entering -> open after entrance animation completes so cancelled drags never replay it
  useEffect(() => {
    if (phase !== 'entering') return;
    const timer = window.setTimeout(() => {
      setPhase((prev) => (prev === 'entering' ? 'open' : prev));
    }, 390);
    return () => window.clearTimeout(timer);
  }, [phase]);

  // Unmount cleanly after exit or drag-dismiss transition completes
  useEffect(() => {
    if (phase !== 'closing' && phase !== 'dismissing') return;
    const timer = window.setTimeout(() => {
      setPhase('closed');
      resetDragTransform();
    }, 220);
    return () => window.clearTimeout(timer);
  }, [phase]);

  const mounted = phase !== 'closed';

  // Lock page scroll while sheet is mounted. On the 100dvh mobile app shell
  // (where window.scrollY === 0 and the viewport doesn't overflow), avoid mutating
  // `body.style.position = 'fixed'` so opening a sheet never triggers a full-page reflow.
  useEffect(() => {
    if (!mounted) return;
    const scrollY = window.scrollY;
    const { body, documentElement: docEl } = document;
    const isFixedViewportShell = scrollY === 0 && docEl.scrollHeight <= window.innerHeight + 2;
    const prevBodyOverflow = body.style.overflow;
    const prevDocOverflow = docEl.style.overflow;
    const prevDocOverscroll = docEl.style.overscrollBehavior;

    docEl.style.overflow = 'hidden';
    docEl.style.overscrollBehavior = 'none';
    body.style.overflow = 'hidden';

    if (isFixedViewportShell) {
      return () => {
        docEl.style.overflow = prevDocOverflow;
        docEl.style.overscrollBehavior = prevDocOverscroll;
        body.style.overflow = prevBodyOverflow;
      };
    }

    const prevBodyPosition = body.style.position;
    const prevBodyTop = body.style.top;
    const prevBodyLeft = body.style.left;
    const prevBodyRight = body.style.right;
    const prevBodyWidth = body.style.width;
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';

    return () => {
      docEl.style.overflow = prevDocOverflow;
      docEl.style.overscrollBehavior = prevDocOverscroll;
      body.style.overflow = prevBodyOverflow;
      body.style.position = prevBodyPosition;
      body.style.top = prevBodyTop;
      body.style.left = prevBodyLeft;
      body.style.right = prevBodyRight;
      body.style.width = prevBodyWidth;
      window.scrollTo(0, scrollY);
    };
  }, [mounted]);

  // Native back gesture dismisses the open sheet before navigating.
  useMobileBack(() => {
    onClose();
    return true;
  }, open);

  // React attaches touchmove listeners passively at the root, so preventDefault()
  // inside the React handler is ignored. Attach a non-passive listener directly
  // to the scroll body so pulling the sheet down doesn't fight page scrolling.
  useEffect(() => {
    const el = scrollRef.current;
    if (!mounted || !el) return;
    const onNativeTouchMove = (e: TouchEvent) => {
      const drag = dragStateRef.current;
      if (!drag || !drag.fromScrollBody) return;
      if (drag.engaged) {
        if (e.cancelable) e.preventDefault();
        return;
      }
      const touch = Array.from(e.touches).find((t) => t.identifier === drag.pointerId);
      if (!touch) return;
      const dy = touch.clientY - drag.startY;
      if (dy > 6 && el.scrollTop <= 0 && e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchmove', onNativeTouchMove, { passive: false });
    return () => el.removeEventListener('touchmove', onNativeTouchMove);
  }, [mounted]);

  // Dismiss on Escape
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

  const beginDismissFromDrag = () => {
    clearSnapBackTimer();
    triggerHaptic('light');
    setPhase('dismissing');
    onClose();
  };

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (phase === 'closing' || phase === 'dismissing') return;
    if ((e.target as HTMLElement).closest('button')) return;
    if (desktopModal && typeof window !== 'undefined' && window.innerWidth >= 768) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointers
    }
    const now = performance.now();
    dragStateRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      lastY: e.clientY,
      lastTime: now,
      velocity: 0,
      sheetHeight: sheetRef.current?.offsetHeight ?? 420,
      fromScrollBody: false,
      engaged: true,
    };
    setPhase('dragging');
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.fromScrollBody || drag.pointerId !== e.pointerId) return;
    const now = performance.now();
    const dt = Math.max(1, now - drag.lastTime);
    drag.velocity = (e.clientY - drag.lastY) / dt;
    drag.lastY = e.clientY;
    drag.lastTime = now;
    const dy = e.clientY - drag.startY;
    applyDragTransform(dy < 0 ? Math.max(-28, dy * 0.14) : dy, drag.sheetHeight);
  };

  const handleHeaderPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.fromScrollBody || drag.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    const threshold = Math.min(110, drag.sheetHeight * 0.28);
    if (dragYRef.current > threshold || drag.velocity > 0.45) {
      beginDismissFromDrag();
    } else {
      snapBackFromDrag();
    }
  };

  // Allow pulling the sheet down smoothly from the scroll body when scrolled to the very top
  const handleBodyTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (phase === 'closing' || phase === 'dismissing') return;
    if (desktopModal && typeof window !== 'undefined' && window.innerWidth >= 768) return;
    const scroller = scrollRef.current;
    if (!scroller || scroller.scrollTop > 0) return;
    const touch = e.touches[0];
    if (!touch) return;
    const now = performance.now();
    dragStateRef.current = {
      pointerId: touch.identifier,
      startY: touch.clientY,
      lastY: touch.clientY,
      lastTime: now,
      velocity: 0,
      sheetHeight: sheetRef.current?.offsetHeight ?? 420,
      fromScrollBody: true,
      engaged: false,
    };
  };

  const handleBodyTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || !drag.fromScrollBody) return;
    const touch = Array.from(e.touches).find((t) => t.identifier === drag.pointerId);
    if (!touch) return;
    const scroller = scrollRef.current;
    const dy = touch.clientY - drag.startY;
    if (!drag.engaged) {
      if (dy <= 6 || (scroller && scroller.scrollTop > 0)) {
        if (dy < -4) dragStateRef.current = null;
        return;
      }
      drag.engaged = true;
      setPhase('dragging');
    }
    if (e.cancelable) e.preventDefault();
    const now = performance.now();
    const dt = Math.max(1, now - drag.lastTime);
    drag.velocity = (touch.clientY - drag.lastY) / dt;
    drag.lastY = touch.clientY;
    drag.lastTime = now;
    applyDragTransform(dy < 0 ? 0 : dy, drag.sheetHeight);
  };

  const handleBodyTouchEnd = () => {
    const drag = dragStateRef.current;
    if (!drag || !drag.fromScrollBody) return;
    dragStateRef.current = null;
    if (!drag.engaged) return;
    const threshold = Math.min(110, drag.sheetHeight * 0.28);
    if (dragYRef.current > threshold || drag.velocity > 0.45) {
      beginDismissFromDrag();
    } else {
      snapBackFromDrag();
    }
  };

  const isEntering = phase === 'entering';
  const isDragging = phase === 'dragging';
  const isDismissing = phase === 'dismissing';
  const isClosing = phase === 'closing';

  let backdropStyle: React.CSSProperties | undefined;
  let backdropAnimClass = '';
  if (isEntering) {
    backdropAnimClass = 'pb-backdrop-enter';
  } else if (isDragging) {
    backdropStyle = { opacity: 1 };
  } else if (isDismissing) {
    backdropStyle = { opacity: 0, transition: 'opacity 190ms ease-in' };
  } else if (isClosing) {
    backdropAnimClass = 'pb-backdrop-exit';
  }

  let sheetStyle: React.CSSProperties | undefined;
  let sheetAnimClass = '';
  if (isEntering) {
    sheetAnimClass = 'pb-sheet-enter';
  } else if (isDragging) {
    sheetStyle = {
      transform: `translate3d(0, ${dragYRef.current}px, 0)`,
      transition: 'none',
    };
  } else if (isDismissing) {
    sheetStyle = {
      transform: 'translate3d(0, 100%, 0)',
      transition: 'transform 200ms var(--m3-ease-emphasized-accel)',
    };
  } else if (isClosing) {
    sheetAnimClass = 'pb-sheet-exit';
  }

  return (
    <div
      ref={backdropRef}
      role="dialog"
      aria-modal="true"
      aria-label={title ?? 'Sheet'}
      onClick={onClose}
      style={backdropStyle}
      className={`fixed inset-0 z-50 flex items-end justify-center bg-black/72 md:backdrop-blur-[2px] ${
        desktopModal ? 'md:items-center md:p-4' : ''
      } ${backdropAnimClass}`}
    >
      <div
        ref={sheetRef}
        onClick={(e) => e.stopPropagation()}
        style={sheetStyle}
        className={`flex w-full flex-col overflow-hidden rounded-t-[28px] border-t border-white/[0.11] bg-[#282623] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] shadow-[0_-16px_48px_rgba(0,0,0,0.62)] ${maxHeightClass} ${
          desktopModal
            ? 'pb-sheet-desktop-dialog md:max-w-[440px] md:rounded-[28px] md:border md:border-white/[0.12] md:pl-0 md:pr-0 md:shadow-[0_24px_64px_rgba(0,0,0,0.68)]'
            : ''
        } ${sheetAnimClass}`}
      >
        {/* Material 3 drag handle & header */}
        <div
          onPointerDown={handleHeaderPointerDown}
          onPointerMove={handleHeaderPointerMove}
          onPointerUp={handleHeaderPointerUp}
          onPointerCancel={handleHeaderPointerUp}
          className="shrink-0 touch-none select-none"
        >
          <div
            className={`flex justify-center pt-3 pb-2 ${desktopModal ? 'md:hidden' : ''}`}
            aria-hidden="true"
          >
            <span
              className={`h-1 rounded-full transition-[width,background-color] duration-150 ${
                isDragging ? 'w-11 bg-white/55' : 'w-8 bg-white/30'
              }`}
            />
          </div>

          {header ? (
            header
          ) : title ? (
            <div className="flex items-center justify-between gap-2 border-b border-white/8 px-5 pb-3 pt-0.5 md:pt-3.5">
              <div className="min-w-0">
                <h2 className="truncate text-[16px] font-extrabold tracking-[-0.015em] text-ink">
                  {title}
                </h2>
                {subtitle && (
                  <p className="mt-0.5 truncate text-[12px] font-medium text-ink-muted">
                    {subtitle}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="pb-m3-state flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-dim hover:bg-white/[0.08] hover:text-ink"
              >
                <CloseIcon size={20} />
              </button>
            </div>
          ) : null}
        </div>

        <div
          ref={scrollRef}
          onTouchStart={handleBodyTouchStart}
          onTouchMove={handleBodyTouchMove}
          onTouchEnd={handleBodyTouchEnd}
          onTouchCancel={handleBodyTouchEnd}
          className={`pb-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(0.875rem+env(safe-area-inset-bottom))] ${
            desktopModal ? 'md:pb-3.5' : ''
          }`}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
