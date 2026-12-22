import React, { useState, useRef, useEffect } from 'react';
import { Download, ExternalLink, Copy, Check, Search, RotateCcw } from 'lucide-react';
import AutoDocLogo from '../common/AutoDocLogo';
import DocsSearchPalette from './DocsSearchPalette';
import { Button, Badge, Keycap } from '../ui/primitives';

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
      `# Investigation Report — ${report.repo_name}`,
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

    navigator?.clipboard?.writeText(md).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const repoDisplay = (report?.repo_url || '')
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/^demo:\/\//i, '') || report?.repo_name;

  return (
    <header className="h-14 bg-[#FFFFFF] border-b border-[rgba(23,23,23,0.08)] px-5 flex items-center justify-between gap-4 sticky top-0 z-40">
      <div className="flex items-center gap-3 min-w-0">
        <AutoDocLogo size={24} showWordmark={false} />
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[14px] font-mono font-medium text-[#171717] truncate max-w-[260px]">
            {repoDisplay}
          </span>
          {report?.repo_url && !report?.is_demo && (
            <a
              href={report.repo_url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#737373] hover:text-[#171717]"
              title="Open repository on GitHub"
            >
              <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
            </a>
          )}
          <Badge tone={report?.mode === 'ai' ? 'accent' : 'neutral'} className="hidden sm:inline-flex">
            {report?.mode === 'ai' ? report?.llm_model || 'AI Agent' : 'Static + JDK'}
          </Badge>
        </div>
      </div>

      {/* Quiet Search Input with Keycaps */}
      <div className="flex-1 max-w-md relative hidden md:block">
        <Search className="w-4 h-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.5} />
        <input
          ref={searchInputRef}
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          onFocus={() => setIsSearchOpen(true)}
          onBlur={() => setTimeout(() => setIsSearchOpen(false), 180)}
          placeholder="Search classes, bugs, tests, files"
          className="w-full h-9 pl-9 pr-14 text-[13px] bg-[#F4F4F5] border border-transparent focus:bg-[#FFFFFF] focus:border-[#2563EB] rounded-[8px] text-[#171717] placeholder:text-[#737373] focus:outline-none transition-colors"
        />
        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1 pointer-events-none">
          <Keycap>/</Keycap>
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
        <Button variant="secondary" size="sm" onClick={handleCopyAll}>
          {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" strokeWidth={1.75} /> : <Copy className="w-3.5 h-3.5 text-[#525252]" strokeWidth={1.5} />}
          <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy MD'}</span>
        </Button>

        {downloadUrl && (
          <a
            href={downloadUrl}
            download
            className="pressable inline-flex items-center justify-center gap-1.5 h-8 px-3 text-[13px] font-medium rounded-[8px] bg-[#171717] text-white hover:bg-[#2E2E2E] border border-[#171717] shadow-card"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Export ZIP</span>
          </a>
        )}

        <Button variant="ghost" size="sm" onClick={onReset} title="Investigate another repository">
          <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
          <span className="hidden lg:inline">New</span>
        </Button>
      </div>
    </header>
  );
}
