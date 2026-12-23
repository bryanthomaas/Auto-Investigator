import React from 'react';
import {
  Compass,
  Workflow,
  Bug,
  FlaskConical,
  GitPullRequest,
  Terminal,
  FileCode2,
} from 'lucide-react';

export default function DocsSidebar({ activeSection, onSelectSection, report }) {
  const navItems = [
    { id: 'overview', label: 'Overview', icon: Compass },
    { id: 'classes', label: 'Java classes', icon: Workflow, count: report?.java_index?.classes?.length },
    { id: 'bugs', label: 'Bugs & hints', icon: Bug, count: report?.bugs?.length },
    { id: 'tests', label: 'Tests & execution', icon: FlaskConical, count: report?.test_runs?.length },
    { id: 'changes', label: 'Changes & PR', icon: GitPullRequest, count: report?.proposed_changes?.length },
    { id: 'trace', label: 'Tool trace', icon: Terminal, count: report?.tool_trace?.length },
    { id: 'file_tree', label: 'Files', icon: FileCode2, count: report?.file_tree?.length },
  ];

  return (
    <>
      {/* Mobile / narrow horizontal nav strip so 390px screens keep 100% content width */}
      <nav
        aria-label="Workspace navigation"
        className="md:hidden flex items-center gap-1.5 px-3 py-2 bg-[var(--bg-sidebar)] border-b border-[var(--border-hairline)] overflow-x-auto flex-shrink-0"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectSection(item.id)}
              className={`pressable whitespace-nowrap h-8 px-2.5 rounded-[8px] inline-flex items-center gap-1.5 text-[13px] border flex-shrink-0 ${
                isActive
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] font-semibold border-[var(--accent-border)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={isActive ? 2 : 1.75} />
              <span>{item.label}</span>
              {item.count !== undefined && (
                <span className="text-[11.5px] font-mono tabular opacity-80">{item.count}</span>
              )}
            </button>
          );
        })}
      </nav>

      <aside className="hidden md:flex w-[248px] flex-shrink-0 bg-[var(--bg-sidebar)] border-r border-[var(--border-hairline)] flex-col h-full overflow-y-auto">
        <div className="px-4 pt-5 pb-2.5 text-[12.5px] font-semibold text-[var(--text-muted)]">Workspace</div>

        <nav aria-label="Workspace navigation" className="px-2.5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onSelectSection(item.id)}
                className={`pressable w-full h-10 px-3 rounded-[9px] flex items-center justify-between text-[14.5px] transition-colors border ${
                  isActive
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] font-semibold border-[var(--accent-border)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] font-medium border-transparent'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 flex-shrink-0 ${
                      isActive ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                    }`}
                    strokeWidth={isActive ? 2 : 1.75}
                  />
                  <span className="truncate">{item.label}</span>
                </div>
                {item.count !== undefined && (
                  <span
                    className={`text-[12.5px] font-mono tabular flex-shrink-0 ${
                      isActive ? 'text-[var(--accent-ink)] font-semibold' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto p-4 border-t border-[var(--border-hairline)] space-y-2 text-[12.5px] font-mono">
          <div className="flex justify-between gap-2">
            <span className="text-[var(--text-muted)]">Build</span>
            <span className="text-[var(--text-primary)] font-semibold">{report?.java_index?.build_tool || 'unknown'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--text-muted)]">Files</span>
            <span className="text-[var(--text-primary)] tabular">{report?.total_files || 0}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--text-muted)]">Lines</span>
            <span className="text-[var(--text-primary)] tabular">{report?.total_lines?.toLocaleString() || 0}</span>
          </div>
          {typeof report?.timings_ms?.total_ms === 'number' && (
            <div className="flex justify-between gap-2">
              <span className="text-[var(--text-muted)]">Total run</span>
              <span className="text-[var(--accent-ink)] font-semibold tabular">
                {report.timings_ms.total_ms >= 1000
                  ? `${(report.timings_ms.total_ms / 1000).toFixed(2)}s`
                  : `${report.timings_ms.total_ms}ms`}
              </span>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
