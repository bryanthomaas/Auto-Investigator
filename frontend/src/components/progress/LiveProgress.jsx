import React, { useEffect, useRef, useState } from 'react';
import { ThinkingOrb } from 'thinking-orbs';
import { Check, AlertCircle } from 'lucide-react';
import AutoDocLogo from '../common/AutoDocLogo';
import { Button, Card } from '../ui/primitives';

const STAGE_ORB_MAP = {
  QUEUED: { state: 'connecting', label: 'Connecting to repository' },
  CLONING: { state: 'connecting', label: 'Cloning repository' },
  INDEXING: { state: 'searching', label: 'Indexing Java classes and dependencies' },
  INVESTIGATING: { state: 'solving', label: 'Analyzing code for bugs' },
  TESTING: { state: 'working', label: 'Compiling and running JUnit 5 tests' },
  VERIFYING: { state: 'weaving', label: 'Verifying fixes and preparing diff' },
  COMPLETED: { state: 'breathing', label: 'Investigation complete' },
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
  readyToOpen = false,
  onReadyForWorkspace,
  onRetry,
}) {
  // Smoothly interpolated percentage so the progress bar glides steadily instead of jumping
  const [displayProgress, setDisplayProgress] = useState(1);
  const displayRef = useRef(1);
  const targetRef = useRef(Math.max(5, progress || 5));
  const finishedRef = useRef(false);

  // Sequential paced reveal queue for live tool trace & status lines
  const [visibleSteps, setVisibleSteps] = useState([]);
  const [displayedMessage, setDisplayedMessage] = useState(message || 'Preparing repository');
  const seenKeysRef = useRef(new Set());
  const pendingQueueRef = useRef([]);

  useEffect(() => {
    targetRef.current = Math.max(targetRef.current, progress || 0);
  }, [progress]);

  // Enqueue new stage messages & tool trace entries so they appear sequentially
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

  // Drain one log item every 300ms so text loads sequentially and remains readable
  useEffect(() => {
    const timer = setInterval(() => {
      if (pendingQueueRef.current.length === 0) return;
      const next = pendingQueueRef.current.shift();
      setDisplayedMessage(next.kind === 'tool' ? `${next.tool}: ${next.title}` : next.title);
      setVisibleSteps((prev) => [...prev.slice(-14), next]);
    }, 300);
    return () => clearInterval(timer);
  }, []);

  // Continuous requestAnimationFrame percentage glide + calm creep between backend milestones
  useEffect(() => {
    if (status === 'FAILED') return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const cur = displayRef.current;
      const rawTarget = readyToOpen ? 100 : targetRef.current;
      // Allow gentle forward creep (up to +10% ahead of last milestone, capped at 92%) while backend works
      const softCeiling = readyToOpen ? 100 : Math.min(92, rawTarget + 10);

      let next = cur;
      if (cur < rawTarget) {
        // Steady paced advance: ~24% per second so 12 -> 28 -> 35 glides instead of snapping
        const rate = readyToOpen ? 34 : 22;
        next = Math.min(rawTarget, cur + dt * rate);
      } else if (!readyToOpen && cur < softCeiling) {
        // Gentle creep (~1.4% per second) so the indicator always feels alive
        next = Math.min(softCeiling, cur + dt * 1.4);
      }

      displayRef.current = next;
      const rounded = Math.min(100, Math.round(next));
      setDisplayProgress((prev) => (prev === rounded ? prev : rounded));

      if (readyToOpen && rounded >= 100 && pendingQueueRef.current.length === 0 && !finishedRef.current) {
        finishedRef.current = true;
        setTimeout(() => {
          if (onReadyForWorkspace) onReadyForWorkspace();
        }, 380);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [status, readyToOpen, onReadyForWorkspace]);

  const orbMeta = STAGE_ORB_MAP[status] || STAGE_ORB_MAP.INVESTIGATING;
  const stageOrder = ['CLONING', 'INDEXING', 'INVESTIGATING', 'TESTING', 'VERIFYING', 'COMPLETED'];
  const currentIdx = stageOrder.indexOf(status);

  const shortRepo = (repoTarget || '')
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/^demo:\/\//i, '');

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#171717] flex flex-col">
      <header className="h-14 border-b border-[rgba(23,23,23,0.08)] bg-[#FFFFFF] px-6 md:px-10 flex items-center justify-between">
        <AutoDocLogo size={24} showWordmark={true} />
        <Button variant="ghost" size="sm" onClick={onRetry}>
          Cancel
        </Button>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-10">
        <Card className="w-full max-w-2xl p-8 md:p-10 shadow-float">
          {status === 'FAILED' ? (
            <div className="flex flex-col items-center text-center space-y-4">
              <div className="w-11 h-11 rounded-full bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center text-[#DC2626]">
                <AlertCircle className="w-5 h-5" strokeWidth={1.75} />
              </div>
              <h2 className="text-[24px] leading-[1.2] tracking-[-0.02em] font-medium text-[#171717]">
                Investigation failed
              </h2>
              <p className="text-[14px] text-[#525252] max-w-md">
                {error || message || 'An unexpected error occurred while investigating this repository.'}
              </p>
              <Button variant="primary" size="md" onClick={onRetry}>
                Try another repository
              </Button>
            </div>
          ) : (
            <div className="space-y-8">
              {/* Top: ThinkingOrb + Big Tabular Percentage + Current Sequential Line */}
              <div className="flex flex-col sm:flex-row items-center gap-6">
                <div className="w-24 h-24 rounded-[16px] bg-[#F4F4F5] border border-[rgba(23,23,23,0.08)] flex items-center justify-center flex-shrink-0">
                  <ThinkingOrb
                    state={orbMeta.state}
                    size={64}
                    theme="light"
                    color="#2563EB"
                    speed={status === 'COMPLETED' ? 0.85 : 1.1}
                    aria-label={`${orbMeta.label} (${displayProgress}%)`}
                  />
                </div>

                <div className="flex-1 text-center sm:text-left min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-center sm:justify-between gap-2">
                    <h2 className="text-[24px] leading-[1.2] tracking-[-0.02em] font-medium text-[#171717]">
                      {orbMeta.label}
                    </h2>
                    <span className="text-[28px] leading-none font-mono font-medium text-[#171717] tabular">
                      {displayProgress}%
                    </span>
                  </div>
                  {shortRepo && (
                    <div className="text-[13px] font-mono text-[#737373] truncate">{shortRepo}</div>
                  )}
                  <p
                    key={displayedMessage}
                    className="step-reveal text-[14px] text-[#525252] truncate pt-1"
                  >
                    {displayedMessage}
                  </p>
                </div>
              </div>

              {/* Thin Smooth Progress Bar */}
              <div className="h-1.5 w-full bg-[#F4F4F5] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#171717] rounded-full transition-[width] duration-150 ease-out"
                  style={{ width: `${displayProgress}%` }}
                />
              </div>

              {/* 5 Pipeline Milestones */}
              <div className="grid grid-cols-5 gap-2">
                {PIPELINE_STAGES.map((st, idx) => {
                  const isDone = status === 'COMPLETED' || currentIdx > idx;
                  const isActive = currentIdx === idx && status !== 'COMPLETED';
                  return (
                    <div key={st.key} className="flex flex-col items-center gap-1.5 text-center">
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-mono border transition-colors duration-200 ${
                          isDone
                            ? 'bg-[#171717] text-white border-[#171717]'
                            : isActive
                            ? 'bg-[#EFF6FF] text-[#2563EB] border-[#2563EB] font-medium'
                            : 'bg-[#FFFFFF] text-[#737373] border-[rgba(23,23,23,0.12)]'
                        }`}
                      >
                        {isDone ? <Check className="w-3.5 h-3.5" strokeWidth={2} /> : idx + 1}
                      </div>
                      <span
                        className={`text-[12px] ${
                          isActive
                            ? 'text-[#171717] font-medium'
                            : isDone
                            ? 'text-[#525252]'
                            : 'text-[#737373]'
                        }`}
                      >
                        {st.label}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Sequential Paced Activity Feed */}
              <div className="bg-[#F7F7F8] border border-[rgba(23,23,23,0.08)] rounded-[10px] p-4">
                <div className="flex items-center justify-between text-[12px] font-mono text-[#737373] pb-2.5 mb-2.5 border-b border-[rgba(23,23,23,0.08)]">
                  <span>Activity log</span>
                  <span className="tabular">{visibleSteps.length} events</span>
                </div>
                <div className="h-44 overflow-y-auto space-y-2 font-mono text-[12px]">
                  {visibleSteps.length === 0 ? (
                    <div className="text-[#737373]">Initializing investigation pipeline...</div>
                  ) : (
                    visibleSteps.map((item) => (
                      <div key={item.id} className="step-reveal flex items-start gap-2.5 text-[#525252]">
                        <span className="text-[#2563EB] flex-shrink-0 tabular">
                          {item.kind === 'tool' ? `#${item.step}` : '•'}
                        </span>
                        {item.kind === 'tool' && (
                          <span className="text-[#171717] font-medium flex-shrink-0">{item.tool}</span>
                        )}
                        <span className="truncate flex-1">{item.title}</span>
                        {item.durationMs !== undefined && (
                          <span className="text-[#737373] flex-shrink-0 tabular">{item.durationMs}ms</span>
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
