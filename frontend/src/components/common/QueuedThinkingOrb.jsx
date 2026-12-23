import React, { useMemo } from 'react';
import { ThinkingOrb } from 'thinking-orbs';
import { useTheme } from '../../context/ThemeContext';

const ORB_STATES = [
  'weaving',
  'working',
  'searching',
  'solving',
  'listening',
  'connecting',
  'composing',
  'breathing',
  'shaping',
];

let orbQueue = [];
let lastOrbState = null;

function refillOrbQueue() {
  const next = [...ORB_STATES];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  if (lastOrbState && next[0] === lastOrbState && next.length > 1) {
    const swapIdx = 1 + Math.floor(Math.random() * (next.length - 1));
    [next[0], next[swapIdx]] = [next[swapIdx], next[0]];
  }
  orbQueue = next;
}

export function takeNextOrbState() {
  if (orbQueue.length === 0) refillOrbQueue();
  const picked = orbQueue.shift();
  lastOrbState = picked;
  return picked;
}

export default function QueuedThinkingOrb({
  size = 20,
  scale = 1,
  speed = 1.05,
  instanceKey = 0,
  label = 'Loading',
  className = '',
}) {
  const { isDark } = useTheme();
  const orbState = useMemo(() => takeNextOrbState(), [instanceKey]);
  const reducedMotion =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const safeSize = size === 64 || size === 32 || size === 20 ? size : 20;

  const orb = (
    <ThinkingOrb
      state={orbState}
      size={safeSize}
      theme={isDark ? 'dark' : 'light'}
      speed={reducedMotion ? 0 : speed}
      paused={reducedMotion}
      aria-label={label}
    />
  );

  if (scale !== 1) {
    return (
      <span
        className={`inline-flex items-center justify-center flex-shrink-0 ${className}`}
        style={{ transform: `scale(${scale})` }}
      >
        {orb}
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center justify-center flex-shrink-0 ${className}`}>
      {orb}
    </span>
  );
}
