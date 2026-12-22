import React, { useState, useMemo, useRef, useEffect } from 'react';
import axios from 'axios';
import TopHeader from './TopHeader';
import DocsSidebar from './DocsSidebar';
import MarkdownViewer from './MarkdownViewer';
import MermaidViewer from './MermaidViewer';
import { Button, Card, Badge, PageHeader } from '../ui/primitives';
import {
  CheckCircle2,
  XCircle,
  Search,
  X,
  AlertTriangle,
  GitPullRequest,
  ExternalLink,
  Loader2,
  Copy,
  Check,
  Package,
  FileCode2,
  ArrowUpRight,
  Info,
} from 'lucide-react';

const SEVERITY_TONES = {
  critical: 'negative',
  high: 'warning',
  medium: 'accent',
  low: 'neutral',
};

const VISIBILITY_TONES = {
  public: 'positive',
  protected: 'accent',
  private: 'neutral',
  package: 'neutral',
};

function parseMethodParts(method) {
  const sig = method.signature || `${method.return_type || ''} ${method.name}()`;
  const idx = sig.indexOf('(');
  if (idx === -1) return { ret: method.return_type || 'void', name: method.name, params: '' };
  const before = sig.slice(0, idx).trim();
  const params = sig.slice(idx);
  const parts = before.split(/\s+/);
  const name = parts.pop() || method.name;
  const ret = parts.join(' ') || method.return_type || 'void';
  return { ret, name, params };
}

function DiffViewer({ diff }) {
  if (!diff || !diff.trim()) {
    return (
      <Card className="p-6 text-[14px] text-[#737373]">
        No source code diffs were produced for this repository.
      </Card>
    );
  }
  const lines = diff.split('\n');
  return (
    <Card className="overflow-hidden">
      <div className="px-4 py-2.5 bg-[#F7F7F8] border-b border-[rgba(23,23,23,0.08)] flex items-center justify-between text-[12px] font-mono text-[#525252]">
        <span>Unified git diff</span>
        <span className="tabular">{lines.length} lines</span>
      </div>
      <div className="max-h-[620px] overflow-auto bg-[#FFFFFF] p-3 font-mono text-[12.5px] leading-[1.65]">
        {lines.map((line, i) => {
          let cls = 'text-[#525252]';
          if (line.startsWith('diff --git') || line.startsWith('+++') || line.startsWith('---')) {
            cls = 'text-[#171717] font-medium bg-[#F7F7F8] px-2 py-0.5 rounded-[4px] mt-1';
          } else if (line.startsWith('@@')) {
            cls = 'text-[#1D4ED8] bg-[#EFF6FF] px-2 py-0.5 rounded-[4px]';
          } else if (line.startsWith('+')) {
            cls = 'text-[#15803D] bg-[#F0FDF4] px-2';
          } else if (line.startsWith('-')) {
            cls = 'text-[#B91C1C] bg-[#FEF2F2] px-2';
          } else {
            cls = 'text-[#525252] px-2';
          }
          return (
            <div key={i} className={`whitespace-pre ${cls}`}>
              {line || ' '}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export default function DocsWorkspace({
  jobId,
  report,
  prPreview,
  downloadUrl,
  defaultGithubToken = '',
  onPrCreated,
  onReset,
}) {
  const [activeSection, setActiveSection] = useState('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedTest, setCopiedTest] = useState(null);
  const mainRef = useRef(null);

  // Java Class Inspector state
  const [classScope, setClassScope] = useState('production'); // 'all' | 'production' | 'test'
  const [classFilter, setClassFilter] = useState('');
  const [selectedClassName, setSelectedClassName] = useState(null);

  // PR Composer state
  const [prTab, setPrTab] = useState('write'); // 'write' | 'preview'
  const [prTitle, setPrTitle] = useState(
    () => prPreview?.title || `fix: resolve bugs in ${report?.repo_name || 'repository'}`
  );
  const [prBody, setPrBody] = useState(() => prPreview?.body || '');
  const [prToken, setPrToken] = useState(defaultGithubToken);
  const [includeTests, setIncludeTests] = useState(true);
  const [prSubmitting, setPrSubmitting] = useState(false);
  const [prError, setPrError] = useState(null);

  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [activeSection]);

  const classes = report?.java_index?.classes || [];
  const extDeps = report?.java_index?.external_dependencies || [];
  const depEdges = report?.java_index?.dependency_edges || [];
  const bugs = report?.bugs || [];
  const testRuns = report?.test_runs || [];
  const generatedTests = report?.generated_tests || [];
  const proposedChanges = report?.proposed_changes || [];
  const toolTrace = report?.tool_trace || [];

  const repoDisplay =
    (report?.repo_url || '')
      .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
      .replace(/^demo:\/\//i, '') || report?.repo_name;

  // Filtered classes for Master-Detail Inspector
  const inspectorClasses = useMemo(() => {
    const q = (classFilter || searchQuery).toLowerCase().trim();
    return classes.filter((c) => {
      if (classScope === 'production' && c.is_test) return false;
      if (classScope === 'test' && !c.is_test) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.package.toLowerCase().includes(q) ||
        c.file_path.toLowerCase().includes(q)
      );
    });
  }, [classes, classScope, classFilter, searchQuery]);

  const selectedClass = useMemo(() => {
    if (selectedClassName) {
      const exact = classes.find((c) => c.name === selectedClassName);
      if (exact) return exact;
    }
    return inspectorClasses[0] || classes[0] || null;
  }, [classes, inspectorClasses, selectedClassName]);

  const usedByMap = useMemo(() => {
    const map = {};
    depEdges.forEach(([src, dst]) => {
      if (!map[dst]) map[dst] = [];
      if (!map[dst].includes(src)) map[dst].push(src);
    });
    return map;
  }, [depEdges]);

  const filteredBugs = useMemo(() => {
    if (!searchQuery) return bugs;
    const q = searchQuery.toLowerCase();
    return bugs.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.file_path.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q)
    );
  }, [bugs, searchQuery]);

  const filteredTree = useMemo(() => {
    const tree = report?.file_tree || [];
    if (!searchQuery) return tree;
    const q = searchQuery.toLowerCase();
    return tree.filter((f) => f.toLowerCase().includes(q));
  }, [report?.file_tree, searchQuery]);

  const firstFailingRun = testRuns.find((r) => r.failed > 0 || r.errors > 0);
  const latestRun = testRuns[testRuns.length - 1];
  const hasMissingExternalDeps = Boolean(latestRun && latestRun.missing_dependencies?.length > 0);
  const verifiedPass = Boolean(
    latestRun && latestRun.compiled && latestRun.failed === 0 && latestRun.errors === 0 && latestRun.passed > 0
  );

  const handleCreatePR = async (e) => {
    e.preventDefault();
    setPrError(null);
    setPrSubmitting(true);
    try {
      const res = await axios.post(`/api/job/${jobId}/pr`, {
        github_token: prToken.trim() || null,
        title: prTitle.trim(),
        body: prBody.trim(),
        include_tests: includeTests,
      });
      if (onPrCreated) onPrCreated(res.data);
    } catch (err) {
      setPrError(err.response?.data?.detail || 'Failed to create Pull Request. Verify your GitHub token.');
    } finally {
      setPrSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-[#FAFAFA] text-[#171717]">
      <TopHeader
        report={report}
        downloadUrl={downloadUrl}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSelectSection={setActiveSection}
        onReset={onReset}
      />

      <div className="flex-1 flex overflow-hidden">
        <DocsSidebar activeSection={activeSection} onSelectSection={setActiveSection} report={report} />

        <main ref={mainRef} className="flex-1 overflow-y-auto px-6 py-7 md:px-10 md:py-8">
          <div className="max-w-[1440px] mx-auto w-full">
            {report?.llm_warning && (
              <div className="mb-6 px-4 py-3 rounded-[10px] bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] text-[13px] flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#D97706] flex-shrink-0 mt-0.5" strokeWidth={1.75} />
                <div>
                  <strong className="font-medium">Gemini notice:</strong> {report.llm_warning}
                </div>
              </div>
            )}

            {searchQuery && (
              <div className="mb-6 px-4 py-2.5 rounded-[10px] bg-[#FFFFFF] border border-[rgba(23,23,23,0.12)] flex items-center justify-between gap-3 text-[13px]">
                <div className="flex items-center gap-2 text-[#525252]">
                  <Search className="w-4 h-4 text-[#2563EB]" strokeWidth={1.5} />
                  <span>
                    Filtering results for <strong className="text-[#171717] font-mono">"{searchQuery}"</strong>
                  </span>
                </div>
                <button
                  onClick={() => setSearchQuery('')}
                  className="inline-flex items-center gap-1 text-[#525252] hover:text-[#171717]"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Clear</span>
                </button>
              </div>
            )}

            {/* 1. OVERVIEW */}
            {activeSection === 'overview' && (
              <div key="overview" className="panel-enter space-y-6">
                <PageHeader
                  title="Investigation Report"
                  repoName={repoDisplay}
                  meta={`${report?.detected_framework || 'Repository'} · ${report?.total_files || 0} files · ${
                    report?.total_lines?.toLocaleString() || 0
                  } lines`}
                />

                {/* 4 Clean Numeric Stat Cards (no decorative icons/glows) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <button
                    onClick={() => setActiveSection('classes')}
                    className="pressable text-left bg-[#FFFFFF] border border-[rgba(23,23,23,0.08)] hover:border-[rgba(23,23,23,0.2)] rounded-[12px] p-5 shadow-card"
                  >
                    <div className="text-[13px] text-[#737373]">Java classes</div>
                    <div className="text-[30px] leading-none font-medium text-[#171717] mt-2 tabular">
                      {classes.length}
                    </div>
                    <div className="text-[12px] font-mono text-[#525252] mt-2 tabular">
                      {depEdges.length} dependency edges
                    </div>
                  </button>

                  <button
                    onClick={() => setActiveSection('bugs')}
                    className="pressable text-left bg-[#FFFFFF] border border-[rgba(23,23,23,0.08)] hover:border-[rgba(23,23,23,0.2)] rounded-[12px] p-5 shadow-card"
                  >
                    <div className="text-[13px] text-[#737373]">Potential bugs</div>
                    <div className="text-[30px] leading-none font-medium text-[#171717] mt-2 tabular">
                      {bugs.length}
                    </div>
                    <div className="text-[12px] font-mono text-[#525252] mt-2">
                      Grounded with file and line
                    </div>
                  </button>

                  <button
                    onClick={() => setActiveSection('tests')}
                    className="pressable text-left bg-[#FFFFFF] border border-[rgba(23,23,23,0.08)] hover:border-[rgba(23,23,23,0.2)] rounded-[12px] p-5 shadow-card"
                  >
                    <div className="text-[13px] text-[#737373]">JUnit 5 verification</div>
                    <div className="text-[30px] leading-none font-medium text-[#171717] mt-2 tabular">
                      {hasMissingExternalDeps
                        ? 'Maven req.'
                        : latestRun
                        ? `${latestRun.passed}/${latestRun.passed + latestRun.failed + latestRun.errors}`
                        : '0/0'}
                    </div>
                    <div
                      className={`text-[12px] font-mono mt-2 ${
                        verifiedPass ? 'text-[#16A34A]' : hasMissingExternalDeps ? 'text-[#B45309]' : 'text-[#525252]'
                      }`}
                    >
                      {hasMissingExternalDeps
                        ? `${latestRun.missing_dependencies.length} external packages`
                        : firstFailingRun && verifiedPass
                        ? `Resolved ${firstFailingRun.failed + firstFailingRun.errors} failing tests`
                        : latestRun?.runner || 'No Java tests'}
                    </div>
                  </button>

                  <button
                    onClick={() => setActiveSection('changes')}
                    className="pressable text-left bg-[#FFFFFF] border border-[rgba(23,23,23,0.08)] hover:border-[rgba(23,23,23,0.2)] rounded-[12px] p-5 shadow-card"
                  >
                    <div className="text-[13px] text-[#737373]">Proposed changes</div>
                    <div className="text-[30px] leading-none font-medium text-[#171717] mt-2 tabular">
                      {proposedChanges.length}
                    </div>
                    <div className="text-[12px] font-mono text-[#2563EB] mt-2">
                      {report?.pull_request
                        ? `PR #${report.pull_request.pr_number} open`
                        : verifiedPass
                        ? 'Verified by JUnit 5'
                        : 'Inspect diff & PR'}
                    </div>
                  </button>
                </div>

                {/* Primary Visual Moment: Huge Readable Architecture Mermaid Diagram */}
                {report?.mermaid_diagram && (
                  <MermaidViewer
                    chart={report.mermaid_diagram}
                    title="System architecture flow"
                    minHeightClass="h-[560px]"
                  />
                )}

                {/* Executive Summary */}
                <Card className="p-6">
                  <h2 className="text-[18px] font-medium text-[#171717] mb-3">Summary</h2>
                  <MarkdownViewer content={report?.overview} />
                </Card>
              </div>
            )}

            {/* 2. JAVA CLASSES & ARCHITECTURE (Master-Detail Inspector) */}
            {activeSection === 'classes' && (
              <div key="classes" className="panel-enter space-y-6">
                <PageHeader
                  title="Java Classes & Architecture"
                  repoName={repoDisplay}
                  meta={`Build: ${report?.java_index?.build_tool || 'plain-javac'}${
                    report?.java_index?.java_version ? ` · Java ${report.java_index.java_version}` : ''
                  } · ${classes.length} classes`}
                />

                {report?.mermaid_diagram && (
                  <MermaidViewer
                    chart={report.mermaid_diagram}
                    title="Class dependency graph"
                    minHeightClass="h-[520px]"
                  />
                )}

                {/* Master-Detail Class Inspector */}
                {classes.length > 0 ? (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    {/* Left: Filterable Class List */}
                    <Card className="lg:col-span-4 overflow-hidden flex flex-col">
                      <div className="p-3.5 border-b border-[rgba(23,23,23,0.08)] space-y-2.5 bg-[#F7F7F8]">
                        <div className="flex items-center gap-1 bg-[#EAEAEF] p-0.5 rounded-[7px] text-[12px]">
                          {[
                            { id: 'production', label: `Prod (${classes.filter((c) => !c.is_test).length})` },
                            { id: 'test', label: `Tests (${classes.filter((c) => c.is_test).length})` },
                            { id: 'all', label: `All (${classes.length})` },
                          ].map((tab) => (
                            <button
                              key={tab.id}
                              onClick={() => setClassScope(tab.id)}
                              className={`flex-1 whitespace-nowrap py-1 px-1.5 rounded-[5px] font-medium transition-colors ${
                                classScope === tab.id
                                  ? 'bg-[#FFFFFF] text-[#171717] shadow-card'
                                  : 'text-[#525252] hover:text-[#171717]'
                              }`}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>

                        <div className="relative">
                          <Search
                            className="w-3.5 h-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                            strokeWidth={1.5}
                          />
                          <input
                            type="text"
                            value={classFilter}
                            onChange={(e) => setClassFilter(e.target.value)}
                            placeholder="Filter classes or packages"
                            className="w-full h-8 pl-8 pr-3 text-[13px] bg-[#FFFFFF] border border-[rgba(23,23,23,0.12)] rounded-[7px] text-[#171717] placeholder:text-[#737373] focus:outline-none focus:border-[#2563EB]"
                          />
                        </div>
                      </div>

                      <div className="max-h-[560px] overflow-y-auto divide-y divide-[rgba(23,23,23,0.06)]">
                        {inspectorClasses.slice(0, 150).map((cls) => {
                          const isSelected = selectedClass?.full_name === cls.full_name;
                          return (
                            <button
                              key={cls.full_name}
                              onClick={() => setSelectedClassName(cls.name)}
                              className={`w-full text-left px-4 py-3 transition-colors ${
                                isSelected
                                  ? 'bg-[#EFF6FF] border-l-2 border-l-[#2563EB]'
                                  : 'bg-[#FFFFFF] hover:bg-[#F7F7F8] border-l-2 border-l-transparent'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`text-[14px] font-mono truncate ${
                                    isSelected ? 'text-[#1D4ED8] font-medium' : 'text-[#171717]'
                                  }`}
                                >
                                  {cls.name}
                                </span>
                                <span className="text-[11px] font-mono text-[#737373] tabular flex-shrink-0">
                                  {cls.methods?.length || 0}m
                                </span>
                              </div>
                              <div className="text-[12px] font-mono text-[#737373] truncate mt-0.5">
                                {cls.package || '(default package)'}
                              </div>
                            </button>
                          );
                        })}
                        {inspectorClasses.length === 0 && (
                          <div className="p-6 text-center text-[13px] text-[#737373]">
                            No classes match that filter.
                          </div>
                        )}
                      </div>
                    </Card>

                    {/* Right: Structured, Indented Class Detail */}
                    <Card className="lg:col-span-8 p-6 space-y-6">
                      {selectedClass ? (
                        <>
                          <div className="space-y-2 pb-5 border-b border-[rgba(23,23,23,0.08)]">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <Badge tone={selectedClass.is_test ? 'neutral' : 'accent'}>
                                {selectedClass.is_test ? 'test class' : selectedClass.kind}
                              </Badge>
                              <h2 className="text-[22px] font-mono font-medium text-[#171717]">
                                {selectedClass.name}
                              </h2>
                              <span className="ml-auto text-[12px] font-mono text-[#737373] tabular">
                                {selectedClass.line_count} lines
                              </span>
                            </div>

                            <div className="text-[13px] font-mono text-[#525252] break-all">
                              {selectedClass.file_path}
                            </div>

                            {(selectedClass.extends || selectedClass.implements?.length > 0) && (
                              <div className="flex flex-wrap gap-3 pt-1 text-[13px] font-mono text-[#525252]">
                                {selectedClass.extends && (
                                  <span>
                                    extends <strong className="text-[#171717] font-medium">{selectedClass.extends}</strong>
                                  </span>
                                )}
                                {selectedClass.implements?.length > 0 && (
                                  <span>
                                    implements{' '}
                                    <strong className="text-[#171717] font-medium">
                                      {selectedClass.implements.join(', ')}
                                    </strong>
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Clickable Dependency Relationships */}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="p-4 rounded-[10px] bg-[#F7F7F8] border border-[rgba(23,23,23,0.06)] space-y-2">
                              <div className="text-[12px] font-medium text-[#525252]">
                                Depends on ({selectedClass.depends_on?.length || 0})
                              </div>
                              {selectedClass.depends_on?.length > 0 ? (
                                <div className="flex flex-wrap gap-1.5">
                                  {selectedClass.depends_on.map((dep) => (
                                    <button
                                      key={dep}
                                      onClick={() => {
                                        setClassScope('all');
                                        setSelectedClassName(dep);
                                      }}
                                      className="inline-flex items-center gap-1 max-w-full px-2.5 py-1 rounded-[6px] bg-[#FFFFFF] border border-[rgba(23,23,23,0.1)] hover:border-[#2563EB] hover:text-[#2563EB] text-[12px] font-mono text-[#171717] transition-colors"
                                    >
                                      <span className="truncate">{dep}</span>
                                      <ArrowUpRight className="w-3 h-3 text-[#737373] flex-shrink-0" strokeWidth={1.5} />
                                    </button>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-[13px] text-[#737373]">No internal class dependencies</div>
                              )}
                            </div>

                            <div className="p-4 rounded-[10px] bg-[#F7F7F8] border border-[rgba(23,23,23,0.06)] space-y-2">
                              <div className="text-[12px] font-medium text-[#525252]">
                                Referenced by ({(usedByMap[selectedClass.name] || []).length})
                              </div>
                              {(usedByMap[selectedClass.name] || []).length > 0 ? (
                                <div className="flex flex-wrap gap-1.5">
                                  {(usedByMap[selectedClass.name] || []).slice(0, 12).map((ref) => (
                                    <button
                                      key={ref}
                                      onClick={() => {
                                        setClassScope('all');
                                        setSelectedClassName(ref);
                                      }}
                                      className="inline-flex items-center gap-1 max-w-full px-2.5 py-1 rounded-[6px] bg-[#FFFFFF] border border-[rgba(23,23,23,0.1)] hover:border-[#2563EB] hover:text-[#2563EB] text-[12px] font-mono text-[#171717] transition-colors"
                                    >
                                      <span className="truncate">{ref}</span>
                                      <ArrowUpRight className="w-3 h-3 text-[#737373] flex-shrink-0" strokeWidth={1.5} />
                                    </button>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-[13px] text-[#737373]">No incoming internal references</div>
                              )}
                            </div>
                          </div>

                          {/* Formatted & Indented Method Signature Table */}
                          <div className="space-y-3">
                            <div className="flex items-center justify-between">
                              <h3 className="text-[15px] font-medium text-[#171717]">
                                Methods ({selectedClass.methods?.length || 0})
                              </h3>
                              <span className="text-[12px] font-mono text-[#737373]">
                                package {selectedClass.package || 'default'}
                              </span>
                            </div>

                            {selectedClass.methods?.length > 0 ? (
                              <div className="border border-[rgba(23,23,23,0.08)] rounded-[10px] overflow-hidden divide-y divide-[rgba(23,23,23,0.06)]">
                                {selectedClass.methods.map((m, mi) => {
                                  const parsed = parseMethodParts(m);
                                  return (
                                    <div
                                      key={mi}
                                      className="px-4 py-3 bg-[#FFFFFF] hover:bg-[#FAFAFA] flex flex-wrap items-baseline justify-between gap-3"
                                    >
                                      <div className="flex flex-wrap items-baseline gap-2.5 min-w-0 font-mono text-[13px]">
                                        <Badge tone={VISIBILITY_TONES[m.visibility] || 'neutral'}>
                                          {m.visibility || 'package'}
                                        </Badge>
                                        <span className="text-[#2563EB]">{parsed.ret}</span>
                                        <span className="text-[#171717] font-medium break-words">
                                          {parsed.name}
                                          <span className="text-[#525252] font-normal">{parsed.params}</span>
                                        </span>
                                      </div>
                                      <span className="text-[12px] font-mono text-[#737373] tabular flex-shrink-0">
                                        Line {m.line}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="p-4 rounded-[10px] bg-[#F7F7F8] text-[13px] text-[#737373]">
                                No method declarations parsed in this file.
                              </div>
                            )}
                          </div>
                        </>
                      ) : (
                        <div className="text-[14px] text-[#737373]">Select a class from the list to inspect it.</div>
                      )}
                    </Card>
                  </div>
                ) : (
                  <Card className="p-6 text-[14px] text-[#737373]">
                    No Java classes were indexed in this repository.
                  </Card>
                )}

                {/* External Build Dependencies Table */}
                {extDeps.length > 0 && (
                  <Card className="overflow-hidden">
                    <div className="px-5 py-3.5 bg-[#F7F7F8] border-b border-[rgba(23,23,23,0.08)] flex items-center gap-2 text-[14px] font-medium text-[#171717]">
                      <Package className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
                      <span>External build dependencies ({extDeps.length})</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-[13px]">
                        <thead>
                          <tr className="border-b border-[rgba(23,23,23,0.08)] text-[#737373] bg-[#FAFAFA]">
                            <th className="px-5 py-2.5 font-medium">Group</th>
                            <th className="px-5 py-2.5 font-medium">Artifact</th>
                            <th className="px-5 py-2.5 font-medium">Version</th>
                            <th className="px-5 py-2.5 font-medium">Scope</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[rgba(23,23,23,0.06)] font-mono">
                          {extDeps.map((dep, idx) => (
                            <tr key={idx} className="hover:bg-[#FAFAFA]">
                              <td className="px-5 py-2.5 text-[#525252]">{dep.group_id}</td>
                              <td className="px-5 py-2.5 text-[#171717] font-medium">{dep.artifact_id}</td>
                              <td className="px-5 py-2.5 text-[#525252]">{dep.version || '—'}</td>
                              <td className="px-5 py-2.5">
                                <Badge tone="neutral">{dep.scope}</Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                )}
              </div>
            )}

            {/* 3. BUGS IDENTIFIED */}
            {activeSection === 'bugs' && (
              <div key="bugs" className="panel-enter space-y-5">
                <PageHeader
                  title="Bugs Identified"
                  repoName={repoDisplay}
                  meta={`${filteredBugs.length} grounded findings`}
                />

                {filteredBugs.length > 0 ? (
                  <div className="space-y-3">
                    {filteredBugs.map((bug) => (
                      <Card key={bug.id} className="p-5 space-y-3">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="text-[12px] font-mono font-medium text-[#737373]">{bug.id}</span>
                          <Badge tone={SEVERITY_TONES[bug.severity] || 'neutral'}>{bug.severity}</Badge>
                          <h3 className="text-[16px] font-medium text-[#171717]">{bug.title}</h3>
                          <code className="ml-auto text-[12px] font-mono bg-[#F4F4F5] px-2.5 py-1 rounded-[6px] text-[#525252]">
                            {bug.file_path}:{bug.line_start}
                          </code>
                        </div>

                        <p className="text-[14px] text-[#525252] leading-[1.6]">{bug.description}</p>

                        {bug.root_cause && (
                          <div className="px-3.5 py-2.5 rounded-[8px] bg-[#F7F7F8] border border-[rgba(23,23,23,0.06)] text-[13px] text-[#525252]">
                            <strong className="text-[#171717] font-medium">Root cause: </strong>
                            {bug.root_cause}
                          </div>
                        )}

                        {bug.reproduction_hint && (
                          <div className="text-[13px] text-[#737373]">
                            <strong className="text-[#525252] font-medium">Reproduction: </strong>
                            {bug.reproduction_hint}
                          </div>
                        )}
                      </Card>
                    ))}
                  </div>
                ) : (
                  <Card className="p-6 text-[14px] text-[#737373]">
                    No bugs reported for this repository.
                  </Card>
                )}
              </div>
            )}

            {/* 4. TESTS & EXECUTION */}
            {activeSection === 'tests' && (
              <div key="tests" className="panel-enter space-y-6">
                <PageHeader
                  title="Tests & Execution"
                  repoName={repoDisplay}
                  meta={`${testRuns.length} execution stage(s) · ${generatedTests.length} generated test file(s)`}
                />

                <div className="space-y-4">
                  {testRuns.map((run, idx) => {
                    const isExternalDepBlock = !run.compiled && run.missing_dependencies?.length > 0;
                    const isPass = run.compiled && run.failed === 0 && run.errors === 0;

                    return (
                      <Card key={idx} className="p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            {isPass ? (
                              <CheckCircle2 className="w-5 h-5 text-[#16A34A]" strokeWidth={1.75} />
                            ) : isExternalDepBlock ? (
                              <Info className="w-5 h-5 text-[#D97706]" strokeWidth={1.75} />
                            ) : (
                              <XCircle className="w-5 h-5 text-[#DC2626]" strokeWidth={1.75} />
                            )}
                            <h3 className="text-[16px] font-medium text-[#171717]">
                              Stage: <span className="font-mono text-[#2563EB]">{run.stage}</span>
                            </h3>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {isExternalDepBlock ? (
                              <Badge tone="warning">External Maven/Gradle deps required</Badge>
                            ) : (
                              <>
                                <Badge tone="positive">{run.passed} passed</Badge>
                                <Badge tone={run.failed + run.errors > 0 ? 'negative' : 'neutral'}>
                                  {run.failed + run.errors} failed
                                </Badge>
                              </>
                            )}
                            <span className="text-[12px] font-mono text-[#737373] tabular">
                              {run.duration_ms}ms · {run.runner}
                            </span>
                          </div>
                        </div>

                        {/* Clean External Dependency Explanation (no scary raw device paths!) */}
                        {isExternalDepBlock && (
                          <div className="p-4 rounded-[10px] bg-[#FFFBEB] border border-[#FDE68A] space-y-3">
                            <p className="text-[14px] text-[#92400E] leading-[1.55]">
                              {run.environment_note ||
                                'This project requires Maven or Gradle to download third-party test libraries before compiling.'}
                            </p>
                            <div>
                              <div className="text-[12px] font-medium text-[#92400E] mb-1.5">
                                Missing external packages ({run.missing_dependencies.length})
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {run.missing_dependencies.map((pkg) => (
                                  <code
                                    key={pkg}
                                    className="px-2 py-0.5 rounded-[5px] bg-[#FFFFFF] border border-[#FDE68A] text-[12px] font-mono text-[#78350F]"
                                  >
                                    {pkg}
                                  </code>
                                ))}
                              </div>
                            </div>
                            {run.compile_errors && (
                              <details className="pt-1">
                                <summary className="cursor-pointer text-[12px] font-medium text-[#92400E] hover:underline">
                                  View sanitized compiler output
                                </summary>
                                <pre className="mt-2 p-3 rounded-[8px] bg-[#FFFFFF] border border-[#FDE68A] text-[12px] font-mono text-[#525252] overflow-x-auto max-h-60 whitespace-pre-wrap break-words">
                                  {run.compile_errors}
                                </pre>
                              </details>
                            )}
                          </div>
                        )}

                        {/* Normal Compile Error (no external deps) */}
                        {!run.compiled && !isExternalDepBlock && run.compile_errors && (
                          <pre className="p-4 rounded-[8px] bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-[12.5px] font-mono overflow-x-auto whitespace-pre-wrap break-words">
                            {run.compile_errors}
                          </pre>
                        )}

                        {/* Real JUnit Test Failures */}
                        {run.failures?.length > 0 && (
                          <div className="space-y-2">
                            {run.failures.map((f, fi) => (
                              <details
                                key={fi}
                                className="rounded-[8px] bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-[13px] font-mono"
                              >
                                <summary className="cursor-pointer text-[#B91C1C] font-medium break-words [overflow-wrap:anywhere]">
                                  {f.test_class}#{f.test_method} — {f.exception_type}: {f.message}
                                </summary>
                                {f.stack_trace && (
                                  <pre className="mt-2.5 pt-2.5 border-t border-[#FECACA] text-[12px] text-[#525252] overflow-x-auto whitespace-pre-wrap break-words">
                                    {f.stack_trace}
                                  </pre>
                                )}
                              </details>
                            ))}
                          </div>
                        )}
                      </Card>
                    );
                  })}
                </div>

                {report?.failure_analysis && (
                  <Card className="p-6">
                    <MarkdownViewer content={report.failure_analysis} />
                  </Card>
                )}

                {generatedTests.length > 0 && (
                  <div className="space-y-4">
                    <h2 className="text-[20px] font-medium text-[#171717]">
                      Generated JUnit 5 tests ({generatedTests.length})
                    </h2>
                    {generatedTests.map((tf, idx) => (
                      <Card key={idx} className="overflow-hidden">
                        <div className="px-4 py-3 bg-[#F7F7F8] border-b border-[rgba(23,23,23,0.08)] flex flex-wrap items-center justify-between gap-2 text-[13px]">
                          <div className="font-mono text-[#171717] font-medium break-all">{tf.path}</div>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              navigator?.clipboard?.writeText(tf.content).catch(() => {});
                              setCopiedTest(tf.path);
                              setTimeout(() => setCopiedTest(null), 1800);
                            }}
                          >
                            {copiedTest === tf.path ? (
                              <Check className="w-3.5 h-3.5 text-[#16A34A]" strokeWidth={1.75} />
                            ) : (
                              <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                            )}
                            <span>{copiedTest === tf.path ? 'Copied' : 'Copy test'}</span>
                          </Button>
                        </div>
                        <pre className="p-4 bg-[#FFFFFF] overflow-x-auto text-[13px] font-mono text-[#171717] leading-[1.6] max-h-[460px]">
                          {tf.content}
                        </pre>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 5. CHANGES & PULL REQUEST (Full-Width 50/50 Split with Spacious PR Composer) */}
            {activeSection === 'changes' && (
              <div key="changes" className="panel-enter space-y-6">
                <PageHeader
                  title="Changes & Pull Request"
                  repoName={repoDisplay}
                  meta={`${proposedChanges.length} proposed file patch(es)`}
                  actions={
                    verifiedPass ? (
                      <Badge tone="positive">
                        <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>Verified by JUnit 5</span>
                      </Badge>
                    ) : null
                  }
                />

                {proposedChanges.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {proposedChanges.map((ch, idx) => (
                      <Card key={idx} className="p-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <code className="text-[12px] font-mono text-[#2563EB] truncate">{ch.file_path}</code>
                          <Badge tone={ch.verified_by_tests ? 'positive' : 'neutral'}>
                            {ch.verified_by_tests ? 'Verified' : 'Proposed'}
                          </Badge>
                        </div>
                        <p className="text-[13px] text-[#525252] leading-[1.5]">{ch.summary}</p>
                      </Card>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Left 6 Cols: Unified Diff */}
                  <div className="lg:col-span-6 space-y-3 min-w-0">
                    <h2 className="text-[16px] font-medium text-[#171717]">Unified diff</h2>
                    <DiffViewer diff={report?.git_diff} />
                  </div>

                  {/* Right 6 Cols: Spacious Pull Request Composer */}
                  <div className="lg:col-span-6 space-y-3 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-[16px] font-medium text-[#171717]">Pull request composer</h2>
                      {prPreview?.branch_name && <Badge tone="neutral">{prPreview.branch_name}</Badge>}
                    </div>

                    <Card className="p-6 space-y-4">
                      {report?.pull_request ? (
                        <div className="p-4 rounded-[10px] bg-[#F0FDF4] border border-[#BBF7D0] flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="text-[15px] font-medium text-[#15803D]">
                              Pull Request #{report.pull_request.pr_number} opened
                            </div>
                            <div className="text-[13px] font-mono text-[#525252] mt-1">
                              {report.pull_request.branch_name} → {report.pull_request.base_branch}
                              {report.pull_request.forked ? ' (via fork)' : ''}
                            </div>
                          </div>
                          <a
                            href={report.pull_request.pr_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="pressable inline-flex items-center gap-1.5 h-9 px-4 rounded-[8px] bg-[#171717] text-white text-[13px] font-medium"
                          >
                            <span>View on GitHub</span>
                            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </a>
                        </div>
                      ) : (
                        <form onSubmit={handleCreatePR} className="space-y-4">
                          {report?.is_demo && (
                            <div className="px-3.5 py-2.5 rounded-[8px] bg-[#F7F7F8] border border-[rgba(23,23,23,0.08)] text-[13px] text-[#525252]">
                              Previewing PR payload for the local demo repo. Run against a public GitHub URL with a
                              GitHub token to open a live pull request.
                            </div>
                          )}

                          <div className="space-y-1.5">
                            <label className="block text-[13px] font-medium text-[#171717]">Title</label>
                            <input
                              type="text"
                              value={prTitle}
                              onChange={(e) => setPrTitle(e.target.value)}
                              className="w-full h-10 px-3.5 text-[14px] bg-[#FFFFFF] border border-[rgba(23,23,23,0.14)] rounded-[8px] text-[#171717] focus:outline-none focus:border-[#2563EB]"
                              required
                            />
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <label className="text-[13px] font-medium text-[#171717]">Description</label>
                              <div className="inline-flex bg-[#F4F4F5] p-0.5 rounded-[7px] text-[12px]">
                                <button
                                  type="button"
                                  onClick={() => setPrTab('write')}
                                  className={`px-2.5 py-1 rounded-[5px] font-medium ${
                                    prTab === 'write'
                                      ? 'bg-[#FFFFFF] text-[#171717] shadow-card'
                                      : 'text-[#525252]'
                                  }`}
                                >
                                  Write
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPrTab('preview')}
                                  className={`px-2.5 py-1 rounded-[5px] font-medium ${
                                    prTab === 'preview'
                                      ? 'bg-[#FFFFFF] text-[#171717] shadow-card'
                                      : 'text-[#525252]'
                                  }`}
                                >
                                  Preview
                                </button>
                              </div>
                            </div>

                            {prTab === 'write' ? (
                              <textarea
                                rows={16}
                                value={prBody}
                                onChange={(e) => setPrBody(e.target.value)}
                                className="w-full min-h-[360px] p-3.5 text-[13.5px] leading-[1.6] font-mono bg-[#FFFFFF] border border-[rgba(23,23,23,0.14)] rounded-[8px] text-[#171717] focus:outline-none focus:border-[#2563EB] resize-y"
                              />
                            ) : (
                              <div className="min-h-[360px] max-h-[480px] overflow-y-auto p-4 rounded-[8px] bg-[#FAFAFA] border border-[rgba(23,23,23,0.1)]">
                                <MarkdownViewer content={prBody} />
                              </div>
                            )}
                          </div>

                          {!report?.is_demo && (
                            <div className="space-y-1.5">
                              <label className="block text-[13px] font-medium text-[#171717]">
                                GitHub personal access token
                              </label>
                              <input
                                type="password"
                                value={prToken}
                                onChange={(e) => setPrToken(e.target.value)}
                                placeholder="ghp_... (optional if GITHUB_TOKEN is set on server)"
                                className="w-full h-10 px-3.5 text-[13px] font-mono bg-[#FFFFFF] border border-[rgba(23,23,23,0.14)] rounded-[8px] text-[#171717] focus:outline-none focus:border-[#2563EB]"
                                autoComplete="off"
                              />
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[rgba(23,23,23,0.08)]">
                            <label className="inline-flex items-center gap-2 text-[13px] text-[#525252] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={includeTests}
                                onChange={(e) => setIncludeTests(e.target.checked)}
                                className="accent-[#171717]"
                              />
                              <span>Include generated JUnit 5 tests</span>
                            </label>

                            <Button
                              type="submit"
                              variant="primary"
                              size="md"
                              disabled={prSubmitting || report?.is_demo || !report?.git_diff}
                            >
                              {prSubmitting ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  <span>Creating PR...</span>
                                </>
                              ) : (
                                <>
                                  <GitPullRequest className="w-4 h-4" strokeWidth={1.75} />
                                  <span>Create pull request</span>
                                </>
                              )}
                            </Button>
                          </div>

                          {prError && <p className="text-[13px] text-[#DC2626]">{prError}</p>}
                        </form>
                      )}
                    </Card>
                  </div>
                </div>
              </div>
            )}

            {/* 6. AGENT TOOL TRACE */}
            {activeSection === 'trace' && (
              <div key="trace" className="panel-enter space-y-5">
                <PageHeader
                  title="Agent Tool Trace"
                  repoName={repoDisplay}
                  meta={`${toolTrace.length} tool invocations recorded`}
                />

                <Card className="overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[13px]">
                      <thead>
                        <tr className="border-b border-[rgba(23,23,23,0.08)] bg-[#F7F7F8] text-[#737373]">
                          <th className="px-4 py-2.5 font-medium w-14">Step</th>
                          <th className="px-4 py-2.5 font-medium w-44">Tool</th>
                          <th className="px-4 py-2.5 font-medium">Result</th>
                          <th className="px-4 py-2.5 font-medium text-right w-24">Duration</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[rgba(23,23,23,0.06)] font-mono">
                        {toolTrace.map((ev) => (
                          <tr key={ev.step} className="hover:bg-[#FAFAFA]">
                            <td className="px-4 py-3 text-[#737373] tabular">#{ev.step}</td>
                            <td className="px-4 py-3 text-[#171717] font-medium">{ev.tool}</td>
                            <td className="px-4 py-3 text-[#525252] break-words">
                              {ev.result_summary}
                            </td>
                            <td className="px-4 py-3 text-right text-[#737373] tabular">{ev.duration_ms}ms</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            )}

            {/* 7. REPOSITORY FILES */}
            {activeSection === 'file_tree' && (
              <div key="file_tree" className="panel-enter space-y-5">
                <PageHeader
                  title="Repository Files"
                  repoName={repoDisplay}
                  meta={`Showing ${filteredTree.length} files`}
                />

                <Card className="p-2 max-h-[680px] overflow-y-auto divide-y divide-[rgba(23,23,23,0.05)] font-mono text-[13px]">
                  {filteredTree.map((filePath, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2.5 py-2 px-3 rounded-[6px] hover:bg-[#F7F7F8] text-[#171717]"
                    >
                      <FileCode2 className="w-4 h-4 text-[#737373] flex-shrink-0" strokeWidth={1.5} />
                      <span className="truncate">{filePath}</span>
                    </div>
                  ))}
                </Card>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
