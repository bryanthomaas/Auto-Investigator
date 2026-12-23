import React, { useMemo } from 'react';
import {
  Search,
  X,
  ArrowRight,
  Workflow,
  Bug,
  FlaskConical,
  GitPullRequest,
  FileCode2,
  Compass,
} from 'lucide-react';

export default function DocsSearchPalette({
  report,
  searchQuery,
  onSelectSection,
  onSelectClass,
  isOpen,
  onClose,
}) {
  const results = useMemo(() => {
    if (!report || !searchQuery || searchQuery.trim().length < 2) return [];
    const q = searchQuery.toLowerCase().trim();
    const out = [];

    if (report.overview?.toLowerCase().includes(q)) {
      out.push({
        sectionId: 'overview',
        title: 'Investigation report',
        icon: Compass,
        snippet: report.overview.slice(0, 90),
      });
    }

    (report.java_index?.classes || []).forEach((cls) => {
      if (cls.name.toLowerCase().includes(q) || cls.file_path.toLowerCase().includes(q)) {
        out.push({
          sectionId: 'classes',
          classTarget: cls.file_path || cls.name,
          title: cls.name,
          icon: Workflow,
          snippet: `${cls.file_path} · ${cls.methods?.length || 0} methods`,
        });
      }
    });

    (report.bugs || []).forEach((bug) => {
      if (
        bug.title.toLowerCase().includes(q) ||
        bug.file_path.toLowerCase().includes(q) ||
        bug.description.toLowerCase().includes(q)
      ) {
        out.push({
          sectionId: 'bugs',
          title: `${bug.id} · ${bug.title}`,
          icon: Bug,
          snippet: `${bug.file_path}:${bug.line_start}`,
        });
      }
    });

    if (report.failure_analysis?.toLowerCase().includes(q)) {
      out.push({
        sectionId: 'tests',
        title: 'Tests & failure analysis',
        icon: FlaskConical,
        snippet: report.failure_analysis.slice(0, 90),
      });
    }

    if (report.git_diff?.toLowerCase().includes(q)) {
      out.push({
        sectionId: 'changes',
        title: 'Proposed diff & pull request',
        icon: GitPullRequest,
        snippet: `${report.proposed_changes?.length || 0} modified file(s)`,
      });
    }

    const files = (report.file_tree || []).filter((f) => f.toLowerCase().includes(q));
    if (files.length > 0) {
      out.push({
        sectionId: 'file_tree',
        title: `Files (${files.length} matched)`,
        icon: FileCode2,
        snippet: files.slice(0, 3).join(', '),
      });
    }

    return out.slice(0, 10);
  }, [report, searchQuery]);

  if (!isOpen) return null;

  return (
    <div className="popover-enter absolute top-full left-0 right-0 mt-1.5 z-50 bg-[var(--bg-surface)] rounded-[12px] border border-[var(--border-strong)] shadow-float overflow-hidden max-h-[380px] flex flex-col">
      <div className="flex items-center justify-between px-3.5 py-2 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-[12.5px] font-mono text-[var(--text-muted)]">
        <div className="flex items-center gap-2">
          <Search className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.75} />
          <span>{searchQuery ? `${results.length} results` : 'Search investigation'}</span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search results"
            className="p-0.5 hover:text-[var(--text-primary)]"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        )}
      </div>

      <div className="overflow-y-auto p-1.5 space-y-0.5">
        {results.length > 0 ? (
          results.map((res, idx) => {
            const Icon = res.icon;
            return (
              <button
                key={idx}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onSelectSection(res.sectionId);
                  if (res.classTarget && onSelectClass) onSelectClass(res.classTarget);
                  if (onClose) onClose();
                }}
                className="w-full text-left px-3 py-2 rounded-[8px] hover:bg-[var(--bg-subtle)] transition-colors flex items-center gap-2.5 group"
              >
                <Icon className="w-4 h-4 text-[var(--accent)] flex-shrink-0" strokeWidth={1.75} />
                <div className="flex-1 min-w-0">
                  <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">{res.title}</div>
                  <div className="text-[12px] text-[var(--text-muted)] font-mono truncate">{res.snippet}</div>
                </div>
                <ArrowRight
                  className="w-3.5 h-3.5 text-[var(--accent)] opacity-0 group-hover:opacity-100"
                  strokeWidth={1.75}
                />
              </button>
            );
          })
        ) : (
          <div className="p-5 text-center text-[13.5px] text-[var(--text-muted)]">
            {searchQuery.length < 2 ? 'Type at least 2 characters to search.' : `No matches for "${searchQuery}"`}
          </div>
        )}
      </div>
    </div>
  );
}
