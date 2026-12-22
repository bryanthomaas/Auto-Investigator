import React from 'react';
import { ShieldCheck, Key, GitPullRequest, Check } from 'lucide-react';

export default function OperationalGuide() {
  return (
    <section data-animate="operational-guide" className="w-full">
      <div className="mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-[#FEFDFE]/15 pb-3">
        <h2 className="text-2xl sm:text-3xl font-bold text-[#FEFDFE] tracking-tight font-display">
          Execution Modes & Safety
        </h2>
        <p className="text-[#E4EBFE] text-sm font-sans">
          Instant local demo, live Gemini tool-calling agent, and review-before-PR guardrails.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="svz-panel p-5 rounded-xl border border-[#FEFDFE]/20 hover:border-[#C7FC02]/60 transition-colors bg-[#012EA8]">
          <div className="flex items-center gap-2.5 mb-3">
            <div className="p-2 rounded-lg bg-[#012487] border border-[#FEFDFE]/15 text-[#C7FC02]">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-semibold font-display text-[#FEFDFE]">Zero-Key Local Mode</h3>
          </div>
          <p className="text-sm text-[#E4EBFE] leading-relaxed font-sans">
            Click <strong className="text-[#FEFDFE]">Demo: Buggy Java Shop</strong> to watch real Java parsing, bug
            detection, JUnit 5 test failures on OpenJDK, automated patching, and green test verification with zero setup.
          </p>
        </div>

        <div className="svz-panel p-5 rounded-xl border border-[#FEFDFE]/20 hover:border-[#C7FC02]/60 transition-colors bg-[#012EA8]">
          <div className="flex items-center gap-2.5 mb-3">
            <div className="p-2 rounded-lg bg-[#012487] border border-[#FEFDFE]/15 text-[#C7FC02]">
              <Key className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-semibold font-display text-[#FEFDFE]">Gemini Tool-Calling Agent</h3>
          </div>
          <p className="text-sm text-[#E4EBFE] leading-relaxed font-sans">
            Provide a Gemini API key to unlock the multi-turn agent loop across 7 sandboxed tools (`list_java_classes`,
            `read_file`, `search_code`, `write_test_file`, `run_tests`, `apply_code_fix`, `get_git_diff`).
          </p>
        </div>

        <div className="svz-panel p-5 rounded-xl border border-[#FEFDFE]/20 hover:border-[#C7FC02]/60 transition-colors bg-[#012EA8]">
          <div className="flex items-center gap-2.5 mb-3">
            <div className="p-2 rounded-lg bg-[#012487] border border-[#FEFDFE]/15 text-[#C7FC02]">
              <GitPullRequest className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-semibold font-display text-[#FEFDFE]">Review-Before-PR Safety</h3>
          </div>
          <div className="space-y-1.5 text-xs font-mono text-[#E4EBFE]">
            <div className="flex items-start gap-2">
              <Check className="w-3.5 h-3.5 text-[#C7FC02] flex-shrink-0 mt-0.5" />
              <span>Inspect the exact unified diff and passing JUnit runs first.</span>
            </div>
            <div className="flex items-start gap-2">
              <Check className="w-3.5 h-3.5 text-[#C7FC02] flex-shrink-0 mt-0.5" />
              <span>GitHub tokens stay session-only and are never written to disk.</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
