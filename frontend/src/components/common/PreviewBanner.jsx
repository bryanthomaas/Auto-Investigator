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
      className={`w-full surface-card px-4 py-3 text-left ${className}`}
      role="alert"
      aria-live="polite"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 type-ui text-[#E4EBFE]">
          <Info className="w-4 h-4 text-[#C7FC02] flex-shrink-0" />
          <span>
            <strong className="text-[#FEFDFE] font-semibold">Local Static + JDK Mode:</strong> Real Java indexing, bug
            scanning, and JUnit 5 execution work out of the box. Add a Gemini key for autonomous AI tool calling.
          </span>
        </div>

        {onConfigureKey && (
          <button
            type="button"
            onClick={onConfigureKey}
            className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs flex-shrink-0"
            title="Configure Gemini API Key"
          >
            <Key className="w-3.5 h-3.5 text-[#C7FC02]" />
            <span>Add Key</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  );
}
