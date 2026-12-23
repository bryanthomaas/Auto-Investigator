import React, { useEffect, useRef, useState } from 'react';
import { ThinkingOrb } from 'thinking-orbs';
import { Check, AlertCircle, Sun, Moon, Sparkles } from 'lucide-react';
import AutoDocLogo from '../common/AutoDocLogo';
import { useTheme } from '../../context/ThemeContext';
import { Button, Card, Badge } from '../ui/primitives';

const STAGE_LABELS = {
  QUEUED: 'Connecting to repository',
  CLONING: 'Cloning repository',
  INDEXING: 'Indexing Java classes & dependencies',
  INVESTIGATING: 'Analyzing code for bugs',
  TESTING: 'Compiling & running JUnit 5 tests',
  VERIFYING: 'Verifying fixes & building report',
  COMPLETED: 'Investigation complete',
};

const PIPELINE_STAGES = [
  { key: 'CLONING', label: 'Clone' },
  { key: 'INDEXING', label: 'Index Java' },
  { key: 'INVESTIGATING', label: 'Investigate' },
  { key: 'TESTING', label: 'Run JUnit' },
  { key: 'VERIFYING', label: 'Verify diff' },
];

export default function LiveProgress({
  repoTarget,
  status,
  progress,
  message,
  error,
  toolTrace = [],
  hasGemini = false,
  readyToOpen = false,
  onReadyForWorkspace,
  onRetry,
}) {
  const { isDark, toggleTheme } = useTheme();

  const [displayProgress, setDisplayProgress] = useState(2);
  const displayRef = useRef(2);
  const targetRef = useRef(Math.max(8, progress || 8));
  const finishedRef = useRef(false);

  const [visibleSteps, setVisibleSteps] = useState([]);
  const [displayedMessage, setDisplayedMessage] = useState(message || 'Preparing repository');
  const seenKeysRef = useRef(new Set());
  const pendingQueueRef = useRef([]);
  const logScrollRef = useRef(null);
  const readyRef = useRef(readyToOpen);
  const reducedMotion =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    readyRef.current = readyToOpen;
  }, [readyToOpen]);

  useEffect(() => {
    targetRef.current = Math.max(targetRef.current, progress || 0);
  }, [progress]);

  // Smoothly auto-scroll activity feed downward as new events arrive
  useEffect(() => {
    const el = logScrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [visibleSteps.length, reducedMotion]);

  useEffect(() => {
    if (message && !seenKeysRef.current.has(`msg:${message}`)) {
      seenKeysRef.current.add(`msg:${message}`);
      pendingQueueRef.current.push({
        id: `msg-${seenKeysRef.current.size}`,
        kind: 'stage',
        title: message,
        meta: status,
      });
    }
  }, [message, status]);

  useEffect(() => {
    toolTrace.forEach((ev) => {
      const key = `tool:${ev.step}`;
      if (!seenKeysRef.current.has(key)) {
        seenKeysRef.current.add(key);
        pendingQueueRef.current.push({
          id: key,
          kind: 'tool',
          step: ev.step,
          tool: ev.tool,
          title: ev.result_summary,
          durationMs: ev.duration_ms,
        });
      }
    });
  }, [toolTrace]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (pendingQueueRef.current.length === 0) return;
      // Flush faster once report is ready so large AI tool traces don't stall workspace entry
      const batchSize = readyRef.current ? Math.max(2, Math.ceil(pendingQueueRef.current.length / 2)) : 1;
      const popped = pendingQueueRef.current.splice(0, batchSize);
      const latest = popped[popped.length - 1];
      setDisplayedMessage(latest.kind === 'tool' ? `${latest.tool}: ${latest.title}` : latest.title);
      setVisibleSteps((prev) => [...prev, ...popped].slice(-25));
    }, 150);
    return () => clearInterval(timer);
  }, []);

  // Adaptive smooth percentage glide (zero flashbang exit — clean handoff on solid canvas)
  useEffect(() => {
    if (status === 'FAILED') return;
    let rafId = 0;
    let finishTimer = null;
    let lastTs = performance.now();

    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const cur = displayRef.current;
      const rawTarget = readyToOpen ? 100 : targetRef.current;
      const softCeiling = readyToOpen ? 100 : Math.min(93, rawTarget + 10);

      let next = cur;
      if (cur < rawTarget) {
        const rate = readyToOpen ? 75 : 30;
        next = Math.min(rawTarget, cur + dt * rate);
      } else if (!readyToOpen && cur < softCeiling) {
        next = Math.min(softCeiling, cur + dt * 2.0);
      }

      displayRef.current = next;
      const rounded = Math.min(100, Math.round(next));
      setDisplayProgress((prev) => (prev === rounded ? prev : rounded));

      if (readyToOpen && rounded >= 100 && pendingQueueRef.current.length === 0 && !finishedRef.current) {
        finishedRef.current = true;
        finishTimer = setTimeout(() => {
          if (onReadyForWorkspace) onReadyForWorkspace();
        }, 140);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (finishTimer) clearTimeout(finishTimer);
    };
  }, [status, readyToOpen, onReadyForWorkspace]);

  const stageTitle = STAGE_LABELS[status] || STAGE_LABELS.INVESTIGATING;
  const stageOrder = ['CLONING', 'INDEXING', 'INVESTIGATING', 'TESTING', 'VERIFYING', 'COMPLETED'];
  const currentIdx = stageOrder.indexOf(status);

  const shortRepo = (repoTarget || '')
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/^demo:\/\//i, '');

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      <header
        className="h-16 border-b border-[var(--border-hairline)] px-6 md:px-10 flex items-center justify-between"
        style={{ backgroundColor: 'var(--bg-header)' }}
      >
        <AutoDocLogo size={28} showWordmark={true} />
        <div className="flex items-center gap-2.5">
          {hasGemini && (
            <Badge tone="accent" className="hidden sm:inline-flex">
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Mode</span>
            </Badge>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={toggleTheme}
            title={isDark ? 'Switch to Light mode' : 'Switch to Dark mode'}
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4 text-[var(--accent-ink)]" /> : <Moon className="w-4 h-4 text-[var(--accent)]" />}
          </Button>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Cancel
          </Button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-10">
        <Card className="panel-enter w-full max-w-3xl p-8 md:p-10 shadow-float border-[var(--border-strong)]">
          {status === 'FAILED' ? (
            <div className="flex flex-col items-center text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-[var(--negative-soft)] border border-[var(--negative-border)] flex items-center justify-center text-[var(--negative)]">
                <AlertCircle className="w-7 h-7" strokeWidth={1.75} />
              </div>
              <h1 className="text-[26px] leading-[1.2] tracking-[-0.02em] font-semibold text-[var(--text-primary)]">
                Investigation failed
              </h1>
              <p className="text-[15px] text-[var(--text-secondary)] max-w-lg">
                {error || message || 'An unexpected error occurred while investigating this repository.'}
              </p>
              <Button variant="primary" size="md" onClick={onRetry}>
                Try another repository
              </Button>
            </div>
          ) : (
            <div className="space-y-8">
              {/* Prominent Oversized Single-Style ThinkingOrb Hero */}
              <div className="flex flex-col sm:flex-row items-center gap-7">
                <div className="w-44 h-44 rounded-[24px] bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center flex-shrink-0 overflow-hidden">
                  <div className="scale-[2.15] flex items-center justify-center">
                    <ThinkingOrb
                      state="weaving"
                      size={64}
                      theme={isDark ? 'dark' : 'light'}
                      speed={reducedMotion ? 0 : status === 'COMPLETED' ? 0.8 : 1.1}
                      aria-label={`${stageTitle} (${displayProgress}%)`}
                    />
                  </div>
                </div>

                <div className="flex-1 text-center sm:text-left min-w-0 space-y-2">
                  <div className="flex flex-wrap items-baseline justify-center sm:justify-between gap-3">
                    <h1 className="text-[26px] sm:text-[28px] leading-[1.15] tracking-[-0.025em] font-semibold text-[var(--text-primary)]">
                      {stageTitle}
                    </h1>
                    <span className="text-[36px] leading-none font-mono font-semibold text-[var(--accent)] tabular">
                      {displayProgress}%
                    </span>
                  </div>
                  {shortRepo && (
                    <div className="text-[14.5px] font-mono font-medium text-[var(--accent-ink)] truncate">
                      {shortRepo}
                    </div>
                  )}
                  <p
                    key={displayedMessage}
                    className="step-reveal text-[15px] text-[var(--text-secondary)] truncate pt-1"
                  >
                    {displayedMessage}
                  </p>
                </div>
              </div>

              {/* Bold Blue Progress Bar (GPU-composited scaleX, zero layout thrash) */}
              <div className="h-2 w-full bg-[var(--bg-subtle)] rounded-full overflow-hidden">
                <div
                  className="h-full w-full origin-left bg-[var(--accent)] rounded-full transition-transform duration-150 ease-out"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, displayProgress / 100))})` }}
                />
              </div>

              {/* 5 Pipeline Milestones */}
              <div className="grid grid-cols-5 gap-2">
                {PIPELINE_STAGES.map((st, idx) => {
                  const isDone = status === 'COMPLETED' || currentIdx > idx;
                  const isActive = currentIdx === idx && status !== 'COMPLETED';
                  return (
                    <div key={st.key} className="flex flex-col items-center gap-2 text-center">
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center text-[13px] font-mono border transition-colors duration-200 ${
                          isDone
                            ? 'bg-[var(--cta-bg)] text-[var(--cta-ink)] border-[var(--cta-bg)] font-semibold'
                            : isActive
                            ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                            : 'bg-[var(--bg-surface)] text-[var(--text-muted)] border-[var(--border-strong)]'
                        }`}
                      >
                        {isDone ? <Check className="w-4 h-4" strokeWidth={2.25} /> : idx + 1}
                      </div>
                      <span
                        className={`text-[13px] ${
                          isActive
                            ? 'text-[var(--accent-ink)] font-semibold'
                            : isDone
                            ? 'text-[var(--text-primary)] font-medium'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {st.label}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Auto-Scrolling Live Activity Feed */}
              <div className="bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[12px] p-4">
                <div className="flex items-center justify-between text-[13px] font-mono text-[var(--text-muted)] pb-2.5 mb-2.5 border-b border-[var(--border-hairline)]">
                  <span className="font-semibold text-[var(--text-primary)]">Live activity</span>
                  <span className="tabular text-[var(--accent-ink)] font-medium">
                    {visibleSteps.length} events
                  </span>
                </div>
                <div
                  ref={logScrollRef}
                  className="h-44 overflow-y-auto space-y-2 font-mono text-[13px] pr-1"
                >
                  {visibleSteps.length === 0 ? (
                    <div className="text-[var(--text-muted)]">Initializing investigation pipeline...</div>
                  ) : (
                    visibleSteps.map((item) => (
                      <div
                        key={item.id}
                        className="step-reveal flex items-start gap-2.5 text-[var(--text-secondary)]"
                      >
                        <span className="text-[var(--accent)] font-semibold flex-shrink-0 tabular">
                          {item.kind === 'tool' ? `#${item.step}` : '▸'}
                        </span>
                        {item.kind === 'tool' && (
                          <span className="text-[var(--text-primary)] font-semibold flex-shrink-0">
                            {item.tool}
                          </span>
                        )}
                        <span className="truncate flex-1">{item.title}</span>
                        {item.durationMs !== undefined && (
                          <span className="text-[var(--text-muted)] flex-shrink-0 tabular">
                            {item.durationMs}ms
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
