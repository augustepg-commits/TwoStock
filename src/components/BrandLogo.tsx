import React, { useId, useState } from 'react';
import twostockLogo from '../assets/images/twostock_logo.jpg';

interface BrandLogoProps {
  compact?: boolean;
  className?: string;
}

/**
 * Vector recreation of the TwoStock sphere-in-viewfinder emblem for crisp scaling
 * at small sizes, favicons, and scanner accents. Uses useId() so multiple
 * instances (including hidden responsive sidebars) never collide on gradient IDs.
 */
export const TwoStockMark: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const bracketId = `ts-bracket-${uid}`;
  const sphereId = `ts-sphere-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bracketId} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#33C6F4" />
          <stop offset="55%" stopColor="#3E82F7" />
          <stop offset="100%" stopColor="#7C6AEF" />
        </linearGradient>
        <radialGradient id={sphereId} cx="38%" cy="32%" r="65%">
          <stop offset="0%" stopColor="#8DEEFF" />
          <stop offset="32%" stopColor="#28A9F5" />
          <stop offset="68%" stopColor="#2C4FA8" />
          <stop offset="100%" stopColor="#27244E" />
        </radialGradient>
      </defs>
      <path d="M8 22V14C8 10.6863 10.6863 8 14 8H22" stroke={`url(#${bracketId})`} strokeWidth="4.2" strokeLinecap="round" />
      <path d="M42 8H50C53.3137 8 56 10.6863 56 14V22" stroke={`url(#${bracketId})`} strokeWidth="4.2" strokeLinecap="round" />
      <path d="M56 42V50C56 53.3137 53.3137 56 50 56H42" stroke={`url(#${bracketId})`} strokeWidth="4.2" strokeLinecap="round" />
      <path d="M22 56H14C10.6863 56 8 53.3137 8 50V42" stroke={`url(#${bracketId})`} strokeWidth="4.2" strokeLinecap="round" />
      <circle cx="32" cy="32" r="16.5" fill={`url(#${sphereId})`} />
      <ellipse cx="26" cy="24" rx="6" ry="4" transform="rotate(-24 26 24)" fill="#FFFFFF" fillOpacity="0.32" />
    </svg>
  );
};

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false, className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (compact) {
    return (
      <div className={`flex items-center gap-2.5 shrink-0 ${className}`}>
        <TwoStockMark className="w-8 h-8 shrink-0" />
        <span className="font-display text-[19px] tracking-tight whitespace-nowrap select-none">
          <span className="font-bold text-[#F4F6F9]">Two</span>
          <span className="font-normal text-[#8D96A5]">Stock</span>
        </span>
      </div>
    );
  }

  return (
    <div className={`flex items-center shrink-0 overflow-hidden ${className}`}>
      {!imgFailed ? (
        <div className="relative h-[60px] w-[196px] sm:w-[208px] sm:h-[64px] overflow-hidden rounded-md flex items-center justify-center">
          <img
            src={twostockLogo}
            alt="TwoStock"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-center mix-blend-lighten"
          />
        </div>
      ) : (
        <div className="flex items-center gap-2.5">
          <TwoStockMark className="w-9 h-9 shrink-0" />
          <span className="font-display text-[22px] tracking-tight whitespace-nowrap select-none">
            <span className="font-bold text-[#F4F6F9]">Two</span>
            <span className="font-normal text-[#8D96A5]">Stock</span>
          </span>
        </div>
      )}
    </div>
  );
};
