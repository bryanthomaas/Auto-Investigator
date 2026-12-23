import React, { useState, useRef, useEffect } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  KeyRound,
  Lock,
  Moon,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  Zap,
} from 'lucide-react';
import AutoDocLogo from '../common/AutoDocLogo';
import DocsSearchPalette from './DocsSearchPalette';
import { useTheme } from '../../context/ThemeContext';
import { Button, Badge, Keycap } from '../ui/primitives';

export default function TopHeader({
  report,
  downloadUrl,
  hasGemini = false,
  apiKeyLocked = false,
  searchQuery,
  onSearchChange,
  onSelectSection,
  onSelectClass,
  onOpenAskAI,
  onOpenKeys,
  onOpenGuide,
  onReset,
}) {
  const { isDark, toggleTheme } = useTheme();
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

  const repoDisplay =
    (report?.repo_url || '')
      .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
      .replace(/^demo:\/\//i, '') || report?.repo_name;

  const isGithubRepo = Boolean(report?.repo_url && /^https?:\/\/(www\.)?github\.com\//i.test(report.repo_url));
  const indexMs = report?.timings_ms?.index_ms;
  const totalMs = report?.timings_ms?.total_ms;
  const aiActive = Boolean(hasGemini || report?.mode === 'ai');

  return (
    <header
      className="h-16 border-b border-[var(--border-hairline)] px-5 flex items-center justify-between gap-3 sticky top-0 z-40 backdrop-blur-md"
      style={{ backgroundColor: 'var(--bg-header)' }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <AutoDocLogo size={26} showWordmark={false} />
        <div className="flex items-center gap-2.5 min-w-0">
          {isGithubRepo ? (
            <a
              href={report.repo_url}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open ${repoDisplay} on GitHub`}
              className="text-[15px] font-mono font-semibold text-[var(--accent-ink)] underline decoration-dotted decoration-[var(--accent-border)] underline-offset-4 hover:decoration-solid hover:text-[var(--accent)] truncate max-w-[240px] transition-colors"
            >
              {repoDisplay}
            </a>
          ) : (
            <span className="text-[15px] font-mono font-semibold text-[var(--text-primary)] truncate max-w-[240px]">
              {repoDisplay}
            </span>
          )}

          {aiActive ? (
            <Badge tone="accent" className="hidden sm:inline-flex">
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Mode</span>
            </Badge>
          ) : (
            <Badge tone="neutral" className="hidden xl:inline-flex">
              Static + JDK
            </Badge>
          )}

          {typeof indexMs === 'number' && (
            <span
              className="hidden 2xl:inline-flex items-center gap-1 text-[12px] font-mono text-[var(--text-muted)] tabular"
              title={`Clone ${report?.timings_ms?.clone_ms ?? 0}ms · Index ${indexMs}ms · Total ${totalMs ?? 0}ms`}
            >
              <Zap className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.75} />
              <span>
                {report?.cache_hit ? 'Cached · ' : ''}
                {indexMs}ms index
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Search Input */}
      <div
        className="flex-1 max-w-md relative hidden lg:block"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) {
            setIsSearchOpen(false);
          }
        }}
      >
        <Search
          className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          strokeWidth={1.75}
        />
        <input
          ref={searchInputRef}
          type="text"
          aria-label="Search classes, bugs, tests, files"
          aria-expanded={isSearchOpen}
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          onFocus={() => setIsSearchOpen(true)}
          placeholder="Search classes, bugs, tests, files"
          className="w-full h-9 pl-9 pr-12 text-[14px] bg-[var(--bg-subtle)] border border-[var(--border-strong)] focus:bg-[var(--bg-surface)] focus:border-[var(--accent)] rounded-[8px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors"
        />
        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1 pointer-events-none">
          <Keycap>/</Keycap>
        </div>

        {isSearchOpen && (
          <DocsSearchPalette
            report={report}
            searchQuery={searchQuery}
            onSelectSection={onSelectSection}
            onSelectClass={onSelectClass}
            isOpen={isSearchOpen}
            onClose={() => setIsSearchOpen(false)}
          />
        )}
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        {/* Single Uniform Ask AI Button */}
        <Button variant="primary" size="sm" onClick={onOpenAskAI} className="ask-ai-btn">
          <Sparkles className="w-4 h-4" strokeWidth={2} />
          <span>Ask AI</span>
        </Button>

        <Button
          variant={aiActive ? 'accent' : 'secondary'}
          size="sm"
          onClick={onOpenKeys}
          title={aiActive ? 'Manage locked API keys' : 'Add Gemini API key for AI Mode'}
        >
          {apiKeyLocked ? (
            <Lock className="w-3.5 h-3.5" strokeWidth={2} />
          ) : (
            <KeyRound className="w-4 h-4" strokeWidth={1.75} />
          )}
          <span className="hidden xl:inline">{aiActive ? 'Keys' : 'API keys'}</span>
        </Button>

        <Button variant="secondary" size="sm" onClick={onOpenGuide} title="How Auto-Investigator works">
          <BookOpen className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.75} />
          <span className="hidden xl:inline">Guide</span>
        </Button>

        <Button
          variant="secondary"
          size="sm"
          onClick={toggleTheme}
          title={isDark ? 'Switch to Light mode' : 'Switch to Dark mode'}
          aria-label={isDark ? 'Switch to Light mode' : 'Switch to Dark mode'}
        >
          {isDark ? (
            <Sun key="sun" className="theme-spin w-4 h-4 text-[var(--accent-ink)]" strokeWidth={1.75} />
          ) : (
            <Moon key="moon" className="theme-spin w-4 h-4 text-[var(--accent)]" strokeWidth={1.75} />
          )}
          <span className="hidden 2xl:inline-grid stable-label">
            <span className={isDark ? '' : 'invisible'}>Light</span>
            <span className={!isDark ? '' : 'invisible'}>Dark</span>
          </span>
        </Button>

        <Button variant="secondary" size="sm" onClick={handleCopyAll}>
          {copied ? (
            <Check key="check" className="check-pop w-4 h-4 text-[var(--positive)]" strokeWidth={2} />
          ) : (
            <Copy className="w-4 h-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
          )}
          <span className="hidden xl:inline-grid stable-label">
            <span className={!copied ? '' : 'invisible'}>Copy MD</span>
            <span className={copied ? '' : 'invisible'}>Copied</span>
          </span>
        </Button>

        {downloadUrl && (
          <a
            href={downloadUrl}
            download
            className="pressable inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-[13.5px] font-medium rounded-[8px] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)] shadow-card"
          >
            <Download className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.75} />
            <span className="hidden sm:inline">ZIP</span>
          </a>
        )}

        <Button variant="ghost" size="sm" onClick={onReset} title="Investigate another repository">
          <RotateCcw className="w-4 h-4" strokeWidth={1.75} />
          <span className="hidden xl:inline">New</span>
        </Button>
      </div>
    </header>
  );
}
