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
    { id: 'bugs', label: 'Bugs identified', icon: Bug, count: report?.bugs?.length },
    { id: 'tests', label: 'Tests & execution', icon: FlaskConical, count: report?.test_runs?.length },
    { id: 'changes', label: 'Changes & PR', icon: GitPullRequest, count: report?.proposed_changes?.length },
    { id: 'trace', label: 'Tool trace', icon: Terminal, count: report?.tool_trace?.length },
    { id: 'file_tree', label: 'Files', icon: FileCode2, count: report?.file_tree?.length },
  ];

  return (
    <aside className="w-[248px] flex-shrink-0 bg-[#F7F7F8] border-r border-[rgba(23,23,23,0.08)] flex flex-col h-full overflow-y-auto">
      <div className="px-4 pt-5 pb-2 text-[12px] font-medium text-[#737373]">Navigation</div>

      <nav className="px-2.5 space-y-0.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectSection(item.id)}
              className={`pressable w-full h-9 px-3 rounded-[8px] flex items-center justify-between text-[14px] transition-colors ${
                isActive
                  ? 'bg-[#FFFFFF] text-[#171717] font-medium border border-[rgba(23,23,23,0.1)] shadow-card'
                  : 'text-[#525252] hover:text-[#171717] hover:bg-[#EFEFF1] font-normal border border-transparent'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 flex-shrink-0 ${isActive ? 'text-[#2563EB]' : 'text-[#737373]'}`}
                  strokeWidth={1.5}
                />
                <span className="truncate">{item.label}</span>
              </div>
              {item.count !== undefined && (
                <span className="text-[12px] font-mono text-[#737373] tabular">{item.count}</span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="mt-auto p-4 border-t border-[rgba(23,23,23,0.08)] space-y-2 text-[12px] font-mono">
        <div className="flex justify-between gap-2">
          <span className="text-[#737373]">Build</span>
          <span className="text-[#171717] font-medium">{report?.java_index?.build_tool || 'unknown'}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#737373]">Files</span>
          <span className="text-[#171717] tabular">{report?.total_files || 0}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#737373]">Lines</span>
          <span className="text-[#171717] tabular">{report?.total_lines?.toLocaleString() || 0}</span>
        </div>
      </div>
    </aside>
  );
}
