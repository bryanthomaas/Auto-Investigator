import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import {
  Check,
  ChevronRight,
  Copy,
  FileCode2,
  Folder,
  FolderOpen,
  Search,
} from 'lucide-react';
import QueuedThinkingOrb from '../common/QueuedThinkingOrb';
import { Button, Card } from '../ui/primitives';

function buildNestedTree(paths) {
  const root = { name: '', path: '', type: 'dir', children: {} };
  paths.forEach((fullPath) => {
    const parts = fullPath.split('/').filter(Boolean);
    let node = root;
    let acc = '';
    parts.forEach((part, idx) => {
      acc = acc ? `${acc}/${part}` : part;
      const isFile = idx === parts.length - 1;
      if (!node.children[part]) {
        node.children[part] = isFile
          ? { name: part, path: fullPath, type: 'file' }
          : { name: part, path: acc, type: 'dir', children: {} };
      }
      node = node.children[part];
    });
  });

  const toSortedArray = (dirNode) =>
    Object.values(dirNode.children)
      .map((child) => (child.type === 'dir' ? { ...child, items: toSortedArray(child) } : child))
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

  return toSortedArray(root);
}

function collectAllDirPaths(nodes, out = []) {
  nodes.forEach((n) => {
    if (n.type === 'dir') {
      out.push(n.path);
      collectAllDirPaths(n.items, out);
    }
  });
  return out;
}

export default function FileTreeExplorer({ jobId, fileTree = [], globalSearch = '', initialFile = null }) {
  const [localFilter, setLocalFilter] = useState('');
  const deferredLocalFilter = useDeferredValue(localFilter);
  const deferredGlobalSearch = useDeferredValue(globalSearch);
  const [expandedDirs, setExpandedDirs] = useState({});
  const [selectedPath, setSelectedPath] = useState(null);
  const [fileCache, setFileCache] = useState({});
  const [loadingPath, setLoadingPath] = useState(null);
  const [copied, setCopied] = useState(false);

  const query = (deferredLocalFilter || deferredGlobalSearch).trim().toLowerCase();

  const filteredPaths = useMemo(() => {
    if (!query) return fileTree;
    return fileTree.filter((p) => p.toLowerCase().includes(query));
  }, [fileTree, query]);

  const treeNodes = useMemo(() => buildNestedTree(filteredPaths), [filteredPaths]);

  // Auto-expand top-level folders on initial load so the tree feels immediately navigable
  useEffect(() => {
    if (!treeNodes.length) return;
    const initial = {};
    treeNodes.slice(0, 4).forEach((n) => {
      if (n.type === 'dir') {
        initial[n.path] = true;
        n.items?.slice(0, 2).forEach((child) => {
          if (child.type === 'dir') initial[child.path] = true;
        });
      }
    });
    setExpandedDirs((prev) => (Object.keys(prev).length ? prev : initial));
  }, [treeNodes]);

  // Open explicitly requested file (e.g. from dependency row or Ask AI citation)
  useEffect(() => {
    if (!initialFile) return;
    const parts = initialFile.split('/').filter(Boolean);
    if (parts.length > 1) {
      const next = {};
      let acc = '';
      parts.slice(0, -1).forEach((p) => {
        acc = acc ? `${acc}/${p}` : p;
        next[acc] = true;
      });
      setExpandedDirs((prev) => ({ ...prev, ...next }));
    }
    openFile(initialFile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  // Auto-select first interesting file (pom.xml, README, or first .java)
  useEffect(() => {
    if (selectedPath || initialFile || !filteredPaths.length) return;
    const preferred =
      filteredPaths.find((p) => p.endsWith('pom.xml') || p.endsWith('build.gradle')) ||
      filteredPaths.find((p) => p.endsWith('.java')) ||
      filteredPaths[0];
    if (preferred) openFile(preferred);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredPaths, initialFile]);

  const openFile = async (relPath) => {
    setSelectedPath(relPath);
    if (fileCache[relPath]) return;
    setLoadingPath(relPath);
    try {
      const res = await axios.get(`/api/job/${jobId}/file`, { params: { path: relPath } });
      setFileCache((prev) => ({ ...prev, [relPath]: res.data }));
    } catch (err) {
      setFileCache((prev) => ({
        ...prev,
        [relPath]: {
          error: err.response?.data?.detail || 'File preview unavailable for this file.',
        },
      }));
    } finally {
      setLoadingPath((cur) => (cur === relPath ? null : cur));
    }
  };

  const toggleDir = (dirPath) => {
    setExpandedDirs((prev) => ({ ...prev, [dirPath]: !prev[dirPath] }));
  };

  const expandAll = () => {
    const all = {};
    collectAllDirPaths(treeNodes).forEach((d) => {
      all[d] = true;
    });
    setExpandedDirs(all);
  };

  const collapseAll = () => setExpandedDirs({});

  const activeFile = selectedPath ? fileCache[selectedPath] : null;
  const isFetching = loadingPath === selectedPath && !activeFile;

  const renderNodes = (nodes, depth = 0) =>
    nodes.map((node) => {
      if (node.type === 'dir') {
        const isOpen = query ? true : Boolean(expandedDirs[node.path]);
        return (
          <div key={node.path}>
            <button
              type="button"
              aria-expanded={isOpen}
              title={node.path}
              onClick={() => toggleDir(node.path)}
              style={{ paddingLeft: `${depth * 16 + 12}px` }}
              className="w-full py-2 pr-3 flex items-center gap-2 text-left text-[14.5px] font-mono text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-[7px] transition-colors"
            >
              <ChevronRight
                className={`chevron-spring w-4 h-4 text-[var(--text-muted)] flex-shrink-0 ${
                  isOpen ? 'rotate-90 text-[var(--accent)]' : ''
                }`}
              />
              {isOpen ? (
                <FolderOpen className="w-[18px] h-[18px] text-[var(--accent)] flex-shrink-0" strokeWidth={1.75} />
              ) : (
                <Folder className="w-[18px] h-[18px] text-[var(--accent)] flex-shrink-0" strokeWidth={1.75} />
              )}
              <span className="truncate font-medium">{node.name}</span>
            </button>
            {isOpen && <div>{renderNodes(node.items, depth + 1)}</div>}
          </div>
        );
      }

      const isSelected = selectedPath === node.path;
      return (
        <button
          key={node.path}
          type="button"
          title={node.path}
          onClick={() => openFile(node.path)}
          style={{ paddingLeft: `${depth * 16 + 30}px` }}
          className={`w-full py-2 pr-3 flex items-center gap-2.5 text-left text-[14px] font-mono rounded-[7px] transition-colors ${
            isSelected
              ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] font-semibold'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          <FileCode2
            className={`w-4 h-4 flex-shrink-0 ${
              isSelected ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
            }`}
            strokeWidth={1.75}
          />
          <span className="truncate">{node.name}</span>
        </button>
      );
    });

  return (
    <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
      <Card className="lg:col-span-4 xl:col-span-3 min-w-0 min-h-0 h-full flex flex-col overflow-hidden border-[var(--border-strong)]">
        <div className="p-3.5 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] space-y-2.5 flex-shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[15px] font-semibold text-[var(--text-primary)]">
              Explorer ({filteredPaths.length})
            </span>
            <div className="flex items-center gap-1.5 text-[12.5px]">
              <button
                type="button"
                onClick={expandAll}
                className="px-2 py-0.5 rounded-[6px] text-[var(--accent-ink)] hover:bg-[var(--accent-soft)] font-medium"
              >
                Expand
              </button>
              <button
                type="button"
                onClick={collapseAll}
                className="px-2 py-0.5 rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-surface)] font-medium"
              >
                Collapse
              </button>
            </div>
          </div>

          <div className="relative">
            <Search
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <input
              type="text"
              aria-label="Filter files or folders"
              value={localFilter}
              onChange={(e) => setLocalFilter(e.target.value)}
              placeholder="Filter files or folders"
              className="w-full h-9 pl-9 pr-3 text-[13.5px] bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[8px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
            />
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-0.5">
          {treeNodes.length > 0 ? (
            renderNodes(treeNodes)
          ) : (
            <div className="p-6 text-center text-[14px] text-[var(--text-muted)]">
              No files match that filter.
            </div>
          )}
        </div>
      </Card>

      <Card className="lg:col-span-8 xl:col-span-9 min-w-0 min-h-0 h-full flex flex-col overflow-hidden border-[var(--border-strong)]">
        <div className="px-4 py-3 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 flex-shrink-0">
          <div className="font-mono text-[14.5px] font-semibold text-[var(--text-primary)] truncate">
            {selectedPath || 'Select a file from the tree'}
          </div>
          {activeFile?.code && (
            <div className="flex items-center gap-3">
              <span className="text-[12.5px] font-mono text-[var(--text-muted)] tabular">
                {activeFile.total_lines} lines{activeFile.truncated ? ' (showing first 1500)' : ''}
              </span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  navigator?.clipboard?.writeText(activeFile.code).catch(() => {});
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
              >
                {copied ? (
                  <Check key="check" className="check-pop w-4 h-4 text-[var(--positive)]" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span className="stable-label">
                  <span className={!copied ? '' : 'invisible'}>Copy</span>
                  <span className={copied ? '' : 'invisible'}>Copied</span>
                </span>
              </Button>
            </div>
          )}
        </div>

        <div className="flex-1 min-h-0 overflow-auto bg-[var(--bg-surface)] p-4 font-mono text-[14px] leading-[1.68]">
          {isFetching ? (
            <div className="h-full flex items-center justify-center gap-3 text-[14.5px] text-[var(--text-muted)]">
              <QueuedThinkingOrb size={32} label="Loading file" />
              <span>Loading file...</span>
            </div>
          ) : activeFile?.error ? (
            <div className="p-6 text-[15px] text-[var(--negative-ink)]">{activeFile.error}</div>
          ) : activeFile?.lines ? (
            activeFile.lines.map((row) => (
              <div key={row.line} className="flex gap-5 hover:bg-[var(--bg-subtle)] px-2.5 rounded-[4px]">
                <span className="w-12 text-right select-none text-[var(--text-muted)] tabular flex-shrink-0">
                  {row.line}
                </span>
                <span className="whitespace-pre text-[var(--text-primary)]">{row.text || ' '}</span>
              </div>
            ))
          ) : (
            <div className="h-full flex items-center justify-center text-[var(--text-muted)] font-sans text-[15.5px]">
              Click any file in the left folder tree to open its source code.
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
