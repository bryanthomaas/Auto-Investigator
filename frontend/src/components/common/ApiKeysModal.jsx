import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { KeyRound, Lock, Sparkles, Trash2, X, Check } from 'lucide-react';
import { Button, Badge } from '../ui/primitives';

export default function ApiKeysModal({
  isOpen,
  onClose,
  apiKey,
  onSaveApiKey,
  githubToken,
  onSaveGithubToken,
  serverGeminiConfigured = false,
  serverGithubConfigured = false,
}) {
  const [draftGemini, setDraftGemini] = useState('');
  const [editingGemini, setEditingGemini] = useState(false);

  const [draftGithub, setDraftGithub] = useState('');
  const [editingGithub, setEditingGithub] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setDraftGemini('');
    setDraftGithub('');
    setEditingGemini(!apiKey);
    setEditingGithub(!githubToken);

    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, apiKey, githubToken, onClose]);

  if (!isOpen) return null;

  const commitGemini = (raw) => {
    const clean = (raw || '').trim().replace(/\s+/g, '');
    if (!clean) return;
    onSaveApiKey(clean);
    setDraftGemini('');
    setEditingGemini(false);
  };

  const commitGithub = (raw) => {
    const clean = (raw || '').trim().replace(/\s+/g, '');
    if (!clean) return;
    onSaveGithubToken(clean);
    setDraftGithub('');
    setEditingGithub(false);
  };

  const hasGemini = Boolean(apiKey || serverGeminiConfigured);

  return createPortal(
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center p-4"
      style={{ backgroundColor: 'var(--bg-overlay)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="API Credentials"
    >
      <div
        className="modal-enter w-full max-w-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[16px] shadow-float overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-[var(--accent)]" strokeWidth={1.75} />
            <h2 className="text-[18px] font-semibold text-[var(--text-primary)]">API Keys</h2>
            {hasGemini && (
              <Badge tone="accent">
                <Sparkles className="w-3.5 h-3.5" />
                <span>AI Mode active</span>
              </Badge>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[8px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
            aria-label="Close API keys dialog"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          <div className="p-3.5 rounded-[10px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[13.5px] text-[var(--text-secondary)] leading-[1.55]">
            <strong className="text-[var(--accent-ink)] font-semibold">Privacy lock:</strong> Keys stay in your browser
            only and lock immediately into asterisks once saved — never shown in plain text anywhere in the app.
          </div>

          {/* Gemini Key Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[14px] font-semibold text-[var(--text-primary)]">
                Gemini API Key
              </label>
              <span className="text-[12.5px] text-[var(--text-muted)]">
                {serverGeminiConfigured ? 'Server default active' : 'Unlocks AI Mode'}
              </span>
            </div>

            {apiKey && !editingGemini ? (
              <div className="h-11 px-3.5 rounded-[9px] bg-[var(--bg-subtle)] border border-[var(--accent-border)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-[14px] font-mono text-[var(--text-primary)] select-none">
                  <Lock className="w-4 h-4 text-[var(--accent)] flex-shrink-0" strokeWidth={2} />
                  <span tracking-widest="true" className="tracking-[0.2em]">
                    ••••••••••••••
                  </span>
                  <Badge tone="accent">Locked</Badge>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditingGemini(true)}
                  >
                    Replace
                  </Button>
                  <button
                    type="button"
                    onClick={() => {
                      onSaveApiKey('');
                      setEditingGemini(true);
                    }}
                    className="p-1.5 rounded-[7px] text-[var(--negative-ink)] hover:bg-[var(--negative-soft)]"
                    title="Remove Gemini API key"
                    aria-label="Remove Gemini API key"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitGemini(draftGemini);
                }}
                className="flex gap-2"
              >
                <input
                  type="password"
                  value={draftGemini}
                  onChange={(e) => setDraftGemini(e.target.value)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData('text');
                    if (pasted && pasted.trim().length >= 10) {
                      e.preventDefault();
                      commitGemini(pasted);
                    }
                  }}
                  placeholder="Paste AIza... key (locks automatically)"
                  className="flex-1 h-10 px-3.5 text-[13.5px] font-mono bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[9px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                  autoComplete="new-password"
                />
                <Button type="submit" variant="primary" size="md" disabled={!draftGemini.trim()}>
                  <Check className="w-4 h-4" />
                  <span>Lock</span>
                </Button>
              </form>
            )}
          </div>

          {/* GitHub Token Section */}
          <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
            <div className="flex items-center justify-between">
              <label className="text-[14px] font-semibold text-[var(--text-primary)]">
                GitHub Personal Access Token
              </label>
              <span className="text-[12.5px] text-[var(--text-muted)]">
                {serverGithubConfigured ? 'Server default active' : 'Session only · for live PRs'}
              </span>
            </div>

            {githubToken && !editingGithub ? (
              <div className="h-11 px-3.5 rounded-[9px] bg-[var(--bg-subtle)] border border-[var(--border-strong)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-[14px] font-mono text-[var(--text-primary)] select-none">
                  <Lock className="w-4 h-4 text-[var(--text-muted)] flex-shrink-0" strokeWidth={2} />
                  <span className="tracking-[0.2em]">••••••••••••••</span>
                  <Badge tone="neutral">Locked</Badge>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditingGithub(true)}
                  >
                    Replace
                  </Button>
                  <button
                    type="button"
                    onClick={() => {
                      onSaveGithubToken('');
                      setEditingGithub(true);
                    }}
                    className="p-1.5 rounded-[7px] text-[var(--negative-ink)] hover:bg-[var(--negative-soft)]"
                    title="Remove GitHub token"
                    aria-label="Remove GitHub token"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitGithub(draftGithub);
                }}
                className="flex gap-2"
              >
                <input
                  type="password"
                  value={draftGithub}
                  onChange={(e) => setDraftGithub(e.target.value)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData('text');
                    if (pasted && pasted.trim().length >= 10) {
                      e.preventDefault();
                      commitGithub(pasted);
                    }
                  }}
                  placeholder="Paste ghp_... token (locks automatically)"
                  className="flex-1 h-10 px-3.5 text-[13.5px] font-mono bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[9px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                  autoComplete="new-password"
                />
                <Button type="submit" variant="secondary" size="md" disabled={!draftGithub.trim()}>
                  <Check className="w-4 h-4" />
                  <span>Lock</span>
                </Button>
              </form>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center justify-between text-[13px] text-[var(--text-muted)]">
          <span>Core indexing & JUnit execution also work offline.</span>
          <Button variant="primary" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
