import React from 'react';
import { ShieldCheck, Key, GitPullRequest, Check } from 'lucide-react';

export default function OperationalGuide() {
  return (
    <section className="w-full">
      <div className="mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-[#FEFDFE]/15 pb-3">
        <h2 className="type-section">Execution Modes & Safety</h2>
        <p className="type-ui text-[#B2C6FA]">
          Instant local demo, live Gemini tool-calling agent, and review-before-PR guardrails.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="surface-card p-5">
          <div className="flex items-center gap-2.5 mb-3">
            <div className="w-9 h-9 surface-well flex items-center justify-center text-[#C7FC02]">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <h3 className="type-card-title">Zero-Key Local Mode</h3>
          </div>
          <p className="type-body">
            Click <strong className="text-[#FEFDFE] font-semibold">Demo: Buggy Java Shop</strong> to watch real Java
            parsing, bug detection, JUnit 5 failures on OpenJDK, automated patching, and green verification with zero setup.
          </p>
        </div>

        <div className="surface-card p-5">
          <div className="flex items-center gap-2.5 mb-3">
            <div className="w-9 h-9 surface-well flex items-center justify-center text-[#C7FC02]">
              <Key className="w-4 h-4" />
            </div>
            <h3 className="type-card-title">Gemini Tool-Calling Agent</h3>
          </div>
          <p className="type-body">
            Provide a Gemini API key to unlock the multi-turn agent loop across 7 sandboxed tools: class indexing,
            file reading, code search, test generation, JUnit execution, surgical patching, and git diffing.
          </p>
        </div>

        <div className="surface-card p-5">
          <div className="flex items-center gap-2.5 mb-3">
            <div className="w-9 h-9 surface-well flex items-center justify-center text-[#C7FC02]">
              <GitPullRequest className="w-4 h-4" />
            </div>
            <h3 className="type-card-title">Review-Before-PR Safety</h3>
          </div>
          <div className="space-y-2.5 type-ui text-[#E4EBFE]">
            <div className="flex items-start gap-2">
              <Check className="w-4 h-4 text-[#C7FC02] flex-shrink-0 mt-0.5" />
              <span>Inspect the exact unified diff and passing JUnit runs before creating a PR.</span>
            </div>
            <div className="flex items-start gap-2">
              <Check className="w-4 h-4 text-[#C7FC02] flex-shrink-0 mt-0.5" />
              <span>GitHub tokens stay session-only and are never written to disk.</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
