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
    <aside className="w-64 flex-shrink-0 surface-chrome border-r border-[#FEFDFE]/15 flex flex-col h-full overflow-y-auto">
      <div className="px-4 py-3.5 border-b border-[#FEFDFE]/15">
        <span className="type-code uppercase tracking-wider text-[#B2C6FA]">Investigation</span>
      </div>

      <nav className="p-2.5 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;

          return (
            <button
              key={item.id}
              onClick={() => onSelectSection(item.id)}
              className={`pressable w-full flex items-center justify-between px-3 py-2.5 rounded-[var(--radius-control)] type-ui ${
                isActive
                  ? 'bg-[#C7FC02] text-[#011650] font-semibold'
                  : 'text-[#E4EBFE] hover:text-[#FEFDFE] hover:bg-[#012EA8] font-medium'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? 'text-[#011650]' : 'text-[#C7FC02]'}`} />
                <span className="truncate">{item.label}</span>
              </div>
              {item.count !== undefined && (
                <span
                  className={`type-code px-1.5 py-0.5 rounded ${
                    isActive ? 'bg-[#011650]/15 text-[#011650] font-semibold' : 'text-[#B2C6FA]'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="mt-auto p-4 border-t border-[#FEFDFE]/15 type-code text-[#E4EBFE] space-y-1.5">
        <div className="flex justify-between gap-2">
          <span className="text-[#B2C6FA]">Build</span>
          <span className="text-[#C7FC02] font-semibold">{report?.java_index?.build_tool || 'unknown'}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#B2C6FA]">Files</span>
          <span className="text-[#FEFDFE]">{report?.total_files || 0}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#B2C6FA]">Lines</span>
          <span className="text-[#FEFDFE]">{report?.total_lines?.toLocaleString() || 0}</span>
        </div>
      </div>
    </aside>
  );
}
