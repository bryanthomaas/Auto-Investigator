import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Sparkles, BookOpen, Cpu, ShieldCheck, KeyRound, GitPullRequest } from 'lucide-react';
import { Button, Badge } from '../ui/primitives';

const GLOSSARY_ITEMS = [
  {
    term: 'JDK (Java Development Kit)',
    plain:
      'The official Java compiler (javac) and runtime (java) installed on the server. Auto-Investigator uses a real JDK — not simulated output — to compile repositories and run tests.',
  },
  {
    term: 'JUnit 5',
    plain:
      'Java’s standard automated testing framework. The agent writes real @Test methods, executes them to prove a bug fails, patches the code, and re-runs them to prove the fix passes.',
  },
  {
    term: 'AST & Class Dependency Graph',
    plain:
      'A map of every Java class, interface, enum, method signature, and which classes depend on each other — rendered as an interactive zoomable architecture diagram.',
  },
  {
    term: 'Test-Verified Bugs vs. Static Hints',
    plain:
      'Test-Verified Bugs are proven by failing-then-passing JUnit 5 tests (or verified by Gemini AI reading full source). Static Hints are fast offline pattern matches (like empty catch blocks) that may be intentional in large libraries like google/gson.',
  },
  {
    term: 'Maven / Gradle Dependencies',
    plain:
      'External third-party Java libraries declared in pom.xml or build.gradle. Standalone repos compile directly with javac; repos importing external Maven packages need Maven/Gradle or Docker to compile their full suite.',
  },
  {
    term: 'Unified Diff & Pull Request (PR)',
    plain:
      'A line-by-line patch showing exact removed (-) and added (+) lines. With a GitHub token, Auto-Investigator can fork/branch the repo, commit verified fixes, and open a real GitHub Pull Request.',
  },
];

const PIPELINE_STEPS = [
  '1. Clone & Cache — Shallow single-branch clone with local mirror caching for instant repeat runs.',
  '2. Parse & Graph — Parallel Java indexing extracts classes, methods, line bounds, and dependency edges.',
  '3. Investigate — Runs static risk heuristics locally, or a full multi-turn Gemini tool-calling agent with an API key.',
  '4. Test on Real JVM — Generates JUnit 5 regression tests and runs them on OpenJDK to capture real stack traces.',
  '5. Patch & Verify — Applies surgical code fixes and re-runs JUnit 5 to prove failing tests turn green.',
  '6. Review & Open PR — Generates a PR description, optional AI security/risk audit, and 1-click GitHub PR creation.',
];

export default function GuideModal({ isOpen, onClose, onOpenKeys }) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-6"
      style={{ backgroundColor: 'var(--bg-overlay)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Auto-Investigator Guide"
    >
      <div
        className="panel-enter w-full max-w-3xl max-h-[88vh] bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[16px] shadow-float flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-4 bg-[var(--bg-subtle)]">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-[var(--accent)]" strokeWidth={1.75} />
            <div>
              <h2 className="text-[19px] font-semibold text-[var(--text-primary)] leading-tight">
                How Auto-Investigator Works
              </h2>
              <p className="text-[13px] text-[var(--text-secondary)]">
                Plain-English guide to every feature, term, and API key upgrade
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-[8px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
            aria-label="Close guide"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-7">
          {/* API Key Spotlight */}
          <div className="p-5 rounded-[12px] bg-[var(--accent-soft)] border border-[var(--accent-border)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--accent)]" strokeWidth={2} />
                <h3 className="text-[16px] font-semibold text-[var(--text-primary)]">
                  Free Offline Mode vs. Gemini API Key Mode
                </h3>
              </div>
              <Badge tone="accent">Recommended for full AI power</Badge>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[14px]">
              <div className="p-3.5 rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-1.5">
                <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-[var(--text-muted)]" />
                  <span>Without an API key (Offline + JDK)</span>
                </div>
                <ul className="text-[13.5px] text-[var(--text-secondary)] space-y-1 list-disc pl-4">
                  <li>Maps Java classes, methods, snippets & dependency graph</li>
                  <li>Runs real OpenJDK + JUnit 5 fail → pass on standalone repos</li>
                  <li>Flags offline Static Hints (clearly labeled as unverified)</li>
                </ul>
              </div>

              <div className="p-3.5 rounded-[10px] bg-[var(--bg-surface)] border border-[var(--accent-border)] space-y-1.5">
                <div className="font-semibold text-[var(--accent-ink)] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                  <span>With a Gemini API key (Smarter AI Suite)</span>
                </div>
                <ul className="text-[13.5px] text-[var(--text-secondary)] space-y-1 list-disc pl-4">
                  <li>
                    <strong className="text-[var(--text-primary)]">Autonomous bug hunting:</strong> reads full files, writes custom JUnit tests & fixes real logic bugs
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Ask the Codebase:</strong> chat drawer with clickable file:line citations
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Method Explainer & Test Gen:</strong> 1-click AI breakdown or JUnit test on any method
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">AI PR Risk Review:</strong> security, concurrency & regression audit before merging
                  </li>
                </ul>
              </div>
            </div>

            {onOpenKeys && (
              <div className="pt-1">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    onClose();
                    onOpenKeys();
                  }}
                >
                  <KeyRound className="w-4 h-4" strokeWidth={1.75} />
                  <span>Add Gemini API key or GitHub token</span>
                </Button>
              </div>
            )}
          </div>

          {/* Pipeline Overview */}
          <div className="space-y-3">
            <h3 className="text-[16px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <GitPullRequest className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.75} />
              <span>End-to-End Investigation Pipeline</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {PIPELINE_STEPS.map((step, i) => (
                <div
                  key={i}
                  className="p-3 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[13.5px] text-[var(--text-secondary)] leading-[1.5]"
                >
                  <strong className="text-[var(--text-primary)] font-semibold">
                    {step.split(' — ')[0]}
                  </strong>
                  <span> — {step.split(' — ')[1]}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Terminology Glossary */}
          <div className="space-y-3">
            <h3 className="text-[16px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.75} />
              <span>Key Engineering Terms Explained</span>
            </h3>
            <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-[12px] overflow-hidden">
              {GLOSSARY_ITEMS.map((item) => (
                <div key={item.term} className="p-4 bg-[var(--bg-surface)] space-y-1">
                  <div className="text-[14.5px] font-semibold text-[var(--accent-ink)] font-mono">
                    {item.term}
                  </div>
                  <p className="text-[14px] text-[var(--text-secondary)] leading-[1.55]">{item.plain}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center justify-between text-[13px] text-[var(--text-muted)]">
          <span>Tip: Press Esc anytime to close dialogs or fullscreen diagrams.</span>
          <Button variant="primary" size="sm" onClick={onClose}>
            Got it
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
