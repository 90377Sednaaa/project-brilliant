'use client';

import React from 'react';
import type { CoachGender } from '@/lib/tts-engine';

export type { CoachGender };

interface CoachAvatarProps {
  /** Portrait variant matching the selected coach voiceover gender. */
  gender?: CoachGender;
  /** Square bounding box dimension in pixels. */
  size?: number;
  className?: string;
}

const PORTRAIT_SRC: Record<CoachGender, string> = {
  male: '/avatars/coach-male.png',
  female: '/avatars/coach-female.png',
};

/**
 * Transparent-background flat-2D illustrated Coach portrait matching the
 * bot avatar art style. Smoothly crossfades between Male and Female
 * variants based on the active voiceover in Settings.
 */
export function CoachAvatar({ gender = 'male', size = 46, className = '' }: CoachAvatarProps) {
  return (
    <span
      className={`relative inline-flex shrink-0 select-none items-end justify-center overflow-visible ${className}`}
      style={{ width: size, height: size }}
      data-testid="coach-avatar"
      data-coach-gender={gender}
    >
      {(['male', 'female'] as const).map((variant) => {
        const active = gender === variant;
        return (
          <img
            key={variant}
            src={PORTRAIT_SRC[variant]}
            alt={active ? (variant === 'female' ? 'Female chess coach' : 'Male chess coach') : ''}
            aria-hidden={!active}
            width={size}
            height={size}
            draggable={false}
            className={`absolute inset-0 h-full w-full select-none object-contain object-bottom drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)] transition-[opacity,transform] duration-200 ease-out ${
              active ? 'scale-100 opacity-100' : 'pointer-events-none scale-95 opacity-0'
            }`}
          />
        );
      })}
    </span>
  );
}
