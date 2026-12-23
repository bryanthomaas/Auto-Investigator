import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  GitPullRequest,
  Github,
  KeyRound,
  Moon,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import AutoDocLogo from '../common/AutoDocLogo';
import GuideModal from '../common/GuideModal';
import { useTheme } from '../../context/ThemeContext';
import { Button, Card, Badge } from '../ui/primitives';

const SAMPLE_REPOS = [
  { label: 'Demo: Buggy Java Shop', tag: 'Demo', url: 'demo://buggy-java-shop', primary: true },
  { label: 'google/gson', tag: 'GitHub', url: 'https://github.com/google/gson' },
  { label: 'apache/commons-lang', tag: 'GitHub', url: 'https://github.com/apache/commons-lang' },
  { label: 'junit-team/junit5-samples', tag: 'GitHub', url: 'https://github.com/junit-team/junit5-samples' },
];

const PREVIEW_DIFF = [
  { type: 'meta', text: 'src/main/java/com/demo/shop/DiscountPolicy.java' },
  { type: 'ctx', text: '    public int calculateBulkDiscountCents(int subtotalCents, int quantity) {' },
  { type: 'del', text: '-       if (quantity > BULK_THRESHOLD) {' },
  { type: 'del', text: '-           return subtotalCents * (BULK_DISCOUNT_PERCENT / 100);' },
  { type: 'add', text: '+       if (quantity >= BULK_THRESHOLD) {' },
  { type: 'add', text: '+           return (subtotalCents * BULK_DISCOUNT_PERCENT) / 100;' },
  { type: 'ctx', text: '        }' },
  { type: 'meta', text: 'src/main/java/com/demo/shop/OrderCalculator.java' },
  { type: 'del', text: '-       if (couponCode == "SAVE20") {' },
  { type: 'add', text: '+       if ("SAVE20".equals(couponCode)) {' },
];

const PREVIEW_TESTS = [
  { name: 'bulkDiscountAppliesAtExactThresholdOfTenItems', before: 'failed', after: 'passed' },
  { name: 'percentageDiscountDoesNotTruncateToZero', before: 'failed', after: 'passed' },
  { name: 'reserveReturnsFalseForUnknownSkuInsteadOfNullPointer', before: 'error', after: 'passed' },
  { name: 'reserveRejectsNonPositiveQuantity', before: 'failed', after: 'passed' },
  { name: 'checkoutAppliesCouponEvenWithNonInternedString', before: 'failed', after: 'passed' },
];

const PREVIEW_ARCH_NODES = [
  { name: 'OrderCalculator', role: 'Orchestrates checkout & coupon pricing', deps: ['InventoryService', 'DiscountPolicy'] },
  { name: 'DiscountPolicy', role: 'Bulk threshold & percentage math', deps: [] },
  { name: 'InventoryService', role: 'SKU stock reservation & validation', deps: [] },
];

export default function LandingPage({ onSubmit, loading }) {
  const { isDark, toggleTheme } = useTheme();
  const [repoUrl, setRepoUrl] = useState('');
  const [selectedPrompt, setSelectedPrompt] = useState('');
  const [ctaPulseKey, setCtaPulseKey] = useState(0);
  const [previewTab, setPreviewTab] = useState('diff'); // 'arch' | 'diff' | 'tests' | 'ai'
  const [keysOpen, setKeysOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [health, setHealth] = useState(null);
  const [error, setError] = useState(null);

  const inputRef = useRef(null);

  const [apiKey, setApiKey] = useState(() => {
    try {
      return (localStorage.getItem('user_gemini_api_key') || '').trim();
    } catch {
      return '';
    }
  });
  const [githubToken, setGithubToken] = useState(() => {
    try {
      return (sessionStorage.getItem('user_github_token') || '').trim();
    } catch {
      return '';
    }
  });

  useEffect(() => {
    axios
      .get('/api/health')
      .then((res) => setHealth(res.data))
      .catch(() => {});
  }, []);

  const saveApiKey = (val) => {
    const clean = val.trim().replace(/\s+/g, '');
    setApiKey(clean);
    try {
      if (clean) localStorage.setItem('user_gemini_api_key', clean);
      else localStorage.removeItem('user_gemini_api_key');
    } catch {
      /* ignore */
    }
  };

  const saveGithubToken = (val) => {
    const clean = val.trim().replace(/\s+/g, '');
    setGithubToken(clean);
    try {
      if (clean) sessionStorage.setItem('user_github_token', clean);
      else sessionStorage.removeItem('user_github_token');
    } catch {
      /* ignore */
    }
  };

  const stageRepoUrl = (url, label) => {
    setError(null);
    setRepoUrl(url);
    setSelectedPrompt(`Loaded ${label} — click Investigate to run.`);
    setCtaPulseKey((k) => k + 1);
    inputRef.current?.focus();
  };

  const submitUrl = (raw) => {
    setError(null);
    const trimmed = raw.trim();
    if (!trimmed) {
      setError('Enter a public GitHub repository URL or pick a repository below.');
      return;
    }

    if (trimmed === 'demo://buggy-java-shop') {
      onSubmit({ repoUrl: trimmed, apiKey: apiKey || null, githubToken: githubToken || null });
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

    onSubmit({ repoUrl: sanitized, apiKey: apiKey || null, githubToken: githubToken || null });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submitUrl(repoUrl);
  };

  const hasGemini = Boolean(apiKey || health?.gemini_configured);
  const hasGithub = Boolean(githubToken || health?.github_configured);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col view-enter">
      {/* Clean Top Navigation — Zero Green Dots */}
      <header
        className="h-16 border-b border-[var(--border-hairline)] backdrop-blur-md sticky top-0 z-30"
        style={{ backgroundColor: 'var(--bg-header)' }}
      >
        <div className="max-w-[1440px] mx-auto h-full px-6 md:px-10 flex items-center justify-between gap-4">
          <AutoDocLogo prominent={true} showWordmark={true} />

          <div className="flex items-center gap-2.5 relative">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setGuideOpen(true)}
            >
              <BookOpen className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.75} />
              <span>Guide</span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={toggleTheme}
              title={isDark ? 'Switch to Light Paper mode' : 'Switch to OLED Dark mode'}
              aria-label={isDark ? 'Switch to Light mode' : 'Switch to OLED Dark mode'}
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-[var(--accent-ink)]" strokeWidth={1.75} />
              ) : (
                <Moon className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.75} />
              )}
              <span className="hidden sm:inline">{isDark ? 'Light' : 'OLED Dark'}</span>
            </Button>

            <Button
              type="button"
              variant={hasGemini ? 'accent' : 'secondary'}
              size="sm"
              onClick={() => setKeysOpen((v) => !v)}
              aria-expanded={keysOpen}
            >
              <KeyRound className="w-4 h-4" strokeWidth={1.75} />
              <span>{hasGemini ? 'AI key active' : 'API keys'}</span>
            </Button>

            {keysOpen && (
              <div className="popover-enter absolute right-0 top-12 w-[380px] max-w-[92vw] bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[14px] shadow-float p-5 space-y-3.5 z-40">
                <div className="flex items-center justify-between">
                  <span className="text-[15px] font-semibold text-[var(--text-primary)]">API Credentials</span>
                  <button
                    type="button"
                    onClick={() => setKeysOpen(false)}
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 rounded-[6px]"
                    aria-label="Close credentials"
                  >
                    <X className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </div>

                <div className="p-3 rounded-[9px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[13px] text-[var(--text-secondary)] leading-[1.5]">
                  <strong className="text-[var(--accent-ink)] font-semibold">Unlock smarter AI:</strong> Adding a Gemini
                  key enables autonomous semantic bug verification, <strong>Ask the Codebase</strong> Q&A, 1-click{' '}
                  <strong>Method Explainer & JUnit Test Gen</strong>, and <strong>AI PR Risk Review</strong>.
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[13px] font-medium text-[var(--text-secondary)]">
                    Gemini API key {health?.gemini_configured ? '(server default active)' : '(stored in browser)'}
                  </label>
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => saveApiKey(e.target.value)}
                    placeholder="AIza..."
                    className="w-full h-10 px-3 text-[13.5px] font-mono bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[8px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                    autoComplete="off"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[13px] font-medium text-[var(--text-secondary)]">
                    GitHub token {health?.github_configured ? '(server default active)' : '(session only, for live PRs)'}
                  </label>
                  <input
                    type="password"
                    value={githubToken}
                    onChange={(e) => saveGithubToken(e.target.value)}
                    placeholder="ghp_..."
                    className="w-full h-10 px-3 text-[13.5px] font-mono bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[8px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                    autoComplete="off"
                  />
                </div>

                <div className="flex items-center justify-between pt-1 text-[13px] text-[var(--text-muted)]">
                  <span>{hasGithub ? 'Live PR creation enabled' : 'Core analysis works offline without keys'}</span>
                  {(apiKey || githubToken) && (
                    <button
                      type="button"
                      onClick={() => {
                        saveApiKey('');
                        saveGithubToken('');
                      }}
                      className="text-[var(--negative-ink)] font-medium hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Full-Screen 2-Column Asymmetric Split */}
      <main className="flex-1 flex items-center">
        <div className="max-w-[1440px] w-full mx-auto px-6 md:px-10 py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Left Column: High-Focus Action & Clear Complete Description */}
          <div className="lg:col-span-6 space-y-7 panel-enter">
            <div className="space-y-4">
              <h1 className="text-[42px] sm:text-[56px] leading-[1.04] tracking-[-0.035em] font-semibold text-[var(--text-primary)]">
                Investigate Java repos{' '}
                <span className="text-[var(--accent)]">from map to PR</span>
              </h1>
              <p className="text-[18px] leading-[1.6] text-[var(--text-secondary)] max-w-[50ch]">
                Paste any public GitHub repository to <strong className="text-[var(--text-primary)] font-semibold">map classes and dependency graphs</strong>,
                separate <strong className="text-[var(--text-primary)] font-semibold">test-verified bugs</strong> from static hints,
                execute <strong className="text-[var(--text-primary)] font-semibold">JUnit 5 tests on a real JVM</strong>,
                inspect methods with AI, and open a verified <strong className="text-[var(--text-primary)] font-semibold">GitHub pull request</strong>.
              </p>
            </div>

            {/* Primary Action Form */}
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Github
                    className="w-4 h-4 text-[var(--accent)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                  />
                  <input
                    ref={inputRef}
                    type="text"
                    value={repoUrl}
                    onChange={(e) => {
                      setRepoUrl(e.target.value);
                      if (selectedPrompt) setSelectedPrompt('');
                      if (error) setError(null);
                    }}
                    placeholder="https://github.com/owner/repository"
                    className="w-full h-12 pl-10 pr-4 text-[15px] font-mono font-medium bg-[var(--bg-surface)] border-2 border-[var(--border-strong)] rounded-[10px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] shadow-card focus:border-[var(--accent)] focus:outline-none transition-colors"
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
                  className={selectedPrompt ? 'cta-pulse' : ''}
                >
                  <span>Investigate</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={2} />
                </Button>
              </div>

              {selectedPrompt && !error && (
                <p className="step-reveal text-[14px] font-medium text-[var(--accent-ink)] flex items-center gap-2">
                  <ArrowRight className="w-4 h-4 flex-shrink-0" strokeWidth={2} />
                  <span>{selectedPrompt}</span>
                </p>
              )}

              {error && <p className="text-[14px] font-medium text-[var(--negative-ink)]">{error}</p>}
            </form>

            {/* Click-to-Fill Repository Picker (Never Auto-Launches) */}
            <div className="space-y-3 pt-1">
              <div className="text-[14px] font-medium text-[var(--text-secondary)]">
                Pick a repository to load into the search bar
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {SAMPLE_REPOS.map((sample) => {
                  const isLoaded = repoUrl === sample.url;
                  return (
                    <button
                      key={sample.label}
                      type="button"
                      onClick={() => stageRepoUrl(sample.url, sample.label)}
                      className={`pressable h-9 px-3.5 rounded-[9px] text-[13.5px] font-mono border inline-flex items-center gap-2 transition-colors ${
                        isLoaded
                          ? 'bg-[var(--accent)] text-white border-[var(--accent)] font-semibold shadow-card'
                          : sample.primary
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] border-[var(--accent-border)] hover:border-[var(--accent)] font-semibold'
                          : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-strong)] hover:border-[var(--accent)] hover:text-[var(--accent-ink)]'
                      }`}
                    >
                      <span>{sample.label}</span>
                      <span
                        className={`text-[11px] px-1.5 py-0.5 rounded-[4px] ${
                          isLoaded
                            ? 'bg-white/20 text-white'
                            : sample.primary
                            ? 'bg-[var(--bg-surface)] text-[var(--accent-ink)]'
                            : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        {sample.tag}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Interactive 4-Tab Capability Showcase */}
          <div className="lg:col-span-6 panel-enter">
            <Card className="overflow-hidden border-[var(--border-strong)] shadow-float">
              {/* Showcase Window Bar */}
              <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[13.5px] font-mono text-[var(--text-secondary)] truncate">
                  <span className="text-[var(--text-primary)] font-semibold">buggy-java-shop</span>
                  <span className="text-[var(--text-muted)]">/</span>
                  <span className="text-[var(--accent-ink)]">fix-cbc1</span>
                </div>

                <div className="inline-flex flex-shrink-0 bg-[var(--bg-canvas)] p-0.5 rounded-[8px] border border-[var(--border-hairline)] text-[12.5px]">
                  {[
                    { id: 'arch', label: 'Architecture' },
                    { id: 'diff', label: 'Bugs & Diff' },
                    { id: 'tests', label: 'JUnit 5 (6/6)' },
                    { id: 'ai', label: 'AI & PR' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPreviewTab(tab.id)}
                      className={`whitespace-nowrap px-2.5 py-1 rounded-[6px] font-medium transition-colors ${
                        previewTab === tab.id
                          ? 'bg-[var(--accent)] text-white shadow-card'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Showcase Body */}
              {previewTab === 'arch' && (
                <div className="p-5 bg-[var(--bg-surface)] space-y-3.5 min-h-[300px]">
                  <div className="text-[13.5px] text-[var(--text-secondary)]">
                    Interactive class graph, method code snippets, and incoming/outgoing dependency links:
                  </div>
                  <div className="space-y-2.5">
                    {PREVIEW_ARCH_NODES.map((node) => (
                      <div
                        key={node.name}
                        className="p-3.5 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <div className="font-mono text-[14.5px] font-semibold text-[var(--accent-ink)]">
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
                            <Badge tone="neutral">Leaf service</Badge>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {previewTab === 'diff' && (
                <div className="p-4 bg-[var(--bg-surface)] font-mono text-[13px] leading-[1.65] overflow-x-auto min-h-[300px]">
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
                <div className="p-4 bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)] min-h-[300px]">
                  {PREVIEW_TESTS.map((t) => (
                    <div key={t.name} className="py-3 flex items-center justify-between gap-3 text-[13.5px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2
                          className="w-4 h-4 text-[var(--positive)] flex-shrink-0"
                          strokeWidth={2}
                        />
                        <span className="font-mono text-[var(--text-primary)] font-medium truncate">
                          {t.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono text-[12.5px] flex-shrink-0">
                        <span className="text-[var(--negative-ink)] line-through">{t.before}</span>
                        <span className="text-[var(--text-muted)]">→</span>
                        <span className="text-[var(--positive-ink)] font-semibold">{t.after}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {previewTab === 'ai' && (
                <div className="p-5 bg-[var(--bg-surface)] space-y-3.5 min-h-[300px]">
                  <div className="p-3.5 rounded-[10px] bg-[var(--accent-soft)] border border-[var(--accent-border)] space-y-1.5">
                    <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[var(--accent-ink)]">
                      <Sparkles className="w-4 h-4" strokeWidth={2} />
                      <span>Ask the Codebase + Method Explainer</span>
                    </div>
                    <p className="text-[13.5px] text-[var(--text-secondary)] leading-[1.5]">
                      Click any Java method to view its live source snippet, get an instant complexity & edge-case
                      breakdown, or generate targeted JUnit 5 tests with Gemini.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                        AI PR & Security Risk Audit
                      </span>
                      <Badge tone="positive">Risk: Low · 6/6 green</Badge>
                    </div>
                    <p className="text-[13.5px] text-[var(--text-secondary)] leading-[1.5]">
                      Checks diffs for null-safety, concurrency hazards, and regressions before opening a GitHub Pull
                      Request in one click.
                    </p>
                  </div>
                </div>
              )}

              {/* Showcase Footer */}
              <div className="px-4 py-3 bg-[var(--bg-subtle)] border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3 text-[13.5px]">
                <div className="flex items-center gap-2.5">
                  <Badge tone="positive">
                    <Check className="w-3.5 h-3.5" strokeWidth={2.25} />
                    <span>6/6 JUnit passed</span>
                  </Badge>
                  <span className="text-[var(--text-muted)] font-mono text-[12.5px] tabular">
                    3 files patched
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => stageRepoUrl('demo://buggy-java-shop', 'Demo: Buggy Java Shop')}
                  className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--accent-ink)] hover:underline"
                >
                  <GitPullRequest className="w-4 h-4" strokeWidth={1.75} />
                  <span>Load demo into search bar</span>
                </button>
              </div>
            </Card>
          </div>
        </div>
      </main>

      <GuideModal
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
        onOpenKeys={() => setKeysOpen(true)}
      />
    </div>
  );
}
