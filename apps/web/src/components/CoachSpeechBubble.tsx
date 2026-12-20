'use client';

import React from 'react';

interface CoachSpeechBubbleProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

/**
 * Pure-white Chess.com-style speech bubble used by mobile coach rows.
 * A crisp left-pointing tail aims directly toward the transparent coach avatar.
 */
export function CoachSpeechBubble({ children, className = '', ...rest }: CoachSpeechBubbleProps) {
  return (
    <div
      {...rest}
      className={`relative rounded-[12px] bg-white px-3 py-2 text-[#1f1e1c] shadow-[0_3px_10px_rgba(0,0,0,0.32)] ${className}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 12 16"
        fill="currentColor"
        className="pointer-events-none absolute -left-[9px] bottom-[14px] h-[15px] w-[11px] text-white"
      >
        <path d="M12 0C8.4 3.4 4.4 6.6 0 9.6C4.2 10.6 8.2 11.4 12 12.6V0Z" />
      </svg>
      <div className="relative">{children}</div>
    </div>
  );
}
