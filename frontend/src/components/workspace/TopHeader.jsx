import React, { useState, useRef, useEffect } from 'react';
import {
  Download,
  ExternalLink,
  Copy,
  Check,
  Search,
  RotateCcw,
  Command,
} from 'lucide-react';
import AutoDocLogo from '../common/AutoDocLogo';
import DocsSearchPalette from './DocsSearchPalette';

export default function TopHeader({
  report,
  downloadUrl,
  searchQuery,
  onSearchChange,
  onSelectSection,
  onReset,
}) {
  const [copied, setCopied] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const searchInputRef = useRef(null);

  useEffect(() => {
    const handleKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      const isEditing = tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setIsSearchOpen(true);
      } else if (e.key === '/' && !isEditing) {
        e.preventDefault();
        searchInputRef.current?.focus();
        setIsSearchOpen(true);
      } else if (e.key === 'Escape') {
        setIsSearchOpen(false);
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleCopyAll = () => {
    if (!report) return;
    const md = [
      report.overview || '',
      '---',
      report.architecture || '',
      report.mermaid_diagram ? `\`\`\`mermaid\n${report.mermaid_diagram}\n\`\`\`` : '',
      '---',
      report.failure_analysis || '',
      report.git_diff ? `## Proposed Diff\n\n\`\`\`diff\n${report.git_diff}\n\`\`\`` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(md).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <header className="bg-[#012487] border-b border-[#FEFDFE]/15 px-6 h-14 flex items-center justify-between gap-4 sticky top-0 z-40">
      <div className="flex items-center gap-3 min-w-0">
        <AutoDocLogo size={32} showWordmark={false} />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold font-display text-[#FEFDFE] tracking-tight truncate max-w-xs">
              {report?.repo_name || 'Investigation Workspace'}
            </h2>
            {report?.repo_url && !report?.is_demo && (
              <a
                href={report.repo_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#B2C6FA] hover:text-[#C7FC02] transition-colors"
                title="Open repository on GitHub"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono font-medium bg-[#012EA8] text-[#C7FC02] border border-[#C7FC02]/40">
              {report?.mode === 'ai' ? `AI Agent (${report?.llm_model || 'Gemini'})` : 'Static + JDK Mode'}
            </span>
          </div>
          <span className="text-xs text-[#E4EBFE] font-mono">
            {report?.detected_framework || 'Repository Investigation'}
          </span>
        </div>
      </div>

      <div className="flex-1 max-w-md relative hidden md:block rounded-lg">
        <Search className="w-3.5 h-3.5 text-[#B2C6FA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={searchInputRef}
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          onFocus={() => setIsSearchOpen(true)}
          onBlur={() => setTimeout(() => setIsSearchOpen(false), 200)}
          placeholder="Search classes, bugs, tests, files... (Press /)"
          className="w-full pl-9 pr-10 py-1.5 rounded-lg ocean-input border border-[#FEFDFE]/20 text-xs font-mono text-[#FEFDFE] placeholder-[#B2C6FA] focus:outline-none focus:border-[#C7FC02] transition-all"
        />
        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5 pointer-events-none text-[10px] text-[#E4EBFE] font-mono bg-[#012EA8] border border-[#FEFDFE]/15 px-1.5 py-0.5 rounded">
          <Command className="w-2.5 h-2.5" />
          <span>K</span>
        </div>

        {isSearchOpen && (
          <DocsSearchPalette
            report={report}
            searchQuery={searchQuery}
            onSelectSection={onSelectSection}
            isOpen={isSearchOpen}
            onClose={() => setIsSearchOpen(false)}
          />
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={handleCopyAll}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#012EA8] hover:bg-[#013CD3] text-xs font-medium text-[#FEFDFE] border border-[#FEFDFE]/20 transition-colors"
          title="Copy full investigation report as Markdown"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-[#C7FC02]" /> : <Copy className="w-3.5 h-3.5 text-[#C7FC02]" />}
          <span className="hidden sm:inline font-mono">{copied ? 'Copied' : 'Copy MD'}</span>
        </button>

        {downloadUrl && (
          <a
            href={downloadUrl}
            download
            className="btn-royal-shine flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="font-sans">Download ZIP</span>
          </a>
        )}

        <button
          onClick={onReset}
          className="p-1.5 rounded-lg bg-[#012EA8] hover:bg-[#013CD3] text-[#E4EBFE] hover:text-[#C7FC02] border border-[#FEFDFE]/20 transition-colors"
          title="Investigate another repository"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
