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

export default function DocsSearchPalette({ report, searchQuery, onSelectSection, isOpen, onClose }) {
  const results = useMemo(() => {
    if (!report || !searchQuery || searchQuery.trim().length < 2) return [];
    const q = searchQuery.toLowerCase().trim();
    const out = [];

    if (report.overview?.toLowerCase().includes(q)) {
      out.push({ sectionId: 'overview', title: 'Overview Summary', icon: Compass, snippet: report.overview.slice(0, 100) });
    }

    (report.java_index?.classes || []).forEach((cls) => {
      if (cls.name.toLowerCase().includes(q) || cls.file_path.toLowerCase().includes(q)) {
        out.push({
          sectionId: 'classes',
          title: `Class: ${cls.name}`,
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
          title: `${bug.id}: ${bug.title}`,
          icon: Bug,
          snippet: `${bug.file_path}:${bug.line_start}`,
        });
      }
    });

    if (report.failure_analysis?.toLowerCase().includes(q)) {
      out.push({
        sectionId: 'tests',
        title: 'Failure & Test Analysis',
        icon: FlaskConical,
        snippet: report.failure_analysis.slice(0, 100),
      });
    }

    if (report.git_diff?.toLowerCase().includes(q)) {
      out.push({
        sectionId: 'changes',
        title: 'Proposed Code Diff & PR',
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

    return out.slice(0, 12);
  }, [report, searchQuery]);

  if (!isOpen) return null;

  return (
    <div className="popover-enter absolute top-full left-0 right-0 mt-2 z-50 bg-[#012487] rounded-[var(--radius-card)] border border-[#FEFDFE]/20 shadow-2xl overflow-hidden max-h-[400px] flex flex-col">
      <div className="flex items-center justify-between px-4 py-2.5 bg-[#012EA8] border-b border-[#FEFDFE]/15 text-xs text-[#E4EBFE] font-mono">
        <div className="flex items-center gap-2">
          <Search className="w-3.5 h-3.5 text-[#C7FC02]" />
          <span>{searchQuery ? `${results.length} matches` : 'Type to search investigation...'}</span>
        </div>
        {onClose && (
          <button onClick={onClose} className="p-1 hover:text-[#C7FC02] transition-colors">
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="overflow-y-auto p-2 space-y-1">
        {results.length > 0 ? (
          results.map((res, idx) => {
            const Icon = res.icon;
            return (
              <button
                key={idx}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onSelectSection(res.sectionId);
                  if (onClose) onClose();
                }}
                className="w-full text-left p-2.5 rounded-lg hover:bg-[#012EA8] border border-transparent hover:border-[#C7FC02]/40 transition-colors flex items-start gap-2.5 group"
              >
                <Icon className="w-4 h-4 text-[#C7FC02] mt-0.5 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold font-display text-[#FEFDFE] truncate">{res.title}</div>
                  <div className="text-[11px] text-[#B2C6FA] font-mono truncate">{res.snippet}</div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[#C7FC02] opacity-0 group-hover:opacity-100 self-center" />
              </button>
            );
          })
        ) : (
          <div className="p-5 text-center text-xs text-[#E4EBFE] font-mono">
            {searchQuery.length < 2 ? 'Type at least 2 characters...' : `No matches for "${searchQuery}"`}
          </div>
        )}
      </div>
    </div>
  );
}
