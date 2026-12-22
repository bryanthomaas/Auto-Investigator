import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  Github,
  ArrowRight,
  Key,
  Check,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  FlaskConical,
  Cpu,
  GitPullRequest,
} from 'lucide-react';
import PreviewBanner from '../common/PreviewBanner';

const QUICK_REPOS = [
  { label: 'Demo: Buggy Java Shop', url: 'demo://buggy-java-shop', featured: true },
  { label: 'Apache Commons Lang', url: 'https://github.com/apache/commons-lang' },
  { label: 'Gson', url: 'https://github.com/google/gson' },
  { label: 'JUnit5 Samples', url: 'https://github.com/junit-team/junit5-samples' },
];

export default function HeroInput({ onSubmit, loading }) {
  const [repoUrl, setRepoUrl] = useState('');
  const [apiKey, setApiKey] = useState(() => {
    try {
      const stored = localStorage.getItem('user_gemini_api_key');
      return stored ? stored.trim().replace(/\s+/g, '') : '';
    } catch {
      return '';
    }
  });
  const [githubToken, setGithubToken] = useState(() => {
    try {
      const stored = sessionStorage.getItem('user_github_token');
      return stored ? stored.trim().replace(/\s+/g, '') : '';
    } catch {
      return '';
    }
  });
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [health, setHealth] = useState(null);
  const [error, setError] = useState(null);

  const serverConfigured = Boolean(health?.gemini_configured);
  const hasValidKey = Boolean(apiKey && apiKey.trim().length > 0);
  const hasGithubToken = Boolean(githubToken && githubToken.trim().length > 0) || Boolean(health?.github_configured);
  const javaReady = Boolean(health?.toolchain?.javac);

  useEffect(() => {
    axios
      .get('/api/health')
      .then((res) => setHealth(res.data))
      .catch(() => {});
  }, []);

  const handleApiKeyChange = (val) => {
    const sanitized = typeof val === 'string' ? val.trim().replace(/\s+/g, '') : '';
    setApiKey(sanitized);
    try {
      if (sanitized) localStorage.setItem('user_gemini_api_key', sanitized);
      else localStorage.removeItem('user_gemini_api_key');
    } catch {
      /* ignore storage errors */
    }
  };

  const handleGithubTokenChange = (val) => {
    const sanitized = typeof val === 'string' ? val.trim().replace(/\s+/g, '') : '';
    setGithubToken(sanitized);
    try {
      if (sanitized) sessionStorage.setItem('user_github_token', sanitized);
      else sessionStorage.removeItem('user_github_token');
    } catch {
      /* ignore storage errors */
    }
  };

  const submitUrl = (raw) => {
    setError(null);
    const trimmed = raw.trim();
    if (!trimmed) {
      setError('Enter a public GitHub repository URL or choose Demo: Buggy Java Shop.');
      return;
    }

    if (trimmed === 'demo://buggy-java-shop') {
      onSubmit({ repoUrl: trimmed, apiKey: apiKey.trim() || null, githubToken: githubToken.trim() || null });
      return;
    }

    const sanitized = trimmed.replace(/[?#].*$/, '').replace(/\/(tree|blob)\/.*$/, '').replace(/\/$/, '');
    const GITHUB_REGEX = /^https?:\/\/(www\.)?github\.com\/[\w.-]+\/[\w.-]+(?:\.git)?$/i;

    if (!GITHUB_REGEX.test(sanitized)) {
      setError('Enter a valid GitHub URL (e.g., https://github.com/owner/repo) or demo://buggy-java-shop');
      return;
    }

    onSubmit({ repoUrl: sanitized, apiKey: apiKey.trim() || null, githubToken: githubToken.trim() || null });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submitUrl(repoUrl);
  };

  return (
    <div className="w-full flex flex-col items-center text-center">
      {/* Live Runtime Telemetry Pills */}
      <div data-enter className="inline-flex flex-wrap items-center justify-center gap-2 mb-5 type-code">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full surface-well text-[#E4EBFE]">
          <Cpu className="w-3.5 h-3.5 text-[#C7FC02]" />
          <span>{javaReady ? `JDK Ready (${health.toolchain.javac})` : 'Checking JDK...'}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full surface-well text-[#E4EBFE]">
          <FlaskConical className="w-3.5 h-3.5 text-[#C7FC02]" />
          <span>JUnit 5 Runner</span>
        </span>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full surface-well text-[#E4EBFE]">
          <GitPullRequest className="w-3.5 h-3.5 text-[#C7FC02]" />
          <span>{hasGithubToken ? 'GitHub PR Ready' : 'PR Preview + Token Ready'}</span>
        </span>
      </div>

      {/* Display Title */}
      <h1 data-enter className="type-display mb-4 max-w-3xl">
        Autonomous Repo Investigator
      </h1>

      <p data-enter className="type-body max-w-2xl mb-6">
        Reads GitHub repositories, maps Java classes and dependencies, hunts bugs, generates and executes JUnit 5
        tests, verifies fixes, and opens Pull Requests.
      </p>

      <div data-enter className="w-full mb-4">
        <PreviewBanner
          apiKey={apiKey}
          serverConfigured={serverConfigured}
          onConfigureKey={() => setShowKeyInput(true)}
        />
      </div>

      {/* Main Input Form */}
      <form data-enter onSubmit={handleSubmit} className="w-full surface-card p-5 text-left">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="flex-1 relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
              <Github className="w-4 h-4 text-[#B2C6FA]" />
            </div>
            <input
              type="text"
              value={repoUrl}
              onChange={(e) => {
                setRepoUrl(e.target.value);
                if (error) setError(null);
              }}
              placeholder="https://github.com/owner/java-repo  or  demo://buggy-java-shop"
              className="w-full pl-10 pr-4 py-3 ocean-input type-ui"
              required
              autoComplete="off"
              spellCheck="false"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary px-6 py-3 flex items-center justify-center gap-2 flex-shrink-0 disabled:opacity-50"
          >
            <span>Investigate Repo</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 mt-4 pt-3.5 border-t border-[#FEFDFE]/15 type-ui">
          <div className="flex flex-wrap items-center gap-2">
            <span className="type-code text-[#B2C6FA] mr-0.5">Try:</span>
            {QUICK_REPOS.map((sample) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => {
                  setRepoUrl(sample.url);
                  if (sample.featured) submitUrl(sample.url);
                }}
                className={
                  sample.featured
                    ? 'btn-primary px-3 py-1.5 text-xs'
                    : 'btn-secondary px-3 py-1.5 text-xs'
                }
              >
                {sample.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {serverConfigured && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-control)] bg-[#012487] text-[#C7FC02] border border-[#C7FC02]/40 type-code">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Gemini Server Key</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowKeyInput(!showKeyInput)}
              className={`btn-secondary px-3 py-1.5 inline-flex items-center gap-1.5 text-xs ${
                hasValidKey || hasGithubToken ? 'border-[#C7FC02]/50 text-[#C7FC02]' : ''
              }`}
            >
              {hasValidKey ? <Check className="w-3.5 h-3.5 text-[#C7FC02]" /> : <Key className="w-3.5 h-3.5" />}
              <span>{hasValidKey ? 'Keys Configured' : 'API & GitHub Keys'}</span>
              {showKeyInput ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Origin-anchored Popover Drawer (compositor-only, no JS height tween) */}
        {showKeyInput && (
          <div className="popover-enter mt-3.5 pt-3.5 border-t border-[#FEFDFE]/15 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="relative">
                <Key className="w-3.5 h-3.5 text-[#B2C6FA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => handleApiKeyChange(e.target.value)}
                  placeholder="Gemini API key (enables full tool-calling AI agent)"
                  className="w-full pl-9 pr-3 py-2 ocean-input type-code"
                  autoComplete="off"
                  spellCheck="false"
                />
              </div>
              <div className="relative">
                <GitPullRequest className="w-3.5 h-3.5 text-[#B2C6FA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="password"
                  value={githubToken}
                  onChange={(e) => handleGithubTokenChange(e.target.value)}
                  placeholder="GitHub PAT (optional, session-only for opening PRs)"
                  className="w-full pl-9 pr-3 py-2 ocean-input type-code"
                  autoComplete="off"
                  spellCheck="false"
                />
              </div>
            </div>
            {(apiKey || githubToken) && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    handleApiKeyChange('');
                    handleGithubTokenChange('');
                  }}
                  className="btn-secondary px-2.5 py-1 text-xs text-[#B2C6FA]"
                >
                  Clear Keys
                </button>
              </div>
            )}
          </div>
        )}

        {error && <p className="mt-3 type-ui text-[#FF6B6B] font-medium">{error}</p>}
      </form>
    </div>
  );
}
