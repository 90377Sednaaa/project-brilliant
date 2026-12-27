'use client';

import React, { useEffect, useRef, useState } from 'react';
import { getPieceAssetUrl, type PieceSetId } from '@project-brilliant/chess-core';
import type { PieceAnimationFeel, PieceAnimationPreset } from '@/lib/piece-animations';

interface PieceAnimationPreviewProps {
  enabled: boolean;
  preset: PieceAnimationPreset;
  feel: PieceAnimationFeel;
  lightSquare: string;
  darkSquare: string;
  lastMoveLight: string;
  lastMoveDark: string;
  coordLight: string;
  coordDark: string;
  pieceSetId: PieceSetId;
  /** Increment to force an immediate replay (e.g. when selecting a radio option or slider). */
  replayKey: number;
}

const PREVIEW_DIAG_SQUARES = Math.SQRT2 * 2; // a1 <-> c3 = 2.8284 squares

/**
 * Chess.com-style 3x3 live preview board for Piece Animations.
 * Mirrors the real board VFX + live Feel Tuning:
 * - Slow / Medium / Fast: 500ms / 180ms / 100ms ease-in-out straight slides + clean fade
 * - Natural: distance-scaled easeInOutCubic parabolic arc, grounded elliptical contact shadow,
 *   subtle directional lean, soft landing puff, and base-anchored wooden settle
 * - Arcade: cyan diagonal streak, cyan square outlines, orange-red capture glow, landing puff + pop
 * - Dynamic: directional tilt + base-anchored damped wobble settle, tapered white ribbon trail, ripple
 * - Playful: 1.46x lift -> 0.88x squash -> rebound, square pop, dust puffs, board shake
 */
export function PieceAnimationPreview({
  enabled,
  preset,
  feel,
  lightSquare,
  darkSquare,
  lastMoveLight,
  lastMoveDark,
  coordLight,
  coordDark,
  pieceSetId,
  replayKey,
}: PieceAnimationPreviewProps) {
  const [step, setStep] = useState<{
    from: 'a1' | 'c3';
    to: 'a1' | 'c3';
    isCapture: boolean;
    seq: number;
  }>({ from: 'a1', to: 'c3', isCapture: true, seq: 0 });
  const stageRef = useRef<HTMLDivElement | null>(null);
  const bishopPosRef = useRef<HTMLDivElement | null>(null);
  const bishopInnerRef = useRef<HTMLDivElement | null>(null);
  const echoRefs = useRef<(HTMLDivElement | null)[]>([]);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const pawnRef = useRef<HTMLImageElement | null>(null);
  const haloRef = useRef<HTMLDivElement | null>(null);
  const [showTargetPawn, setShowTargetPawn] = useState(true);
  const [vfxTick, setVfxTick] = useState(0);
  const [shaking, setShaking] = useState(false);

  const trailMult = Math.max(0, Math.min(2, feel.motionBlurStrength / 100));
  const bounceOn = feel.pieceBouncinessEnabled;
  const capScale = Math.max(1.15, Math.min(2.2, feel.captureScalePct / 100));
  const naturalFlightMs = Math.round(
    preset.durationMs * (1 + preset.distanceScale * Math.max(0, PREVIEW_DIAG_SQUARES - 1))
  );

  useEffect(() => {
    let cancelled = false;
    let timer: number | null = null;
    let cycle = 0;

    const runStep = () => {
      if (cancelled) return;
      const forward = cycle % 2 === 0;
      const from: 'a1' | 'c3' = forward ? 'a1' : 'c3';
      const to: 'a1' | 'c3' = forward ? 'c3' : 'a1';
      cycle += 1;

      setShowTargetPawn(forward);
      setStep((prev) => ({ from, to, isCapture: forward, seq: prev.seq + 1 }));
      setVfxTick((t) => t + 1);

      const moveMs = preset.moveFeel === 'natural' ? naturalFlightMs : preset.durationMs;
      const pauseMs = enabled ? Math.max(960, moveMs + 760) : 1100;
      timer = window.setTimeout(runStep, pauseMs);
    };

    timer = window.setTimeout(runStep, 120);
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [enabled, preset.id, preset.durationMs, preset.moveFeel, naturalFlightMs, replayKey]);

  useEffect(() => {
    const posEl = bishopPosRef.current;
    const innerEl = bishopInnerRef.current;
    const shEl = shadowRef.current;
    if (!posEl || !innerEl) return;

    const stageW = stageRef.current?.clientWidth || 192;
    const sq = stageW / 3;
    const fromX = step.from === 'a1' ? 0 : sq * 2;
    const fromY = step.from === 'a1' ? sq * 2 : 0;
    const toX = step.to === 'a1' ? 0 : sq * 2;
    const toY = step.to === 'a1' ? sq * 2 : 0;
    const dir = step.to === 'c3' ? 1 : -1;

    posEl.getAnimations().forEach((a) => a.cancel());
    innerEl.getAnimations().forEach((a) => a.cancel());
    if (shEl) shEl.style.display = 'none';
    for (const eEl of echoRefs.current) {
      if (eEl) eEl.style.opacity = '0';
    }
    innerEl.style.transform = '';
    innerEl.style.filter = 'none';
    innerEl.style.transformOrigin = preset.moveFeel === 'playful' ? '50% 60%' : '50% 50%';

    if (!enabled) {
      posEl.style.transform = `translate3d(${toX}px, ${toY}px, 0)`;
      return;
    }

    let rafId = 0;
    let settleTimer: number | null = null;
    let shakeTimer: number | null = null;
    let cancelled = false;

    const runLandingSettle = (feelKind: 'natural' | 'arcade' | 'dynamic') => {
      if (cancelled || !bounceOn) return;
      const settleDur = feelKind === 'dynamic' ? 160 : 130;
      const sStart = performance.now();
      innerEl.style.transformOrigin = '50% 88%';
      const tickSettle = (now: number) => {
        if (cancelled) return;
        const elapsed = now - sStart;
        if (elapsed >= settleDur) {
          innerEl.style.transform = '';
          innerEl.style.transformOrigin = '50% 50%';
          rafId = 0;
          return;
        }
        const u = elapsed / settleDur;
        const decay = Math.exp(-u * 4.5);
        if (feelKind === 'dynamic') {
          const wob = Math.sin(u * Math.PI * 2.5) * decay * 3.8;
          const sqw = Math.sin(u * Math.PI * 2) * decay * 0.04;
          innerEl.style.transform = `rotate(${wob.toFixed(2)}deg) scale(${(1 + sqw).toFixed(4)}, ${(1 - sqw).toFixed(4)})`;
        } else if (feelKind === 'arcade') {
          const pop = Math.sin(u * Math.PI) * 0.08;
          innerEl.style.transform = `scale(${(1 + pop).toFixed(4)}, ${(1 + pop).toFixed(4)})`;
        } else {
          const sqw = Math.sin(u * Math.PI) * 0.035;
          innerEl.style.transform = `scale(${(1 + sqw).toFixed(4)}, ${(1 - sqw).toFixed(4)})`;
        }
        rafId = requestAnimationFrame(tickSettle);
      };
      rafId = requestAnimationFrame(tickSettle);
    };

    const dur = preset.durationMs;

    if (preset.moveFeel === 'natural') {
      const easeInOutCubic = (t: number) =>
        t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const dx = toX - fromX;
      const dy = toY - fromY;
      const slideArc = bounceOn ? 0.11 : 0.11 * 0.25;
      const distBoost = Math.max(0.72, Math.min(1.35, PREVIEW_DIAG_SQUARES / 3));
      const peakLift = ((bounceOn ? 0.13 : 0.13 * 0.35) + slideArc) * distBoost;
      const flightMs = Math.max(80, naturalFlightMs);
      const flightSec = flightMs / 1000;
      const startTs = performance.now();

      const sampleAt = (rawT: number) => {
        const s = Math.max(0, Math.min(1, rawT));
        const eased = easeInOutCubic(s);
        const x = fromX + dx * eased;
        const y = fromY + dy * eased;
        const z = s > 0 && s < 1 ? Math.sin(s * Math.PI) * peakLift : 0;
        return { x, y, z };
      };

      const tickNatural = (now: number) => {
        if (cancelled) return;
        const t = Math.max(0, Math.min(1, (now - startTs) / flightMs));
        const eps = 0.008;
        const curr = sampleAt(t);
        const prev = sampleAt(Math.max(0, t - eps));
        const next = sampleAt(Math.min(1, t + eps));
        const spanSec = (Math.min(1, t + eps) - Math.max(0, t - eps)) * flightSec;
        const vx = spanSec > 0 ? (next.x - prev.x) / spanSec : 0;
        const rotDeg = Math.max(-1, Math.min(1, vx / sq / 18)) * 0.04 * (180 / Math.PI);

        const headX = curr.x;
        const headY = curr.y - curr.z * sq;
        posEl.style.transform = `translate3d(${headX.toFixed(2)}px, ${headY.toFixed(2)}px, 0)`;
        innerEl.style.transform = `rotate(${rotDeg.toFixed(2)}deg)`;

        const vy = spanSec > 0 ? (next.y - next.z * sq - (prev.y - prev.z * sq)) / spanSec : 0;
        const speedPx = Math.hypot(vx, vy);
        const eList = echoRefs.current;
        if (trailMult > 0.01 && speedPx >= 110) {
          const eff = 0.55 * trailMult;
          const cnt = Math.max(1, Math.min(eList.length, Math.round(3 * Math.min(1.35, trailMult))));
          const dirX = -vx / speedPx;
          const dirY = -vy / speedPx;
          const tPx = Math.max(4, Math.min(sq * 1.1, (speedPx / 55) * 0.42 * eff * 2.4));
          for (let i = 0; i < eList.length; i++) {
            const eEl = eList[i];
            if (!eEl) continue;
            if (i >= cnt) {
              eEl.style.opacity = '0';
              continue;
            }
            const frac = (i + 1) / (cnt + 1);
            const alpha = Math.max(0, Math.min(0.42, Math.pow(1 - frac, 1.45) * 0.36 * eff));
            eEl.style.opacity = alpha.toFixed(3);
            eEl.style.transform = `translate3d(${(headX + dirX * tPx * frac).toFixed(2)}px, ${(headY + dirY * tPx * frac).toFixed(2)}px, 0) rotate(${rotDeg.toFixed(2)}deg)`;
          }
        } else {
          for (const eEl of eList) if (eEl) eEl.style.opacity = '0';
        }

        if (shEl) {
          if (curr.z > 0.002) {
            const liftRatio = Math.max(0, Math.min(1, curr.z / 0.45));
            const sx = curr.x + sq * 0.5;
            const sy = curr.y + sq * 0.5 + sq * (0.3 + liftRatio * 0.2);
            const rx = sq * (0.28 + liftRatio * 0.14);
            const ry = sq * (0.1 + liftRatio * 0.14 * 0.45);
            const alpha = 0.26 * (1 - liftRatio * 0.35);
            shEl.style.display = 'block';
            shEl.style.width = `${(rx * 2).toFixed(2)}px`;
            shEl.style.height = `${(ry * 2).toFixed(2)}px`;
            shEl.style.transform = `translate3d(${(sx - rx).toFixed(2)}px, ${(sy - ry).toFixed(2)}px, 0)`;
            shEl.style.backgroundColor = `rgba(12, 14, 10, ${alpha.toFixed(3)})`;
          } else {
            shEl.style.display = 'none';
          }
        }

        if (t >= 1) {
          posEl.style.transform = `translate3d(${toX}px, ${toY}px, 0)`;
          innerEl.style.transform = '';
          if (shEl) shEl.style.display = 'none';
          for (const eEl of eList) if (eEl) eEl.style.opacity = '0';
          rafId = 0;
          runLandingSettle('natural');
          return;
        }
        rafId = requestAnimationFrame(tickNatural);
      };

      rafId = requestAnimationFrame(tickNatural);
    } else {
      posEl.style.transform = `translate3d(${toX}px, ${toY}px, 0)`;
      posEl.animate(
        [
          { transform: `translate3d(${fromX}px, ${fromY}px, 0)` },
          { transform: `translate3d(${toX}px, ${toY}px, 0)` },
        ],
        {
          duration: dur,
          easing: 'ease-in-out',
          fill: 'none',
        }
      );

      let innerKeyframes: Keyframe[] | null = null;
      let innerDur = dur;

      if (preset.moveFeel === 'playful') {
        innerDur = bounceOn ? 520 : 210;
        innerKeyframes = bounceOn
          ? [
              { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))', offset: 0 },
              { transform: 'scale(1.46)', filter: 'drop-shadow(0 14px 12px rgba(0,0,0,0.34))', offset: 0.22 },
              { transform: 'scale(0.88)', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.2))', offset: 0.38 },
              { transform: 'scale(1.12)', filter: 'drop-shadow(0 4px 5px rgba(0,0,0,0.12))', offset: 0.56 },
              { transform: 'scale(0.98)', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.06))', offset: 0.78 },
              { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))', offset: 1 },
            ]
          : [
              { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))', offset: 0 },
              { transform: 'scale(1.18)', filter: 'drop-shadow(0 12px 10px rgba(0,0,0,0.34))', offset: 0.48 },
              { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))', offset: 1 },
            ];
      } else if (preset.moveFeel === 'dynamic') {
        innerKeyframes = [
          { transform: 'rotate(0deg) scale(1)', filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))', offset: 0 },
          { transform: `rotate(${dir * 7.25}deg) scale(1.1)`, filter: 'drop-shadow(0 6px 8px rgba(0,0,0,0.28))', offset: 0.5 },
          { transform: 'rotate(0deg) scale(1)', filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))', offset: 1 },
        ];
      } else if (preset.moveFeel === 'arcade') {
        innerKeyframes = [
          { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(34,211,238,0))', offset: 0 },
          { transform: 'scale(1.1)', filter: 'drop-shadow(0 0 10px rgba(34,211,238,0.55))', offset: 0.5 },
          { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(34,211,238,0))', offset: 1 },
        ];
      }

      if (innerKeyframes) {
        innerEl.animate(innerKeyframes, {
          duration: innerDur,
          easing: preset.previewEasing,
          fill: 'none',
        });
      }

      if (preset.moveFeel !== 'plain' && trailMult > 0.01) {
        const dx = toX - fromX;
        const dy = toY - fromY;
        const dist = Math.hypot(dx, dy);
        const baseStr = preset.moveFeel === 'dynamic' ? 1.0 : preset.moveFeel === 'arcade' ? 0.85 : 0.7;
        const eff = baseStr * trailMult;
        const eList = echoRefs.current;
        const cnt = Math.max(1, Math.min(eList.length, Math.round(3.2 * Math.min(1.3, trailMult))));
        const dirX = dist > 1 ? -dx / dist : 0;
        const dirY = dist > 1 ? -dy / dist : 0;
        const maxLag = Math.min(sq * 1.1, dist * 0.42) * Math.min(1.4, trailMult);
        const startTs = performance.now();
        const easeInOut = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
        const tickEcho = (now: number) => {
          if (cancelled) return;
          const u = Math.max(0, Math.min(1, (now - startTs) / Math.max(40, dur)));
          const p = easeInOut(u);
          const env = Math.sin(u * Math.PI);
          const hx = fromX + dx * p;
          const hy = fromY + dy * p;
          const rDeg = preset.moveFeel === 'dynamic' ? dir * 7.25 * env : 0;
          for (let i = 0; i < eList.length; i++) {
            const eEl = eList[i];
            if (!eEl) continue;
            if (i >= cnt || u >= 1 || env < 0.06) {
              eEl.style.opacity = '0';
              continue;
            }
            const frac = (i + 1) / (cnt + 1);
            const alpha = Math.max(0, Math.min(0.46, Math.pow(1 - frac, 1.35) * 0.34 * eff * env));
            eEl.style.opacity = alpha.toFixed(3);
            eEl.style.transform = `translate3d(${(hx + dirX * maxLag * frac * env).toFixed(2)}px, ${(hy + dirY * maxLag * frac * env).toFixed(2)}px, 0) rotate(${rDeg.toFixed(2)}deg)`;
          }
          if (u < 1) rafId = requestAnimationFrame(tickEcho);
          else rafId = 0;
        };
        rafId = requestAnimationFrame(tickEcho);
      }

      if (bounceOn && (preset.moveFeel === 'arcade' || preset.moveFeel === 'dynamic')) {
        const settleKind = preset.moveFeel;
        settleTimer = window.setTimeout(() => runLandingSettle(settleKind), dur);
      }
    }

    if (preset.hasBoardShake && bounceOn && step.isCapture) {
      shakeTimer = window.setTimeout(() => {
        setShaking(true);
        window.setTimeout(() => setShaking(false), 180);
      }, 155);
    }

    // Authentic Chess.com Capture: smooth scale UP + fade out with soft radial halo
    const pEl = pawnRef.current;
    const hEl = haloRef.current;
    if (pEl && step.isCapture) {
      pEl.getAnimations().forEach((a) => a.cancel());
      hEl?.getAnimations().forEach((a) => a.cancel());
      if (preset.captureMode === 'fade') {
        pEl.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: Math.min(160, Math.round(dur * 0.7)),
          delay: Math.round(dur * 0.35),
          easing: 'ease-in-out',
          fill: 'forwards',
        });
      } else {
        const delay =
          preset.moveFeel === 'natural'
            ? Math.round(naturalFlightMs * 0.82)
            : preset.moveFeel === 'playful'
              ? 148
              : Math.round(dur * 0.72);
        const popPct = bounceOn ? preset.capturePopPct * 100 : 0;
        pEl.animate(
          [
            { opacity: 1, transform: 'translate(200%, 0%) scale(1)' },
            { opacity: 0, transform: `translate(200%, -${popPct.toFixed(1)}%) scale(${capScale})` },
          ],
          {
            duration: 220,
            delay,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'forwards',
          }
        );
        if (hEl && preset.captureHaloAlpha > 0) {
          hEl.animate(
            [
              { opacity: preset.captureHaloAlpha, transform: 'translate(-50%, -50%) scale(0.95)' },
              { opacity: 0, transform: `translate(-50%, -50%) scale(${(capScale * 0.92).toFixed(2)})` },
            ],
            {
              duration: 220,
              delay,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              fill: 'forwards',
            }
          );
        }
      }
    }

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      if (shakeTimer !== null) window.clearTimeout(shakeTimer);
    };
  }, [step, enabled, preset, bounceOn, capScale, naturalFlightMs, trailMult]);

  const bishopUrl = getPieceAssetUrl(pieceSetId, 'wB');
  const pawnUrl = getPieceAssetUrl(pieceSetId, 'bP');
  const trailAngleRad = step.to === 'c3' ? -Math.PI / 4 : (3 * Math.PI) / 4;
  const trailStartX = step.from === 'a1' ? '16.6667%' : '83.3333%';
  const trailStartY = step.from === 'a1' ? '83.3333%' : '16.6667%';
  const impactDelayMs = preset.moveFeel === 'playful' ? 148 : 130;
  const puffDelayMs = preset.moveFeel === 'natural' ? naturalFlightMs : preset.durationMs;

  return (
    <div
      ref={stageRef}
      className={`relative aspect-square w-[184px] max-w-full overflow-hidden rounded-[8px] border border-white/12 shadow-[0_6px_20px_rgba(0,0,0,0.32)] sm:w-[196px]${
        shaking ? ' pb-board-shake' : ''
      }`}
      aria-label={`Live preview of ${enabled ? preset.label : 'disabled'} piece animations`}
    >
      <div className="grid h-full w-full grid-cols-3 grid-rows-3" aria-hidden="true">
        {Array.from({ length: 9 }).map((_, i) => {
          const row = Math.floor(i / 3);
          const col = i % 3;
          const isLight = (row + col) % 2 === 1;
          const square = `${String.fromCharCode(97 + col)}${3 - row}`;
          const isHighlighted = square === step.from || square === step.to;
          const isDest = square === step.to;
          const bg = isHighlighted
            ? isLight
              ? lastMoveLight
              : lastMoveDark
            : isLight
              ? lightSquare
              : darkSquare;
          const coordColor = isLight ? coordLight : coordDark;
          return (
            <div
              key={square}
              className="relative"
              style={{ backgroundColor: isLight ? lightSquare : darkSquare }}
            >
              {isHighlighted && (
                <div
                  className={`pointer-events-none absolute inset-0${
                    enabled && preset.cyanOutlineHighlights ? ' pb-arcade-outline' : ''
                  }`}
                  style={
                    enabled && preset.cyanOutlineHighlights
                      ? undefined
                      : { backgroundColor: bg }
                  }
                />
              )}
              {enabled && preset.hasSquarePop && bounceOn && isDest && (
                <div
                  key={`pop-${vfxTick}`}
                  className="pb-playful-square-pop pointer-events-none absolute inset-0"
                  style={{
                    backgroundColor: bg,
                    ['--pb-vfx-delay' as string]: `${impactDelayMs}ms`,
                  }}
                />
              )}
              {col === 0 && (
                <span
                  className="pointer-events-none absolute left-[4px] top-[3px] z-[2] font-sans text-[11px] font-extrabold leading-none"
                  style={{ color: coordColor }}
                >
                  {3 - row}
                </span>
              )}
              {row === 2 && (
                <span
                  className="pointer-events-none absolute bottom-[3px] right-[4px] z-[2] font-sans text-[11px] font-extrabold leading-none"
                  style={{ color: coordColor }}
                >
                  {String.fromCharCode(97 + col)}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Diagonal tapered ribbon trail */}
      {enabled && preset.trailMode !== 'none' && trailMult > 0.01 && (
        <div
          key={`trail-${vfxTick}`}
          aria-hidden="true"
          className="pb-trail-ribbon pointer-events-none absolute z-[3]"
          style={{
            left: trailStartX,
            top: trailStartY,
            width: '94.28%',
            height: preset.trailMode === 'cyan' ? '12.5%' : '18%',
            borderRadius: 999,
            background:
              preset.trailMode === 'cyan'
                ? `linear-gradient(to right, rgba(34,211,238,0) 0%, rgba(34,211,238,${Math.min(0.75, 0.34 * trailMult).toFixed(3)}) 52%, rgba(34,211,238,${Math.min(0.95, 0.88 * trailMult).toFixed(3)}) 100%)`
                : `linear-gradient(to right, rgba(255,255,255,0) 0%, rgba(255,255,255,${Math.min(0.45, 0.18 * trailMult).toFixed(3)}) 48%, rgba(255,255,255,${Math.min(0.88, 0.56 * trailMult).toFixed(3)}) 100%)`,
            filter:
              preset.trailMode === 'cyan'
                ? 'drop-shadow(0 0 8px rgba(34,211,238,0.55))'
                : 'drop-shadow(0 0 6px rgba(0,0,0,0.22))',
            ['--pb-trail-rot' as string]: `${trailAngleRad}rad`,
            ['--pb-trail-dur' as string]: `${preset.durationMs}ms`,
          }}
        />
      )}

      {/* Subtle warm landing dust ring (Natural / Arcade) */}
      {enabled && preset.hasLandingPuff && (
        <div
          key={`puff-${vfxTick}`}
          aria-hidden="true"
          className="pb-landing-puff pointer-events-none absolute z-[4] rounded-full opacity-0"
          style={{
            left: step.to === 'c3' ? '83.3333%' : '16.6667%',
            top: step.to === 'c3' ? '20.6667%' : '87.3333%',
            width: '34.6%',
            height: '34.6%',
            borderStyle: 'solid',
            borderColor: 'rgba(255, 252, 240, 1)',
            ['--pb-vfx-delay' as string]: `${puffDelayMs}ms`,
          }}
        />
      )}

      {/* Arcade orange-red capture glow */}
      {enabled && preset.captureMode === 'arcade' && step.isCapture && (
        <div
          key={`aglow-${vfxTick}`}
          aria-hidden="true"
          className="pb-arcade-capture-glow pointer-events-none absolute z-[4] rounded-full opacity-0"
          style={{
            left: '83.3333%',
            top: '16.6667%',
            width: '46%',
            height: '46%',
            background:
              'radial-gradient(circle, rgba(255,95,45,0.85) 0%, rgba(255,140,35,0.45) 45%, rgba(255,95,45,0) 75%)',
            ['--pb-vfx-delay' as string]: `${impactDelayMs}ms`,
          }}
        />
      )}

      {/* Ripple VFX */}
      {enabled && preset.rippleMode !== 'none' && (
        <div
          key={`rip-${vfxTick}`}
          aria-hidden="true"
          className={`pointer-events-none absolute z-[4] rounded-full border-2 border-white opacity-0 ${
            preset.rippleMode === 'playful' ? 'pb-ripple-playful' : 'pb-ripple-dynamic'
          }`}
          style={{
            left: step.to === 'c3' ? '83.3333%' : '16.6667%',
            top: step.to === 'c3' ? '16.6667%' : '83.3333%',
            width: '28%',
            height: '28%',
            ['--pb-vfx-delay' as string]: `${impactDelayMs}ms`,
          }}
        />
      )}

      {/* Playful landing dust puffs */}
      {enabled && preset.hasLandingDust && bounceOn && (
        <div key={`dust-${vfxTick}`} aria-hidden="true" className="pointer-events-none absolute inset-0 z-[4]">
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <span
              key={deg}
              className="pb-dust-puff pointer-events-none absolute h-2 w-2 rounded-full bg-[#e9e6de]/80 opacity-0"
              style={{
                left: step.to === 'c3' ? '83.3333%' : '16.6667%',
                top: step.to === 'c3' ? '16.6667%' : '83.3333%',
                ['--pb-dust-angle' as string]: `${deg}deg`,
                ['--pb-dust-dist' as string]: '26px',
                ['--pb-vfx-delay' as string]: `${impactDelayMs}ms`,
              }}
            />
          ))}
        </div>
      )}

      {/* Soft radial halo behind scaling captured pawn */}
      {showTargetPawn && preset.captureMode !== 'fade' && (
        <div
          ref={haloRef}
          aria-hidden="true"
          className="pointer-events-none absolute z-[4] rounded-full opacity-0"
          style={{
            left: '83.3333%',
            top: '16.6667%',
            width: '32%',
            height: '32%',
            background:
              'radial-gradient(circle, rgba(255,255,255,1) 0%, rgba(255,255,255,0.45) 45%, rgba(255,255,255,0) 78%)',
          }}
        />
      )}

      {/* Grounded elliptical contact shadow under lifted Natural bishop */}
      <div
        ref={shadowRef}
        aria-hidden="true"
        style={{ display: 'none' }}
        className="pointer-events-none absolute left-0 top-0 z-[4] rounded-full will-change-transform"
      />

      {/* Target black pawn on c3 */}
      {showTargetPawn && (
        <img
          ref={pawnRef}
          src={pawnUrl}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{
            width: '33.3333%',
            height: '33.3333%',
            transform: 'translate(200%, 0%)',
          }}
          className="pointer-events-none absolute left-0 top-0 z-[5] select-none will-change-transform"
        />
      )}

      {/* Directional motion-blur bishop echoes */}
      {enabled &&
        preset.moveFeel !== 'plain' &&
        trailMult > 0.01 &&
        [0, 1, 2, 3].map((idx) => (
          <div
            key={`pecho-${idx}`}
            ref={(el) => {
              echoRefs.current[idx] = el;
            }}
            aria-hidden="true"
            style={{
              width: '33.3333%',
              height: '33.3333%',
              opacity: 0,
              filter:
                preset.moveFeel === 'arcade'
                  ? 'drop-shadow(0 0 6px rgba(34,211,238,0.55))'
                  : undefined,
            }}
            className="pointer-events-none absolute left-0 top-0 z-[5] select-none will-change-transform"
          >
            <img
              src={bishopUrl}
              alt=""
              draggable={false}
              className="h-full w-full select-none object-contain"
            />
          </div>
        ))}

      {/* 2-layer White bishop (outer translates, inner rotates/scales/settles cleanly) */}
      <div
        ref={bishopPosRef}
        aria-hidden="true"
        style={{
          width: '33.3333%',
          height: '33.3333%',
          transform: `translate(${step.to === 'a1' ? '0%' : '200%'}, ${step.to === 'a1' ? '200%' : '0%'})`,
        }}
        className="pointer-events-none absolute left-0 top-0 z-[6] select-none will-change-transform"
      >
        <div
          ref={bishopInnerRef}
          style={{ transformOrigin: '50% 50%' }}
          className="h-full w-full will-change-transform"
        >
          <img
            src={bishopUrl}
            alt=""
            draggable={false}
            className="h-full w-full select-none object-contain"
          />
        </div>
      </div>
    </div>
  );
}
