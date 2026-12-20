'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BrilliantLogo } from './BrilliantLogo';
import { CloseIcon } from './NavIcons';

type DrawerPhase = 'closed' | 'entering' | 'open' | 'dragging' | 'dismissing' | 'closing';

export interface MobileNavItem<T extends string = string> {
  id: T;
  label: string;
  icon: React.ReactNode;
}

interface MobileNavDrawerProps<T extends string = string> {
  open: boolean;
  onClose: () => void;
  items: MobileNavItem<T>[];
  activeId: T;
  onSelect: (id: T) => void;
}

/**
 * Material 3 Modal Navigation Drawer with emphasized enter/exit motion,
 * pill active indicator, body scroll lock, and left-swipe drag-to-dismiss.
 */
export function MobileNavDrawer<T extends string>({
  open,
  onClose,
  items,
  activeId,
  onSelect,
}: MobileNavDrawerProps<T>) {
  const [phase, setPhase] = useState<DrawerPhase>(open ? 'entering' : 'closed');
  const [dragX, setDragX] = useState(0);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    lastX: number;
    lastTime: number;
    velocity: number;
  } | null>(null);
  const dragXRef = useRef(0);
  dragXRef.current = dragX;

  useEffect(() => {
    if (open) {
      setDragX(0);
      setPhase((prev) => (prev === 'closed' || prev === 'closing' || prev === 'dismissing' ? 'entering' : prev));
      return;
    }
    setPhase((prev) =>
      prev === 'closed' || prev === 'dismissing' || prev === 'closing' ? prev : 'closing'
    );
  }, [open]);

  // Transition entering -> open after entrance animation completes so cancelled swipes never replay it
  useEffect(() => {
    if (phase !== 'entering') return;
    const timer = window.setTimeout(() => {
      setPhase((prev) => (prev === 'entering' ? 'open' : prev));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'closing' && phase !== 'dismissing') return;
    const timer = window.setTimeout(() => {
      setPhase('closed');
      setDragX(0);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [phase]);

  const mounted = phase !== 'closed';

  useEffect(() => {
    if (!mounted) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mounted]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!mounted) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (phase === 'closing' || phase === 'dismissing') return;
    if ((e.target as HTMLElement).closest('button')) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocity: 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    if (dx > 0 && phase !== 'dragging') return;
    if (Math.abs(dx) > 6 && phase !== 'dragging') {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      setPhase('dragging');
    }
    const now = performance.now();
    const dt = Math.max(1, now - drag.lastTime);
    drag.velocity = (e.clientX - drag.lastX) / dt;
    drag.lastX = e.clientX;
    drag.lastTime = now;
    setDragX(Math.min(0, dx));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    if (phase !== 'dragging') return;
    if (dragXRef.current < -84 || drag.velocity < -0.45) {
      setPhase('dismissing');
      onClose();
    } else {
      setDragX(0);
      setPhase('open');
    }
  };

  const isEntering = phase === 'entering';
  const isDragging = phase === 'dragging';
  const isDismissing = phase === 'dismissing';
  const isClosing = phase === 'closing';
  const panelWidth = panelRef.current?.offsetWidth ?? 300;
  const scrimAlpha = isDragging ? Math.max(0.12, 1 + dragX / Math.max(200, panelWidth)) : undefined;

  let backdropClass = '';
  let backdropStyle: React.CSSProperties | undefined;
  if (isEntering) {
    backdropClass = 'pb-backdrop-enter';
  } else if (isDragging) {
    backdropStyle = { opacity: scrimAlpha };
  } else if (isDismissing) {
    backdropStyle = { opacity: 0, transition: 'opacity 190ms ease-in' };
  } else if (isClosing) {
    backdropClass = 'pb-backdrop-exit';
  }

  let panelClass = '';
  let panelStyle: React.CSSProperties | undefined;
  if (isEntering) {
    panelClass = 'pb-drawer-in';
  } else if (isDragging) {
    panelStyle = { transform: `translateX(${dragX}px)`, transition: 'none' };
  } else if (isDismissing) {
    panelStyle = {
      transform: 'translateX(-100%)',
      transition: 'transform 210ms var(--m3-ease-emphasized-accel)',
    };
  } else if (isClosing) {
    panelClass = 'pb-drawer-out';
  } else {
    panelStyle = {
      transform: 'translateX(0)',
      transition: 'transform 280ms var(--m3-ease-emphasized-decel)',
    };
  }

  return (
    <div
      className="fixed inset-0 z-50 md:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Navigation menu"
    >
      <button
        type="button"
        aria-label="Close navigation menu"
        onClick={onClose}
        style={backdropStyle}
        className={`absolute inset-0 bg-black/65 backdrop-blur-[2px] ${backdropClass}`}
      />
      <div
        ref={panelRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={panelStyle}
        className={`absolute inset-y-0 left-0 flex w-[84%] max-w-[320px] flex-col rounded-r-[28px] border-r border-white/10 bg-[#24221f] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-[16px_0_48px_rgba(0,0,0,0.58)] touch-pan-y ${panelClass}`}
      >
        <div className="flex items-center justify-between border-b border-white/8 px-5 py-3.5">
          <BrilliantLogo size={38} />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="pb-m3-state flex h-10 w-10 items-center justify-center rounded-full text-ink-muted hover:bg-white/[0.08] hover:text-ink"
          >
            <CloseIcon size={20} />
          </button>
        </div>

        <nav aria-label="Mobile menu navigation" className="pb-scroll flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {items.map((item) => {
            const active = activeId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`pb-m3-state flex min-h-[52px] w-full items-center gap-3.5 rounded-full px-4 text-left text-[15px] font-bold ${
                  active
                    ? 'bg-[#364429] text-[#d9f0ba]'
                    : 'text-ink-muted hover:bg-white/[0.06] hover:text-ink'
                }`}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center">{item.icon}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
