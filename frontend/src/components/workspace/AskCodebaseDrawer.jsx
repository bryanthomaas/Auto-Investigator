import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { X, Sparkles, Send, ArrowUpRight } from 'lucide-react';
import MarkdownViewer from './MarkdownViewer';
import QueuedThinkingOrb from '../common/QueuedThinkingOrb';
import useDialogFocus from '../../hooks/useDialogFocus';
import { useToast } from '../../context/ToastContext';
import { Button, Badge } from '../ui/primitives';

const ASK_STAGES = [
  'Ranking relevant indexed Java classes...',
  'Reading top matching source excerpts...',
  'Cross-checking dependencies & test results...',
  'Drafting grounded answer with file citations...',
  'Still working — finalizing detailed answer...',
];

export default function AskCodebaseDrawer({
  isOpen,
  onClose,
  jobId,
  report,
  apiKey,
  onOpenKeys,
  onJumpToClass,
  onJumpToFile,
}) {
  const { showToast } = useToast();
  const [rendered, setRendered] = useState(false);
  const [openState, setOpenState] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [waitSec, setWaitSec] = useState(0);
  const [askRunId, setAskRunId] = useState(0);
  const scrollRef = useRef(null);
  const panelRef = useRef(null);
  const abortRef = useRef(null);

  useDialogFocus(isOpen && rendered, panelRef);

  useEffect(() => {
    if (!loading) {
      setWaitSec(0);
      return;
    }
    const start = Date.now();
    const t = setInterval(() => {
      setWaitSec(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => clearInterval(t);
  }, [loading]);

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  // Drawer enter/exit transition state
  useEffect(() => {
    if (isOpen) {
      setRendered(true);
      const raf = requestAnimationFrame(() => setOpenState(true));
      return () => cancelAnimationFrame(raf);
    }
    setOpenState(false);
    const t = setTimeout(() => setRendered(false), 380);
    return () => clearTimeout(t);
  }, [isOpen]);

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
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: reduced ? 'auto' : 'smooth' });
  }, [messages, loading]);

  if (!rendered) return null;

  const topProdClass = (report?.java_index?.classes || []).find((c) => !c.is_test)?.name;
  const suggestedPrompts = [
    `Walk me through the architecture of ${report?.repo_name || 'this repo'}.`,
    topProdClass
      ? `What does ${topProdClass} do and what classes depend on it?`
      : 'Which classes have the most dependencies?',
    'Explain the bugs or static hints found and whether any are intentional idioms.',
  ];

  const sendQuestion = async (rawQuestion) => {
    const q = (rawQuestion ?? input).trim();
    if (!q || loading) return;

    const nextHistory = [...messages, { role: 'user', content: q }];
    setMessages(nextHistory);
    setInput('');
    setAskRunId((n) => n + 1);
    setLoading(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await axios.post(
        `/api/job/${jobId}/ask`,
        {
          question: q,
          history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
          api_key: apiKey || null,
        },
        { signal: controller.signal }
      );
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
      setMessages((prev) => prev.slice(0, -1));
      setInput(q);
      if (axios.isCancel(err) || err.code === 'ERR_CANCELED') {
        return;
      }
      const status = err.response?.status;
      const detail = err.response?.data?.detail || 'Gemini request failed.';
      showToast({
        title: status === 400 ? 'Gemini API key required' : 'Ask AI unavailable',
        message: detail,
        tone: status === 400 ? 'accent' : 'error',
        actionLabel: status === 400 && onOpenKeys ? 'Add API key' : undefined,
        onAction: status === 400 && onOpenKeys ? onOpenKeys : undefined,
      });
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setLoading(false);
    }
  };

  const cancelRequest = () => {
    if (abortRef.current) abortRef.current.abort();
  };

  const activeStageLabel =
    ASK_STAGES[Math.min(ASK_STAGES.length - 1, Math.floor(waitSec / 4))];

  return createPortal(
    <div
      data-open={openState}
      className="drawer-backdrop fixed inset-0 z-[120] flex justify-end"
      style={{ backgroundColor: 'var(--bg-overlay)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Ask the Codebase"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        data-open={openState}
        className="drawer-panel w-full max-w-xl h-full bg-[var(--bg-surface)] border-l border-[var(--border-strong)] shadow-float flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-[10px] bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent)]">
              <Sparkles className="w-[18px] h-[18px]" strokeWidth={2} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-[17px] font-semibold text-[var(--text-primary)] leading-tight">
                  Ask AI
                </h2>
                <Badge tone="accent">AI Mode</Badge>
              </div>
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
                    ? 'bg-[var(--cta-bg)] text-[var(--cta-ink)] ml-8'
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
                              const isJava = (c.file_path || '').endsWith('.java');
                              if (isJava && onJumpToClass) {
                                onJumpToClass(c.file_path || c.class_name);
                              } else if (c.file_path && onJumpToFile) {
                                onJumpToFile(c.file_path);
                              } else if (onJumpToClass) {
                                onJumpToClass(c.class_name);
                              }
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
            <div className="step-reveal p-4 rounded-[12px] bg-[var(--accent-soft)] border border-[var(--accent-border)] space-y-2.5">
              <div className="flex items-center gap-3">
                <QueuedThinkingOrb size={32} instanceKey={askRunId} label="Synthesizing answer" />
                <div className="flex-1 min-w-0">
                  <div className="text-[14px] font-semibold text-[var(--accent-ink)] truncate">
                    {activeStageLabel}
                  </div>
                  <div className="text-[12.5px] font-mono text-[var(--text-muted)] tabular">
                    Active in background · {Math.floor(waitSec / 60)}:{String(waitSec % 60).padStart(2, '0')} elapsed
                  </div>
                </div>
                <Button type="button" size="sm" variant="ghost" onClick={cancelRequest}>
                  Cancel
                </Button>
              </div>
              {waitSec >= 12 && (
                <div className="text-[12.5px] text-[var(--text-secondary)] pt-1 border-t border-[var(--accent-border)]">
                  Gemini is still responding (auto-failover activates if the primary model is busy).
                </div>
              )}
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
            aria-label="Ask a question about this repository"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about a class, bug, test failure, or refactor..."
            className="flex-1 h-10 px-3.5 text-[14px] bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[9px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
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
