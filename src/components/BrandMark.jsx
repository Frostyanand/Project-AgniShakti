'use client';

import React from 'react';
import Link from 'next/link';

/**
 * Architectural viewfinder + crimson ignition core mark.
 */
export default function BrandMark({ href = '/', theme = 'dark', subtitle = null }) {
  const isLight = theme === 'light';
  const textColor = isLight ? 'text-[#09090B]' : 'text-[#FAFAFA]';
  const subColor = isLight ? 'text-[#52525B]' : 'text-[#A1A1AA]';
  const strokeColor = isLight ? '#09090B' : '#FAFAFA';

  const content = (
    <span className="inline-flex items-center gap-3 select-none group">
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <path d="M2 8V2H8" stroke={strokeColor} strokeWidth="2" />
        <path d="M20 2H26V8" stroke={strokeColor} strokeWidth="2" />
        <path d="M26 20V26H20" stroke={strokeColor} strokeWidth="2" />
        <path d="M8 26H2V20" stroke={strokeColor} strokeWidth="2" />
        <rect x="9" y="9" width="10" height="10" stroke="#DC2626" strokeWidth="1.5" />
        <rect x="12.5" y="12.5" width="3" height="3" fill="#DC2626" />
      </svg>
      <span className="flex flex-col leading-none">
        <span className={`font-display text-base font-bold tracking-[0.12em] uppercase ${textColor}`}>
          AGNISHAKTI
        </span>
        {subtitle && (
          <span className={`text-[11px] font-medium tracking-wide mt-1 ${subColor}`}>
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );

  if (!href) return content;
  return (
    <Link href={href} className="focus:outline-none">
      {content}
    </Link>
  );
}
