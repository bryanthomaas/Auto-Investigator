import React from 'react';
import { Info, Key, ArrowRight } from 'lucide-react';

export default function PreviewBanner({
  apiKey = '',
  serverConfigured = false,
  onConfigureKey,
  className = '',
}) {
  const isStatic = (!apiKey || apiKey.trim() === '') && !serverConfigured;
  if (!isStatic) return null;

  return (
    <div
      className={`w-full rounded-lg border border-[#FEFDFE]/20 ocean-card bg-[#012CA2] px-4 py-2.5 text-left ${className}`}
      role="alert"
      aria-live="polite"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs sm:text-sm font-sans text-[#E4EBFE]">
          <Info className="w-4 h-4 text-[#C7FC02] flex-shrink-0" />
          <span>
            <strong className="text-[#FEFDFE] font-semibold">Local Static + JDK Mode:</strong> Real Java indexing, bug
            scanning & JUnit 5 execution work out-of-the-box. Add a Gemini key for full autonomous AI tool-calling.
          </span>
        </div>

        {onConfigureKey && (
          <button
            type="button"
            onClick={onConfigureKey}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-[#012487] hover:bg-[#C7FC02] text-[#FEFDFE] hover:text-[#011650] border border-[#FEFDFE]/20 hover:border-[#C7FC02] transition-colors flex-shrink-0 font-sans"
            title="Configure Gemini API Key"
          >
            <Key className="w-3.5 h-3.5" />
            <span>Add Key</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  );
}
