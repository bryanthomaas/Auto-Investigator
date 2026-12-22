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
    { id: 'classes', label: 'Java Classes & Graph', icon: Workflow, count: report?.java_index?.classes?.length },
    { id: 'bugs', label: 'Bugs Identified', icon: Bug, count: report?.bugs?.length },
    { id: 'tests', label: 'Tests & Failures', icon: FlaskConical, count: report?.test_runs?.length },
    { id: 'changes', label: 'Changes & Pull Request', icon: GitPullRequest, count: report?.proposed_changes?.length },
    { id: 'trace', label: 'Agent Tool Trace', icon: Terminal, count: report?.tool_trace?.length },
    { id: 'file_tree', label: 'Repository Files', icon: FileCode2, count: report?.file_tree?.length },
  ];

  return (
    <aside className="w-64 flex-shrink-0 bg-[#012487] border-r border-[#FEFDFE]/15 flex flex-col h-full overflow-y-auto">
      <div className="p-3.5 border-b border-[#FEFDFE]/15">
        <span className="text-xs font-display font-semibold text-[#E4EBFE]">Investigation</span>
      </div>

      <nav className="p-2 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;

          return (
            <button
              key={item.id}
              onClick={() => onSelectSection(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-sans transition-colors ${
                isActive
                  ? 'bg-[#C7FC02] text-[#011650] font-bold'
                  : 'text-[#E4EBFE] hover:text-[#FEFDFE] hover:bg-[#012EA8] font-medium'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon className={`w-3.5 h-3.5 flex-shrink-0 ${isActive ? 'text-[#011650]' : 'text-[#C7FC02]'}`} />
                <span className="truncate">{item.label}</span>
              </div>
              {item.count !== undefined && (
                <span
                  className={`text-[11px] px-1.5 py-0.5 rounded font-mono tabular-nums ${
                    isActive ? 'bg-[#011650]/15 text-[#011650] font-bold' : 'text-[#B2C6FA]'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="mt-auto p-3.5 border-t border-[#FEFDFE]/15 text-xs text-[#E4EBFE] space-y-1.5 font-mono">
        <div className="flex justify-between gap-2">
          <span>Build</span>
          <span className="text-[#C7FC02] font-semibold">{report?.java_index?.build_tool || 'unknown'}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Files</span>
          <span className="text-[#FEFDFE] tabular-nums">{report?.total_files || 0}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Lines</span>
          <span className="text-[#FEFDFE] tabular-nums">{report?.total_lines?.toLocaleString() || 0}</span>
        </div>
      </div>
    </aside>
  );
}
