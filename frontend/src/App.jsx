import React, { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import LandingPage from './components/landing/LandingPage';
import LiveProgress from './components/progress/LiveProgress';
import DocsWorkspace from './components/workspace/DocsWorkspace';

export default function App() {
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
  const [savedApiKey, setSavedApiKey] = useState(() => {
    try {
      return (localStorage.getItem('user_gemini_api_key') || '').trim();
    } catch {
      return '';
    }
  });
  const [savedGithubToken, setSavedGithubToken] = useState('');

  const eventSourceRef = useRef(null);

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

  const startJob = async ({ repoUrl, apiKey, githubToken }) => {
    setError(null);
    setIsSubmitting(true);
    setRepoTarget(repoUrl);
    setToolTrace([]);
    setReport(null);
    setPrPreview(null);
    setDownloadUrl(null);
    if (apiKey !== undefined) setSavedApiKey(apiKey || '');
    setSavedGithubToken(githubToken || '');

    setStatus('QUEUED');
    setProgress(5);
    setMessage('Queuing repository investigation');
    setViewState('PROCESSING');

    try {
      const response = await axios.post('/api/job', {
        repo_url: repoUrl,
        api_key: apiKey || null,
        github_token: githubToken || null,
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

  const handleUpdateApiKey = useCallback((nextKey) => {
    const clean = (nextKey || '').trim().replace(/\s+/g, '');
    setSavedApiKey(clean);
    try {
      if (clean) localStorage.setItem('user_gemini_api_key', clean);
      else localStorage.removeItem('user_gemini_api_key');
    } catch {
      /* ignore */
    }
  }, []);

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

  if (viewState === 'WORKSPACE' && report) {
    return (
      <DocsWorkspace
        key="workspace"
        jobId={jobId}
        report={report}
        prPreview={prPreview}
        downloadUrl={downloadUrl}
        apiKey={savedApiKey}
        onUpdateApiKey={handleUpdateApiKey}
        defaultGithubToken={savedGithubToken}
        onPrCreated={handlePrCreated}
        onReset={handleReset}
      />
    );
  }

  if (viewState === 'PROCESSING') {
    return (
      <LiveProgress
        key="processing"
        repoTarget={repoTarget}
        status={status}
        progress={progress}
        message={message}
        error={error}
        toolTrace={toolTrace}
        readyToOpen={Boolean(status === 'COMPLETED' && report)}
        onReadyForWorkspace={handleReadyForWorkspace}
        onRetry={handleReset}
      />
    );
  }

  return <LandingPage key="landing" onSubmit={startJob} loading={isSubmitting} />;
}
