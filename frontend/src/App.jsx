import React, { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import LandingPage from './components/landing/LandingPage';
import LiveProgress from './components/progress/LiveProgress';
import DocsWorkspace from './components/workspace/DocsWorkspace';
import ApiKeysModal from './components/common/ApiKeysModal';
import { useToast } from './context/ToastContext';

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
      return (localStorage.getItem('user_gemini_api_key') || '').trim();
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
    (nextKey) => {
      const clean = (nextKey || '').trim().replace(/\s+/g, '');
      setSavedApiKey(clean);
      try {
        if (clean) localStorage.setItem('user_gemini_api_key', clean);
        else localStorage.removeItem('user_gemini_api_key');
      } catch {
        /* ignore */
      }
      if (clean) {
        showToast({
          title: 'AI Mode activated',
          message: 'Gemini API key locked with asterisks. AI features are now unlocked.',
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

      eventSource.onmessage = (event) => {
        try {
          applyJobPayload(JSON.parse(event.data), eventSource);
        } catch (e) {
          console.error('Failed to parse SSE payload', e);
        }
      };

      eventSource.onerror = () => {
        axios
          .get(`/api/job/${id}`)
          .then((res) => applyJobPayload(res.data, eventSource))
          .catch(() => {});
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

  const handlePrCreated = (prResult) => {
    setReport((prev) => (prev ? { ...prev, pull_request: prResult } : prev));
  };

  const handleReset = () => {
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
  };

  useEffect(() => {
    return () => {
      if (eventSourceRef.current) eventSourceRef.current.close();
    };
  }, []);

  return (
    <>
      {viewState === 'WORKSPACE' && report ? (
        <DocsWorkspace
          jobId={jobId}
          report={report}
          prPreview={prPreview}
          downloadUrl={downloadUrl}
          apiKey={savedApiKey}
          hasGemini={hasGemini}
          defaultGithubToken={savedGithubToken}
          onOpenKeys={() => setKeysModalOpen(true)}
          onPrCreated={handlePrCreated}
          onReset={handleReset}
        />
      ) : viewState === 'PROCESSING' ? (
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
      ) : (
        <LandingPage
          onSubmit={startJob}
          loading={isSubmitting}
          hasGemini={hasGemini}
          apiKeyLocked={Boolean(savedApiKey)}
          onOpenKeys={() => setKeysModalOpen(true)}
        />
      )}

      <ApiKeysModal
        isOpen={keysModalOpen}
        onClose={() => setKeysModalOpen(false)}
        apiKey={savedApiKey}
        onSaveApiKey={handleSaveApiKey}
        githubToken={savedGithubToken}
        onSaveGithubToken={handleSaveGithubToken}
        serverGeminiConfigured={Boolean(health?.gemini_configured)}
        serverGithubConfigured={Boolean(health?.github_configured)}
      />
    </>
  );
}
