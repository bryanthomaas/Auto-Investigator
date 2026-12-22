import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  ArrowRight,
  Check,
  KeyRound,
  GitPullRequest,
  Github,
  X,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import AutoDocLogo from '../common/AutoDocLogo';
import { Button, Card, Badge } from '../ui/primitives';

const SAMPLE_REPOS = [
  { label: 'Demo: Buggy Java Shop', url: 'demo://buggy-java-shop', primary: true },
  { label: 'google/gson', url: 'https://github.com/google/gson' },
  { label: 'apache/commons-lang', url: 'https://github.com/apache/commons-lang' },
  { label: 'junit-team/junit5-samples', url: 'https://github.com/junit-team/junit5-samples' },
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

export default function LandingPage({ onSubmit, loading }) {
  const [repoUrl, setRepoUrl] = useState('');
  const [previewTab, setPreviewTab] = useState('diff'); // 'diff' | 'tests'
  const [keysOpen, setKeysOpen] = useState(false);
  const [health, setHealth] = useState(null);
  const [error, setError] = useState(null);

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

  const submitUrl = (raw) => {
    setError(null);
    const trimmed = raw.trim();
    if (!trimmed) {
      setError('Enter a public GitHub repository URL or select the demo repository.');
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
  const javacLabel = health?.toolchain?.javac ? health.toolchain.javac.replace(/^javac\s+/i, 'JDK ') : null;

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#171717] flex flex-col">
      {/* Quiet 56px Top Navigation */}
      <header className="h-14 border-b border-[rgba(23,23,23,0.08)] bg-[#FFFFFF]/90 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto h-full px-6 md:px-10 flex items-center justify-between gap-4">
          <AutoDocLogo size={24} showWordmark={true} />

          <div className="flex items-center gap-4 relative">
            <span className="hidden sm:inline-flex items-center gap-2 text-[13px] font-mono text-[#737373]">
              <span className={`w-2 h-2 rounded-full ${javacLabel ? 'bg-[#16A34A]' : 'bg-[#D4D4D8]'}`} />
              <span>{javacLabel ? `${javacLabel} · JUnit 5` : 'Checking runtime'}</span>
            </span>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setKeysOpen((v) => !v)}
              aria-expanded={keysOpen}
            >
              <KeyRound className="w-3.5 h-3.5 text-[#525252]" strokeWidth={1.5} />
              <span>{hasGemini ? 'Keys active' : 'API keys'}</span>
            </Button>

            {keysOpen && (
              <div className="popover-enter absolute right-0 top-11 w-[360px] bg-[#FFFFFF] border border-[rgba(23,23,23,0.12)] rounded-[12px] shadow-float p-4 space-y-3 z-40">
                <div className="flex items-center justify-between">
                  <span className="text-[14px] font-medium text-[#171717]">Credentials</span>
                  <button
                    type="button"
                    onClick={() => setKeysOpen(false)}
                    className="text-[#737373] hover:text-[#171717] p-1 rounded-[6px]"
                    aria-label="Close credentials"
                  >
                    <X className="w-4 h-4" strokeWidth={1.5} />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[12px] text-[#525252]">
                    Gemini API key {health?.gemini_configured ? '(server default active)' : '(browser local)'}
                  </label>
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => saveApiKey(e.target.value)}
                    placeholder="AIza..."
                    className="w-full h-9 px-3 text-[13px] font-mono bg-[#F4F4F5] border border-[rgba(23,23,23,0.1)] rounded-[8px] text-[#171717] placeholder:text-[#737373]"
                    autoComplete="off"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[12px] text-[#525252]">
                    GitHub token {health?.github_configured ? '(server default active)' : '(session only, for PRs)'}
                  </label>
                  <input
                    type="password"
                    value={githubToken}
                    onChange={(e) => saveGithubToken(e.target.value)}
                    placeholder="ghp_..."
                    className="w-full h-9 px-3 text-[13px] font-mono bg-[#F4F4F5] border border-[rgba(23,23,23,0.1)] rounded-[8px] text-[#171717] placeholder:text-[#737373]"
                    autoComplete="off"
                  />
                </div>

                <div className="flex items-center justify-between pt-1 text-[12px] text-[#737373]">
                  <span>{hasGithub ? 'Live PR creation enabled' : 'Works offline without keys'}</span>
                  {(apiKey || githubToken) && (
                    <button
                      type="button"
                      onClick={() => {
                        saveApiKey('');
                        saveGithubToken('');
                      }}
                      className="text-[#DC2626] hover:underline"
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
        <div className="max-w-[1440px] w-full mx-auto px-6 md:px-10 py-10 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Left Column: Clear Focal Point */}
          <div className="lg:col-span-6 space-y-7 panel-enter">
            <div className="space-y-4">
              <h1 className="text-[40px] sm:text-[52px] leading-[1.05] tracking-[-0.03em] font-medium text-[#171717] max-w-[16ch]">
                Investigate Java repositories automatically
              </h1>
              <p className="text-[17px] leading-[1.55] text-[#525252] max-w-[46ch]">
                Paste a public GitHub URL to map Java classes and dependencies, catch bugs, run JUnit 5 tests, verify
                patches, and open a pull request.
              </p>
            </div>

            {/* Primary Action Form */}
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Github
                    className="w-4 h-4 text-[#737373] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.5}
                  />
                  <input
                    type="text"
                    value={repoUrl}
                    onChange={(e) => {
                      setRepoUrl(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="https://github.com/owner/repository"
                    className="w-full h-12 pl-10 pr-4 text-[14px] font-mono bg-[#FFFFFF] border border-[rgba(23,23,23,0.16)] rounded-[10px] text-[#171717] placeholder:text-[#737373] shadow-card focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none transition-colors"
                    autoComplete="off"
                    spellCheck="false"
                  />
                </div>

                <Button type="submit" variant="primary" size="lg" disabled={loading}>
                  <span>Investigate</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                </Button>
              </div>

              {error && <p className="text-[13px] text-[#DC2626]">{error}</p>}
            </form>

            {/* Sample Repositories */}
            <div className="space-y-2.5 pt-1">
              <div className="text-[13px] text-[#737373]">Try a repository</div>
              <div className="flex flex-wrap items-center gap-2">
                {SAMPLE_REPOS.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    onClick={() => {
                      setRepoUrl(sample.url);
                      submitUrl(sample.url);
                    }}
                    className={`pressable h-8 px-3 rounded-[8px] text-[13px] font-mono border transition-colors ${
                      sample.primary
                        ? 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE] hover:bg-[#DBEAFE] font-medium'
                        : 'bg-[#FFFFFF] text-[#525252] border-[rgba(23,23,23,0.1)] hover:text-[#171717] hover:border-[rgba(23,23,23,0.22)]'
                    }`}
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Quiet Capability Line */}
            <div className="pt-5 border-t border-[rgba(23,23,23,0.08)] grid grid-cols-3 gap-4 text-[13px]">
              <div>
                <div className="font-medium text-[#171717]">AST & Graph</div>
                <div className="text-[#737373] mt-0.5">Maven, Gradle, Java</div>
              </div>
              <div>
                <div className="font-medium text-[#171717]">Real JVM Tests</div>
                <div className="text-[#737373] mt-0.5">JUnit 5 fail → pass</div>
              </div>
              <div>
                <div className="font-medium text-[#171717]">Pull Requests</div>
                <div className="text-[#737373] mt-0.5">Verified unified diff</div>
              </div>
            </div>
          </div>

          {/* Right Column: Real Product Preview Moment */}
          <div className="lg:col-span-6 panel-enter">
            <Card className="overflow-hidden border-[rgba(23,23,23,0.12)] shadow-float">
              {/* Preview Window Bar */}
              <div className="px-4 h-11 bg-[#F7F7F8] border-b border-[rgba(23,23,23,0.08)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[13px] font-mono text-[#525252] truncate">
                  <span className="text-[#171717] font-medium">buggy-java-shop</span>
                  <span className="text-[#A3A3A3]">/</span>
                  <span>auto-investigator/fix-cbc1</span>
                </div>

                <div className="inline-flex flex-shrink-0 bg-[#EFEFF1] p-0.5 rounded-[7px] text-[12px]">
                  <button
                    type="button"
                    onClick={() => setPreviewTab('diff')}
                    className={`whitespace-nowrap px-2.5 py-1 rounded-[5px] font-medium transition-colors ${
                      previewTab === 'diff'
                        ? 'bg-[#FFFFFF] text-[#171717] shadow-card'
                        : 'text-[#525252] hover:text-[#171717]'
                    }`}
                  >
                    Verified diff
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('tests')}
                    className={`whitespace-nowrap px-2.5 py-1 rounded-[5px] font-medium transition-colors ${
                      previewTab === 'tests'
                        ? 'bg-[#FFFFFF] text-[#171717] shadow-card'
                        : 'text-[#525252] hover:text-[#171717]'
                    }`}
                  >
                    JUnit 5 (6/6)
                  </button>
                </div>
              </div>

              {/* Preview Body */}
              {previewTab === 'diff' ? (
                <div className="p-4 bg-[#FFFFFF] font-mono text-[12.5px] leading-[1.65] overflow-x-auto">
                  {PREVIEW_DIFF.map((row, idx) => (
                    <div
                      key={idx}
                      className={`px-2.5 py-0.5 rounded-[4px] whitespace-pre ${
                        row.type === 'meta'
                          ? 'text-[#737373] bg-[#F7F7F8] font-medium mt-2 first:mt-0 mb-1'
                          : row.type === 'del'
                          ? 'bg-[#FEF2F2] text-[#B91C1C]'
                          : row.type === 'add'
                          ? 'bg-[#F0FDF4] text-[#15803D]'
                          : 'text-[#525252]'
                      }`}
                    >
                      {row.text}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 bg-[#FFFFFF] divide-y divide-[rgba(23,23,23,0.06)]">
                  {PREVIEW_TESTS.map((t) => (
                    <div key={t.name} className="py-2.5 flex items-center justify-between gap-3 text-[13px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="w-4 h-4 text-[#16A34A] flex-shrink-0" strokeWidth={1.75} />
                        <span className="font-mono text-[#171717] truncate">{t.name}</span>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono text-[12px] flex-shrink-0">
                        <span className="text-[#DC2626] line-through">{t.before}</span>
                        <span className="text-[#A3A3A3]">→</span>
                        <span className="text-[#16A34A] font-medium">{t.after}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Preview Footer */}
              <div className="px-4 py-3 bg-[#F7F7F8] border-t border-[rgba(23,23,23,0.08)] flex flex-wrap items-center justify-between gap-3 text-[13px]">
                <div className="flex items-center gap-2.5">
                  <Badge tone="positive">
                    <Check className="w-3 h-3" strokeWidth={2} />
                    <span>6/6 JUnit passed</span>
                  </Badge>
                  <span className="text-[#737373] font-mono text-[12px] tabular">3 files patched</span>
                </div>

                <button
                  type="button"
                  onClick={() => submitUrl('demo://buggy-java-shop')}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#2563EB] hover:text-[#1D4ED8]"
                >
                  <GitPullRequest className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Run this demo live</span>
                </button>
              </div>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
