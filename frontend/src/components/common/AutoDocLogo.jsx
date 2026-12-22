import React from 'react';

export function AutoDocLogo({ size = 24, showWordmark = true, className = '' }) {
  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="flex-shrink-0"
        aria-hidden="true"
      >
        <rect x="1" y="1" width="26" height="26" rx="7" fill="#171717" />
        <path
          d="M11 10L7.5 14L11 18"
          stroke="#FAFAFA"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M17 10L20.5 14L17 18"
          stroke="#FAFAFA"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M15.2 9.2L12.8 18.8" stroke="#60A5FA" strokeWidth="1.75" strokeLinecap="round" />
      </svg>
      {showWordmark && (
        <span className="text-[16px] leading-none font-medium tracking-[-0.015em] text-[#171717]">
          Auto-Investigator
        </span>
      )}
    </div>
  );
}

export default AutoDocLogo;
