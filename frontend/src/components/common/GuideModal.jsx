import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Check, Cpu, KeyRound, Sparkles, X } from 'lucide-react';
import useDialogFocus from '../../hooks/useDialogFocus';
import { Button, Badge } from '../ui/primitives';

const WORKFLOW_STEPS = [
  {
    num: '01',
    title: 'Clone & Index in Parallel',
    body: 'Performs a shallow cached Git clone and parses every Java class, method body, build file, and internal class-to-class dependency edge in one parallel pass.',
  },
  {
    num: '02',
    title: 'Separate Real Bugs from Hints',
    body: 'Without an API key, offline pattern hints are clearly separated as unverified code smells. With a Gemini key, the AI reads surrounding code and writes tests to confirm real bugs.',
  },
  {
    num: '03',
    title: 'Compile & Run Real JUnit 5 Tests',
    body: 'Executes real OpenJDK (javac + java) and JUnit 5 tests to capture real stack traces, verify fixes turn failing tests green, or flag multi-module Maven requirements cleanly.',
  },
  {
    num: '04',
    title: 'Inspect, Ask AI & Open PRs',
    body: 'Browse the zoomable architecture graph, click any method or build dependency to view its code, ask AI questions with file citations, audit diffs, and open GitHub Pull Requests.',
  },
];

const GLOSSARY_ITEMS = [
  {
    term: 'JDK & JVM',
    plain: 'The Java Development Kit (javac compiler + java runtime) installed on the server to compile and run real tests.',
  },
  {
    term: 'JUnit 5',
    plain: 'Java’s standard unit testing framework used to prove a bug fails before a fix and passes afterward.',
  },
  {
    term: 'Class Dependency Graph',
    plain: 'An interactive Mermaid map showing which Java classes call or reference one another.',
  },
  {
    term: 'External Build Dependencies',
    plain: 'Third-party libraries declared in pom.xml (Maven) or build.gradle (Gradle). Click any row to view its build config snippet.',
  },
  {
    term: 'Unified Diff',
    plain: 'Git’s line-by-line patch format showing removed (-) and added (+) lines for any proposed code fix.',
  },
  {
    term: 'Verified Bugs vs. Static Hints',
    plain: 'Verified bugs are proven by tests or AI code analysis; static hints are fast offline regex matches that may be intentional idioms.',
  },
];

const COMPARISON_ROWS = [
  { feature: 'Java class index, method snippets & dependency graph', offline: 'Included', ai: 'Included' },
  { feature: 'Interactive collapsible file tree & pom.xml snippets', offline: 'Included', ai: 'Included' },
  { feature: 'Real OpenJDK + JUnit 5 execution (standalone repos)', offline: 'Included', ai: 'Included' },
  { feature: 'Multi-turn autonomous bug verification & patching', offline: 'Static hints only', ai: 'Full Gemini Agent' },
  { feature: 'Ask the Codebase Q&A with clickable file citations', offline: 'Requires key', ai: 'Unlocked' },
  { feature: '1-click Method Explainer & JUnit 5 Test Generator', offline: 'Requires key', ai: 'Unlocked' },
  { feature: 'AI Pre-Merge Security & Regression Risk Review', offline: 'Requires key', ai: 'Unlocked' },
];

export default function GuideModal({ isOpen, onClose, onOpenKeys }) {
  const [tab, setTab] = useState('workflow'); // 'workflow' | 'glossary' | 'modes'
  const dialogRef = useRef(null);

  useDialogFocus(isOpen, dialogRef);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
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
        ref={dialogRef}
        tabIndex={-1}
        className="modal-enter w-full max-w-5xl bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[16px] shadow-float flex flex-col overflow-hidden max-h-[84vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Clean Wide Header + Inline Tab Switcher */}
        <div className="px-6 py-4 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-[var(--accent)]" strokeWidth={1.75} />
            <h2 className="text-[19px] font-semibold text-[var(--text-primary)]">Guide</h2>
          </div>

          <div
            role="tablist"
            aria-label="Guide sections"
            className="inline-flex bg-[var(--bg-canvas)] p-1 rounded-[9px] border border-[var(--border-hairline)] text-[13.5px]"
          >
            {[
              { id: 'workflow', label: 'How it works' },
              { id: 'glossary', label: 'Glossary' },
              { id: 'modes', label: 'Offline vs AI Mode' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`px-3.5 py-1.5 rounded-[7px] font-medium transition-colors whitespace-nowrap ${
                  tab === item.id
                    ? 'bg-[var(--cta-bg)] text-[var(--cta-ink)] font-semibold shadow-card'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-[8px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
            aria-label="Close guide"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        {/* Spacious Landscape Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'workflow' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {WORKFLOW_STEPS.map((step) => (
                <div
                  key={step.num}
                  className="p-5 rounded-[12px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-[13px] font-semibold px-2 py-0.5 rounded-[6px] bg-[var(--accent-soft)] text-[var(--accent-ink)] border border-[var(--accent-border)]">
                      {step.num}
                    </span>
                    <h3 className="text-[16px] font-semibold text-[var(--text-primary)]">{step.title}</h3>
                  </div>
                  <p className="text-[14px] text-[var(--text-secondary)] leading-[1.55]">{step.body}</p>
                </div>
              ))}
            </div>
          )}

          {tab === 'glossary' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {GLOSSARY_ITEMS.map((item) => (
                <div
                  key={item.term}
                  className="p-4 rounded-[12px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-1.5"
                >
                  <div className="text-[14.5px] font-semibold font-mono text-[var(--accent-ink)]">
                    {item.term}
                  </div>
                  <p className="text-[14px] text-[var(--text-secondary)] leading-[1.55]">{item.plain}</p>
                </div>
              ))}
            </div>
          )}

          {tab === 'modes' && (
            <div className="space-y-4">
              <div className="border border-[var(--border-hairline)] rounded-[12px] overflow-hidden">
                <table className="w-full text-left border-collapse text-[14px]">
                  <thead>
                    <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)]">
                      <th className="px-4 py-3 font-semibold text-[var(--text-primary)]">Capability</th>
                      <th className="px-4 py-3 font-semibold text-[var(--text-secondary)] w-44">
                        <span className="inline-flex items-center gap-1.5">
                          <Cpu className="w-4 h-4" />
                          <span>Offline + JDK</span>
                        </span>
                      </th>
                      <th className="px-4 py-3 font-semibold text-[var(--accent-ink)] w-48">
                        <span className="inline-flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4" />
                          <span>Gemini AI Mode</span>
                        </span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {COMPARISON_ROWS.map((row) => (
                      <tr key={row.feature} className="bg-[var(--bg-surface)]">
                        <td className="px-4 py-3 text-[var(--text-primary)] font-medium">{row.feature}</td>
                        <td className="px-4 py-3 text-[var(--text-muted)] font-mono text-[13px]">{row.offline}</td>
                        <td className="px-4 py-3 font-mono text-[13px]">
                          <Badge tone={row.ai === 'Included' ? 'neutral' : 'accent'}>
                            <Check className="w-3.5 h-3.5" />
                            <span>{row.ai}</span>
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {onOpenKeys && (
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-[12px] bg-[var(--accent-soft)] border border-[var(--accent-border)]">
                  <span className="text-[14px] text-[var(--text-primary)] font-medium">
                    Add a Gemini API key to switch into full AI Mode (locked with asterisks immediately).
                  </span>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      onClose();
                      onOpenKeys();
                    }}
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>Open API Keys</span>
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Compact Footer */}
        <div className="px-6 py-3.5 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center justify-between text-[13px] text-[var(--text-muted)]">
          <span>Press Esc to close anytime.</span>
          <Button variant="primary" size="sm" onClick={onClose}>
            Got it
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
