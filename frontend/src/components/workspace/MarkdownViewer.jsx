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
        className="bg-[#F4F4F5] px-1.5 py-0.5 rounded-[5px] text-[13px] font-mono text-[#171717] border border-[rgba(23,23,23,0.08)]"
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
    <div className="my-4 rounded-[10px] overflow-hidden border border-[rgba(23,23,23,0.1)] bg-[#FAFAFA]">
      <div className="flex items-center justify-between px-4 py-2 bg-[#F4F4F5] border-b border-[rgba(23,23,23,0.08)] text-[12px] text-[#525252] font-mono">
        <span>{match ? match[1] : 'code'}</span>
        <button onClick={handleCopy} className="inline-flex items-center gap-1 hover:text-[#171717]">
          {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-[13px] font-mono text-[#171717] leading-relaxed">
        <code>{children}</code>
      </pre>
    </div>
  );
}

export default function MarkdownViewer({ content }) {
  if (!content) return null;

  return (
    <div className="max-w-none text-[#171717] space-y-3">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code: CodeBlock,
          h1: ({ children }) => (
            <h1 className="text-[22px] font-medium tracking-[-0.02em] text-[#171717] pb-2 border-b border-[rgba(23,23,23,0.08)] mt-4 mb-3">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-[18px] font-medium tracking-[-0.015em] text-[#171717] mt-5 mb-2">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-[15px] font-medium text-[#171717] mt-4 mb-1.5">{children}</h3>
          ),
          p: ({ children }) => <p className="text-[15px] leading-[1.6] text-[#525252] my-2.5">{children}</p>,
          ul: ({ children }) => <ul className="list-disc pl-5 space-y-1.5 text-[15px] text-[#525252] my-2.5">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-5 space-y-1.5 text-[15px] text-[#525252] my-2.5">{children}</ol>,
          li: ({ children }) => <li className="leading-[1.6]">{children}</li>,
          strong: ({ children }) => <strong className="font-medium text-[#171717]">{children}</strong>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-[#2563EB] pl-4 py-1 my-3 text-[#525252] bg-[#F7F7F8] rounded-r-[6px]">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto my-3">
              <table className="w-full text-left border-collapse text-[13px] border border-[rgba(23,23,23,0.08)]">
                {children}
              </table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border border-[rgba(23,23,23,0.08)] bg-[#F7F7F8] px-3 py-2 font-medium text-[#171717]">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border border-[rgba(23,23,23,0.08)] px-3 py-2 text-[#525252]">{children}</td>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
