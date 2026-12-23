import React, { Suspense, lazy, useState, useRef } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  GitPullRequest,
  Github,
  KeyRound,
  Lock,
  Moon,
  Sparkles,
  Sun,
} from 'lucide-react';
import AutoDocLogo from '../common/AutoDocLogo';
import { useTheme } from '../../context/ThemeContext';
import { Button, Card, Badge } from '../ui/primitives';
import SlidingTabs from '../ui/SlidingTabs';

const GuideModal = lazy(() => import('../common/GuideModal'));

const SHOWCASE_TABS = [
  { id: 'arch', label: 'Architecture' },
  { id: 'diff', label: 'Bugs & Diff' },
  { id: 'tests', label: 'JUnit 5' },
  { id: 'ai', label: 'AI & PR' },
];
const PILL_DELAYS = [155, 195, 225, 250];

const SAMPLE_REPOS = [
  { label: 'junit-team/junit5-samples', url: 'https://github.com/junit-team/junit5-samples' },
  { label: 'google/gson', url: 'https://github.com/google/gson' },
  { label: 'apache/commons-lang', url: 'https://github.com/apache/commons-lang' },
  { label: 'google/guava', url: 'https://github.com/google/guava' },
];

const PREVIEW_DIFF = [
  { type: 'meta', text: 'gson/src/main/java/com/google/gson/internal/bind/TypeAdapters.java' },
  { type: 'ctx', text: '    public Number read(JsonReader in) throws IOException {' },
  { type: 'del', text: '-       int value = cache.get(key);' },
  { type: 'add', text: '+       int value = cache.getOrDefault(key, 0);' },
  { type: 'ctx', text: '        return value;' },
  { type: 'meta', text: 'src/main/java/com/example/project/Calculator.java' },
  { type: 'del', text: '-       if (mode == "STRICT") {' },
  { type: 'add', text: '+       if ("STRICT".equals(mode)) {' },
];

const PREVIEW_TESTS = [
  { name: 'addsTwoNumbersCorrectly', before: 'failed', after: 'passed' },
  { name: 'handlesZeroDivisionWithIllegalArgument', before: 'error', after: 'passed' },
  { name: 'evaluatesBoundaryConditionAtLimit', before: 'failed', after: 'passed' },
  { name: 'parsesStrictModeWithRuntimeString', before: 'failed', after: 'passed' },
];

const PREVIEW_ARCH_NODES = [
  { name: 'Gson', role: 'Entry point for JSON serialization & deserialization', deps: ['TypeAdapter', 'JsonReader'] },
  { name: 'TypeAdapters', role: 'Built-in primitive & collection adapters', deps: ['JsonWriter'] },
  { name: 'ConstructorConstructor', role: 'Reflective instance allocation strategy', deps: [] },
];

export default function LandingPage({
  onSubmit,
  loading,
  hasGemini,
  apiKeyLocked,
  onOpenKeys,
}) {
  const { isDark, toggleTheme } = useTheme();
  const [repoUrl, setRepoUrl] = useState('');
  const [selectedPrompt, setSelectedPrompt] = useState('');
  const [ctaPulseKey, setCtaPulseKey] = useState(0);
  const [previewTab, setPreviewTab] = useState('diff'); // 'arch' | 'diff' | 'tests' | 'ai'
  const [tabDir, setTabDir] = useState(1);
  const [guideOpen, setGuideOpen] = useState(false);
  const [error, setError] = useState(null);

  const inputRef = useRef(null);

  const handlePreviewTabChange = (nextTab) => {
    const oldIdx = SHOWCASE_TABS.findIndex((t) => t.id === previewTab);
    const nextIdx = SHOWCASE_TABS.findIndex((t) => t.id === nextTab);
    setTabDir(nextIdx >= oldIdx ? 1 : -1);
    setPreviewTab(nextTab);
  };

  const stageRepoUrl = (url, label) => {
    setError(null);
    setRepoUrl(url);
    setSelectedPrompt(`Loaded ${label} — click Investigate to start.`);
    setCtaPulseKey((k) => k + 1);
    inputRef.current?.focus();
  };

  const submitUrl = (raw) => {
    setError(null);
    const trimmed = raw.trim();
    if (!trimmed) {
      setError('Enter a public GitHub repository URL or pick one below.');
      return;
    }

    const sanitized = trimmed
      .replace(/[?#].*$/, '')
      .replace(/\/(tree|blob)\/.*$/, '')
      .replace(/\/$/, '');
    if (!/^https?:\/\/(www\.)?github\.com\/[\w.-]+\/[\w.-]+(?:\.git)?$/i.test(sanitized)) {
      setError('Enter a valid public GitHub URL, such as https://github.com/owner/repo.');
      return;
    }

    onSubmit({ repoUrl: sanitized });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submitUrl(repoUrl);
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      {/* Clean Top Navigation */}
      <header
        className="h-16 border-b border-[var(--border-hairline)] backdrop-blur-md sticky top-0 z-30"
        style={{ backgroundColor: 'var(--bg-header)' }}
      >
        <div className="max-w-[1440px] mx-auto h-full px-6 md:px-10 flex items-center justify-between gap-4">
          <AutoDocLogo prominent={true} showWordmark={true} />

          <div className="flex items-center gap-2.5">
            {hasGemini && (
              <Badge tone="accent" className="hidden sm:inline-flex">
                <Sparkles className="w-3.5 h-3.5" />
                <span>AI Mode</span>
              </Badge>
            )}

            <Button type="button" variant="secondary" size="sm" onClick={() => setGuideOpen(true)}>
              <BookOpen className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.75} />
              <span>Guide</span>
            </Button>

            <Button
              type="button"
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
              <span className="hidden sm:inline-grid stable-label">
                <span className={isDark ? '' : 'invisible'}>Light</span>
                <span className={!isDark ? '' : 'invisible'}>Dark</span>
              </span>
            </Button>

            <Button
              type="button"
              variant={hasGemini ? 'accent' : 'secondary'}
              size="sm"
              onClick={onOpenKeys}
            >
              {apiKeyLocked ? (
                <Lock className="w-3.5 h-3.5" strokeWidth={2} />
              ) : (
                <KeyRound className="w-4 h-4" strokeWidth={1.75} />
              )}
              <span>{hasGemini ? 'Keys locked' : 'API keys'}</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Full-Screen 2-Column Asymmetric Split */}
      <main className="flex-1 flex items-center">
        <div className="max-w-[1440px] w-full mx-auto px-6 md:px-10 py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Left column: hero copy and repository input */}
          <div className="lg:col-span-6 min-w-0 space-y-6">
            <div className="space-y-4">
              <h1
                className="hero-lead text-[38px] sm:text-[54px] leading-[1.06] tracking-[-0.035em] font-bold text-[var(--text-primary)]"
                style={{ '--delay': '0ms' }}
              >
                Investigate Java repos{' '}
                <span className="text-[var(--accent)]">from map to PR</span>
              </h1>
              <p
                className="hero-support text-[17px] sm:text-[17.5px] leading-[1.6] text-[var(--text-secondary)] max-w-[50ch]"
                style={{ '--delay': '65ms' }}
              >
                Paste any public GitHub repository to{' '}
                <strong className="text-[var(--text-primary)] font-semibold">map classes and dependency graphs</strong>,
                browse its{' '}
                <strong className="text-[var(--text-primary)] font-semibold">interactive file tree & build dependencies</strong>,
                run <strong className="text-[var(--text-primary)] font-semibold">JUnit 5 tests on a real JVM</strong>,
                inspect methods with AI, and open a verified{' '}
                <strong className="text-[var(--text-primary)] font-semibold">GitHub pull request</strong>.
              </p>
            </div>

            {/* Primary Action Form + Zero-CLS Reserved Status Slot */}
            <form onSubmit={handleSubmit} className="hero-support space-y-2.5" style={{ '--delay': '115ms' }}>
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1 min-w-0">
                  <Github
                    className="w-4 h-4 text-[var(--accent)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                  />
                  <input
                    ref={inputRef}
                    type="text"
                    aria-label="GitHub repository URL"
                    value={repoUrl}
                    onChange={(e) => {
                      setRepoUrl(e.target.value);
                      if (selectedPrompt) setSelectedPrompt('');
                      if (error) setError(null);
                    }}
                    placeholder="https://github.com/owner/repository"
                    className="w-full h-12 pl-10 pr-4 text-[14.5px] font-mono font-medium bg-[var(--bg-surface)] border-2 border-[var(--border-strong)] rounded-[10px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] shadow-card focus:border-[var(--accent)] transition-colors"
                    autoComplete="off"
                    spellCheck="false"
                  />
                </div>

                <Button
                  key={ctaPulseKey}
                  type="submit"
                  variant="primary"
                  size="lg"
                  disabled={loading}
                  className={`group flex-shrink-0 ${selectedPrompt ? 'cta-pulse' : ''}`}
                >
                  <span>Investigate</span>
                  <ArrowRight className="w-4 h-4 chevron-spring group-hover:translate-x-0.5" strokeWidth={2} />
                </Button>
              </div>

              <div className="min-h-[24px] flex items-center" aria-live="polite">
                {error ? (
                  <p role="alert" className="step-reveal text-[14px] font-medium text-[var(--negative-ink)]">
                    {error}
                  </p>
                ) : selectedPrompt ? (
                  <p className="step-reveal text-[14px] font-medium text-[var(--accent-ink)] flex items-center gap-2">
                    <ArrowRight className="w-4 h-4 flex-shrink-0" strokeWidth={2} />
                    <span>{selectedPrompt}</span>
                  </p>
                ) : null}
              </div>
            </form>

            {/* Sample GitHub Repositories Picker */}
            <div className="space-y-3">
              <div className="hero-support text-[14px] font-medium text-[var(--text-secondary)]" style={{ '--delay': '145ms' }}>
                Pick a real GitHub repository to load into the search bar
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {SAMPLE_REPOS.map((sample, idx) => {
                  const isLoaded = repoUrl === sample.url;
                  return (
                    <button
                      key={sample.label}
                      type="button"
                      style={{ '--delay': `${PILL_DELAYS[idx] ?? 250}ms` }}
                      onClick={() => stageRepoUrl(sample.url, sample.label)}
                      className={`pill-pop pressable h-9 px-3.5 rounded-[9px] text-[13px] font-mono border inline-flex items-center gap-2 ${
                        isLoaded
                          ? 'bg-[var(--cta-bg)] text-[var(--cta-ink)] border-[var(--cta-bg)] font-semibold shadow-card'
                          : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-strong)] hover:border-[var(--accent)] hover:text-[var(--accent-ink)]'
                      }`}
                    >
                      <span>{sample.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Interactive 4-Tab Capability Showcase */}
          <div className="lg:col-span-6 min-w-0 hero-lead" style={{ '--delay': '90ms' }}>
            <Card className="overflow-hidden border-[var(--border-strong)] shadow-float">
              <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[13px] font-mono text-[var(--text-secondary)] truncate min-w-0">
                  <span className="text-[var(--text-primary)] font-semibold">google/gson</span>
                  <span className="text-[var(--text-muted)]">/</span>
                  <span className="text-[var(--accent-ink)]">auto-investigator</span>
                </div>

                <SlidingTabs
                  tabs={SHOWCASE_TABS}
                  value={previewTab}
                  onChange={handlePreviewTabChange}
                  ariaLabel="Product capability previews"
                  className="text-[12.5px] p-0.5 rounded-[8px]"
                  buttonClassName="px-2.5 py-1 rounded-[6px]"
                />
              </div>

              <div
                key={previewTab}
                className={tabDir >= 0 ? 'slide-from-right' : 'slide-from-left'}
              >
              {previewTab === 'arch' && (
                <div className="p-5 bg-[var(--bg-surface)] space-y-3.5 h-[310px] overflow-y-auto">
                  <div className="text-[13.5px] text-[var(--text-secondary)]">
                    Interactive class graph, clickable method snippets, and build-file dependency lookup:
                  </div>
                  <div className="space-y-2.5">
                    {PREVIEW_ARCH_NODES.map((node) => (
                      <div
                        key={node.name}
                        className="p-3.5 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <div className="font-mono text-[14px] font-semibold text-[var(--accent-ink)]">
                            {node.name}
                          </div>
                          <div className="text-[13px] text-[var(--text-secondary)]">{node.role}</div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {node.deps.length > 0 ? (
                            node.deps.map((d) => (
                              <Badge key={d} tone="accent">
                                → {d}
                              </Badge>
                            ))
                          ) : (
                            <Badge tone="neutral">Core utility</Badge>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {previewTab === 'diff' && (
                <div className="p-4 bg-[var(--bg-surface)] font-mono text-[12.5px] leading-[1.65] overflow-auto h-[310px]">
                  {PREVIEW_DIFF.map((row, idx) => (
                    <div
                      key={idx}
                      className={`px-2.5 py-0.5 rounded-[4px] whitespace-pre ${
                        row.type === 'meta'
                          ? 'text-[var(--text-secondary)] bg-[var(--bg-subtle)] font-semibold mt-2 first:mt-0 mb-1'
                          : row.type === 'del'
                          ? 'bg-[var(--negative-soft)] text-[var(--negative-ink)]'
                          : row.type === 'add'
                          ? 'bg-[var(--positive-soft)] text-[var(--positive-ink)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {row.text}
                    </div>
                  ))}
                </div>
              )}

              {previewTab === 'tests' && (
                <div className="p-4 bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)] h-[310px] overflow-y-auto">
                  {PREVIEW_TESTS.map((t) => (
                    <div key={t.name} className="py-3 flex items-center justify-between gap-3 text-[13px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="w-4 h-4 text-[var(--positive)] flex-shrink-0" strokeWidth={2} />
                        <span className="font-mono text-[var(--text-primary)] font-medium truncate">{t.name}</span>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono text-[12px] flex-shrink-0">
                        <span className="text-[var(--negative-ink)] line-through">{t.before}</span>
                        <span className="text-[var(--text-muted)]">→</span>
                        <span className="text-[var(--positive-ink)] font-semibold">{t.after}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {previewTab === 'ai' && (
                <div className="p-5 bg-[var(--bg-surface)] space-y-3.5 h-[310px] overflow-y-auto">
                  <div className="p-3.5 rounded-[10px] bg-[var(--accent-soft)] border border-[var(--accent-border)] space-y-1.5">
                    <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[var(--accent-ink)]">
                      <Sparkles className="w-4 h-4" strokeWidth={2} />
                      <span>Ask the Codebase & Method Explainer</span>
                    </div>
                    <p className="text-[13.5px] text-[var(--text-secondary)] leading-[1.5]">
                      Add a Gemini API key to ask grounded questions with file citations, explain any Java method, or
                      generate targeted JUnit 5 tests in one click.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                        AI Pre-Merge Risk Audit
                      </span>
                      <Badge tone="positive">Security & regression check</Badge>
                    </div>
                    <p className="text-[13.5px] text-[var(--text-secondary)] leading-[1.5]">
                      Audits unified diffs for null-safety, edge cases, and concurrency hazards before opening a GitHub
                      Pull Request.
                    </p>
                  </div>
                </div>
              )}
              </div>

              <div className="px-4 py-3 bg-[var(--bg-subtle)] border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3 text-[13.5px]">
                <div className="flex items-center gap-2">
                  <Badge tone="accent">
                    <Check className="w-3.5 h-3.5" strokeWidth={2.25} />
                    <span>Real GitHub repos</span>
                  </Badge>
                  <span className="text-[var(--text-muted)] font-mono text-[12px]">
                    OpenJDK + JUnit 5
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    stageRepoUrl('https://github.com/junit-team/junit5-samples', 'junit-team/junit5-samples')
                  }
                  className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--accent-ink)] hover:underline"
                >
                  <GitPullRequest className="w-4 h-4" strokeWidth={1.75} />
                  <span>Load junit5-samples</span>
                </button>
              </div>
            </Card>
          </div>
        </div>
      </main>

      {guideOpen && (
        <Suspense fallback={null}>
          <GuideModal isOpen={guideOpen} onClose={() => setGuideOpen(false)} onOpenKeys={onOpenKeys} />
        </Suspense>
      )}
    </div>
  );
}
