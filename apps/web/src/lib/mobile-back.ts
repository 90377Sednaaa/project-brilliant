'use client';

import { useEffect, useRef } from 'react';

type BackHandler = () => boolean | void;

const handlers: BackHandler[] = [];

/**
 * Register a back handler on a LIFO stack. The returned function unregisters it.
 * Handlers run top-most first and consume the back press by returning `true`.
 */
export function registerBackHandler(handler: BackHandler): () => void {
  handlers.push(handler);
  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    const idx = handlers.lastIndexOf(handler);
    if (idx !== -1) handlers.splice(idx, 1);
  };
}

/**
 * Run registered handlers from most-recently-registered to oldest.
 * Returns `true` as soon as one consumes the press.
 */
export function runBackHandlers(): boolean {
  for (let i = handlers.length - 1; i >= 0; i -= 1) {
    const handler = handlers[i];
    if (!handler) continue;
    try {
      if (handler() === true) return true;
    } catch {
      // Never let a failing handler block the system back gesture.
    }
  }
  return false;
}

/**
 * React hook: registers `handler` while `active` is true, always invoking the
 * latest closure without re-registering on every render.
 */
export function useMobileBack(handler: BackHandler, active = true): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  useEffect(() => {
    if (!active) return;
    return registerBackHandler(() => handlerRef.current());
  }, [active]);
}
