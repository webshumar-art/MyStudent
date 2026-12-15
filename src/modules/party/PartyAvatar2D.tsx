import React from 'react';
import { DEFAULT_PARTY_AVATAR, type PartyAvatarConfig } from '../../types/party.ts';

interface PartyAvatar2DProps {
  config?: Partial<PartyAvatarConfig> | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  speaking?: boolean;
  isHost?: boolean;
  className?: string;
}

const SIZE_MAP: Record<NonNullable<PartyAvatar2DProps['size']>, string> = {
  xs: 'w-8 h-8',
  sm: 'w-11 h-11',
  md: 'w-16 h-16',
  lg: 'w-24 h-24',
  xl: 'w-32 h-32',
};

const BG_GRADIENTS: Record<PartyAvatarConfig['bgStyle'], [string, string]> = {
  ice: ['#EFF6FF', '#DBEAFE'],
  cobalt: ['#DBEAFE', '#93C5FD'],
  mint: ['#ECFDF5', '#A7F3D0'],
  sunset: ['#FFF7ED', '#FED7AA'],
  aurora: ['#EFF6FF', '#DDD6FE'],
  gold: ['#FEFCE8', '#FDE68A'],
};

export function PartyAvatar2D({
  config,
  size = 'md',
  speaking = false,
  isHost = false,
  className = '',
}: PartyAvatar2DProps) {
  const c: PartyAvatarConfig = { ...DEFAULT_PARTY_AVATAR, ...(config || {}) };
  const [bgA, bgB] = BG_GRADIENTS[c.bgStyle] || BG_GRADIENTS.ice;
  const uid = React.useId().replace(/:/g, '');

  return (
    <div
      className={`relative inline-flex items-center justify-center rounded-2xl shrink-0 select-none ${SIZE_MAP[size]} ${
        speaking ? 'ring-2 ring-emerald-500 ring-offset-2 dark:ring-offset-slate-900' : ''
      } ${className}`}
    >
      <svg
        viewBox="0 0 120 120"
        className="w-full h-full rounded-2xl overflow-hidden shadow-xs border border-white/70 dark:border-slate-700/70"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`bg-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={bgA} />
            <stop offset="100%" stopColor={bgB} />
          </linearGradient>
        </defs>

        {/* Backdrop */}
        <rect width="120" height="120" rx="22" fill={`url(#bg-${uid})`} />
        <circle cx="96" cy="24" r="18" fill="#FFFFFF" fillOpacity="0.35" />
        <circle cx="22" cy="96" r="14" fill="#FFFFFF" fillOpacity="0.25" />

        {/* Back hair for long/ponytail */}
        {c.hairStyle === 'long_straight' && (
          <path
            d="M32 48 C30 84, 34 102, 42 106 L78 106 C86 102, 90 84, 88 48 Z"
            fill={c.hairColor}
          />
        )}
        {c.hairStyle === 'ponytail' && (
          <path
            d="M82 40 C98 44, 102 72, 92 86 C86 80, 84 62, 78 52 Z"
            fill={c.hairColor}
          />
        )}

        {/* Torso / Outfit */}
        <path
          d="M22 122 C24 90, 42 82, 60 82 C78 82, 96 90, 98 122 Z"
          fill={c.outfitColor}
        />
        {c.outfit === 'hoodie' && (
          <>
            <path d="M40 84 Q60 98 80 84 L74 96 Q60 104 46 96 Z" fill="#FFFFFF" fillOpacity="0.22" />
            <line x1="53" y1="95" x2="53" y2="112" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeOpacity="0.8" />
            <line x1="67" y1="95" x2="67" y2="112" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeOpacity="0.8" />
          </>
        )}
        {c.outfit === 'varsity' && (
          <>
            <path d="M22 122 C24 92, 36 86, 42 85 L44 122 Z" fill="#FFFFFF" fillOpacity="0.9" />
            <path d="M98 122 C96 92, 84 86, 78 85 L76 122 Z" fill="#FFFFFF" fillOpacity="0.9" />
            <line x1="60" y1="90" x2="60" y2="122" stroke="#FFFFFF" strokeWidth="2.5" strokeOpacity="0.8" />
          </>
        )}
        {c.outfit === 'blazer' && (
          <>
            <path d="M46 84 L60 112 L74 84 Z" fill="#F8FAFC" />
            <path d="M57 90 L63 90 L62 110 L58 110 Z" fill="#2563EB" />
          </>
        )}
        {c.outfit === 'sweater' && (
          <path d="M43 85 Q60 96 77 85" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeOpacity="0.7" />
        )}
        {c.outfit === 'tracksuit' && (
          <>
            <line x1="34" y1="94" x2="29" y2="120" stroke="#FFFFFF" strokeWidth="3" strokeOpacity="0.85" />
            <line x1="86" y1="94" x2="91" y2="120" stroke="#FFFFFF" strokeWidth="3" strokeOpacity="0.85" />
          </>
        )}

        {/* Neck */}
        <rect x="52" y="72" width="16" height="16" rx="7" fill={c.skinTone} />

        {/* Ears */}
        <circle cx="32" cy="54" r="6.5" fill={c.skinTone} />
        <circle cx="88" cy="54" r="6.5" fill={c.skinTone} />

        {/* Head */}
        <rect x="33" y="27" width="54" height="53" rx="25" fill={c.skinTone} />

        {/* Subtle Cartoon Cheeks */}
        <ellipse cx="42" cy="60" rx="4.5" ry="2.5" fill="#F43F5E" fillOpacity="0.2" />
        <ellipse cx="78" cy="60" rx="4.5" ry="2.5" fill="#F43F5E" fillOpacity="0.2" />

        {/* Eyes & Expression */}
        {c.expression === 'cool' ? (
          <>
            <rect x="40" y="47" width="16" height="10" rx="4" fill="#0F172A" />
            <rect x="64" y="47" width="16" height="10" rx="4" fill="#0F172A" />
            <line x1="56" y1="51" x2="64" y2="51" stroke="#0F172A" strokeWidth="2.5" />
            <path d="M51 67 Q61 72 70 65" fill="none" stroke="#1E293B" strokeWidth="2.6" strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx="48" cy="52" r="3.6" fill="#0F172A" />
            <circle cx="49.2" cy="50.7" r="1.1" fill="#FFFFFF" />
            {c.expression === 'wink' ? (
              <path d="M67 52 Q72 48 77 52" fill="none" stroke="#0F172A" strokeWidth="2.8" strokeLinecap="round" />
            ) : (
              <>
                <circle cx="72" cy="52" r="3.6" fill="#0F172A" />
                <circle cx="73.2" cy="50.7" r="1.1" fill="#FFFFFF" />
              </>
            )}
            {/* Eyebrows */}
            <path
              d={c.expression === 'focused' ? 'M42 44 L54 46' : 'M43 44 Q48 41 53 44'}
              fill="none"
              stroke={c.hairColor}
              strokeWidth="2.3"
              strokeLinecap="round"
            />
            <path
              d={c.expression === 'focused' ? 'M78 44 L66 46' : 'M67 44 Q72 41 77 44'}
              fill="none"
              stroke={c.hairColor}
              strokeWidth="2.3"
              strokeLinecap="round"
            />
            {/* Mouth */}
            {c.expression === 'cheer' ? (
              <path d="M50 65 Q60 76 70 65 Z" fill="#E11D48" stroke="#1E293B" strokeWidth="2" />
            ) : c.expression === 'focused' ? (
              <line x1="53" y1="67" x2="67" y2="66" stroke="#1E293B" strokeWidth="2.6" strokeLinecap="round" />
            ) : (
              <path d="M51 65 Q60 73 69 65" fill="none" stroke="#1E293B" strokeWidth="2.7" strokeLinecap="round" />
            )}
          </>
        )}

        {/* Hair Front */}
        {c.hairStyle === 'short_wave' && (
          <path
            d="M31 45 C31 24, 46 18, 62 19 C78 20, 89 28, 89 45 C82 35, 70 33, 58 35 C47 36, 38 38, 31 45 Z"
            fill={c.hairColor}
          />
        )}
        {c.hairStyle === 'curly_puff' && (
          <g fill={c.hairColor}>
            <circle cx="42" cy="29" r="13" />
            <circle cx="60" cy="24" r="15" />
            <circle cx="78" cy="29" r="13" />
            <circle cx="33" cy="40" r="9" />
            <circle cx="87" cy="40" r="9" />
          </g>
        )}
        {c.hairStyle === 'bob_cut' && (
          <path
            d="M29 56 C28 28, 42 18, 60 18 C78 18, 92 28, 91 56 C86 42, 80 35, 68 35 C56 35, 42 36, 29 56 Z"
            fill={c.hairColor}
          />
        )}
        {c.hairStyle === 'spiky' && (
          <path
            d="M32 42 L35 24 L46 30 L56 14 L66 28 L77 17 L83 31 L90 28 L87 44 C76 34, 44 34, 32 42 Z"
            fill={c.hairColor}
          />
        )}
        {c.hairStyle === 'long_straight' && (
          <path
            d="M32 44 C33 22, 46 18, 60 18 C74 18, 87 22, 88 44 C78 33, 68 31, 60 34 C52 31, 42 33, 32 44 Z"
            fill={c.hairColor}
          />
        )}
        {c.hairStyle === 'ponytail' && (
          <path
            d="M32 43 C34 22, 46 18, 60 18 C74 18, 86 22, 88 43 C74 33, 46 33, 32 43 Z"
            fill={c.hairColor}
          />
        )}
        {c.hairStyle === 'buzz_fade' && (
          <path
            d="M34 40 C36 25, 46 21, 60 21 C74 21, 84 25, 86 40 C74 34, 46 34, 34 40 Z"
            fill={c.hairColor}
          />
        )}
        {c.hairStyle === 'beanie' && (
          <g>
            <path d="M32 40 C33 17, 87 17, 88 40 Z" fill="#2563EB" />
            <rect x="30" y="33" width="60" height="10" rx="5" fill="#1D4ED8" />
            <circle cx="60" cy="17" r="6" fill="#93C5FD" />
          </g>
        )}

        {/* Accessories */}
        {c.accessory === 'glasses' && c.expression !== 'cool' && (
          <g stroke="#1E293B" strokeWidth="2.3" fill="#FFFFFF" fillOpacity="0.22">
            <rect x="39" y="46" width="17" height="12" rx="4" />
            <rect x="64" y="46" width="17" height="12" rx="4" />
            <line x1="56" y1="51" x2="64" y2="51" />
          </g>
        )}
        {c.accessory === 'headphones' && (
          <g>
            <path d="M29 53 C28 24, 92 24, 91 53" fill="none" stroke="#1D4ED8" strokeWidth="5" strokeLinecap="round" />
            <rect x="24" y="45" width="9" height="19" rx="4.5" fill="#2563EB" />
            <rect x="87" y="45" width="9" height="19" rx="4.5" fill="#2563EB" />
          </g>
        )}
        {c.accessory === 'cap' && (
          <g>
            <path d="M32 36 C36 18, 84 18, 86 36 Z" fill="#0EA5E9" />
            <path d="M31 35 L96 38 C96 42, 74 42, 31 38 Z" fill="#0284C7" />
          </g>
        )}
        {c.accessory === 'star_pin' && (
          <circle cx="76" cy="95" r="5" fill="#FBBF24" stroke="#FFFFFF" strokeWidth="1.5" />
        )}
        {c.accessory === 'crown' && (
          <path
            d="M42 22 L45 9 L54 16 L60 7 L66 16 L75 9 L78 22 Z"
            fill="#FBBF24"
            stroke="#D97706"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        )}
      </svg>

      {isHost && (
        <span
          title="Anfitrión"
          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold flex items-center justify-center shadow-xs border border-white"
        >
          ★
        </span>
      )}
    </div>
  );
}
