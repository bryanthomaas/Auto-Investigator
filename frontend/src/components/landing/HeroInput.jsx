import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { gsap } from 'gsap';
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
import ShinyText from '../reactbits/ShinyText/ShinyText';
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

  const keyInputContainerRef = useRef(null);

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

  useEffect(() => {
    if (!keyInputContainerRef.current || !showKeyInput) return;
    gsap.fromTo(
      keyInputContainerRef.current,
      { height: 0, autoAlpha: 0, y: -6 },
      { height: 'auto', autoAlpha: 1, y: 0, duration: 0.25, ease: 'power2.out' }
    );
  }, [showKeyInput]);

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
      setError('Enter a public GitHub repository URL or choose the Demo Java Shop.');
      return;
    }

    if (trimmed === 'demo://buggy-java-shop') {
      onSubmit({
        repoUrl: trimmed,
        apiKey: apiKey.trim() || null,
        githubToken: githubToken.trim() || null,
      });
      return;
    }

    const sanitized = trimmed.replace(/[?#].*$/, '').replace(/\/(tree|blob)\/.*$/, '').replace(/\/$/, '');
    const GITHUB_REGEX = /^https?:\/\/(www\.)?github\.com\/[\w.-]+\/[\w.-]+(?:\.git)?$/i;

    if (!GITHUB_REGEX.test(sanitized)) {
      setError('Enter a valid GitHub URL (e.g., https://github.com/owner/repo) or demo://buggy-java-shop');
      return;
    }

    onSubmit({
      repoUrl: sanitized,
      apiKey: apiKey.trim() || null,
      githubToken: githubToken.trim() || null,
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submitUrl(repoUrl);
  };

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col items-center text-center">
      <div className="inline-flex flex-wrap items-center justify-center gap-2 mb-3 text-xs font-mono">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#012487] border border-[#FEFDFE]/20 text-[#E4EBFE]">
          <Cpu className="w-3.5 h-3.5 text-[#C7FC02]" />
          <span>{javaReady ? `JDK Ready (${health.toolchain.javac})` : 'Checking JDK...'}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#012487] border border-[#FEFDFE]/20 text-[#E4EBFE]">
          <FlaskConical className="w-3.5 h-3.5 text-[#C7FC02]" />
          <span>JUnit 5 Runner</span>
        </span>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#012487] border border-[#FEFDFE]/20 text-[#E4EBFE]">
          <GitPullRequest className="w-3.5 h-3.5 text-[#C7FC02]" />
          <span>{hasGithubToken ? 'GitHub PR Ready' : 'PR Preview + Token Ready'}</span>
        </span>
      </div>

      <h1
        data-animate="hero-title"
        className="text-4xl sm:text-5xl md:text-6xl font-semibold font-display tracking-tight mb-3 text-[#FEFDFE]"
      >
        <ShinyText
          text="Autonomous Repo Investigator"
          color="#FEFDFE"
          shineColor="#FEFDFE"
          speed={6}
          disabled={true}
          className="text-4xl sm:text-5xl md:text-6xl font-semibold font-display tracking-tight"
        />
      </h1>

      <p className="text-base sm:text-lg text-[#E4EBFE] max-w-2xl mb-5 leading-relaxed font-sans">
        Independently reads GitHub repositories, maps Java classes & dependencies, finds bugs, generates & executes
        JUnit 5 tests, verifies code fixes, and opens Pull Requests.
      </p>

      <PreviewBanner
        apiKey={apiKey}
        serverConfigured={serverConfigured}
        onConfigureKey={() => setShowKeyInput(true)}
        className="mb-4 w-full text-left"
      />

      <form
        data-animate="hero-form"
        onSubmit={handleSubmit}
        className="w-full svz-panel p-5 rounded-xl border border-[#FEFDFE]/20 bg-[#012EA8]"
      >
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
              className="w-full pl-10 pr-4 py-3.5 rounded-lg ocean-input border border-[#FEFDFE]/20 text-[#FEFDFE] placeholder-[#B2C6FA] text-sm font-sans focus:outline-none focus:ring-1 focus:ring-[#C7FC02] transition-colors"
              required
              autoComplete="off"
              spellCheck="false"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-royal-shine px-6 py-3.5 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 flex-shrink-0 disabled:opacity-50 font-sans"
          >
            <span>Investigate Repo</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 mt-4 pt-3 border-t border-[#FEFDFE]/15 text-xs font-sans">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-[#B2C6FA] mr-1">Try:</span>
            {QUICK_REPOS.map((sample) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => {
                  setRepoUrl(sample.url);
                  if (sample.featured) submitUrl(sample.url);
                }}
                className={`text-xs px-2.5 py-1 rounded border transition-colors font-sans font-medium ${
                  sample.featured
                    ? 'bg-[#C7FC02] text-[#011650] border-[#C7FC02] hover:bg-[#D4FF33] font-semibold'
                    : 'bg-[#012487] hover:bg-[#C7FC02] text-[#FEFDFE] hover:text-[#011650] border-[#FEFDFE]/15 hover:border-[#C7FC02]'
                }`}
              >
                {sample.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {serverConfigured && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#012487] text-[#C7FC02] border border-[#C7FC02]/40 text-xs font-medium">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Gemini Server Key</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowKeyInput(!showKeyInput)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs font-medium transition-colors ${
                hasValidKey || hasGithubToken
                  ? 'bg-[#012487] text-[#C7FC02] border-[#C7FC02]/50'
                  : 'bg-[#012487] text-[#FEFDFE] border-[#FEFDFE]/20 hover:border-[#C7FC02]'
              }`}
            >
              {hasValidKey ? <Check className="w-3.5 h-3.5 text-[#C7FC02]" /> : <Key className="w-3.5 h-3.5" />}
              <span>{hasValidKey ? 'Keys Configured' : 'API & GitHub Keys'}</span>
              {showKeyInput ? <ChevronUp className="w-3 h-3 ml-0.5" /> : <ChevronDown className="w-3 h-3 ml-0.5" />}
            </button>
          </div>
        </div>

        {showKeyInput && (
          <div ref={keyInputContainerRef} className="mt-3 pt-3 border-t border-[#FEFDFE]/15 overflow-hidden space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="relative">
                <Key className="w-3.5 h-3.5 text-[#B2C6FA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => handleApiKeyChange(e.target.value)}
                  placeholder="Gemini API key (enables full tool-calling AI agent)"
                  className="w-full pl-9 pr-3 py-2 rounded-lg ocean-input border border-[#FEFDFE]/20 text-xs text-[#FEFDFE] placeholder-[#B2C6FA] font-mono focus:outline-none"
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
                  className="w-full pl-9 pr-3 py-2 rounded-lg ocean-input border border-[#FEFDFE]/20 text-xs text-[#FEFDFE] placeholder-[#B2C6FA] font-mono focus:outline-none"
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
                  className="text-xs text-[#B2C6FA] hover:text-[#FEFDFE] px-2.5 py-1 rounded border border-[#FEFDFE]/15 font-sans"
                >
                  Clear Keys
                </button>
              </div>
            )}
          </div>
        )}

        {error && <p className="mt-3 text-xs text-[#FF6B6B] text-left font-medium font-sans">{error}</p>}
      </form>
    </div>
  );
}
