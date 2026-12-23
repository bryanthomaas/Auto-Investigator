import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { X, Sparkles, Send, Loader2, KeyRound, ArrowUpRight } from 'lucide-react';
import MarkdownViewer from './MarkdownViewer';
import { Button, Badge } from '../ui/primitives';

export default function AskCodebaseDrawer({
  isOpen,
  onClose,
  jobId,
  report,
  apiKey,
  onUpdateApiKey,
  onJumpToClass,
}) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [localKey, setLocalKey] = useState(apiKey || '');
  const scrollRef = useRef(null);

  useEffect(() => {
    setLocalKey(apiKey || '');
  }, [apiKey]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  if (!isOpen) return null;

  const topProdClass = (report?.java_index?.classes || []).find((c) => !c.is_test)?.name;
  const suggestedPrompts = [
    `Walk me through the architecture of ${report?.repo_name || 'this repo'}.`,
    topProdClass
      ? `What does ${topProdClass} do and what classes depend on it?`
      : 'Which classes have the most dependencies?',
    'Explain the bugs or static hints found and whether any are false positives.',
  ];

  const sendQuestion = async (rawQuestion) => {
    const q = (rawQuestion ?? input).trim();
    if (!q || loading) return;
    setError(null);
    const nextHistory = [...messages, { role: 'user', content: q }];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const res = await axios.post(`/api/job/${jobId}/ask`, {
        question: q,
        history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        api_key: localKey.trim() || null,
      });
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.data.answer,
          citations: res.data.citations || [],
          model: res.data.model,
        },
      ]);
    } catch (err) {
      const detail = err.response?.data?.detail || 'Gemini request failed. Verify your API key.';
      setError(detail);
    } finally {
      setLoading(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex justify-end"
      style={{ backgroundColor: 'var(--bg-overlay)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Ask the Codebase"
    >
      <div
        className="w-full max-w-xl h-full bg-[var(--bg-surface)] border-l border-[var(--border-strong)] shadow-float flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-[10px] bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent)]">
              <Sparkles className="w-4.5 h-4.5" strokeWidth={2} />
            </div>
            <div>
              <h2 className="text-[17px] font-semibold text-[var(--text-primary)] leading-tight">
                Ask the Codebase
              </h2>
              <p className="text-[12.5px] text-[var(--text-muted)] font-mono">
                Grounded in {report?.java_index?.classes?.length || 0} indexed Java classes
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-[8px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
            aria-label="Close Ask AI drawer"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        {/* Inline API Key Bar when no key stored */}
        {!localKey && (
          <div className="px-5 py-3 bg-[var(--accent-soft)] border-b border-[var(--accent-border)] space-y-2">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--accent-ink)]">
              <KeyRound className="w-3.5 h-3.5" strokeWidth={2} />
              <span>Enter a Gemini API key to chat with this repository</span>
            </div>
            <input
              type="password"
              value={localKey}
              onChange={(e) => {
                setLocalKey(e.target.value);
                if (onUpdateApiKey) onUpdateApiKey(e.target.value);
              }}
              placeholder="Paste AIza... key (stored locally in your browser)"
              className="w-full h-9 px-3 text-[13px] font-mono bg-[var(--bg-surface)] border border-[var(--accent-border)] rounded-[8px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              autoComplete="off"
            />
          </div>
        )}

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
          {messages.length === 0 ? (
            <div className="space-y-4">
              <p className="text-[14.5px] text-[var(--text-secondary)] leading-[1.6]">
                Ask anything about <strong className="text-[var(--text-primary)]">{report?.repo_name}</strong>.
                Answers cite actual indexed Java files, methods, and JUnit results.
              </p>
              <div className="space-y-2">
                <div className="text-[12.5px] font-semibold text-[var(--text-muted)]">Suggested questions</div>
                {suggestedPrompts.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => sendQuestion(p)}
                    className="pressable w-full text-left p-3.5 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent)] text-[14px] text-[var(--text-primary)] transition-colors"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={idx}
                className={`step-reveal rounded-[12px] p-4 ${
                  msg.role === 'user'
                    ? 'bg-[var(--accent)] text-white ml-8'
                    : 'bg-[var(--bg-subtle)] border border-[var(--border-hairline)] mr-2 space-y-3'
                }`}
              >
                {msg.role === 'user' ? (
                  <div className="text-[14.5px] font-medium leading-[1.55]">{msg.content}</div>
                ) : (
                  <>
                    <MarkdownViewer content={msg.content} />
                    {msg.citations?.length > 0 && (
                      <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-wrap items-center gap-1.5">
                        <span className="text-[11.5px] font-mono text-[var(--text-muted)] mr-1">Context:</span>
                        {msg.citations.map((c, ci) => (
                          <button
                            key={ci}
                            type="button"
                            onClick={() => {
                              if (onJumpToClass) onJumpToClass(c.class_name);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--accent-border)] text-[12px] font-mono text-[var(--accent-ink)] hover:bg-[var(--accent-soft)]"
                          >
                            <span>{c.class_name}</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        ))}
                        {msg.model && (
                          <Badge tone="neutral" className="ml-auto text-[11px]">
                            {msg.model}
                          </Badge>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            ))
          )}

          {loading && (
            <div className="flex items-center gap-2.5 text-[14px] text-[var(--accent-ink)] font-medium p-3 rounded-[10px] bg-[var(--accent-soft)] border border-[var(--accent-border)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Reading indexed sources and synthesizing answer...</span>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-[10px] bg-[var(--negative-soft)] border border-[var(--negative-border)] text-[13.5px] text-[var(--negative-ink)]">
              {error}
            </div>
          )}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion();
          }}
          className="p-4 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about a class, bug, test failure, or refactor..."
            className="flex-1 h-10 px-3.5 text-[14px] bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[9px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
          />
          <Button type="submit" variant="primary" size="md" disabled={loading || !input.trim()}>
            <Send className="w-4 h-4" strokeWidth={2} />
            <span>Ask</span>
          </Button>
        </form>
      </div>
    </div>,
    document.body
  );
}
