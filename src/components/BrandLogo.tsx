import React from 'react';

/**
 * Preserves the exact ChangeShield shield emblem unchanged while pairing with
 * theme-readable typography (`var(--nav-text)` or `var(--hero-text)`).
 */
export function BrandLogo({
  size = 22,
  wordmarkClassName = 'font-display text-lg font-bold tracking-tight text-[var(--nav-text)]',
}: {
  size?: number;
  wordmarkClassName?: string;
}) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap shrink-0">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M12 2.5L4.5 5.6V11.6C4.5 16.4 7.7 20.6 12 21.8C16.3 20.6 19.5 16.4 19.5 11.6V5.6L12 2.5Z"
          fill="#FFB400"
        />
        <path
          d="M9.5 12.2L11.2 13.9L14.8 10.1"
          stroke="#14161A"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className={wordmarkClassName}>ChangeShield</span>
    </span>
  );
}
