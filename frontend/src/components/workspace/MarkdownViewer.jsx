import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Copy, Check } from 'lucide-react';

function CodeBlock({ inline, className, children, ...props }) {
  const [copied, setCopied] = useState(false);
  const codeString = String(children).replace(/\n$/, '');
  const match = /language-(\w+)/.exec(className || '');
  const isInline = inline !== undefined ? inline : !match && !String(children).includes('\n');

  if (isInline) {
    return (
      <code
        className="bg-[var(--bg-subtle)] px-1.5 py-0.5 rounded-[5px] text-[13.5px] font-mono text-[var(--accent-ink)] border border-[var(--border-hairline)]"
        {...props}
      >
        {children}
      </code>
    );
  }

  const handleCopy = () => {
    navigator?.clipboard?.writeText(codeString).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-4 rounded-[10px] overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-canvas)]">
      <div className="flex items-center justify-between px-4 py-2 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-[12.5px] text-[var(--text-secondary)] font-mono">
        <span>{match ? match[1] : 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="pressable inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
        >
          {copied ? (
            <Check key="check" className="check-pop w-3.5 h-3.5 text-[var(--positive)]" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
          <span className="stable-label">
            <span className={!copied ? '' : 'invisible'}>Copy</span>
            <span className={copied ? '' : 'invisible'}>Copied</span>
          </span>
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-[13.5px] font-mono text-[var(--text-primary)] leading-relaxed">
        <code>{children}</code>
      </pre>
    </div>
  );
}

export default function MarkdownViewer({ content }) {
  if (!content) return null;

  return (
    <div className="max-w-none text-[var(--text-primary)] space-y-3">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code: CodeBlock,
          h1: ({ children }) => (
            <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] pb-2 border-b border-[var(--border-hairline)] mt-4 mb-3">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-[18.5px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] mt-5 mb-2">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-[16px] font-semibold text-[var(--text-primary)] mt-4 mb-1.5">{children}</h3>
          ),
          p: ({ children }) => <p className="text-[15.5px] leading-[1.65] text-[var(--text-secondary)] my-2.5">{children}</p>,
          ul: ({ children }) => (
            <ul className="list-disc pl-5 space-y-1.5 text-[15.5px] text-[var(--text-secondary)] my-2.5">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-5 space-y-1.5 text-[15.5px] text-[var(--text-secondary)] my-2.5">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="leading-[1.6]">{children}</li>,
          strong: ({ children }) => <strong className="font-semibold text-[var(--text-primary)]">{children}</strong>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-[var(--accent)] pl-4 py-1.5 my-3 text-[var(--text-secondary)] bg-[var(--bg-subtle)] rounded-r-[6px]">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto my-3">
              <table className="w-full text-left border-collapse text-[13.5px] border border-[var(--border-hairline)]">
                {children}
              </table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 font-semibold text-[var(--text-primary)]">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border border-[var(--border-hairline)] px-3 py-2 text-[var(--text-secondary)] first:whitespace-nowrap first:font-mono">
              {children}
            </td>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
