import React, { useLayoutEffect, useRef, useState } from 'react';
import { cn } from '../../lib/cn';

/**
 * Segmented control with a spring-animated sliding active pill.
 * Uses measured offsetLeft/offsetWidth -> GPU translateX + width, zero layout shift.
 */
export default function SlidingTabs({
  tabs,
  value,
  onChange,
  ariaLabel,
  fullWidth = false,
  className = '',
  buttonClassName = '',
}) {
  const containerRef = useRef(null);
  const btnRefs = useRef(new Map());
  const [pill, setPill] = useState({ left: 0, width: 0, ready: false });

  useLayoutEffect(() => {
    const update = () => {
      const container = containerRef.current;
      const activeBtn = btnRefs.current.get(value);
      if (!container || !activeBtn) return;
      setPill({
        left: activeBtn.offsetLeft,
        width: activeBtn.offsetWidth,
        ready: true,
      });
    };

    update();
    if (typeof ResizeObserver === 'undefined' || !containerRef.current) return undefined;
    const ro = new ResizeObserver(update);
    ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, [value, tabs]);

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'relative p-1 rounded-[9px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)]',
        fullWidth ? 'flex items-center w-full' : 'inline-flex items-center flex-shrink-0',
        className
      )}
    >
      <div
        aria-hidden="true"
        className="sliding-tab-indicator pointer-events-none absolute top-1 bottom-1 left-0 rounded-[7px] bg-[var(--cta-bg)] shadow-card"
        style={{
          width: pill.width,
          transform: `translateX(${pill.left}px)`,
          opacity: pill.ready ? 1 : 0,
        }}
      />
      {tabs.map((tab) => {
        const isActive = tab.id === value;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              if (el) btnRefs.current.set(tab.id, el);
              else btnRefs.current.delete(tab.id);
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={cn(
              'relative z-10 whitespace-nowrap rounded-[7px] font-medium transition-colors duration-150 select-none',
              fullWidth ? 'flex-1 py-1.5 px-2' : 'px-3 py-1',
              isActive
                ? 'text-[var(--cta-ink)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
              buttonClassName
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
