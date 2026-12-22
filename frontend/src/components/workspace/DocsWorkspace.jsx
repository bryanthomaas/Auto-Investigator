import React, { useState, useMemo, useRef, useEffect } from 'react';
import axios from 'axios';
import TopHeader from './TopHeader';
import DocsSidebar from './DocsSidebar';
import MarkdownViewer from './MarkdownViewer';
import MermaidViewer from './MermaidViewer';
import {
  Bug,
  CheckCircle2,
  XCircle,
  Code,
  Search,
  X,
  AlertTriangle,
  GitPullRequest,
  ExternalLink,
  Loader2,
  FlaskConical,
  Terminal,
  Copy,
  Check,
  Package,
} from 'lucide-react';

const SEVERITY_STYLES = {
  critical: 'bg-rose-500/20 text-rose-200 border-rose-400/50',
  high: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
  medium: 'bg-sky-500/20 text-sky-200 border-sky-400/50',
  low: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
};

function DiffViewer({ diff }) {
  if (!diff || !diff.trim()) {
    return (
      <div className="svz-panel rounded-xl p-6 text-sm font-mono text-[#B2C6FA]">
        No source code diffs were produced for this repository.
      </div>
    );
  }
  const lines = diff.split('\n');
  return (
    <div className="rounded-xl overflow-hidden border border-[#FEFDFE]/20 bg-[#012487] font-mono text-xs">
      <div className="max-h-[460px] overflow-auto p-3 space-y-0.5">
        {lines.map((line, i) => {
          let cls = 'text-[#E4EBFE]';
          if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff --git')) {
            cls = 'text-[#C7FC02] font-bold';
          } else if (line.startsWith('@@')) {
            cls = 'text-sky-300 bg-sky-500/10 px-1 rounded';
          } else if (line.startsWith('+')) {
            cls = 'text-emerald-200 bg-emerald-500/15 px-1';
          } else if (line.startsWith('-')) {
            cls = 'text-rose-200 bg-rose-500/15 px-1';
          }
          return (
            <div key={i} className={`whitespace-pre ${cls}`}>
              {line || ' '}
            </div>
          );
        })}
      </div>
    </div>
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

  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [activeSection]);

  // Pull Request Studio state
  const [prTitle, setPrTitle] = useState(() => prPreview?.title || `fix: resolve bugs in ${report?.repo_name || 'repo'}`);
  const [prBody, setPrBody] = useState(() => prPreview?.body || '');
  const [prToken, setPrToken] = useState(defaultGithubToken);
  const [includeTests, setIncludeTests] = useState(true);
  const [prSubmitting, setPrSubmitting] = useState(false);
  const [prError, setPrError] = useState(null);

  const classes = report?.java_index?.classes || [];
  const extDeps = report?.java_index?.external_dependencies || [];
  const bugs = report?.bugs || [];
  const testRuns = report?.test_runs || [];
  const generatedTests = report?.generated_tests || [];
  const proposedChanges = report?.proposed_changes || [];
  const toolTrace = report?.tool_trace || [];

  const filteredClasses = useMemo(() => {
    if (!searchQuery) return classes;
    const q = searchQuery.toLowerCase();
    return classes.filter(
      (c) => c.name.toLowerCase().includes(q) || c.file_path.toLowerCase().includes(q) || c.package.toLowerCase().includes(q)
    );
  }, [classes, searchQuery]);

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
  const verifiedPass = Boolean(latestRun && latestRun.compiled && latestRun.failed === 0 && latestRun.errors === 0 && latestRun.passed > 0);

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
      setPrError(err.response?.data?.detail || 'Failed to create Pull Request. Check your GitHub token permissions.');
    } finally {
      setPrSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-[#013CD3] text-[#FEFDFE] font-sans">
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

        <main ref={mainRef} className="flex-1 overflow-y-auto px-6 py-6 md:px-10 md:py-8 w-full">
          {report?.llm_warning && (
            <div className="mb-5 p-3.5 rounded-xl bg-amber-500/15 border border-amber-300/40 text-amber-100 text-xs font-mono flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-300 flex-shrink-0 mt-0.5" />
              <div>
                <strong className="text-amber-200">Gemini Notice:</strong> {report.llm_warning}
              </div>
            </div>
          )}

          {searchQuery && (
            <div className="mb-5 p-3 rounded-lg bg-[#012487] border border-[#C7FC02]/40 flex items-center justify-between gap-3 text-xs font-mono text-[#FEFDFE]">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-[#C7FC02]" />
                <span>
                  Filtering for: <strong className="text-[#C7FC02]">"{searchQuery}"</strong>
                </span>
              </div>
              <button
                onClick={() => setSearchQuery('')}
                className="flex items-center gap-1 text-[#E4EBFE] hover:text-[#FEFDFE] px-2 py-0.5 rounded bg-[#012EA8] border border-[#FEFDFE]/15"
              >
                <X className="w-3 h-3" />
                <span>Clear</span>
              </button>
            </div>
          )}

          {/* 1. OVERVIEW */}
          {activeSection === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <button
                  onClick={() => setActiveSection('classes')}
                  className="text-left svz-panel p-4 rounded-xl border border-[#FEFDFE]/20 hover:border-[#C7FC02]/60 transition-colors"
                >
                  <div className="text-xs font-mono text-[#B2C6FA]">Java Classes Indexed</div>
                  <div className="text-3xl font-bold font-display text-[#FEFDFE] mt-1 tabular-nums">{classes.length}</div>
                  <div className="text-xs text-[#C7FC02] font-mono mt-1">
                    {report?.java_index?.dependency_edges?.length || 0} dependency edges
                  </div>
                </button>

                <button
                  onClick={() => setActiveSection('bugs')}
                  className="text-left svz-panel p-4 rounded-xl border border-[#FEFDFE]/20 hover:border-[#C7FC02]/60 transition-colors"
                >
                  <div className="text-xs font-mono text-[#B2C6FA]">Potential Bugs Found</div>
                  <div className="text-3xl font-bold font-display text-[#FEFDFE] mt-1 tabular-nums">{bugs.length}</div>
                  <div className="text-xs text-[#C7FC02] font-mono mt-1">Grounded with file:line</div>
                </button>

                <button
                  onClick={() => setActiveSection('tests')}
                  className="text-left svz-panel p-4 rounded-xl border border-[#FEFDFE]/20 hover:border-[#C7FC02]/60 transition-colors"
                >
                  <div className="text-xs font-mono text-[#B2C6FA]">JUnit 5 Verification</div>
                  <div className="text-3xl font-bold font-display text-[#FEFDFE] mt-1 tabular-nums">
                    {latestRun ? `${latestRun.passed}/${latestRun.passed + latestRun.failed + latestRun.errors}` : '0/0'}
                  </div>
                  <div className="text-xs text-[#C7FC02] font-mono mt-1">
                    {firstFailingRun && verifiedPass
                      ? `Fixed ${firstFailingRun.failed + firstFailingRun.errors} failing tests`
                      : latestRun?.runner || 'No Java tests'}
                  </div>
                </button>

                <button
                  onClick={() => setActiveSection('changes')}
                  className="text-left svz-panel p-4 rounded-xl border border-[#FEFDFE]/20 hover:border-[#C7FC02]/60 transition-colors"
                >
                  <div className="text-xs font-mono text-[#B2C6FA]">Proposed Fixes & PR</div>
                  <div className="text-3xl font-bold font-display text-[#FEFDFE] mt-1 tabular-nums">
                    {proposedChanges.length}
                  </div>
                  <div className="text-xs text-[#C7FC02] font-mono mt-1">
                    {report?.pull_request ? `PR #${report.pull_request.pr_number} Open` : verifiedPass ? 'Verified by tests' : 'Ready to inspect'}
                  </div>
                </button>
              </div>

              <div className="svz-panel p-6 rounded-xl border border-[#FEFDFE]/20">
                <MarkdownViewer content={report?.overview} />
              </div>

              {report?.mermaid_diagram && <MermaidViewer chart={report.mermaid_diagram} />}
            </div>
          )}

          {/* 2. JAVA CLASSES & DEPENDENCIES */}
          {activeSection === 'classes' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#FEFDFE]/15">
                <h2 className="text-2xl font-bold font-display text-[#FEFDFE]">Java Classes & Dependency Graph</h2>
                <span className="text-xs font-mono text-[#C7FC02]">
                  Build: {report?.java_index?.build_tool}
                  {report?.java_index?.java_version ? ` · Java ${report.java_index.java_version}` : ''}
                </span>
              </div>

              {report?.mermaid_diagram && <MermaidViewer chart={report.mermaid_diagram} />}

              {extDeps.length > 0 && (
                <div className="svz-panel p-4 rounded-xl border border-[#FEFDFE]/20">
                  <div className="flex items-center gap-2 text-xs font-mono text-[#C7FC02] mb-2.5">
                    <Package className="w-4 h-4" />
                    <span>External Dependencies ({extDeps.length})</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {extDeps.map((dep, i) => (
                      <code
                        key={i}
                        className="text-xs font-mono bg-[#012487] border border-[#FEFDFE]/15 px-2.5 py-1 rounded text-[#FEFDFE]"
                      >
                        {dep.group_id}:{dep.artifact_id}
                        {dep.version ? `:${dep.version}` : ''} ({dep.scope})
                      </code>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-3">
                {filteredClasses.map((cls, idx) => (
                  <div key={idx} className="svz-panel p-5 rounded-xl border border-[#FEFDFE]/20">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#012487] text-[#C7FC02] border border-[#C7FC02]/30">
                        {cls.is_test ? 'test' : cls.kind}
                      </span>
                      <h3 className="text-lg font-bold font-display text-[#FEFDFE]">{cls.name}</h3>
                      <code className="text-xs font-mono bg-[#012487] border border-[#FEFDFE]/15 px-2 py-0.5 rounded text-[#E4EBFE] ml-auto">
                        {cls.file_path}
                      </code>
                    </div>

                    {cls.depends_on?.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono mb-3">
                        <span className="text-[#B2C6FA]">Depends on:</span>
                        {cls.depends_on.map((dep) => (
                          <span
                            key={dep}
                            className="px-2 py-0.5 rounded bg-[#012487] text-[#C7FC02] border border-[#FEFDFE]/15"
                          >
                            {dep}
                          </span>
                        ))}
                      </div>
                    )}

                    {cls.methods?.length > 0 && (
                      <div className="border-t border-[#FEFDFE]/10 pt-2.5 space-y-1">
                        {cls.methods.map((m, mi) => (
                          <div key={mi} className="flex items-center justify-between text-xs font-mono text-[#E4EBFE]">
                            <span className="truncate">{m.signature}</span>
                            <span className="text-[#B2C6FA] ml-2 flex-shrink-0">L{m.line}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                {filteredClasses.length === 0 && (
                  <p className="text-sm font-mono text-[#B2C6FA]">No Java classes indexed for this repository.</p>
                )}
              </div>
            </div>
          )}

          {/* 3. BUGS IDENTIFIED */}
          {activeSection === 'bugs' && (
            <div className="space-y-4">
              <h2 className="text-2xl font-bold font-display text-[#FEFDFE] pb-2 border-b border-[#FEFDFE]/15">
                Potential Bugs Identified ({filteredBugs.length})
              </h2>
              {filteredBugs.length > 0 ? (
                filteredBugs.map((bug) => (
                  <div key={bug.id} className="svz-panel p-5 rounded-xl border border-[#FEFDFE]/20 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Bug className="w-4 h-4 text-[#C7FC02]" />
                      <span className="text-xs font-mono text-[#C7FC02] font-bold">{bug.id}</span>
                      <span
                        className={`text-[11px] font-mono uppercase px-2 py-0.5 rounded border ${
                          SEVERITY_STYLES[bug.severity] || SEVERITY_STYLES.medium
                        }`}
                      >
                        {bug.severity}
                      </span>
                      <h3 className="text-base font-bold font-display text-[#FEFDFE]">{bug.title}</h3>
                      <code className="text-xs font-mono bg-[#012487] px-2 py-0.5 rounded text-[#E4EBFE] border border-[#FEFDFE]/15 ml-auto">
                        {bug.file_path}:{bug.line_start}
                      </code>
                    </div>
                    <p className="text-sm text-[#E4EBFE] leading-relaxed">{bug.description}</p>
                    {bug.root_cause && (
                      <div className="text-xs font-mono bg-[#012487] p-3 rounded-lg border border-[#FEFDFE]/15 text-[#E4EBFE]">
                        <strong className="text-[#C7FC02]">Root Cause:</strong> {bug.root_cause}
                      </div>
                    )}
                    {bug.reproduction_hint && (
                      <div className="text-xs font-mono text-[#B2C6FA]">
                        <strong className="text-[#FEFDFE]">Reproduce:</strong> {bug.reproduction_hint}
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <div className="svz-panel p-6 rounded-xl text-sm font-mono text-[#B2C6FA]">
                  No bugs reported for this repository.
                </div>
              )}
            </div>
          )}

          {/* 4. GENERATED TESTS & REAL JUNIT EXECUTION */}
          {activeSection === 'tests' && (
            <div className="space-y-6">
              <h2 className="text-2xl font-bold font-display text-[#FEFDFE] pb-2 border-b border-[#FEFDFE]/15">
                Unit Tests, Execution & Failure Analysis
              </h2>

              {/* Test Run Timeline */}
              <div className="space-y-4">
                {testRuns.map((run, idx) => {
                  const ok = run.compiled && run.failed === 0 && run.errors === 0;
                  return (
                    <div
                      key={idx}
                      className={`svz-panel p-5 rounded-xl border ${
                        ok ? 'border-[#C7FC02]/50' : 'border-rose-400/50'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2">
                          {ok ? (
                            <CheckCircle2 className="w-5 h-5 text-[#C7FC02]" />
                          ) : (
                            <XCircle className="w-5 h-5 text-rose-300" />
                          )}
                          <h3 className="text-base font-bold font-display text-[#FEFDFE]">
                            Stage: <code className="font-mono text-[#C7FC02]">{run.stage}</code>
                          </h3>
                        </div>
                        <div className="flex items-center gap-2 text-xs font-mono">
                          <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200">
                            {run.passed} passed
                          </span>
                          <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-200">
                            {run.failed + run.errors} failed
                          </span>
                          <span className="text-[#B2C6FA]">{run.duration_ms}ms · {run.runner}</span>
                        </div>
                      </div>

                      {!run.compiled && run.compile_errors && (
                        <pre className="p-3 rounded-lg bg-[#012487] text-rose-200 text-xs font-mono overflow-x-auto border border-rose-400/30">
                          {run.compile_errors}
                        </pre>
                      )}

                      {run.failures?.length > 0 && (
                        <div className="space-y-2 mt-3">
                          {run.failures.map((f, fi) => (
                            <details
                              key={fi}
                              className="rounded-lg bg-[#012487] border border-rose-400/30 p-3 text-xs font-mono"
                            >
                              <summary className="cursor-pointer text-rose-200 font-semibold break-words [overflow-wrap:anywhere]">
                                {f.test_class}#{f.test_method} — {f.exception_type}: {f.message}
                              </summary>
                              {f.stack_trace && (
                                <pre className="mt-2 pt-2 border-t border-[#FEFDFE]/10 text-[11px] text-[#E4EBFE] overflow-x-auto whitespace-pre-wrap">
                                  {f.stack_trace}
                                </pre>
                              )}
                            </details>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Failure Analysis Markdown */}
              {report?.failure_analysis && (
                <div className="svz-panel p-5 rounded-xl border border-[#FEFDFE]/20">
                  <MarkdownViewer content={report.failure_analysis} />
                </div>
              )}

              {/* Generated JUnit 5 Source Code */}
              {generatedTests.length > 0 && (
                <div className="space-y-4">
                  <h3 className="text-xl font-bold font-display text-[#FEFDFE] flex items-center gap-2">
                    <FlaskConical className="w-5 h-5 text-[#C7FC02]" />
                    <span>Generated JUnit 5 Unit Tests ({generatedTests.length})</span>
                  </h3>
                  {generatedTests.map((tf, idx) => (
                    <div key={idx} className="rounded-xl overflow-hidden border border-[#FEFDFE]/20 bg-[#012487]">
                      <div className="flex items-center justify-between px-4 py-2.5 bg-[#012EA8] border-b border-[#FEFDFE]/15 text-xs font-mono">
                        <div>
                          <span className="text-[#C7FC02] font-semibold">{tf.path}</span>
                          {tf.purpose && <span className="text-[#B2C6FA] ml-2">— {tf.purpose}</span>}
                        </div>
                        <button
                          onClick={() => {
                            navigator?.clipboard?.writeText(tf.content).catch(() => {});
                            setCopiedTest(tf.path);
                            setTimeout(() => setCopiedTest(null), 1800);
                          }}
                          className="flex items-center gap-1 text-[#C7FC02] hover:text-[#FEFDFE]"
                        >
                          {copiedTest === tf.path ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedTest === tf.path ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                      <pre className="p-4 overflow-x-auto text-xs font-mono text-[#FEFDFE] leading-relaxed max-h-[420px]">
                        {tf.content}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 5. PROPOSED CHANGES & PULL REQUEST STUDIO */}
          {activeSection === 'changes' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#FEFDFE]/15">
                <h2 className="text-2xl font-bold font-display text-[#FEFDFE]">Proposed Code Changes & Pull Request</h2>
                {verifiedPass && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono px-2.5 py-1 rounded bg-[#012487] text-[#C7FC02] border border-[#C7FC02]/50">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>All JUnit tests pass after patch</span>
                  </span>
                )}
              </div>

              {proposedChanges.length > 0 && (
                <div className="space-y-2">
                  {proposedChanges.map((ch, idx) => (
                    <div
                      key={idx}
                      className="svz-panel p-4 rounded-xl border border-[#FEFDFE]/20 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <code className="text-xs font-mono text-[#C7FC02]">{ch.file_path}</code>
                        <p className="text-sm text-[#E4EBFE] mt-1">{ch.summary}</p>
                      </div>
                      <span
                        className={`text-xs font-mono px-2 py-0.5 rounded ${
                          ch.verified_by_tests
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'bg-[#012487] text-[#B2C6FA]'
                        }`}
                      >
                        {ch.verified_by_tests ? 'Test-Verified' : 'Proposed'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <h3 className="text-sm font-mono text-[#C7FC02] mb-2">Unified Git Diff</h3>
                <DiffViewer diff={report?.git_diff} />
              </div>

              {/* Pull Request Studio */}
              <div className="svz-panel p-5 rounded-xl border border-[#FEFDFE]/20 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <GitPullRequest className="w-5 h-5 text-[#C7FC02]" />
                    <h3 className="text-lg font-bold font-display text-[#FEFDFE]">GitHub Pull Request</h3>
                  </div>
                  {prPreview?.branch_name && (
                    <code className="text-xs font-mono bg-[#012487] px-2.5 py-1 rounded text-[#C7FC02] border border-[#FEFDFE]/15">
                      branch: {prPreview.branch_name}
                    </code>
                  )}
                </div>

                {report?.pull_request ? (
                  <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-emerald-200">
                        Pull Request #{report.pull_request.pr_number} Created!
                      </div>
                      <div className="text-xs font-mono text-[#E4EBFE] mt-1">
                        {report.pull_request.branch_name} → {report.pull_request.base_branch}
                        {report.pull_request.forked ? ' (via fork)' : ''}
                      </div>
                    </div>
                    <a
                      href={report.pull_request.pr_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-royal-shine px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <span>View PR on GitHub</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                ) : (
                  <form onSubmit={handleCreatePR} className="space-y-3">
                    {report?.is_demo && (
                      <div className="p-3 rounded-lg bg-[#012487] border border-[#C7FC02]/30 text-xs font-mono text-[#E4EBFE]">
                        Previewing PR payload for the local demo repo. Run against any real{' '}
                        <code className="text-[#C7FC02]">https://github.com/owner/repo</code> URL with a GitHub PAT to
                        open a live Pull Request on GitHub.
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-mono text-[#B2C6FA] mb-1">PR Title</label>
                      <input
                        type="text"
                        value={prTitle}
                        onChange={(e) => setPrTitle(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg ocean-input border border-[#FEFDFE]/20 text-xs font-mono"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-mono text-[#B2C6FA] mb-1">PR Description (Markdown)</label>
                      <textarea
                        rows={7}
                        value={prBody}
                        onChange={(e) => setPrBody(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg ocean-input border border-[#FEFDFE]/20 text-xs font-mono"
                      />
                    </div>

                    {!report?.is_demo && (
                      <div>
                        <label className="block text-xs font-mono text-[#B2C6FA] mb-1">
                          GitHub Personal Access Token (leave blank if GITHUB_TOKEN is set on server)
                        </label>
                        <input
                          type="password"
                          value={prToken}
                          onChange={(e) => setPrToken(e.target.value)}
                          placeholder="ghp_... (repo / public_repo scope)"
                          className="w-full px-3 py-2 rounded-lg ocean-input border border-[#FEFDFE]/20 text-xs font-mono"
                          autoComplete="off"
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <label className="inline-flex items-center gap-2 text-xs font-mono text-[#E4EBFE] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeTests}
                          onChange={(e) => setIncludeTests(e.target.checked)}
                          className="accent-[#C7FC02]"
                        />
                        <span>Include generated JUnit 5 tests in PR</span>
                      </label>

                      <button
                        type="submit"
                        disabled={prSubmitting || report?.is_demo || !report?.git_diff}
                        className="btn-royal-shine px-5 py-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50"
                      >
                        {prSubmitting ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Creating PR...</span>
                          </>
                        ) : (
                          <>
                            <GitPullRequest className="w-3.5 h-3.5" />
                            <span>Create Pull Request</span>
                          </>
                        )}
                      </button>
                    </div>

                    {prError && <p className="text-xs font-mono text-rose-300">{prError}</p>}
                  </form>
                )}
              </div>
            </div>
          )}

          {/* 6. AGENT TOOL TRACE */}
          {activeSection === 'trace' && (
            <div className="space-y-4">
              <h2 className="text-2xl font-bold font-display text-[#FEFDFE] pb-2 border-b border-[#FEFDFE]/15 flex items-center gap-2">
                <Terminal className="w-5 h-5 text-[#C7FC02]" />
                <span>Agent Tool Execution Trace ({toolTrace.length} calls)</span>
              </h2>
              <div className="space-y-2">
                {toolTrace.map((ev) => (
                  <div
                    key={ev.step}
                    className="svz-panel p-4 rounded-xl border border-[#FEFDFE]/20 flex flex-wrap items-center justify-between gap-3 font-mono text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="px-2 py-0.5 rounded bg-[#012487] text-[#C7FC02] font-bold">#{ev.step}</span>
                      <span className="text-[#FEFDFE] font-bold">{ev.tool}</span>
                      {ev.args_summary && <span className="text-[#B2C6FA] truncate max-w-xs">({ev.args_summary})</span>}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={ev.status === 'ok' ? 'text-emerald-200' : 'text-rose-200'}>
                        {ev.result_summary}
                      </span>
                      <span className="text-[#B2C6FA] tabular-nums">{ev.duration_ms}ms</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 7. REPOSITORY FILES */}
          {activeSection === 'file_tree' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-[#FEFDFE]/15">
                <h2 className="text-xl font-bold font-display text-[#FEFDFE]">Repository Files</h2>
                <span className="text-xs font-mono text-[#C7FC02] font-semibold">Showing {filteredTree.length} files</span>
              </div>
              <div className="svz-panel rounded-xl p-4 max-h-[600px] overflow-y-auto space-y-1 font-mono text-xs bg-[#012EA8] border border-[#FEFDFE]/20">
                {filteredTree.map((filePath, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 py-1 px-2 rounded hover:bg-[#012487] text-[#FEFDFE] transition-colors"
                  >
                    <Code className="w-3.5 h-3.5 text-[#C7FC02]" />
                    <span>{filePath}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
