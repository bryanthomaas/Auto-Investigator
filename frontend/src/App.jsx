import React, { Suspense, lazy, useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import LandingPage from './components/landing/LandingPage';
import QueuedThinkingOrb from './components/common/QueuedThinkingOrb';
import { useToast } from './context/ToastContext';

const LiveProgress = lazy(() => import('./components/progress/LiveProgress'));
const DocsWorkspace = lazy(() => import('./components/workspace/DocsWorkspace'));
const ApiKeysModal = lazy(() => import('./components/common/ApiKeysModal'));

const ViewFallback = () => (
  <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-muted)] flex flex-col items-center justify-center gap-3 font-mono text-[13.5px]">
    <QueuedThinkingOrb size={32} label="Loading workspace" />
    <span>Loading workspace...</span>
  </div>
);

export default function App() {
  const { showToast } = useToast();

  const [viewState, setViewState] = useState('IDLE'); // 'IDLE' | 'PROCESSING' | 'WORKSPACE'
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [jobId, setJobId] = useState(null);
  const [repoTarget, setRepoTarget] = useState('');
  const [status, setStatus] = useState('IDLE');
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(null);
  const [downloadUrl, setDownloadUrl] = useState(null);
  const [report, setReport] = useState(null);
  const [toolTrace, setToolTrace] = useState([]);
  const [prPreview, setPrPreview] = useState(null);

  const [health, setHealth] = useState(null);
  const [keysModalOpen, setKeysModalOpen] = useState(false);

  const [savedApiKey, setSavedApiKey] = useState(() => {
    try {
      const sessionVal = (sessionStorage.getItem('user_gemini_api_key') || '').trim();
      if (sessionVal) return sessionVal;
      // Migrate any legacy localStorage entry into sessionStorage and clear localStorage
      const legacyVal = (localStorage.getItem('user_gemini_api_key') || '').trim();
      if (legacyVal) {
        sessionStorage.setItem('user_gemini_api_key', legacyVal);
        localStorage.removeItem('user_gemini_api_key');
        return legacyVal;
      }
      return '';
    } catch {
      return '';
    }
  });
  const [savedGithubToken, setSavedGithubToken] = useState(() => {
    try {
      return (sessionStorage.getItem('user_github_token') || '').trim();
    } catch {
      return '';
    }
  });

  const eventSourceRef = useRef(null);

  useEffect(() => {
    axios
      .get('/api/health')
      .then((res) => setHealth(res.data))
      .catch(() => {});
  }, []);

  const hasGemini = Boolean(savedApiKey || health?.gemini_configured);

  const handleSaveApiKey = useCallback(
    (nextKey, meta = {}) => {
      const clean = (nextKey || '').trim().replace(/\s+/g, '');
      setSavedApiKey(clean);
      try {
        localStorage.removeItem('user_gemini_api_key');
        if (clean) sessionStorage.setItem('user_gemini_api_key', clean);
        else sessionStorage.removeItem('user_gemini_api_key');
      } catch {
        /* ignore */
      }
      if (clean && !meta.silent) {
        showToast({
          title: meta.verified ? 'AI Mode verified & activated' : 'AI Mode activated',
          message:
            meta.message ||
            'Gemini API key locked for this session with asterisks. AI features are now unlocked.',
          tone: 'positive',
          duration: 4000,
        });
      }
    },
    [showToast]
  );

  const handleSaveGithubToken = useCallback((nextToken) => {
    const clean = (nextToken || '').trim().replace(/\s+/g, '');
    setSavedGithubToken(clean);
    try {
      if (clean) sessionStorage.setItem('user_github_token', clean);
      else sessionStorage.removeItem('user_github_token');
    } catch {
      /* ignore */
    }
  }, []);

  const applyJobPayload = useCallback((data, eventSource = null) => {
    if (!data) return;
    if (data.status) setStatus(data.status);
    if (typeof data.progress === 'number') setProgress(data.progress);
    if (data.message) setMessage(data.message);
    if (data.download_url) setDownloadUrl(data.download_url);
    if (Array.isArray(data.tool_trace)) setToolTrace(data.tool_trace);
    if (data.pr_preview) setPrPreview(data.pr_preview);
    if (data.report) setReport(data.report);

    if (data.status === 'COMPLETED' && data.report) {
      if (eventSource) eventSource.close();
      setProgress(100);
      setMessage('Investigation complete');
    } else if (data.status === 'FAILED') {
      if (eventSource) eventSource.close();
      setError(data.error || data.message || 'Investigation failed');
    }
  }, []);

  const connectEventStream = useCallback(
    (id) => {
      if (eventSourceRef.current) eventSourceRef.current.close();
      const eventSource = new EventSource(`/api/job/${id}/events`);
      eventSourceRef.current = eventSource;
      let errCount = 0;

      eventSource.onmessage = (event) => {
        errCount = 0;
        try {
          applyJobPayload(JSON.parse(event.data), eventSource);
        } catch (e) {
          console.error('Failed to parse SSE payload', e);
        }
      };

      eventSource.onerror = () => {
        errCount += 1;
        axios
          .get(`/api/job/${id}`)
          .then((res) => applyJobPayload(res.data, eventSource))
          .catch((err) => {
            const code = err.response?.status;
            if (code === 404 || errCount >= 3) {
              eventSource.close();
              setStatus('FAILED');
              setError(
                code === 404
                  ? 'Investigation session expired or backend restarted. Please retry.'
                  : 'Lost connection to the backend server while streaming progress.'
              );
            }
          });
      };
    },
    [applyJobPayload]
  );

  const startJob = async ({ repoUrl }) => {
    setError(null);
    setIsSubmitting(true);
    setRepoTarget(repoUrl);
    setToolTrace([]);
    setReport(null);
    setPrPreview(null);
    setDownloadUrl(null);

    setStatus('QUEUED');
    setProgress(5);
    setMessage('Queuing repository investigation');
    setViewState('PROCESSING');

    try {
      const response = await axios.post('/api/job', {
        repo_url: repoUrl,
        api_key: savedApiKey || null,
        github_token: savedGithubToken || null,
      });
      const newJobId = response.data.job_id;
      setJobId(newJobId);
      connectEventStream(newJobId);
    } catch (err) {
      setStatus('FAILED');
      setError(
        err.response?.data?.detail ||
          'Could not start investigation. Verify the repository URL and backend connection.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReadyForWorkspace = useCallback(() => {
    setViewState('WORKSPACE');
  }, []);

  const handleOpenKeys = useCallback(() => setKeysModalOpen(true), []);
  const handleCloseKeys = useCallback(() => setKeysModalOpen(false), []);

  const handlePrCreated = useCallback((prResult) => {
    setReport((prev) => (prev ? { ...prev, pull_request: prResult } : prev));
  }, []);

  const handleReset = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    setViewState('IDLE');
    setJobId(null);
    setRepoTarget('');
    setStatus('IDLE');
    setProgress(0);
    setMessage('');
    setError(null);
    setDownloadUrl(null);
    setReport(null);
    setToolTrace([]);
    setPrPreview(null);
  }, []);

  useEffect(() => {
    return () => {
      if (eventSourceRef.current) eventSourceRef.current.close();
    };
  }, []);

  return (
    <>
      {viewState === 'WORKSPACE' && report ? (
        <Suspense fallback={<ViewFallback />}>
          <DocsWorkspace
            jobId={jobId}
            report={report}
            prPreview={prPreview}
            downloadUrl={downloadUrl}
            apiKey={savedApiKey}
            hasGemini={hasGemini}
            defaultGithubToken={savedGithubToken}
            onOpenKeys={handleOpenKeys}
            onPrCreated={handlePrCreated}
            onReset={handleReset}
          />
        </Suspense>
      ) : viewState === 'PROCESSING' ? (
        <Suspense fallback={<ViewFallback />}>
          <LiveProgress
            repoTarget={repoTarget}
            status={status}
            progress={progress}
            message={message}
            error={error}
            toolTrace={toolTrace}
            hasGemini={hasGemini}
            readyToOpen={Boolean(status === 'COMPLETED' && report)}
            onReadyForWorkspace={handleReadyForWorkspace}
            onRetry={handleReset}
          />
        </Suspense>
      ) : (
        <LandingPage
          onSubmit={startJob}
          loading={isSubmitting}
          hasGemini={hasGemini}
          apiKeyLocked={Boolean(savedApiKey)}
          onOpenKeys={handleOpenKeys}
        />
      )}

      {keysModalOpen && (
        <Suspense fallback={null}>
          <ApiKeysModal
            isOpen={keysModalOpen}
            onClose={handleCloseKeys}
            apiKey={savedApiKey}
            onSaveApiKey={handleSaveApiKey}
            githubToken={savedGithubToken}
            onSaveGithubToken={handleSaveGithubToken}
            serverGeminiConfigured={Boolean(health?.gemini_configured)}
            serverGithubConfigured={Boolean(health?.github_configured)}
          />
        </Suspense>
      )}
    </>
  );
}
