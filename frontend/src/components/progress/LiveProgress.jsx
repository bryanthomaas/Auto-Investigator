import React from 'react';
import { ThinkingOrb } from 'thinking-orbs';
import {
  GitBranch,
  Search,
  Bug,
  FlaskConical,
  CheckCircle2,
  AlertCircle,
  Terminal,
} from 'lucide-react';

const STAGE_ORB_MAP = {
  QUEUED: { state: 'connecting', label: 'Connecting to repository' },
  CLONING: { state: 'connecting', label: 'Cloning repository' },
  INDEXING: { state: 'searching', label: 'Indexing Java classes & dependencies' },
  INVESTIGATING: { state: 'solving', label: 'Investigating code & bugs' },
  TESTING: { state: 'working', label: 'Compiling & running JUnit 5' },
  VERIFYING: { state: 'weaving', label: 'Verifying patches & diff' },
  COMPLETED: { state: 'breathing', label: 'Investigation complete' },
};

export default function LiveProgress({ status, progress, message, error, toolTrace = [], onRetry }) {
  const stages = [
    { key: 'CLONING', label: 'Clone', icon: GitBranch },
    { key: 'INDEXING', label: 'Java Index', icon: Search },
    { key: 'INVESTIGATING', label: 'Investigate', icon: Bug },
    { key: 'TESTING', label: 'Run JUnit', icon: FlaskConical },
    { key: 'VERIFYING', label: 'Verify Fix', icon: CheckCircle2 },
  ];

  const getStageStatus = (stageKey) => {
    const order = ['CLONING', 'INDEXING', 'INVESTIGATING', 'TESTING', 'VERIFYING', 'COMPLETED'];
    const currentIndex = order.indexOf(status);
    const targetIndex = order.indexOf(stageKey);
    if (status === 'COMPLETED' || currentIndex > targetIndex) return 'complete';
    if (currentIndex === targetIndex) return 'active';
    return 'pending';
  };

  const displayProgress = typeof progress === 'number' ? progress : 10;
  const orbMeta = STAGE_ORB_MAP[status] || STAGE_ORB_MAP.INVESTIGATING;

  return (
    <div className="w-full max-w-2xl mx-auto surface-card p-6 sm:p-8 shadow-xl">
      {status === 'FAILED' ? (
        <div className="flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-full bg-rose-500/20 border border-rose-300/40 flex items-center justify-center mb-4 text-rose-200">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h3 className="type-section mb-2">Investigation Failed</h3>
          <p className="type-body mb-6 max-w-md">
            {error || message || 'An unexpected error occurred during repository investigation.'}
          </p>
          <button onClick={onRetry} className="btn-primary px-5 py-2.5">
            Try Again
          </button>
        </div>
      ) : (
        <div className="flex flex-col items-center text-center">
          {/* Animated 2D Dot-Matrix ThinkingOrb tied to live agent stage */}
          <div className="relative flex flex-col items-center mb-5">
            <div className="relative flex items-center justify-center w-28 h-28 rounded-full bg-[#012487] border border-[#C7FC02]/35 shadow-[0_0_28px_rgba(199,252,2,0.16)]">
              <ThinkingOrb
                state={orbMeta.state}
                size={64}
                theme="dark"
                color="#C7FC02"
                speed={status === 'COMPLETED' ? 0.85 : 1.15}
                aria-label={`${orbMeta.label} (${displayProgress}%)`}
                style={{ transform: 'scale(1.35)' }}
              />
            </div>
            <div className="mt-3 inline-flex items-center gap-2 px-3 py-1 rounded-full surface-well type-code">
              <span className="text-[#C7FC02] font-semibold">{displayProgress}%</span>
              <span className="text-[#B2C6FA]">·</span>
              <span className="text-[#E4EBFE] uppercase tracking-wider">{orbMeta.state}</span>
            </div>
          </div>

          <h3 className="type-section mb-1.5 flex items-center gap-2">
            {status === 'COMPLETED' && <CheckCircle2 className="w-5 h-5 text-[#C7FC02]" />}
            <span>{status === 'COMPLETED' ? 'Investigation Complete' : 'Autonomous Agent Running'}</span>
          </h3>
          <p className="type-code text-[#E4EBFE] mb-6 min-h-[20px]">
            {message || 'Analyzing Java classes and executing tests...'}
          </p>

          <div className="w-full grid grid-cols-5 gap-2 pt-4 border-t border-[#FEFDFE]/15">
            {stages.map((st) => {
              const Icon = st.icon;
              const state = getStageStatus(st.key);
              return (
                <div key={st.key} className="flex flex-col items-center gap-1.5">
                  <div
                    className={`w-9 h-9 rounded-[var(--radius-control)] flex items-center justify-center transition-colors duration-200 ${
                      state === 'complete'
                        ? 'bg-[#012487] text-[#C7FC02] border border-[#C7FC02]/50'
                        : state === 'active'
                        ? 'bg-[#C7FC02] text-[#011650] border border-[#C7FC02]'
                        : 'bg-[#012487] text-[#B2C6FA] border border-[#FEFDFE]/15'
                    }`}
                  >
                    {state === 'complete' ? <CheckCircle2 className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                  </div>
                  <span
                    className={`type-code ${
                      state === 'active'
                        ? 'text-[#C7FC02] font-semibold'
                        : state === 'complete'
                        ? 'text-[#FEFDFE]'
                        : 'text-[#B2C6FA]'
                    }`}
                  >
                    {st.label}
                  </span>
                </div>
              );
            })}
          </div>

          {toolTrace.length > 0 && (
            <div className="w-full mt-5 text-left surface-well p-3.5">
              <div className="flex items-center gap-2 type-code text-[#C7FC02] mb-2 pb-2 border-b border-[#FEFDFE]/10">
                <Terminal className="w-3.5 h-3.5" />
                <span>Live Agent Tool Trace ({toolTrace.length} calls)</span>
              </div>
              <div className="max-h-44 overflow-y-auto space-y-1.5 type-code">
                {toolTrace.map((ev) => (
                  <div key={ev.step} className="flex items-start gap-2 text-[#E4EBFE]">
                    <span className="text-[#C7FC02] font-semibold flex-shrink-0">#{ev.step}</span>
                    <span className="text-[#FEFDFE] font-semibold flex-shrink-0">{ev.tool}</span>
                    <span className="text-[#B2C6FA] truncate flex-1">{ev.result_summary}</span>
                    <span className="text-[#B2C6FA]/75 flex-shrink-0">{ev.duration_ms}ms</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
