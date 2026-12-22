import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { gsap } from 'gsap';
import { useGSAP } from '@gsap/react';
import LandingPage from './components/landing/LandingPage';
import LiveProgress from './components/progress/LiveProgress';
import DocsWorkspace from './components/workspace/DocsWorkspace';
import OceanBackground from './components/common/OceanBackground';

gsap.registerPlugin(useGSAP);

export default function App() {
  const [viewState, setViewState] = useState('IDLE'); // 'IDLE' | 'PROCESSING' | 'WORKSPACE'
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [jobId, setJobId] = useState(null);
  const [status, setStatus] = useState('IDLE');
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(null);
  const [downloadUrl, setDownloadUrl] = useState(null);
  const [report, setReport] = useState(null);
  const [toolTrace, setToolTrace] = useState([]);
  const [prPreview, setPrPreview] = useState(null);
  const [savedGithubToken, setSavedGithubToken] = useState('');

  const eventSourceRef = useRef(null);
  const viewContainerRef = useRef(null);

  const transitionTo = (nextState, callback) => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    }

    if (viewContainerRef.current && !prefersReducedMotion) {
      gsap.to(viewContainerRef.current, {
        autoAlpha: 0,
        y: -12,
        duration: 0.25,
        ease: 'power2.in',
        onComplete: () => {
          if (callback) callback();
          setViewState(nextState);
        },
      });
    } else {
      if (callback) callback();
      setViewState(nextState);
    }
  };

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(
        {
          isNormal: '(prefers-reduced-motion: no-preference)',
          isReduced: '(prefers-reduced-motion: reduce)',
        },
        (context) => {
          const { isReduced } = context.conditions;
          if (!viewContainerRef.current) return;
          if (isReduced) {
            gsap.set(viewContainerRef.current, { autoAlpha: 1, y: 0 });
            return;
          }
          gsap.fromTo(
            viewContainerRef.current,
            { autoAlpha: 0, y: 14 },
            { autoAlpha: 1, y: 0, duration: 0.35, ease: 'power2.out', clearProps: 'transform' }
          );
        }
      );
    },
    { scope: viewContainerRef, dependencies: [viewState] }
  );

  const applyJobPayload = (data, eventSource = null) => {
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
      setMessage('Investigation complete! Opening workspace...');
      setTimeout(() => transitionTo('WORKSPACE'), 450);
    } else if (data.status === 'FAILED') {
      if (eventSource) eventSource.close();
      setError(data.error || data.message || 'Investigation failed.');
    }
  };

  const connectEventStream = (id) => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }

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
  };

  const startJob = async ({ repoUrl, apiKey, githubToken }) => {
    setError(null);
    setIsSubmitting(true);
    setToolTrace([]);
    setReport(null);
    setPrPreview(null);
    setDownloadUrl(null);
    setSavedGithubToken(githubToken || '');

    // Set initial queued state synchronously BEFORE async network call to prevent GSAP race overwrites
    setStatus('QUEUED');
    setProgress(5);
    setMessage('Submitting repository to autonomous agent...');
    transitionTo('PROCESSING');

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
          'Failed to submit repository. Verify the URL and ensure the backend server is running.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePrCreated = (prResult) => {
    setReport((prev) => (prev ? { ...prev, pull_request: prResult } : prev));
  };

  const handleReset = () => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    transitionTo('IDLE', () => {
      setJobId(null);
      setStatus('IDLE');
      setProgress(0);
      setMessage('');
      setError(null);
      setDownloadUrl(null);
      setReport(null);
      setToolTrace([]);
      setPrPreview(null);
    });
  };

  useEffect(() => {
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, []);

  return (
    <div className="min-h-screen flex flex-col justify-between overflow-x-clip relative">
      <OceanBackground />
      <div ref={viewContainerRef} className="flex-1 flex flex-col w-full relative z-10">
        {viewState === 'WORKSPACE' && report ? (
          <DocsWorkspace
            jobId={jobId}
            report={report}
            prPreview={prPreview}
            downloadUrl={downloadUrl}
            defaultGithubToken={savedGithubToken}
            onPrCreated={handlePrCreated}
            onReset={handleReset}
          />
        ) : (
          <div className="flex-1 flex flex-col justify-center items-center px-4 py-6 md:py-8 max-w-7xl mx-auto w-full">
            {viewState === 'IDLE' && <LandingPage onSubmit={startJob} loading={isSubmitting} />}

            {viewState === 'PROCESSING' && (
              <LiveProgress
                status={status}
                progress={progress}
                message={message}
                error={error}
                toolTrace={toolTrace}
                onRetry={handleReset}
              />
            )}

            <footer className="mt-10 text-center text-xs text-[#B2C6FA] font-sans">
              <p>Auto-Investigator · Autonomous Java Repository Agent</p>
            </footer>
          </div>
        )}
      </div>
    </div>
  );
}
