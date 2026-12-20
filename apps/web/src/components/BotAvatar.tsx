'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { BotProfile } from '@project-brilliant/chess-core';

interface BotAvatarProps {
  bot: BotProfile;
  size?: number;
  className?: string;
}

/**
 * Every bot in the 50-strong roster has a 256×256 WebP portrait stored at
 * `/avatars/bots/{id}.webp` (the 12 original lineless geometric portraits plus
 * the 38 supplied character illustrations). The flat-vector SVG below remains
 * as an offline/error fallback so a missing image never leaves a broken tile.
 */
function hashBotId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/**
 * Character portrait for Project Brilliant's original bot roster.
 */
export function BotAvatar({ bot, size = 44, className = '' }: BotAvatarProps) {
  const [failedBotId, setFailedBotId] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const imgFailed = failedBotId === bot.id;

  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth === 0) {
      setFailedBotId(bot.id);
    }
  }, [bot.id]);

  if (!imgFailed) {
    const hasRadius = /(^|\s)rounded(-|$)/.test(className);
    return (
      <img
        ref={imgRef}
        src={`/avatars/bots/${bot.id}.webp`}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        draggable={false}
        style={{ width: size, height: size }}
        className={`block shrink-0 select-none object-cover ${hasRadius ? '' : 'rounded-[8px]'} ${className}`}
        onError={() => setFailedBotId(bot.id)}
      />
    );
  }

  return <BotAvatarFallbackSvg bot={bot} size={size} className={className} />;
}

function BotAvatarFallbackSvg({ bot, size = 44, className = '' }: BotAvatarProps) {
  const { bg, shirt, shirtShade, skin, hair, accessory, isRobot } = bot.avatarTheme;
  const h = hashBotId(bot.id);

  if (isRobot) {
    const isApex = accessory === 'crown';
    const accent = isApex ? '#e5b84b' : shirt;
    const plate = isApex ? '#3a3731' : skin;
    const plateDark = isApex ? '#262420' : hair;
    const visorStyle = h % 5;

    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        shapeRendering="geometricPrecision"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <rect width="48" height="48" rx="10" fill={bg} />

        {/* Shoulders / chassis */}
        <path d="M5.5 48C7.2 37.8 14.4 33 24 33C33.6 33 40.8 37.8 42.5 48H5.5Z" fill={shirt} />
        <path d="M5.5 48C6.5 43.2 8.8 39.2 12 36.8L14.2 48H5.5Z" fill={shirtShade} />
        <path d="M42.5 48C41.5 43.2 39.2 39.2 36 36.8L33.8 48H42.5Z" fill={shirtShade} />
        <rect x="20" y="29" width="8" height="6" fill={plateDark} />
        <path d="M18.5 34.5H29.5L27 39H21L18.5 34.5Z" fill={plateDark} />
        <rect x="21.5" y="35.6" width="5" height="2" rx="1" fill={accent} />

        {/* Side ear pods */}
        <rect x="8.2" y="18" width="4.6" height="9" rx="2" fill={plateDark} />
        <rect x="35.2" y="18" width="4.6" height="9" rx="2" fill={plateDark} />

        {/* Head shell */}
        {visorStyle === 0 ? (
          <path
            d="M12.5 17C12.5 12.6 15.8 10 24 10C32.2 10 35.5 12.6 35.5 17V24.5C35.5 29 31.8 31.5 24 31.5C16.2 31.5 12.5 29 12.5 24.5V17Z"
            fill={plate}
            stroke={plateDark}
            strokeWidth="1.5"
          />
        ) : (
          <rect x="12" y="11" width="24" height="20" rx={visorStyle === 2 ? 4 : 7} fill={plate} stroke={plateDark} strokeWidth="1.5" />
        )}

        {/* Face visor */}
        <rect x="14.5" y="16" width="19" height="9" rx="3.5" fill="#141311" />

        {/* Varied optic styles */}
        {visorStyle === 0 && (
          <>
            <path d="M17 22L20 18.2L22.5 22H17Z" fill={accent} />
            <path d="M25.5 22L28 18.2L31 22H25.5Z" fill={accent} />
          </>
        )}
        {visorStyle === 1 && (
          <path d="M24 17.6L27.2 20.5L24 23.4L20.8 20.5Z" fill={accent} />
        )}
        {visorStyle === 2 && (
          <rect x="16.5" y="19.3" width="15" height="2.4" rx="1.2" fill={accent} />
        )}
        {visorStyle === 3 && (
          <>
            <path d="M16.8 19.6L22 21.1L16.8 22Z" fill={accent} />
            <path d="M31.2 19.6L26 21.1L31.2 22Z" fill={accent} />
          </>
        )}
        {visorStyle === 4 && (
          <>
            <circle cx="19.8" cy="20.5" r="2.7" stroke={accent} strokeWidth="1.6" fill="none" />
            <circle cx="19.8" cy="20.5" r="0.9" fill={accent} />
            <circle cx="28.2" cy="20.5" r="2.7" stroke={accent} strokeWidth="1.6" fill="none" />
            <circle cx="28.2" cy="20.5" r="0.9" fill={accent} />
          </>
        )}

        {/* Mouth vent */}
        <rect x="20" y="27" width="8" height="1.6" rx="0.8" fill={plateDark} />

        {/* Crest */}
        {isApex ? (
          <path
            d="M15 11.5L16.8 5.2L21.2 8.8L24 3.8L26.8 8.8L31.2 5.2L33 11.5H15Z"
            fill={accent}
            stroke="#5c4514"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        ) : visorStyle === 0 ? (
          <path d="M21 10.5L24 4.5L27 10.5H21Z" fill={accent} />
        ) : visorStyle === 1 ? (
          <path d="M16 9.5C19 5.5 29 5.5 32 9.5" stroke={accent} strokeWidth="1.8" strokeLinecap="round" fill="none" />
        ) : visorStyle === 2 ? (
          <>
            <rect x="19" y="6.6" width="2" height="4.6" fill={plateDark} />
            <rect x="27" y="6.6" width="2" height="4.6" fill={plateDark} />
            <circle cx="20" cy="6.2" r="1.5" fill={accent} />
            <circle cx="28" cy="6.2" r="1.5" fill={accent} />
          </>
        ) : (
          <>
            <rect x="23" y="6.8" width="2" height="4.5" fill={plateDark} />
            <circle cx="24" cy="6.2" r="2.2" fill={accent} />
          </>
        )}
      </svg>
    );
  }

  const hairStyle = h % 5;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      shapeRendering="geometricPrecision"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect width="48" height="48" rx="10" fill={bg} />

      {/* Hair back volume for longer styles */}
      {hairStyle === 0 && (
        <path d="M11 21C11 12 16 6.2 24 6.2C32 6.2 37 12 37 21L36 33H12L11 21Z" fill={hair} />
      )}
      {hairStyle === 1 && (
        <circle cx="24" cy="7.2" r="5.2" fill={hair} />
      )}
      {hairStyle === 2 && (
        <>
          <circle cx="13.5" cy="11" r="4.8" fill={hair} />
          <circle cx="34.5" cy="11" r="4.8" fill={hair} />
        </>
      )}

      {/* Shoulders + shirt */}
      <path d="M5.5 48C7.2 37.8 14.5 32.8 24 32.8C33.5 32.8 40.8 37.8 42.5 48H5.5Z" fill={shirt} />
      <path d="M5.5 48C6.4 43.2 8.2 39.2 10.6 36.4C11.1 40.4 11.9 44.2 13.1 48H5.5Z" fill={shirtShade} />
      <path d="M42.5 48C41.6 43.2 39.8 39.2 37.4 36.4C36.9 40.4 36.1 44.2 34.9 48H42.5Z" fill={shirtShade} />

      {/* Neck */}
      <path d="M20.4 27H27.6V33.6C27.6 34.8 26.6 35.8 25.4 35.8H22.6C21.4 35.8 20.4 34.8 20.4 33.6V27Z" fill={skin} />
      <path d="M20.4 29C22 30.8 26 30.8 27.6 29V27H20.4V29Z" fill="#000000" fillOpacity="0.14" />

      {/* Collar / neckline */}
      <path d="M18.6 33.1C20.2 35.2 22 36.6 24 36.6C26 36.6 27.8 35.2 29.4 33.1C27.8 32.7 26 32.5 24 32.5C22 32.5 20.2 32.7 18.6 33.1Z" fill="#f3efe6" />

      {/* Scarf accessory */}
      {accessory === 'scarf' && (
        <>
          <path d="M14.5 34.4C18 37.4 30 37.4 33.5 34.4L34.6 38.2C30.2 41 17.8 41 13.4 38.2L14.5 34.4Z" fill="#e58f2a" />
          <path d="M25.5 38.2H30.2L29.4 48H24.9L25.5 38.2Z" fill="#c97718" />
        </>
      )}

      {/* Bowtie accessory */}
      {accessory === 'bowtie' && (
        <g>
          <path d="M19.2 34L24 36.1L19.2 38.2V34Z" fill="#e9e4d8" />
          <path d="M28.8 34L24 36.1L28.8 38.2V34Z" fill="#e9e4d8" />
          <circle cx="24" cy="36.1" r="1.5" fill="#1baca6" />
        </g>
      )}

      {/* Ears */}
      <circle cx="12.7" cy="21.4" r="2.5" fill={skin} />
      <circle cx="35.3" cy="21.4" r="2.5" fill={skin} />

      {/* Face */}
      <path
        d="M24 8.2C31.2 8.2 35.4 13.2 35.2 21.2C35 28.2 30.6 32.8 24 32.8C17.4 32.8 13 28.2 12.8 21.2C12.6 13.2 16.8 8.2 24 8.2Z"
        fill={skin}
      />

      {/* Varied top hair silhouette */}
      {hairStyle === 3 ? (
        <path
          d="M12.2 21.2L13 13.5L16.5 9.2L19.5 11.4L23 6.2L26.5 10.6L30.5 7.2L32.8 11.8L35.8 14L35.6 21.2C33.8 16.8 30.8 14.4 26.8 14.8C22 15.2 16.8 15.4 12.2 21.2Z"
          fill={hair}
        />
      ) : hairStyle === 4 ? (
        <path
          d="M12.2 21.4C11.4 12.8 16 6.2 24.4 6.2C32.4 6.2 36.8 12.4 35.8 21.2C34.2 16.8 30 14.6 24.5 14C19.6 13.4 14.8 15.8 12.2 21.4Z"
          fill={hair}
        />
      ) : (
        <path
          d="M12.2 21.6C11.2 12.8 15.8 6.2 24 6.2C32.2 6.2 36.8 12.8 35.8 21.6C34.8 17.6 32.4 15.2 29.4 14.4C26 16.4 21.6 16.6 18 14.8C15.5 15.8 13.4 18 12.2 21.6Z"
          fill={hair}
        />
      )}

      {/* Visor band */}
      {accessory === 'visor' && (
        <path d="M12.4 14.6C16.2 12.8 31.8 12.8 35.6 14.6L35.2 17C31.5 15.4 16.5 15.4 12.8 17L12.4 14.6Z" fill="#27c6bb" />
      )}

      {/* Cap accessory */}
      {accessory === 'cap' && (
        <g>
          <path d="M12.2 15.8C12.2 9.4 17.4 5.4 24 5.4C30.6 5.4 35.8 9.4 35.8 15.8H12.2Z" fill="#2f6b47" />
          <path d="M11 15.4H37.8C38.6 15.4 39 16 38.6 16.7C38.3 17.4 37.5 17.8 36.5 17.8H11.8C10.9 17.8 10.5 17.1 10.6 16.4C10.6 15.8 10.8 15.4 11 15.4Z" fill="#1f4d32" />
          <rect x="21.5" y="9" width="5" height="3.2" rx="1" fill="#f3efe6" />
        </g>
      )}

      {/* Headband accessory */}
      {accessory === 'headband' && (
        <path d="M12.4 14.5C16.2 12.8 31.8 12.8 35.6 14.5L35.2 17.1C31.5 15.4 16.5 15.4 12.8 17.1L12.4 14.5Z" fill="#f0c15c" />
      )}

      {/* Beret accessory */}
      {accessory === 'beret' && (
        <g>
          <ellipse cx="22.8" cy="10.2" rx="12.6" ry="5.6" transform="rotate(-10 22.8 10.2)" fill="#7a2f3a" />
          <rect x="19.6" y="4" width="2.4" height="3" rx="1.2" transform="rotate(-12 20.8 5.5)" fill="#5c212a" />
          <path d="M12.6 14.2C17.2 12.2 28.4 11.4 34.4 12.8L34 15C28.2 13.7 17.6 14.4 13.1 16.3L12.6 14.2Z" fill="#5c212a" />
        </g>
      )}

      {/* Eyebrows */}
      <path d="M16.8 17.6C18.4 16.7 20.2 16.6 21.8 17.3" stroke="#2d221b" strokeWidth="1.35" strokeLinecap="round" />
      <path d="M26.2 17.3C27.8 16.6 29.6 16.7 31.2 17.6" stroke="#2d221b" strokeWidth="1.35" strokeLinecap="round" />

      {/* Eyes */}
      <ellipse cx="19.8" cy="20.6" rx="1.3" ry="1.5" fill="#261f1a" />
      <ellipse cx="28.2" cy="20.6" rx="1.3" ry="1.5" fill="#261f1a" />
      <circle cx="20.25" cy="20.1" r="0.45" fill="#ffffff" />
      <circle cx="28.65" cy="20.1" r="0.45" fill="#ffffff" />

      {/* Glasses accessory */}
      {accessory === 'glasses' && (
        <g stroke="#262421" strokeWidth="1.5" fill="none">
          <rect x="15.8" y="18" width="7.2" height="5.4" rx="2" fill="#ffffff" fillOpacity="0.14" />
          <rect x="25" y="18" width="7.2" height="5.4" rx="2" fill="#ffffff" fillOpacity="0.14" />
          <path d="M23 20.5H25" strokeLinecap="round" />
          <path d="M12.8 19.6L15.8 20.2" strokeLinecap="round" />
          <path d="M35.2 19.6L32.2 20.2" strokeLinecap="round" />
        </g>
      )}

      {/* Monocle accessory */}
      {accessory === 'monocle' && (
        <g>
          <circle cx="28.2" cy="20.6" r="3.6" fill="#d9efe9" fillOpacity="0.22" stroke="#e5b84b" strokeWidth="1.4" />
          <path d="M31.6 22.2L33.2 31.4" stroke="#e5b84b" strokeWidth="1.1" strokeLinecap="round" />
        </g>
      )}

      {/* Nose */}
      <path d="M24 21.1C23.5 22.5 23.5 23.5 24.5 24" stroke="#000000" strokeOpacity="0.22" strokeWidth="1.2" strokeLinecap="round" />

      {/* Mouth */}
      <path d="M21 27.1C22.4 28.4 25.6 28.4 27 27.1" stroke="#4a2e22" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  );
}
