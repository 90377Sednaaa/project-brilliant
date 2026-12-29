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
  male: '/avatars/coach-male.webp',
  female: '/avatars/coach-female.webp',
};

/**
 * Transparent-background flat-2D illustrated Coach portrait served from
 * optimized 256×256 WebP assets. Only the active gender is mounted so the
 * browser downloads a single ~10KB portrait instead of both.
 */
export function CoachAvatar({ gender = 'male', size = 46, className = '' }: CoachAvatarProps) {
  return (
    <span
      className={`relative inline-flex shrink-0 select-none items-end justify-center overflow-visible ${className}`}
      style={{ width: size, height: size }}
      data-testid="coach-avatar"
      data-coach-gender={gender}
    >
      <img
        key={gender}
        src={PORTRAIT_SRC[gender]}
        alt={gender === 'female' ? 'Female chess coach' : 'Male chess coach'}
        width={size}
        height={size}
        loading="eager"
        fetchPriority="high"
        decoding="async"
        draggable={false}
        className="pb-fade-in h-full w-full select-none object-contain object-bottom md:drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]"
      />
    </span>
  );
}
