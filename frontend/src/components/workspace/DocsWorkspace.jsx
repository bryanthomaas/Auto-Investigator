import React, { Suspense, lazy, useState, useMemo, useRef, useEffect, useCallback, useDeferredValue } from 'react';
import axios from 'axios';
import TopHeader from './TopHeader';
import DocsSidebar from './DocsSidebar';
import MarkdownViewer from './MarkdownViewer';
import QueuedThinkingOrb from '../common/QueuedThinkingOrb';
import { useToast } from '../../context/ToastContext';
import { Button, Card, Badge, PageHeader } from '../ui/primitives';

const MermaidViewer = lazy(() => import('./MermaidViewer'));
const AskCodebaseDrawer = lazy(() => import('./AskCodebaseDrawer'));
const FileTreeExplorer = lazy(() => import('./FileTreeExplorer'));
const GuideModal = lazy(() => import('../common/GuideModal'));

const EMPTY = [];
const DiagramFallback = () => (
  <Card className="h-[540px] flex items-center justify-center gap-3 font-mono text-[13.5px] text-[var(--text-muted)]">
    <QueuedThinkingOrb size={32} label="Loading architecture diagram" />
    <span>Loading architecture diagram...</span>
  </Card>
);
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FlaskConical,
  GitPullRequest,
  Info,
  Package,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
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

function sanitizeMermaidText(text) {
  return String(text || '')
    .replace(/["`<>\\[\]{}]/g, '')
    .trim()
    .slice(0, 60);
}

function buildFocusedClassMermaid(cls, allClasses, usedByMap) {
  if (!cls) return '';
  const byName = new Map();
  allClasses.forEach((c) => {
    if (!byName.has(c.name) || !c.is_test) byName.set(c.name, c);
  });

  const outgoing = (cls.depends_on || []).filter((n) => n !== cls.name).slice(0, 10);
  const incoming = (usedByMap[cls.name] || []).filter((n) => n !== cls.name && !outgoing.includes(n)).slice(0, 10);

  const lines = ['graph TD'];
  const idMap = new Map();
  const addNode = (name) => {
    if (idMap.has(name)) return idMap.get(name);
    const id = `N${idMap.size}`;
    idMap.set(name, id);
    const meta = byName.get(name);
    const kind = meta ? (meta.is_test ? 'test' : meta.kind || 'class') : 'class';
    lines.push(`    ${id}["${sanitizeMermaidText(`${name} (${kind})`)}"]`);
    return id;
  };

  const centerId = addNode(cls.name);
  outgoing.forEach((dep) => {
    const depId = addNode(dep);
    lines.push(`    ${centerId} --> ${depId}`);
  });
  incoming.forEach((caller) => {
    const callerId = addNode(caller);
    lines.push(`    ${callerId} --> ${centerId}`);
  });

  return lines.join('\n');
}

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

const DiffViewer = React.memo(function DiffViewer({ diff }) {
  if (!diff || !diff.trim()) return null;
  const lines = diff.split('\n');
  return (
    <Card className="overflow-hidden border-[var(--border-strong)]">
      <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] flex items-center justify-between text-[12.5px] font-mono text-[var(--text-secondary)]">
        <span className="font-semibold text-[var(--text-primary)]">Unified git diff</span>
        <span className="tabular">{lines.length} lines</span>
      </div>
      <div className="max-h-[640px] overflow-auto bg-[var(--bg-surface)] p-3 font-mono text-[13px] leading-[1.65]">
        {lines.map((line, i) => {
          let cls = 'text-[var(--text-secondary)] px-2';
          if (line.startsWith('diff --git') || line.startsWith('+++') || line.startsWith('---')) {
            cls = 'text-[var(--text-primary)] font-semibold bg-[var(--bg-subtle)] px-2 py-0.5 rounded-[4px] mt-1';
          } else if (line.startsWith('@@')) {
            cls = 'text-[var(--accent-ink)] bg-[var(--accent-soft)] px-2 py-0.5 rounded-[4px]';
          } else if (line.startsWith('+')) {
            cls = 'text-[var(--positive-ink)] bg-[var(--positive-soft)] px-2';
          } else if (line.startsWith('-')) {
            cls = 'text-[var(--negative-ink)] bg-[var(--negative-soft)] px-2';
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
});

export default function DocsWorkspace({
  jobId,
  report,
  prPreview,
  downloadUrl,
  apiKey = '',
  hasGemini = false,
  defaultGithubToken = '',
  onOpenKeys,
  onPrCreated,
  onReset,
}) {
  const { showToast } = useToast();
  const [activeSection, setActiveSection] = useState('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedTest, setCopiedTest] = useState(null);
  const [askOpen, setAskOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const mainRef = useRef(null);

  // Java Class Inspector state — "All" is the first & default option
  const [classScope, setClassScope] = useState('all'); // 'all' | 'production' | 'test'
  const [classFilter, setClassFilter] = useState('');
  const deferredClassFilter = useDeferredValue(classFilter);
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [selectedClassKey, setSelectedClassKey] = useState(null);
  const [selectedFilePath, setSelectedFilePath] = useState(null);
  const [graphViewMode, setGraphViewMode] = useState('auto'); // 'auto' | 'full'
  const classRowRefs = useRef(new Map());

  // Expandable Method Snippet & Per-Method AI state
  const [expandedMethods, setExpandedMethods] = useState({});
  const [snippetCache, setSnippetCache] = useState({});
  const [snippetLoading, setSnippetLoading] = useState({});
  const [methodAiResults, setMethodAiResults] = useState({});
  const [methodAiLoading, setMethodAiLoading] = useState({});
  const [copiedMethodTest, setCopiedMethodTest] = useState(null);

  // Expandable External Build Dependencies rows
  const [expandedDeps, setExpandedDeps] = useState({});

  // PR Composer state — "Preview" is the default option
  const [prTab, setPrTab] = useState('preview'); // 'preview' | 'write'
  const [prTitle, setPrTitle] = useState(
    () => prPreview?.title || `fix: resolve bugs in ${report?.repo_name || 'repository'}`
  );
  const [prBody, setPrBody] = useState(() => prPreview?.body || '');
  const [prToken, setPrToken] = useState(defaultGithubToken);
  const [includeTests, setIncludeTests] = useState(true);
  const [prSubmitting, setPrSubmitting] = useState(false);
  const [prError, setPrError] = useState(null);

  // AI PR & Security Risk Review state
  const [prReview, setPrReview] = useState(null);
  const [prReviewLoading, setPrReviewLoading] = useState(false);

  // Sync PR token when user locks/updates GitHub PAT in API Keys modal after opening workspace
  useEffect(() => {
    if (defaultGithubToken) {
      setPrToken((cur) => cur || defaultGithubToken);
    }
  }, [defaultGithubToken]);

  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [activeSection]);

  const classes = report?.java_index?.classes || EMPTY;
  const extDeps = report?.java_index?.external_dependencies || EMPTY;
  const depEdges = report?.java_index?.dependency_edges || EMPTY;
  const bugs = report?.bugs || EMPTY;
  const testRuns = report?.test_runs || EMPTY;
  const generatedTests = report?.generated_tests || EMPTY;
  const proposedChanges = report?.proposed_changes || EMPTY;
  const toolTrace = report?.tool_trace || EMPTY;
  const fileTree = report?.file_tree || EMPTY;

  const repoDisplay =
    (report?.repo_url || '')
      .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
      .replace(/^demo:\/\//i, '') || report?.repo_name;

  // Guard for all AI-key features: triggers a non-layout-shifting 5s bottom-right toast
  const requireGeminiKey = useCallback(
    (featureName) => {
      if (hasGemini) return true;
      showToast({
        title: 'Gemini API key required',
        message: `${featureName} does not work without an API key. Add one to enable AI Mode.`,
        tone: 'accent',
        duration: 5000,
        actionLabel: 'Add API key',
        onAction: onOpenKeys,
      });
      return false;
    },
    [hasGemini, showToast, onOpenKeys]
  );

  const handleOpenAskAI = useCallback(() => {
    if (!requireGeminiKey('Ask AI')) return;
    setAskOpen(true);
  }, [requireGeminiKey]);

  // Filtered classes for Class Explorer
  const inspectorClasses = useMemo(() => {
    const q = (deferredClassFilter || deferredSearchQuery).toLowerCase().trim();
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
  }, [classes, classScope, deferredClassFilter, deferredSearchQuery]);

  const selectedClass = useMemo(() => {
    if (selectedClassKey) {
      const byPath = classes.find((c) => c.file_path === selectedClassKey);
      if (byPath) return byPath;
      const byName = classes.find((c) => c.name === selectedClassKey);
      if (byName) return byName;
    }
    return inspectorClasses[0] || classes[0] || null;
  }, [classes, inspectorClasses, selectedClassKey]);

  const usedByMap = useMemo(() => {
    const map = {};
    depEdges.forEach(([src, dst]) => {
      if (!map[dst]) map[dst] = [];
      if (!map[dst].includes(src)) map[dst].push(src);
    });
    return map;
  }, [depEdges]);

  const filteredBugs = useMemo(() => {
    if (!deferredSearchQuery) return bugs;
    const q = deferredSearchQuery.toLowerCase();
    return bugs.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.file_path.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q)
    );
  }, [bugs, deferredSearchQuery]);

  // Two-tier credibility split: Verified Bugs vs Static Hints
  const verifiedBugs = useMemo(
    () =>
      filteredBugs.filter(
        (b) => b.verification_status === 'test_verified' || b.verification_status === 'ai_verified'
      ),
    [filteredBugs]
  );
  const staticHints = useMemo(
    () =>
      filteredBugs.filter(
        (b) => b.verification_status !== 'test_verified' && b.verification_status !== 'ai_verified'
      ),
    [filteredBugs]
  );

  const totalVerifiedBugs = useMemo(
    () =>
      bugs.filter(
        (b) => b.verification_status === 'test_verified' || b.verification_status === 'ai_verified'
      ).length,
    [bugs]
  );
  const totalStaticHints = bugs.length - totalVerifiedBugs;

  const dynamicStaticHintSummary = useMemo(() => {
    if (!staticHints.length) return '';
    const uniquePatterns = Array.from(new Set(staticHints.map((h) => h.title))).slice(0, 3);
    const patternList = uniquePatterns.join('; ');
    const aiUsed = Boolean(hasGemini || report?.mode === 'ai');
    const buildNote =
      report?.test_runs?.some((r) => r.missing_dependencies?.length > 0)
        ? `Because ${repoDisplay} requires external Maven/Gradle dependencies to compile locally, these ${staticHints.length} finding(s) could not be executed in JUnit 5.`
        : `These ${staticHints.length} finding(s) in ${repoDisplay} were flagged by static rules without JUnit execution.`;
    return aiUsed
      ? `${buildNote} Triggered rules: ${patternList}. Inspect surrounding context to verify whether each pattern is a real defect or intentional code.`
      : `${buildNote} Triggered rules: ${patternList}. Inspect surrounding context or add a Gemini key to verify each pattern.`;
  }, [staticHints, repoDisplay, report?.test_runs, report?.mode, hasGemini]);

  const firstFailingRun = testRuns.find((r) => r.failed > 0 || r.errors > 0);
  const latestRun = testRuns[testRuns.length - 1];
  const hasMissingExternalDeps = Boolean(latestRun && latestRun.missing_dependencies?.length > 0);
  const verifiedPass = Boolean(
    latestRun && latestRun.compiled && latestRun.failed === 0 && latestRun.errors === 0 && latestRun.passed > 0
  );
  const hasDiff = Boolean(report?.git_diff && report.git_diff.trim());

  const handleJumpToClass = useCallback((classTarget) => {
    setClassScope('all');
    setGraphViewMode('auto');
    setSelectedClassKey(classTarget);
    setActiveSection('classes');
  }, []);

  const handleMermaidNodeSelect = useCallback(
    (nodeClassName) => {
      if (!nodeClassName) return;
      const match =
        classes.find((c) => c.name === nodeClassName && !c.is_test) ||
        classes.find((c) => c.name === nodeClassName);
      if (!match) return;
      setClassScope('all');
      setClassFilter('');
      setSelectedClassKey(match.file_path);
      setActiveSection('classes');
      requestAnimationFrame(() => {
        const el = classRowRefs.current.get(match.file_path);
        if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    },
    [classes]
  );

  // Show the selected class inside the Mermaid chart: highlight it in the repo overview graph
  // if present, or dynamically build a focused dependency neighborhood subgraph around it.
  const activeClassGraph = useMemo(() => {
    const baseChart = report?.mermaid_diagram || '';
    if (!selectedClass) return { chart: baseChart, focused: false };
    const inBase = baseChart.includes(`"${selectedClass.name} (`);
    if (inBase || graphViewMode === 'full') {
      return { chart: baseChart, focused: false };
    }
    return {
      chart: buildFocusedClassMermaid(selectedClass, classes, usedByMap),
      focused: true,
    };
  }, [report?.mermaid_diagram, selectedClass, graphViewMode, classes, usedByMap]);

  const handleJumpToFile = useCallback((filePath) => {
    setSelectedFilePath(filePath);
    setActiveSection('file_tree');
  }, []);

  const toggleMethodDropdown = async (cls, method, idx) => {
    const key = `${cls.file_path}:${method.line}:${method.name}:${idx}`;
    const nextOpen = !expandedMethods[key];
    setExpandedMethods((prev) => ({ ...prev, [key]: nextOpen }));

    if (nextOpen && !snippetCache[key] && !snippetLoading[key]) {
      setSnippetLoading((prev) => ({ ...prev, [key]: true }));
      try {
        const res = await axios.get(`/api/job/${jobId}/snippet`, {
          params: {
            file: cls.file_path,
            start_line: Math.max(1, method.line || 1),
            end_line: method.end_line && method.end_line >= method.line ? method.end_line : undefined,
          },
        });
        setSnippetCache((prev) => ({ ...prev, [key]: res.data }));
      } catch (err) {
        setSnippetCache((prev) => ({
          ...prev,
          [key]: { error: err.response?.data?.detail || 'Snippet unavailable for this method.' },
        }));
      } finally {
        setSnippetLoading((prev) => ({ ...prev, [key]: false }));
      }
    }
  };

  const runMethodAI = async (cls, method, idx, action) => {
    const label = action === 'generate_test' ? 'Generate JUnit 5 Test' : 'Explain with AI';
    if (!requireGeminiKey(label)) return;

    const key = `${cls.file_path}:${method.line}:${method.name}:${idx}`;
    const actionKey = `${key}:${action}`;
    setMethodAiLoading((prev) => ({ ...prev, [actionKey]: true }));
    try {
      const res = await axios.post(`/api/job/${jobId}/ai/method`, {
        file_path: cls.file_path,
        class_name: cls.name,
        method_name: method.name,
        signature: method.signature || '',
        start_line: Math.max(1, method.line || 1),
        end_line: method.end_line && method.end_line >= method.line ? method.end_line : null,
        action,
        api_key: apiKey || null,
      });
      setMethodAiResults((prev) => ({
        ...prev,
        [key]: { action, ...res.data },
      }));
    } catch (err) {
      const status = err.response?.status;
      showToast({
        title: status === 400 ? 'Gemini API key required' : `${label} failed`,
        message: err.response?.data?.detail || 'Could not reach Gemini API.',
        tone: status === 400 ? 'accent' : 'error',
        duration: 5000,
        actionLabel: status === 400 ? 'Add API key' : undefined,
        onAction: status === 400 ? onOpenKeys : undefined,
      });
    } finally {
      setMethodAiLoading((prev) => ({ ...prev, [actionKey]: false }));
    }
  };

  const handleRunPrReview = async () => {
    if (!requireGeminiKey('AI PR Risk Review')) return;
    setPrReviewLoading(true);
    try {
      const res = await axios.post(`/api/job/${jobId}/ai/pr-review`, {
        title: prTitle,
        body: prBody,
        api_key: apiKey || null,
      });
      setPrReview(res.data);
    } catch (err) {
      const status = err.response?.status;
      showToast({
        title: status === 400 ? 'Gemini API key required' : 'AI Risk Review failed',
        message: err.response?.data?.detail || 'Could not complete AI risk review.',
        tone: status === 400 ? 'accent' : 'error',
        duration: 5000,
        actionLabel: status === 400 ? 'Add API key' : undefined,
        onAction: status === 400 ? onOpenKeys : undefined,
      });
    } finally {
      setPrReviewLoading(false);
    }
  };

  const handleCreatePR = async (e) => {
    e.preventDefault();
    setPrError(null);
    setPrSubmitting(true);
    try {
      const res = await axios.post(`/api/job/${jobId}/pr`, {
        github_token: prToken.trim() || defaultGithubToken || null,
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

  const timings = report?.timings_ms || {};
  const perfMeta =
    typeof timings.index_ms === 'number'
      ? ` · Indexed ${classes.length} classes in ${timings.index_ms}ms${report?.cache_hit ? ' (cached)' : ''}`
      : '';

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <TopHeader
        report={report}
        downloadUrl={downloadUrl}
        hasGemini={hasGemini}
        apiKeyLocked={Boolean(apiKey)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSelectSection={setActiveSection}
        onSelectClass={handleJumpToClass}
        onOpenAskAI={handleOpenAskAI}
        onOpenKeys={onOpenKeys}
        onOpenGuide={() => setGuideOpen(true)}
        onReset={onReset}
      />

      <div className="flex-1 flex overflow-hidden">
        <DocsSidebar activeSection={activeSection} onSelectSection={setActiveSection} report={report} />

        <main
          ref={mainRef}
          className={`flex-1 ${
            activeSection === 'file_tree'
              ? 'overflow-hidden px-4 py-3 md:px-6 md:py-4 flex flex-col'
              : 'overflow-y-auto px-6 py-7 md:px-10 md:py-8'
          }`}
        >
          <div
            className={`${
              activeSection === 'file_tree' ? 'max-w-none flex-1 min-h-0 flex flex-col' : 'max-w-[1440px]'
            } mx-auto w-full`}
          >
            {report?.llm_warning && (
              <div className="mb-6 px-4 py-3.5 rounded-[10px] bg-[var(--warning-soft)] border border-[var(--warning-border)] text-[var(--warning-ink)] text-[14px] flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" strokeWidth={2} />
                <div>
                  <strong className="font-semibold">Gemini notice:</strong> {report.llm_warning}
                </div>
              </div>
            )}

            {searchQuery && (
              <div className="mb-6 px-4 py-2.5 rounded-[10px] bg-[var(--bg-surface)] border border-[var(--accent-border)] flex items-center justify-between gap-3 text-[14px]">
                <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                  <Search className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.75} />
                  <span>
                    Filtering results for{' '}
                    <strong className="text-[var(--text-primary)] font-mono">"{searchQuery}"</strong>
                  </span>
                </div>
                <button
                  onClick={() => setSearchQuery('')}
                  className="inline-flex items-center gap-1 text-[var(--accent-ink)] font-medium hover:underline"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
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
                  } lines${perfMeta}`}
                />

                {/* 4 Interactive KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <button
                    onClick={() => setActiveSection('classes')}
                    className="pressable text-left bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--accent)] rounded-[12px] p-5 shadow-card"
                  >
                    <div className="text-[14px] font-medium text-[var(--text-secondary)]">Java classes</div>
                    <div className="text-[34px] leading-none font-bold text-[var(--text-primary)] mt-2.5 tabular">
                      {classes.length}
                    </div>
                    <div className="text-[13px] font-mono text-[var(--accent-ink)] font-medium mt-2.5 tabular">
                      {depEdges.length} dependency edges →
                    </div>
                  </button>

                  <button
                    onClick={() => setActiveSection('bugs')}
                    className="pressable text-left bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--accent)] rounded-[12px] p-5 shadow-card"
                  >
                    <div className="text-[14px] font-medium text-[var(--text-secondary)]">Verified bugs</div>
                    <div className="text-[34px] leading-none font-bold text-[var(--text-primary)] mt-2.5 tabular">
                      {totalVerifiedBugs}
                    </div>
                    <div className="text-[13px] font-mono text-[var(--text-muted)] mt-2.5 tabular">
                      {totalStaticHints > 0
                        ? `+ ${totalStaticHints} offline static hint${totalStaticHints === 1 ? '' : 's'}`
                        : 'Grounded with file & line'}
                    </div>
                  </button>

                  <button
                    onClick={() => setActiveSection('tests')}
                    className="pressable text-left bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--accent)] rounded-[12px] p-5 shadow-card"
                  >
                    <div className="text-[14px] font-medium text-[var(--text-secondary)]">JUnit 5 verification</div>
                    <div className="text-[34px] leading-none font-bold text-[var(--text-primary)] mt-2.5 tabular">
                      {hasMissingExternalDeps
                        ? 'Maven req.'
                        : latestRun
                        ? `${latestRun.passed}/${latestRun.passed + latestRun.failed + latestRun.errors}`
                        : '0/0'}
                    </div>
                    <div
                      className={`text-[13px] font-mono font-medium mt-2.5 ${
                        verifiedPass
                          ? 'text-[var(--positive-ink)]'
                          : hasMissingExternalDeps
                          ? 'text-[var(--warning-ink)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {hasMissingExternalDeps
                        ? `${latestRun.missing_dependencies.length} build requirements`
                        : firstFailingRun && verifiedPass
                        ? `Resolved ${firstFailingRun.failed + firstFailingRun.errors} failing tests`
                        : latestRun?.runner || 'No Java tests'}
                    </div>
                  </button>

                  <button
                    onClick={() => setActiveSection('changes')}
                    className="pressable text-left bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--accent)] rounded-[12px] p-5 shadow-card"
                  >
                    <div className="text-[14px] font-medium text-[var(--text-secondary)]">Proposed changes</div>
                    <div className="text-[34px] leading-none font-bold text-[var(--text-primary)] mt-2.5 tabular">
                      {proposedChanges.length}
                    </div>
                    <div className="text-[13px] font-mono text-[var(--accent-ink)] font-semibold mt-2.5">
                      {report?.pull_request
                        ? `PR #${report.pull_request.pr_number} open →`
                        : verifiedPass
                        ? 'Verified by JUnit 5 →'
                        : 'Inspect diff & PR →'}
                    </div>
                  </button>
                </div>

                {report?.mermaid_diagram && (
                  <Suspense fallback={<DiagramFallback />}>
                    <MermaidViewer
                      chart={report.mermaid_diagram}
                      title="System architecture flow"
                      minHeightClass="h-[560px]"
                      onNodeSelect={handleMermaidNodeSelect}
                    />
                  </Suspense>
                )}

                <Card className="p-6">
                  <h2 className="text-[20px] font-semibold text-[var(--text-primary)] mb-3">Summary</h2>
                  <MarkdownViewer content={report?.overview} />
                </Card>
              </div>
            )}

            {/* 2. JAVA CLASSES & ARCHITECTURE */}
            {activeSection === 'classes' && (
              <div key="classes" className="panel-enter space-y-6">
                <PageHeader
                  title="Java Classes & Architecture"
                  repoName={repoDisplay}
                  meta={`Build: ${report?.java_index?.build_tool || 'plain-javac'}${
                    report?.java_index?.java_version ? ` · Java ${report.java_index.java_version}` : ''
                  } · ${classes.length} classes${perfMeta}`}
                />

                {/* Row 1: Mermaid Graph Left (7 cols) + All/Prod/Tests Class Table Right (5 cols) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                  <div className="lg:col-span-7 min-w-0">
                    {activeClassGraph.chart ? (
                      <Suspense fallback={<DiagramFallback />}>
                        <MermaidViewer
                          chart={activeClassGraph.chart}
                          title={
                            activeClassGraph.focused && selectedClass
                              ? `${selectedClass.name} dependency graph`
                              : 'Class dependency graph'
                          }
                          minHeightClass="h-[540px]"
                          selectedNodeName={selectedClass?.name || null}
                          onNodeSelect={handleMermaidNodeSelect}
                          headerExtra={
                            activeClassGraph.focused ? (
                              <button
                                type="button"
                                onClick={() => setGraphViewMode('full')}
                                className="px-2 py-0.5 rounded-[6px] text-[12px] font-mono bg-[var(--accent-soft)] text-[var(--accent-ink)] border border-[var(--accent-border)] hover:border-[var(--accent)]"
                              >
                                Show full graph
                              </button>
                            ) : null
                          }
                        />
                      </Suspense>
                    ) : (
                      <Card className="h-[540px] flex items-center justify-center text-[14.5px] text-[var(--text-muted)]">
                        No dependency graph available.
                      </Card>
                    )}
                  </div>

                  <Card className="lg:col-span-5 min-w-0 overflow-hidden flex flex-col border-[var(--border-strong)] h-[612px]">
                    <div className="p-4 border-b border-[var(--border-hairline)] space-y-3 bg-[var(--bg-subtle)]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[15px] font-semibold text-[var(--text-primary)]">Class Explorer</span>
                        <span className="text-[12.5px] font-mono text-[var(--accent-ink)] font-semibold tabular">
                          {inspectorClasses.length > 200
                            ? `200 of ${inspectorClasses.length} shown`
                            : `${inspectorClasses.length} shown`}
                        </span>
                      </div>

                      <div
                        role="tablist"
                        aria-label="Filter Java classes by scope"
                        className="flex items-center gap-1 bg-[var(--bg-canvas)] p-1 rounded-[8px] border border-[var(--border-hairline)] text-[13px]"
                      >
                        {[
                          { id: 'all', label: `All (${classes.length})` },
                          { id: 'production', label: `Prod (${classes.filter((c) => !c.is_test).length})` },
                          { id: 'test', label: `Tests (${classes.filter((c) => c.is_test).length})` },
                        ].map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={classScope === tab.id}
                            onClick={() => setClassScope(tab.id)}
                            className={`flex-1 whitespace-nowrap py-1.5 px-2 rounded-[6px] font-medium transition-colors ${
                              classScope === tab.id
                                ? 'bg-[var(--cta-bg)] text-[var(--cta-ink)] font-semibold shadow-card'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>

                      <div className="relative">
                        <Search
                          className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          strokeWidth={1.75}
                        />
                        <input
                          type="text"
                          aria-label="Filter Java classes or packages"
                          value={classFilter}
                          onChange={(e) => setClassFilter(e.target.value)}
                          placeholder="Filter classes or packages"
                          className="w-full h-9 pl-9 pr-3 text-[13.5px] bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[8px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
                        />
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)]">
                      {inspectorClasses.slice(0, 200).map((cls) => {
                        const isSelected = selectedClass?.file_path === cls.file_path;
                        return (
                          <button
                            key={cls.file_path}
                            ref={(el) => {
                              if (el) classRowRefs.current.set(cls.file_path, el);
                              else classRowRefs.current.delete(cls.file_path);
                            }}
                            type="button"
                            onClick={() => {
                              setGraphViewMode('auto');
                              setSelectedClassKey(cls.file_path);
                            }}
                            className={`w-full text-left px-4 py-3 transition-colors border-l-[3px] ${
                              isSelected
                                ? 'bg-[var(--accent-soft)] border-l-[var(--accent)]'
                                : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border-l-transparent'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-[14px] font-mono truncate ${
                                  isSelected
                                    ? 'text-[var(--accent-ink)] font-semibold'
                                    : 'text-[var(--text-primary)] font-medium'
                                }`}
                              >
                                {cls.name}
                              </span>
                              <div className="flex items-center gap-1.5 flex-shrink-0">
                                {cls.is_test && <Badge tone="neutral">test</Badge>}
                                <span className="text-[12px] font-mono text-[var(--text-muted)] tabular">
                                  {cls.methods?.length || 0}m
                                </span>
                              </div>
                            </div>
                            <div className="text-[12px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                              {cls.package || '(default package)'}
                            </div>
                          </button>
                        );
                      })}
                      {inspectorClasses.length === 0 && (
                        <div className="p-6 text-center text-[14px] text-[var(--text-muted)]">
                          No classes match that filter.
                        </div>
                      )}
                    </div>
                  </Card>
                </div>

                {/* Row 2: Full-Width Class Details with Clickable Method Snippet Dropdowns */}
                <Card className="p-6 space-y-6 border-[var(--border-strong)]">
                  {selectedClass ? (
                    <>
                      <div className="space-y-2 pb-5 border-b border-[var(--border-hairline)]">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <Badge tone={selectedClass.is_test ? 'neutral' : 'accent'}>
                            {selectedClass.is_test ? 'test class' : selectedClass.kind}
                          </Badge>
                          <h2 className="text-[24px] font-mono font-semibold text-[var(--text-primary)]">
                            {selectedClass.name}
                          </h2>
                          <span className="ml-auto text-[13px] font-mono text-[var(--text-muted)] tabular">
                            {selectedClass.line_count} lines
                          </span>
                        </div>

                        <div className="text-[13.5px] font-mono text-[var(--text-secondary)] break-all">
                          {selectedClass.file_path}
                        </div>

                        {(selectedClass.extends || selectedClass.implements?.length > 0) && (
                          <div className="flex flex-wrap gap-4 pt-1 text-[13.5px] font-mono text-[var(--text-secondary)]">
                            {selectedClass.extends && (
                              <span>
                                extends{' '}
                                <strong className="text-[var(--accent-ink)] font-semibold">
                                  {selectedClass.extends}
                                </strong>
                              </span>
                            )}
                            {selectedClass.implements?.length > 0 && (
                              <span>
                                implements{' '}
                                <strong className="text-[var(--accent-ink)] font-semibold">
                                  {selectedClass.implements.join(', ')}
                                </strong>
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Dependency Relationships */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="p-4 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2.5">
                          <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                            Depends on ({selectedClass.depends_on?.length || 0})
                          </div>
                          {selectedClass.depends_on?.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {selectedClass.depends_on.map((dep) => (
                                <button
                                  key={dep}
                                  type="button"
                                  onClick={() => {
                                    setClassScope('all');
                                    setSelectedClassKey(dep);
                                  }}
                                  className="inline-flex items-center gap-1 max-w-full px-2.5 py-1 rounded-[7px] bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:border-[var(--accent)] hover:text-[var(--accent-ink)] text-[13px] font-mono text-[var(--text-primary)] transition-colors"
                                >
                                  <span className="truncate">{dep}</span>
                                  <ArrowUpRight className="w-3.5 h-3.5 text-[var(--accent)] flex-shrink-0" />
                                </button>
                              ))}
                            </div>
                          ) : (
                            <div className="text-[13.5px] text-[var(--text-muted)]">
                              No internal class dependencies
                            </div>
                          )}
                        </div>

                        <div className="p-4 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2.5">
                          <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                            Referenced by ({(usedByMap[selectedClass.name] || []).length})
                          </div>
                          {(usedByMap[selectedClass.name] || []).length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {(usedByMap[selectedClass.name] || []).slice(0, 16).map((ref) => (
                                <button
                                  key={ref}
                                  type="button"
                                  onClick={() => {
                                    setClassScope('all');
                                    setSelectedClassKey(ref);
                                  }}
                                  className="inline-flex items-center gap-1 max-w-full px-2.5 py-1 rounded-[7px] bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:border-[var(--accent)] hover:text-[var(--accent-ink)] text-[13px] font-mono text-[var(--text-primary)] transition-colors"
                                >
                                  <span className="truncate">{ref}</span>
                                  <ArrowUpRight className="w-3.5 h-3.5 text-[var(--accent)] flex-shrink-0" />
                                </button>
                              ))}
                            </div>
                          ) : (
                            <div className="text-[13.5px] text-[var(--text-muted)]">
                              No incoming internal references
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Interactive Methods List with Clickable Code Snippet Dropdown */}
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-[17px] font-semibold text-[var(--text-primary)]">
                              Methods ({selectedClass.methods?.length || 0})
                            </h3>
                            <p className="text-[13px] text-[var(--text-muted)]">
                              Click any method to inspect its live Java source snippet, explain with AI, or generate a
                              JUnit 5 test.
                            </p>
                          </div>
                          <span className="text-[12.5px] font-mono text-[var(--text-muted)]">
                            package {selectedClass.package || 'default'}
                          </span>
                        </div>

                        {selectedClass.methods?.length > 0 ? (
                          <div className="border border-[var(--border-hairline)] rounded-[12px] overflow-hidden divide-y divide-[var(--border-hairline)]">
                            {selectedClass.methods.map((m, mi) => {
                              const parsed = parseMethodParts(m);
                              const mKey = `${selectedClass.file_path}:${m.line}:${m.name}:${mi}`;
                              const isOpen = Boolean(expandedMethods[mKey]);
                              const snippet = snippetCache[mKey];
                              const isSnipLoading = Boolean(snippetLoading[mKey]);
                              const aiRes = methodAiResults[mKey];
                              const explainLoading = Boolean(methodAiLoading[`${mKey}:explain`]);
                              const testGenLoading = Boolean(methodAiLoading[`${mKey}:generate_test`]);

                              return (
                                <div key={mKey} className="bg-[var(--bg-surface)]">
                                  <button
                                    type="button"
                                    aria-expanded={isOpen}
                                    onClick={() => toggleMethodDropdown(selectedClass, m, mi)}
                                    className={`w-full text-left px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                                      isOpen ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-subtle)]'
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-center gap-2.5 min-w-0 font-mono text-[13.5px]">
                                      {isOpen ? (
                                        <ChevronDown className="w-4 h-4 text-[var(--accent)] flex-shrink-0" />
                                      ) : (
                                        <ChevronRight className="w-4 h-4 text-[var(--text-muted)] flex-shrink-0" />
                                      )}
                                      <Badge tone={VISIBILITY_TONES[m.visibility] || 'neutral'}>
                                        {m.visibility || 'package'}
                                      </Badge>
                                      <span className="text-[var(--accent-ink)] font-medium">{parsed.ret}</span>
                                      <span className="text-[var(--text-primary)] font-semibold break-words">
                                        {parsed.name}
                                        <span className="text-[var(--text-secondary)] font-normal">
                                          {parsed.params}
                                        </span>
                                      </span>
                                    </div>
                                    <span className="text-[12.5px] font-mono text-[var(--text-muted)] tabular flex-shrink-0">
                                      L{m.line}
                                      {m.end_line && m.end_line > m.line ? `–${m.end_line}` : ''}
                                    </span>
                                  </button>

                                  {isOpen && (
                                    <div className="step-reveal px-5 py-4 bg-[var(--bg-canvas)] border-t border-[var(--border-hairline)] space-y-4">
                                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                                        <span className="text-[12.5px] font-mono text-[var(--text-muted)]">
                                          {selectedClass.file_path}:{m.line}
                                        </span>
                                        <div className="flex flex-wrap items-center gap-2">
                                          <Button
                                            size="sm"
                                            variant="accent"
                                            disabled={explainLoading}
                                            onClick={() => runMethodAI(selectedClass, m, mi, 'explain')}
                                          >
                                            {explainLoading ? (
                                              <QueuedThinkingOrb size={20} label="Explaining method" />
                                            ) : (
                                              <Sparkles className="w-3.5 h-3.5" />
                                            )}
                                            <span>{explainLoading ? 'Analyzing...' : 'Explain with AI'}</span>
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="secondary"
                                            disabled={testGenLoading}
                                            onClick={() => runMethodAI(selectedClass, m, mi, 'generate_test')}
                                          >
                                            {testGenLoading ? (
                                              <QueuedThinkingOrb size={20} label="Generating JUnit test" />
                                            ) : (
                                              <FlaskConical className="w-3.5 h-3.5 text-[var(--accent)]" />
                                            )}
                                            <span>{testGenLoading ? 'Generating...' : 'Generate JUnit 5 Test'}</span>
                                          </Button>
                                        </div>
                                      </div>

                                      {isSnipLoading ? (
                                        <div className="flex items-center gap-2.5 text-[13.5px] text-[var(--text-muted)] py-3">
                                          <QueuedThinkingOrb size={20} label="Loading method source" />
                                          <span>Loading method source...</span>
                                        </div>
                                      ) : snippet?.error ? (
                                        <div className="text-[13.5px] text-[var(--negative-ink)]">{snippet.error}</div>
                                      ) : snippet?.lines ? (
                                        <div className="rounded-[10px] overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-surface)]">
                                          <div className="max-h-[340px] overflow-auto p-3 font-mono text-[13px] leading-[1.6]">
                                            {snippet.lines.map((row) => (
                                              <div
                                                key={row.line}
                                                className="flex gap-4 hover:bg-[var(--bg-subtle)] px-2 rounded-[4px]"
                                              >
                                                <span className="w-10 text-right select-none text-[var(--text-muted)] tabular flex-shrink-0">
                                                  {row.line}
                                                </span>
                                                <span className="whitespace-pre text-[var(--text-primary)]">
                                                  {row.text || ' '}
                                                </span>
                                              </div>
                                            ))}
                                          </div>
                                        </div>
                                      ) : null}

                                      {aiRes && (
                                        <div className="p-4 rounded-[10px] bg-[var(--bg-surface)] border border-[var(--accent-border)] space-y-2.5">
                                          {aiRes.action === 'generate_test' ? (
                                            <>
                                              <div className="flex items-center justify-between gap-2">
                                                <span className="text-[13.5px] font-semibold text-[var(--accent-ink)]">
                                                  Generated JUnit 5 Test ({aiRes.model})
                                                </span>
                                                <Button
                                                  size="sm"
                                                  variant="secondary"
                                                  onClick={() => {
                                                    navigator?.clipboard
                                                      ?.writeText(aiRes.code || aiRes.content)
                                                      .catch(() => {});
                                                    setCopiedMethodTest(mKey);
                                                    setTimeout(() => setCopiedMethodTest(null), 1800);
                                                  }}
                                                >
                                                  {copiedMethodTest === mKey ? (
                                                    <Check className="w-3.5 h-3.5 text-[var(--positive)]" />
                                                  ) : (
                                                    <Copy className="w-3.5 h-3.5" />
                                                  )}
                                                  <span>{copiedMethodTest === mKey ? 'Copied' : 'Copy JUnit'}</span>
                                                </Button>
                                              </div>
                                              <pre className="p-3.5 rounded-[8px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] overflow-x-auto font-mono text-[12.5px] text-[var(--text-primary)] leading-[1.6]">
                                                {aiRes.code || aiRes.content}
                                              </pre>
                                            </>
                                          ) : (
                                            <>
                                              <div className="flex items-center justify-between gap-2">
                                                <span className="text-[13.5px] font-semibold text-[var(--accent-ink)]">
                                                  AI Method Analysis
                                                </span>
                                                {aiRes.model && <Badge tone="accent">{aiRes.model}</Badge>}
                                              </div>
                                              <MarkdownViewer content={aiRes.content} />
                                            </>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="p-4 rounded-[10px] bg-[var(--bg-subtle)] text-[14px] text-[var(--text-muted)]">
                            No method declarations parsed in this file.
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="text-[14.5px] text-[var(--text-muted)]">
                      Select a class from the Class Explorer above to inspect its details.
                    </div>
                  )}
                </Card>

                {/* Row 3: Clickable External Build Dependencies Table (reveals pom.xml / build.gradle snippet) */}
                {extDeps.length > 0 && (
                  <Card className="overflow-hidden border-[var(--border-strong)]">
                    <div className="px-5 py-3.5 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[15px] font-semibold text-[var(--text-primary)]">
                        <Package className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.75} />
                        <span>External build dependencies ({extDeps.length})</span>
                      </div>
                      <span className="text-[13px] text-[var(--text-muted)]">
                        Third-party libraries declared in pom.xml / build.gradle — click any row to view its declaration
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-[13.5px]">
                        <thead>
                          <tr className="border-b border-[var(--border-hairline)] text-[var(--text-muted)] bg-[var(--bg-canvas)]">
                            <th className="px-5 py-2.5 font-semibold w-8"></th>
                            <th className="px-5 py-2.5 font-semibold">Group</th>
                            <th className="px-5 py-2.5 font-semibold">Artifact</th>
                            <th className="px-5 py-2.5 font-semibold">Version</th>
                            <th className="px-5 py-2.5 font-semibold">Scope</th>
                            <th className="px-5 py-2.5 font-semibold">Declared in</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-hairline)] font-mono">
                          {extDeps.map((dep, idx) => {
                            const depKey = `${dep.group_id}:${dep.artifact_id}:${idx}`;
                            const isOpen = Boolean(expandedDeps[depKey]);
                            const snippetLines = (dep.snippet || '').split('\n');
                            return (
                              <React.Fragment key={depKey}>
                                <tr
                                  className={`transition-colors ${
                                    isOpen ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-subtle)]'
                                  }`}
                                >
                                  <td className="pl-3 py-2 text-[var(--text-muted)]">
                                    <button
                                      type="button"
                                      aria-expanded={isOpen}
                                      aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${dep.group_id}:${dep.artifact_id} build declaration`}
                                      onClick={() =>
                                        setExpandedDeps((prev) => ({ ...prev, [depKey]: !prev[depKey] }))
                                      }
                                      className="p-1 rounded-[6px] hover:bg-[var(--bg-surface)] inline-flex items-center justify-center"
                                    >
                                      {isOpen ? (
                                        <ChevronDown className="w-4 h-4 text-[var(--accent)]" />
                                      ) : (
                                        <ChevronRight className="w-4 h-4" />
                                      )}
                                    </button>
                                  </td>
                                  <td
                                    onClick={() =>
                                      setExpandedDeps((prev) => ({ ...prev, [depKey]: !prev[depKey] }))
                                    }
                                    className="px-5 py-3 text-[var(--text-secondary)] cursor-pointer"
                                  >
                                    {dep.group_id}
                                  </td>
                                  <td
                                    onClick={() =>
                                      setExpandedDeps((prev) => ({ ...prev, [depKey]: !prev[depKey] }))
                                    }
                                    className="px-5 py-3 text-[var(--text-primary)] font-semibold cursor-pointer"
                                  >
                                    {dep.artifact_id}
                                  </td>
                                  <td
                                    onClick={() =>
                                      setExpandedDeps((prev) => ({ ...prev, [depKey]: !prev[depKey] }))
                                    }
                                    className="px-5 py-3 text-[var(--text-secondary)] cursor-pointer"
                                  >
                                    {dep.version || '—'}
                                  </td>
                                  <td
                                    onClick={() =>
                                      setExpandedDeps((prev) => ({ ...prev, [depKey]: !prev[depKey] }))
                                    }
                                    className="px-5 py-3 cursor-pointer"
                                  >
                                    <Badge tone="neutral">{dep.scope}</Badge>
                                  </td>
                                  <td
                                    onClick={() =>
                                      setExpandedDeps((prev) => ({ ...prev, [depKey]: !prev[depKey] }))
                                    }
                                    className="px-5 py-3 text-[var(--accent-ink)] text-[12.5px] cursor-pointer"
                                  >
                                    {dep.file_path
                                      ? `${dep.file_path}${dep.line_start ? `:${dep.line_start}` : ''}`
                                      : '—'}
                                  </td>
                                </tr>
                                {isOpen && (
                                  <tr>
                                    <td colSpan={6} className="p-0 bg-[var(--bg-canvas)]">
                                      <div className="step-reveal px-6 py-4 space-y-2.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] font-mono text-[var(--text-muted)]">
                                          <span>
                                            {dep.file_path || 'Build file'}
                                            {dep.line_start
                                              ? ` (L${dep.line_start}–${dep.line_end || dep.line_start})`
                                              : ''}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => handleJumpToFile(dep.file_path || null)}
                                            className="text-[var(--accent-ink)] font-semibold hover:underline"
                                          >
                                            Open in Files →
                                          </button>
                                        </div>
                                        {dep.snippet ? (
                                          <div className="rounded-[9px] bg-[var(--bg-surface)] border border-[var(--border-strong)] p-3 overflow-x-auto text-[12.5px] leading-[1.6]">
                                            {snippetLines.map((ln, li) => (
                                              <div key={li} className="flex gap-4">
                                                <span className="w-9 text-right select-none text-[var(--text-muted)] tabular flex-shrink-0">
                                                  {(dep.line_start || 1) + li}
                                                </span>
                                                <span className="whitespace-pre text-[var(--text-primary)]">
                                                  {ln || ' '}
                                                </span>
                                              </div>
                                            ))}
                                          </div>
                                        ) : (
                                          <div className="text-[13px] text-[var(--text-muted)] font-sans">
                                            No raw build declaration snippet recorded for this dependency.
                                          </div>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                )}
              </div>
            )}

            {/* 3. TWO-TIER BUGS & STATIC HINTS (Dynamic Non-Hardcoded Explanation) */}
            {activeSection === 'bugs' && (
              <div key="bugs" className="panel-enter space-y-8">
                <PageHeader
                  title="Bugs & Static Hints"
                  repoName={repoDisplay}
                  meta={`${verifiedBugs.length} verified bug(s) · ${staticHints.length} static code smell hint(s)`}
                />

                {/* Tier 1: Test-Verified & AI-Confirmed Bugs */}
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-[20px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
                      <ShieldCheck className="w-5 h-5 text-[var(--positive)]" strokeWidth={2} />
                      <span>Test-Verified & AI-Confirmed Bugs ({verifiedBugs.length})</span>
                    </h2>
                    <Badge tone="positive">High confidence</Badge>
                  </div>

                  {verifiedBugs.length > 0 ? (
                    <div className="space-y-3">
                      {verifiedBugs.map((bug) => (
                        <Card key={bug.id} className="p-5 space-y-3 border-[var(--border-strong)]">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="text-[12.5px] font-mono font-semibold text-[var(--accent-ink)]">
                              {bug.id}
                            </span>
                            <Badge tone={bug.verification_status === 'test_verified' ? 'positive' : 'accent'}>
                              {bug.verification_status === 'test_verified' ? 'JUnit verified' : 'AI verified'}
                            </Badge>
                            <Badge tone={SEVERITY_TONES[bug.severity] || 'neutral'}>{bug.severity}</Badge>
                            <h3 className="text-[16.5px] font-semibold text-[var(--text-primary)]">{bug.title}</h3>
                            <code className="ml-auto text-[12.5px] font-mono bg-[var(--bg-subtle)] px-2.5 py-1 rounded-[6px] text-[var(--text-secondary)]">
                              {bug.file_path}:{bug.line_start}
                            </code>
                          </div>

                          <p className="text-[14.5px] text-[var(--text-secondary)] leading-[1.6]">
                            {bug.description}
                          </p>

                          {bug.root_cause && (
                            <div className="px-3.5 py-2.5 rounded-[8px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[13.5px] text-[var(--text-secondary)]">
                              <strong className="text-[var(--text-primary)] font-semibold">Root cause: </strong>
                              {bug.root_cause}
                            </div>
                          )}

                          {bug.reproduction_hint && (
                            <div className="text-[13.5px] text-[var(--text-muted)]">
                              <strong className="text-[var(--text-secondary)] font-semibold">Reproduction: </strong>
                              {bug.reproduction_hint}
                            </div>
                          )}
                        </Card>
                      ))}
                    </div>
                  ) : (
                    <Card className="p-5 bg-[var(--bg-subtle)] border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-4">
                      <div className="space-y-1 max-w-2xl">
                        <div className="text-[15px] font-semibold text-[var(--text-primary)]">
                          No verified runtime bugs recorded for {repoDisplay}
                        </div>
                        <p className="text-[14px] text-[var(--text-secondary)] leading-[1.55]">
                          {report?.mode === 'ai'
                            ? `Gemini inspected ${repoDisplay} (${report?.llm_model || 'AI Mode'}) and confirmed no runtime bugs.`
                            : 'Findings appear here when proven by failing JUnit 5 tests or confirmed during an AI-mode investigation.'}
                        </p>
                      </div>
                      {!hasGemini && (
                        <Button variant="primary" size="sm" onClick={onOpenKeys}>
                          <Sparkles className="w-4 h-4" />
                          <span>Enable AI Mode</span>
                        </Button>
                      )}
                    </Card>
                  )}
                </div>

                {/* Tier 2: Static Code Smells & Heuristic Hints */}
                {staticHints.length > 0 && (
                  <div className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-[20px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
                        <Info className="w-5 h-5 text-[var(--warning)]" strokeWidth={2} />
                        <span>Static Code Smells & Heuristic Hints ({staticHints.length})</span>
                      </h2>
                      <Badge tone="warning">Unverified offline scan</Badge>
                    </div>

                    <div className="px-4 py-3 rounded-[10px] bg-[var(--warning-soft)] border border-[var(--warning-border)] text-[13.5px] text-[var(--warning-ink)] leading-[1.55]">
                      {dynamicStaticHintSummary}
                    </div>

                    <div className="space-y-2.5">
                      {staticHints.map((hint) => (
                        <Card key={hint.id} className="p-4 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[12px] font-mono font-semibold text-[var(--text-muted)]">
                              {hint.id}
                            </span>
                            <Badge tone="warning">Static hint</Badge>
                            <Badge tone={SEVERITY_TONES[hint.severity] || 'neutral'}>{hint.severity}</Badge>
                            <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">{hint.title}</h3>
                            <code className="ml-auto text-[12px] font-mono bg-[var(--bg-subtle)] px-2.5 py-0.5 rounded-[6px] text-[var(--text-secondary)]">
                              {hint.file_path}:{hint.line_start}
                            </code>
                          </div>
                          <p className="text-[14px] text-[var(--text-secondary)] leading-[1.55]">
                            {hint.description}
                          </p>
                        </Card>
                      ))}
                    </div>
                  </div>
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
                      <Card key={idx} className="p-5 space-y-4 border-[var(--border-strong)]">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            {isPass ? (
                              <CheckCircle2 className="w-5 h-5 text-[var(--positive)]" strokeWidth={2} />
                            ) : isExternalDepBlock ? (
                              <Info className="w-5 h-5 text-[var(--warning)]" strokeWidth={2} />
                            ) : (
                              <XCircle className="w-5 h-5 text-[var(--negative)]" strokeWidth={2} />
                            )}
                            <h3 className="text-[17px] font-semibold text-[var(--text-primary)]">
                              Stage: <span className="font-mono text-[var(--accent-ink)]">{run.stage}</span>
                            </h3>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {isExternalDepBlock ? (
                              <Badge tone="warning">Maven / Gradle build required</Badge>
                            ) : (
                              <>
                                <Badge tone="positive">{run.passed} passed</Badge>
                                <Badge tone={run.failed + run.errors > 0 ? 'negative' : 'neutral'}>
                                  {run.failed + run.errors} failed
                                </Badge>
                              </>
                            )}
                            <span className="text-[12.5px] font-mono text-[var(--text-muted)] tabular">
                              {run.duration_ms}ms · {run.runner}
                            </span>
                          </div>
                        </div>

                        {isExternalDepBlock && (
                          <div className="p-4 rounded-[10px] bg-[var(--warning-soft)] border border-[var(--warning-border)] space-y-3">
                            <p className="text-[14px] text-[var(--warning-ink)] leading-[1.55]">
                              {run.environment_note ||
                                'This project requires Maven or Gradle to resolve its modules and third-party libraries before compiling.'}
                            </p>
                            <div>
                              <div className="text-[12.5px] font-semibold text-[var(--warning-ink)] mb-1.5">
                                Detected build requirements ({run.missing_dependencies.length})
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {run.missing_dependencies.map((pkg) => (
                                  <code
                                    key={pkg}
                                    className="px-2 py-0.5 rounded-[5px] bg-[var(--bg-surface)] border border-[var(--warning-border)] text-[12px] font-mono text-[var(--warning-ink)]"
                                  >
                                    {pkg}
                                  </code>
                                ))}
                              </div>
                            </div>
                            {run.compile_errors && (
                              <details className="pt-1">
                                <summary className="cursor-pointer text-[12.5px] font-semibold text-[var(--warning-ink)] hover:underline">
                                  View sanitized compiler output
                                </summary>
                                <pre className="mt-2 p-3 rounded-[8px] bg-[var(--bg-surface)] border border-[var(--warning-border)] text-[12.5px] font-mono text-[var(--text-secondary)] overflow-x-auto max-h-60 whitespace-pre-wrap break-words">
                                  {run.compile_errors}
                                </pre>
                              </details>
                            )}
                          </div>
                        )}

                        {!run.compiled && !isExternalDepBlock && run.compile_errors && (
                          <pre className="p-4 rounded-[8px] bg-[var(--negative-soft)] border border-[var(--negative-border)] text-[var(--negative-ink)] text-[13px] font-mono overflow-x-auto whitespace-pre-wrap break-words">
                            {run.compile_errors}
                          </pre>
                        )}

                        {run.failures?.length > 0 && (
                          <div className="space-y-2">
                            {run.failures.map((f, fi) => (
                              <details
                                key={fi}
                                className="rounded-[8px] bg-[var(--negative-soft)] border border-[var(--negative-border)] px-4 py-3 text-[13.5px] font-mono"
                              >
                                <summary className="cursor-pointer text-[var(--negative-ink)] font-semibold break-words [overflow-wrap:anywhere]">
                                  {f.test_class}#{f.test_method} — {f.exception_type}: {f.message}
                                </summary>
                                {f.stack_trace && (
                                  <pre className="mt-2.5 pt-2.5 border-t border-[var(--negative-border)] text-[12.5px] text-[var(--text-secondary)] overflow-x-auto whitespace-pre-wrap break-words">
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
                    <h2 className="text-[20px] font-semibold text-[var(--text-primary)]">
                      Generated JUnit 5 tests ({generatedTests.length})
                    </h2>
                    {generatedTests.map((tf, idx) => (
                      <Card key={idx} className="overflow-hidden border-[var(--border-strong)]">
                        <div className="px-4 py-3 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-[13.5px]">
                          <div className="font-mono text-[var(--text-primary)] font-semibold break-all">{tf.path}</div>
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
                              <Check className="w-4 h-4 text-[var(--positive)]" strokeWidth={2} />
                            ) : (
                              <Copy className="w-4 h-4" strokeWidth={1.75} />
                            )}
                            <span>{copiedTest === tf.path ? 'Copied' : 'Copy test'}</span>
                          </Button>
                        </div>
                        <pre className="p-4 bg-[var(--bg-surface)] overflow-x-auto text-[13.5px] font-mono text-[var(--text-primary)] leading-[1.6] max-h-[460px]">
                          {tf.content}
                        </pre>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 5. CHANGES & PULL REQUEST (Adaptive Ratio: 7/5 when diffs exist, Full-Width PR when empty) */}
            {activeSection === 'changes' && (
              <div key="changes" className="panel-enter space-y-6">
                <PageHeader
                  title="Changes & Pull Request"
                  repoName={repoDisplay}
                  meta={`${proposedChanges.length} proposed file patch(es)`}
                  actions={
                    <div className="flex items-center gap-2">
                      {verifiedPass && (
                        <Badge tone="positive">
                          <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={2} />
                          <span>Verified by JUnit 5</span>
                        </Badge>
                      )}
                      <Button variant="accent" size="sm" onClick={handleRunPrReview} disabled={prReviewLoading}>
                        {prReviewLoading ? (
                          <QueuedThinkingOrb size={20} label="Running risk review" />
                        ) : (
                          <ShieldAlert className="w-4 h-4" strokeWidth={1.75} />
                        )}
                        <span>{prReviewLoading ? 'Reviewing PR...' : 'Run AI Risk Review'}</span>
                      </Button>
                    </div>
                  }
                />

                {/* AI PR & Security Risk Audit Result (only renders when review succeeds — never shifts layout on error) */}
                {prReview && (
                  <Card className="p-5 border-[var(--accent-border)] bg-[var(--accent-soft)] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[16px] font-semibold text-[var(--text-primary)]">
                        <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                        <span>AI Pre-Merge & Security Risk Review</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          tone={
                            prReview.risk_level === 'low'
                              ? 'positive'
                              : prReview.risk_level === 'high'
                              ? 'negative'
                              : 'warning'
                          }
                        >
                          Risk: {prReview.risk_level}
                        </Badge>
                        {prReview.model && <Badge tone="neutral">{prReview.model}</Badge>}
                      </div>
                    </div>

                    <p className="text-[14.5px] text-[var(--text-primary)] leading-[1.55]">{prReview.summary}</p>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                      {[
                        { title: 'Security checks', items: prReview.security_checks },
                        { title: 'Regression risks', items: prReview.regression_risks },
                        { title: 'Suggested improvements', items: prReview.suggested_improvements },
                      ].map((col) => (
                        <div
                          key={col.title}
                          className="p-3.5 rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-1.5"
                        >
                          <div className="text-[13px] font-semibold text-[var(--accent-ink)]">{col.title}</div>
                          {col.items?.length > 0 ? (
                            <ul className="list-disc pl-4 space-y-1 text-[13px] text-[var(--text-secondary)]">
                              {col.items.map((it, i) => (
                                <li key={i}>{it}</li>
                              ))}
                            </ul>
                          ) : (
                            <div className="text-[13px] text-[var(--text-muted)]">None flagged.</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </Card>
                )}

                {proposedChanges.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {proposedChanges.map((ch, idx) => (
                      <Card key={idx} className="p-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <code className="text-[12.5px] font-mono text-[var(--accent-ink)] font-semibold truncate">
                            {ch.file_path}
                          </code>
                          <Badge tone={ch.verified_by_tests ? 'positive' : 'neutral'}>
                            {ch.verified_by_tests ? 'Verified' : 'Proposed'}
                          </Badge>
                        </div>
                        <p className="text-[13.5px] text-[var(--text-secondary)] leading-[1.5]">{ch.summary}</p>
                      </Card>
                    ))}
                  </div>
                )}

                {/* Compact status bar when no unified diff exists so PR Composer gets full width */}
                {!hasDiff && (
                  <div className="px-4 py-3 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-[13.5px] text-[var(--text-secondary)]">
                    <div className="flex items-center gap-2">
                      <Info className="w-4 h-4 text-[var(--accent)] flex-shrink-0" />
                      <span>
                        <strong className="text-[var(--text-primary)] font-semibold">Unified diff:</strong> No code
                        patches were applied during this run (unified diffs appear here whenever verified fixes or
                        JUnit tests modify repository files).
                      </span>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Left 7 Cols (~60%): Unified Diff when present */}
                  {hasDiff && (
                    <div className="lg:col-span-7 space-y-3 min-w-0">
                      <h2 className="text-[17px] font-semibold text-[var(--text-primary)]">Unified diff</h2>
                      <DiffViewer diff={report?.git_diff} />
                    </div>
                  )}

                  {/* Right 5 Cols (or Full 12 Cols when no diff exists): Pull Request Composer */}
                  <div className={`${hasDiff ? 'lg:col-span-5' : 'lg:col-span-12'} space-y-3 min-w-0`}>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-[17px] font-semibold text-[var(--text-primary)]">Pull request composer</h2>
                      {prPreview?.branch_name && <Badge tone="accent">{prPreview.branch_name}</Badge>}
                    </div>

                    <Card className="p-6 space-y-4 border-[var(--border-strong)]">
                      {report?.pull_request ? (
                        <div className="p-4 rounded-[10px] bg-[var(--positive-soft)] border border-[var(--positive-border)] flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="text-[15.5px] font-semibold text-[var(--positive-ink)]">
                              Pull Request #{report.pull_request.pr_number} opened
                            </div>
                            <div className="text-[13.5px] font-mono text-[var(--text-secondary)] mt-1">
                              {report.pull_request.branch_name} → {report.pull_request.base_branch}
                              {report.pull_request.forked ? ' (via fork)' : ''}
                            </div>
                          </div>
                          <a
                            href={report.pull_request.pr_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="pressable inline-flex items-center gap-1.5 h-9 px-4 rounded-[8px] bg-[var(--cta-bg)] text-[var(--cta-ink)] text-[13.5px] font-semibold"
                          >
                            <span>View on GitHub</span>
                            <ExternalLink className="w-4 h-4" strokeWidth={1.75} />
                          </a>
                        </div>
                      ) : (
                        <form onSubmit={handleCreatePR} className="space-y-4">
                          <div className="space-y-1.5">
                            <label htmlFor="pr-title-input" className="block text-[13.5px] font-semibold text-[var(--text-primary)]">
                              Title
                            </label>
                            <input
                              id="pr-title-input"
                              type="text"
                              value={prTitle}
                              onChange={(e) => setPrTitle(e.target.value)}
                              className="w-full h-10 px-3.5 text-[14.5px] bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[8px] text-[var(--text-primary)] focus:border-[var(--accent)]"
                              required
                            />
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <label htmlFor="pr-description-input" className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                                Description
                              </label>
                              <div
                                role="tablist"
                                aria-label="Pull request description mode"
                                className="inline-flex bg-[var(--bg-subtle)] p-0.5 rounded-[8px] border border-[var(--border-hairline)] text-[12.5px]"
                              >
                                <button
                                  type="button"
                                  role="tab"
                                  aria-selected={prTab === 'preview'}
                                  onClick={() => setPrTab('preview')}
                                  className={`px-3 py-1 rounded-[6px] font-medium transition-colors ${
                                    prTab === 'preview'
                                      ? 'bg-[var(--cta-bg)] text-[var(--cta-ink)] font-semibold shadow-card'
                                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  Preview
                                </button>
                                <button
                                  type="button"
                                  role="tab"
                                  aria-selected={prTab === 'write'}
                                  onClick={() => setPrTab('write')}
                                  className={`px-3 py-1 rounded-[6px] font-medium transition-colors ${
                                    prTab === 'write'
                                      ? 'bg-[var(--cta-bg)] text-[var(--cta-ink)] font-semibold shadow-card'
                                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  Write
                                </button>
                              </div>
                            </div>

                            {prTab === 'preview' ? (
                              <div className="min-h-[380px] max-h-[520px] overflow-y-auto p-5 rounded-[9px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                                <MarkdownViewer content={prBody} />
                              </div>
                            ) : (
                              <textarea
                                id="pr-description-input"
                                rows={16}
                                value={prBody}
                                onChange={(e) => setPrBody(e.target.value)}
                                className="w-full min-h-[380px] p-3.5 text-[13.5px] leading-[1.6] font-mono bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[9px] text-[var(--text-primary)] focus:border-[var(--accent)] resize-y"
                              />
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <label htmlFor="pr-github-token-input" className="block text-[13.5px] font-semibold text-[var(--text-primary)]">
                              GitHub personal access token
                            </label>
                            <input
                              id="pr-github-token-input"
                              type="password"
                              value={prToken}
                              onChange={(e) => setPrToken(e.target.value)}
                              placeholder="ghp_... (optional if locked in API keys or server .env)"
                              className="w-full h-10 px-3.5 text-[13.5px] font-mono bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[8px] text-[var(--text-primary)] focus:border-[var(--accent)]"
                              autoComplete="new-password"
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-hairline)]">
                            <label className="inline-flex items-center gap-2 text-[13.5px] text-[var(--text-secondary)] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={includeTests}
                                onChange={(e) => setIncludeTests(e.target.checked)}
                                className="accent-[var(--accent)]"
                              />
                              <span>Include generated JUnit 5 tests</span>
                            </label>

                            <Button
                              type="submit"
                              variant="primary"
                              size="md"
                              disabled={prSubmitting || !hasDiff}
                            >
                              {prSubmitting ? (
                                <>
                                  <QueuedThinkingOrb size={20} label="Creating pull request" />
                                  <span>Creating PR...</span>
                                </>
                              ) : (
                                <>
                                  <GitPullRequest className="w-4 h-4" strokeWidth={2} />
                                  <span>Create pull request</span>
                                </>
                              )}
                            </Button>
                          </div>

                          {prError && <p className="text-[13.5px] text-[var(--negative-ink)]">{prError}</p>}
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

                {Object.keys(timings).length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: report?.cache_hit ? 'Clone (cached)' : 'Clone', val: `${timings.clone_ms ?? 0}ms` },
                      { label: 'Parallel Java index', val: `${timings.index_ms ?? 0}ms` },
                      { label: 'Agent & JUnit', val: `${timings.agent_ms ?? 0}ms` },
                      { label: 'Total pipeline', val: `${timings.total_ms ?? 0}ms`, accent: true },
                    ].map((t) => (
                      <Card key={t.label} className="p-4">
                        <div className="text-[12.5px] text-[var(--text-muted)]">{t.label}</div>
                        <div
                          className={`text-[22px] font-mono font-semibold mt-1 tabular ${
                            t.accent ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {t.val}
                        </div>
                      </Card>
                    ))}
                  </div>
                )}

                <Card className="overflow-hidden border-[var(--border-strong)]">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[13.5px]">
                      <thead>
                        <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                          <th className="px-4 py-3 font-semibold w-16">Step</th>
                          <th className="px-4 py-3 font-semibold w-48">Tool</th>
                          <th className="px-4 py-3 font-semibold">Result</th>
                          <th className="px-4 py-3 font-semibold text-right w-24">Duration</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-hairline)] font-mono">
                        {toolTrace.map((ev) => (
                          <tr key={ev.step} className="hover:bg-[var(--bg-subtle)]">
                            <td className="px-4 py-3 text-[var(--accent-ink)] font-semibold tabular">#{ev.step}</td>
                            <td className="px-4 py-3 text-[var(--text-primary)] font-semibold">{ev.tool}</td>
                            <td className="px-4 py-3 text-[var(--text-secondary)] break-words">
                              {ev.result_summary}
                            </td>
                            <td className="px-4 py-3 text-right text-[var(--text-muted)] tabular">
                              {ev.duration_ms}ms
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            )}

            {activeSection === 'file_tree' && (
              <div key="file_tree" className="panel-enter flex-1 min-h-0 flex flex-col">
                <div className="flex flex-wrap items-baseline justify-between gap-3 pb-3 mb-3 border-b border-[var(--border-hairline)] flex-shrink-0">
                  <div className="flex flex-wrap items-baseline gap-3">
                    <h1 className="text-[24px] leading-tight tracking-[-0.025em] font-bold text-[var(--text-primary)]">
                      Repository Files
                    </h1>
                    <span className="text-[14px] font-mono font-semibold text-[var(--accent-ink)]">{repoDisplay}</span>
                  </div>
                  <span className="text-[13px] text-[var(--text-muted)]">
                    {fileTree.length} indexed files · click any file to view its code
                  </span>
                </div>

                <Suspense
                  fallback={
                    <Card className="flex-1 min-h-0 flex items-center justify-center gap-3 font-mono text-[13.5px] text-[var(--text-muted)]">
                      <QueuedThinkingOrb size={32} label="Loading file explorer" />
                      <span>Loading file explorer...</span>
                    </Card>
                  }
                >
                  <FileTreeExplorer
                    jobId={jobId}
                    fileTree={fileTree}
                    globalSearch={searchQuery}
                    initialFile={selectedFilePath}
                  />
                </Suspense>
              </div>
            )}
          </div>
        </main>
      </div>

      {askOpen && (
        <Suspense fallback={null}>
          <AskCodebaseDrawer
            isOpen={askOpen}
            onClose={() => setAskOpen(false)}
            jobId={jobId}
            report={report}
            apiKey={apiKey}
            onOpenKeys={onOpenKeys}
            onJumpToClass={handleJumpToClass}
            onJumpToFile={handleJumpToFile}
          />
        </Suspense>
      )}

      {guideOpen && (
        <Suspense fallback={null}>
          <GuideModal isOpen={guideOpen} onClose={() => setGuideOpen(false)} onOpenKeys={onOpenKeys} />
        </Suspense>
      )}
    </div>
  );
}
