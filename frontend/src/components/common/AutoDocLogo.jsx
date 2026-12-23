import React from 'react';

export function AutoDocLogo({ size = 26, showWordmark = true, prominent = false, className = '' }) {
  const iconSize = prominent ? Math.max(size, 34) : size;
  return (
    <div className={`group inline-flex items-center gap-3 select-none flex-shrink-0 ${className}`}>
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="logo-mark flex-shrink-0"
        aria-hidden="true"
      >
        <rect x="1" y="1" width="26" height="26" rx="7.5" fill="var(--accent)" />
        <path
          d="M10.5 10L7 14L10.5 18"
          stroke="#FFFFFF"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M17.5 10L21 14L17.5 18"
          stroke="#FFFFFF"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M15.4 8.8L12.6 19.2" stroke="#DBEAFE" strokeWidth="2" strokeLinecap="round" />
      </svg>
      {showWordmark && (
        <span
          className={
            prominent
              ? 'text-[23px] sm:text-[26px] leading-none font-semibold tracking-[-0.03em] text-[var(--text-primary)]'
              : 'text-[18px] leading-none font-semibold tracking-[-0.02em] text-[var(--text-primary)]'
          }
        >
          Auto-Investigator
        </span>
      )}
    </div>
  );
}

export default AutoDocLogo;
