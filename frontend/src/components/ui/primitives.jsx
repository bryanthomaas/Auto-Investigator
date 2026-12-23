import React from 'react';
import { cn } from '../../lib/cn';

const BUTTON_VARIANTS = {
  primary:
    'bg-[var(--cta-bg)] text-[var(--cta-ink)] hover:bg-[var(--cta-hover)] border border-[var(--cta-bg)] shadow-card font-semibold',
  secondary:
    'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)] shadow-card font-medium',
  ghost:
    'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border border-transparent font-medium',
  accent:
    'bg-[var(--accent-soft)] text-[var(--accent-ink)] hover:border-[var(--accent)] border border-[var(--accent-border)] font-semibold',
};

const BUTTON_SIZES = {
  sm: 'h-9 px-3.5 text-[13.5px] rounded-[8px]',
  md: 'h-10 px-4 text-[14.5px] rounded-[9px]',
  lg: 'h-12 px-6 text-[15.5px] rounded-[10px]',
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
        'pressable inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-45 disabled:pointer-events-none select-none',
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
        'bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[12px] shadow-card',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

const BADGE_TONES = {
  neutral: 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)]',
  accent: 'bg-[var(--accent-soft)] text-[var(--accent-ink)] border-[var(--accent-border)]',
  positive: 'bg-[var(--positive-soft)] text-[var(--positive-ink)] border-[var(--positive-border)]',
  negative: 'bg-[var(--negative-soft)] text-[var(--negative-ink)] border-[var(--negative-border)]',
  warning: 'bg-[var(--warning-soft)] text-[var(--warning-ink)] border-[var(--warning-border)]',
};

export function Badge({ tone = 'neutral', className, children }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[12.5px] leading-5 font-mono font-medium border rounded-[6px] whitespace-nowrap flex-shrink-0',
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
        'inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 text-[11.5px] font-mono text-[var(--text-muted)] bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[4px] flex-shrink-0',
        className
      )}
    >
      {children}
    </kbd>
  );
}

export function PageHeader({ title, repoName, meta, actions }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pb-6 mb-6 border-b border-[var(--border-hairline)]">
      <div className="space-y-1.5 min-w-0 flex-1">
        <h1 className="text-[28px] sm:text-[34px] leading-[1.12] tracking-[-0.028em] font-semibold text-[var(--text-primary)] break-words">
          {title}
        </h1>
        {(repoName || meta) && (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14.5px] sm:text-[15px] text-[var(--text-secondary)] min-w-0">
            {repoName && (
              <span className="font-mono text-[var(--accent-ink)] font-semibold [overflow-wrap:anywhere]">
                {repoName}
              </span>
            )}
            {repoName && meta && <span className="text-[var(--text-muted)]">·</span>}
            {meta && <span className="[overflow-wrap:anywhere]">{meta}</span>}
          </div>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">{actions}</div>}
    </div>
  );
}

export function plural(count, singular, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}
