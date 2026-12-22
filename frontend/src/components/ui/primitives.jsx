import React from 'react';
import { cn } from '../../lib/cn';

const BUTTON_VARIANTS = {
  primary:
    'bg-[#171717] text-white hover:bg-[#2E2E2E] border border-[#171717] shadow-card',
  secondary:
    'bg-[#FFFFFF] text-[#171717] hover:bg-[#F4F4F5] border border-[rgba(23,23,23,0.12)] shadow-card',
  ghost:
    'bg-transparent text-[#525252] hover:text-[#171717] hover:bg-[#F4F4F5] border border-transparent',
  accent:
    'bg-[#2563EB] text-white hover:bg-[#1D4ED8] border border-[#2563EB] shadow-card',
};

const BUTTON_SIZES = {
  sm: 'h-8 px-3 text-[13px] rounded-[8px]',
  md: 'h-9 px-4 text-[14px] rounded-[8px]',
  lg: 'h-12 px-5 text-[15px] rounded-[10px]',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  ...props
}) {
  return (
    <button
      className={cn(
        'pressable inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap disabled:opacity-45 disabled:pointer-events-none select-none',
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Card({ className, children, ...props }) {
  return (
    <div
      className={cn(
        'bg-[#FFFFFF] border border-[rgba(23,23,23,0.08)] rounded-[12px] shadow-card',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

const BADGE_TONES = {
  neutral: 'bg-[#F4F4F5] text-[#525252] border-[rgba(23,23,23,0.08)]',
  accent: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
  positive: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
  negative: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  warning: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
};

export function Badge({ tone = 'neutral', className, children }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2 py-0.5 text-[12px] leading-4 font-mono border rounded-[6px]',
        BADGE_TONES[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function Keycap({ children, className }) {
  return (
    <kbd
      className={cn(
        'inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[11px] font-mono text-[#737373] bg-[#F4F4F5] border border-[rgba(23,23,23,0.12)] rounded-[4px]',
        className
      )}
    >
      {children}
    </kbd>
  );
}

export function PageHeader({ title, repoName, meta, actions }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pb-6 mb-6 border-b border-[rgba(23,23,23,0.08)]">
      <div className="space-y-1">
        <h1 className="text-[32px] leading-[1.15] tracking-[-0.025em] font-medium text-[#171717]">
          {title}
        </h1>
        {(repoName || meta) && (
          <div className="flex flex-wrap items-center gap-2 text-[14px] text-[#525252]">
            {repoName && <span className="font-mono text-[#171717] font-medium">{repoName}</span>}
            {repoName && meta && <span className="text-[#A3A3A3]">·</span>}
            {meta && <span>{meta}</span>}
          </div>
        )}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
