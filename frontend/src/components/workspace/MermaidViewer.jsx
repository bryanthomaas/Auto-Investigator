import React, { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import mermaid from 'mermaid';
import { Copy, Check, ZoomIn, ZoomOut, RotateCcw, Maximize2, Minimize2 } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import QueuedThinkingOrb from '../common/QueuedThinkingOrb';
import useDialogFocus from '../../hooks/useDialogFocus';
import { Button, Card } from '../ui/primitives';

const DEFAULT_SCALE = 1.25;
const MIN_SCALE = 0.35;
const MAX_SCALE = 3.5;
const MERMAID_SVG_CACHE = new Map();
const MAX_CACHED_SVGS = 16;

function extractClassNameFromNode(nodeEl) {
  if (!nodeEl) return '';
  const raw = (nodeEl.textContent || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  return raw.replace(/\s*\((class|interface|enum|record|test)\)\s*$/i, '').trim();
}

const MermaidViewer = React.memo(function MermaidViewer({
  chart,
  title = 'System architecture flow',
  minHeightClass = 'h-[560px]',
  selectedNodeName = null,
  onNodeSelect = null,
  headerExtra = null,
}) {
  const { isDark } = useTheme();
  const [svgContent, setSvgContent] = useState('');
  const [copied, setCopied] = useState(false);
  const [scale, setScale] = useState(DEFAULT_SCALE);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [error, setError] = useState(null);

  const canvasRef = useRef(null);
  const svgWrapperRef = useRef(null);
  const fullscreenRef = useRef(null);
  const scaleRef = useRef(DEFAULT_SCALE);
  const panRef = useRef({ x: 0, y: 0 });
  const activePointersRef = useRef(new Map());
  const pinchStartRef = useRef(null);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const movedDuringDragRef = useRef(false);

  useDialogFocus(fullscreen, fullscreenRef);

  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

  useEffect(() => {
    panRef.current = pan;
  }, [pan]);

  // Escape key & scroll lock when fullscreen modal is active
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [fullscreen]);

  // Re-render SVG whenever chart or theme changes
  useEffect(() => {
    mermaid.initialize({
      startOnLoad: false,
      theme: 'base',
      securityLevel: 'strict',
      flowchart: {
        useMaxWidth: false,
        htmlLabels: true,
        nodeSpacing: 44,
        rankSpacing: 56,
        curve: 'basis',
      },
      themeVariables: isDark
        ? {
            fontFamily: '"Plus Jakarta Sans", -apple-system, sans-serif',
            fontSize: '15px',
            background: '#000000',
            primaryColor: '#111116',
            primaryTextColor: '#F8FAFC',
            primaryBorderColor: '#3B82F6',
            lineColor: '#60A5FA',
            secondaryColor: '#18181F',
            tertiaryColor: '#0A0A0D',
            edgeLabelBackground: '#0A0A0D',
          }
        : {
            fontFamily: '"Plus Jakarta Sans", -apple-system, sans-serif',
            fontSize: '15px',
            background: '#FFFFFF',
            primaryColor: '#FFFFFF',
            primaryTextColor: '#111318',
            primaryBorderColor: '#93C5FD',
            lineColor: '#2563EB',
            secondaryColor: '#F3F4F6',
            tertiaryColor: '#EFF6FF',
            edgeLabelBackground: '#FFFFFF',
          },
    });

    if (!chart) return;

    const trimmed = chart.trim();
    const cacheKey = `${isDark ? 'd' : 'l'}:${trimmed}`;
    const cachedSvg = MERMAID_SVG_CACHE.get(cacheKey);
    if (cachedSvg) {
      setError(null);
      setSvgContent(cachedSvg);
      setScale(DEFAULT_SCALE);
      setPan({ x: 0, y: 0 });
      return;
    }

    let active = true;
    const renderDiagram = async () => {
      try {
        setError(null);
        const uid = `mermaid-svg-${Math.random().toString(36).slice(2, 9)}`;
        const { svg } = await mermaid.render(uid, trimmed);
        if (active) {
          MERMAID_SVG_CACHE.set(cacheKey, svg);
          if (MERMAID_SVG_CACHE.size > MAX_CACHED_SVGS) {
            const firstKey = MERMAID_SVG_CACHE.keys().next().value;
            MERMAID_SVG_CACHE.delete(firstKey);
          }
          setSvgContent(svg);
          setScale(DEFAULT_SCALE);
          setPan({ x: 0, y: 0 });
        }
      } catch (err) {
        if (active) {
          console.warn('Mermaid render error:', err);
          setSvgContent('');
          setError('Diagram syntax could not be rendered.');
        }
      }
    };

    renderDiagram();
    return () => {
      active = false;
    };
  }, [chart, isDark]);

  // Highlight selected class node inside SVG and smoothly center viewport onto it
  useEffect(() => {
    const wrapper = svgWrapperRef.current;
    const canvas = canvasRef.current;
    if (!wrapper || !svgContent) return;

    const nodes = Array.from(wrapper.querySelectorAll('g.node'));
    let matchedEl = null;
    const targetName = (selectedNodeName || '').trim();

    nodes.forEach((n) => {
      const label = extractClassNameFromNode(n);
      const isMatch = Boolean(targetName && label && label === targetName);
      n.classList.toggle('mermaid-node-selected', isMatch);
      if (isMatch) matchedEl = n;
    });

    if (matchedEl && canvas) {
      const raf = requestAnimationFrame(() => {
        const canvasRect = canvas.getBoundingClientRect();
        const nodeRect = matchedEl.getBoundingClientRect();
        if (!canvasRect.width || !nodeRect.width) return;
        const dx = canvasRect.left + canvasRect.width / 2 - (nodeRect.left + nodeRect.width / 2);
        const dy = canvasRect.top + canvasRect.height / 2 - (nodeRect.top + nodeRect.height / 2);
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
          setPan((prev) => ({ x: Math.round(prev.x + dx), y: Math.round(prev.y + dy) }));
        }
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [svgContent, selectedNodeName, fullscreen]);

  // Non-passive wheel handler for smooth mouse-wheel zoom + touchpad pinch/two-finger pan
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    const handleWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();

      const isPinch = e.ctrlKey || e.metaKey;
      const hasHorizontalSwipe = Math.abs(e.deltaX) > 0 && !isPinch;

      if (hasHorizontalSwipe || e.shiftKey) {
        // Trackpad two-finger pan
        setPan((prev) => ({
          x: prev.x - e.deltaX,
          y: prev.y - e.deltaY,
        }));
        return;
      }

      // Smooth cursor-anchored zoom (mouse wheel or trackpad pinch)
      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - (rect.left + rect.width / 2);
      const cursorY = e.clientY - (rect.top + rect.height / 2);

      const oldScale = scaleRef.current;
      const intensity = isPinch ? 0.012 : 0.0018;
      const factor = Math.exp(-e.deltaY * intensity);
      const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, +(oldScale * factor).toFixed(3)));
      if (nextScale === oldScale) return;

      const ratio = nextScale / oldScale;
      const curPan = panRef.current;
      const nextPan = {
        x: cursorX - (cursorX - curPan.x) * ratio,
        y: cursorY - (cursorY - curPan.y) * ratio,
      };
      setScale(nextScale);
      setPan(nextPan);
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [fullscreen, svgContent]);

  const handlePointerDown = useCallback((e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    movedDuringDragRef.current = false;
    // Allow direct click events to reach SVG nodes without being hijacked by pointer capture
    if (!(e.target instanceof Element && e.target.closest('g.node'))) {
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist: Math.max(dist, 1), startScale: scaleRef.current };
      setDragging(false);
    } else if (activePointersRef.current.size === 1) {
      setDragging(true);
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        panX: panRef.current.x,
        panY: panRef.current.y,
      };
    }
  }, []);

  const handlePointerMove = useCallback((e) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      movedDuringDragRef.current = true;
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const ratio = dist / pinchStartRef.current.dist;
      const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, +(pinchStartRef.current.startScale * ratio).toFixed(3)));
      setScale(nextScale);
      return;
    }

    if (activePointersRef.current.size === 1 && dragging) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      if (Math.hypot(dx, dy) > 5) {
        movedDuringDragRef.current = true;
      }
      if (movedDuringDragRef.current) {
        setPan({
          x: dragStartRef.current.panX + dx,
          y: dragStartRef.current.panY + dy,
        });
      }
    }
  }, [dragging]);

  const handlePointerUp = useCallback((e) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (activePointersRef.current.size === 0) {
      setDragging(false);
    }
  }, []);

  const handleSvgClick = useCallback(
    (e) => {
      if (!onNodeSelect || movedDuringDragRef.current) return;
      const nodeEl = e.target instanceof Element ? e.target.closest('g.node') : null;
      if (!nodeEl) return;
      const clsName = extractClassNameFromNode(nodeEl);
      if (clsName) onNodeSelect(clsName);
    },
    [onNodeSelect]
  );

  const handleCopy = () => {
    navigator?.clipboard?.writeText(chart || '').catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const resetView = () => {
    setScale(DEFAULT_SCALE);
    setPan({ x: 0, y: 0 });
  };

  const inner = (
    <Card
      className={`overflow-hidden flex flex-col border-[var(--border-strong)] ${
        fullscreen ? 'w-full h-full rounded-[14px]' : ''
      }`}
    >
      <div className="px-5 py-3.5 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[17px] font-semibold text-[var(--text-primary)]">{title}</h3>
            {headerExtra}
          </div>
          <p className="text-[12.5px] text-[var(--text-muted)]">
            {onNodeSelect ? 'Click any class node to inspect · ' : ''}
            Scroll or pinch to zoom · Drag or swipe to pan{fullscreen ? ' · Press Esc to exit' : ''}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[12.5px] font-mono font-semibold text-[var(--accent-ink)] mr-1 tabular">
            {Math.round(scale * 100)}%
          </span>
          {/* Zoom In (+) on the left, Zoom Out (-) on the right */}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setScale((s) => Math.min(MAX_SCALE, +(s + 0.2).toFixed(2)))}
            title="Zoom in"
            aria-label="Zoom in"
          >
            <ZoomIn className="w-4 h-4" strokeWidth={1.75} />
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setScale((s) => Math.max(MIN_SCALE, +(s - 0.2).toFixed(2)))}
            title="Zoom out"
            aria-label="Zoom out"
          >
            <ZoomOut className="w-4 h-4" strokeWidth={1.75} />
          </Button>
          <Button size="sm" variant="secondary" onClick={resetView} title="Reset view" aria-label="Reset view">
            <RotateCcw className="w-4 h-4" strokeWidth={1.75} />
          </Button>
          <Button size="sm" variant="secondary" onClick={handleCopy}>
            {copied ? (
              <Check key="check" className="check-pop w-4 h-4 text-[var(--positive)]" strokeWidth={2} />
            ) : (
              <Copy className="w-4 h-4" strokeWidth={1.75} />
            )}
            <span className="stable-label">
              <span className={!copied ? '' : 'invisible'}>Copy</span>
              <span className={copied ? '' : 'invisible'}>Copied</span>
            </span>
          </Button>
          <Button
            size="sm"
            variant={fullscreen ? 'primary' : 'accent'}
            onClick={() => setFullscreen((f) => !f)}
            title={fullscreen ? 'Exit fullscreen (Esc)' : 'Open fullscreen'}
            aria-label={fullscreen ? 'Exit fullscreen' : 'Open fullscreen'}
          >
            {fullscreen ? (
              <>
                <Minimize2 className="w-4 h-4" strokeWidth={1.75} />
                <span className="hidden sm:inline">Exit</span>
              </>
            ) : (
              <Maximize2 className="w-4 h-4" strokeWidth={1.75} />
            )}
          </Button>
        </div>
      </div>

      <div
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative overflow-hidden bg-[var(--bg-canvas)] select-none flex items-center justify-center ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        } ${fullscreen ? 'flex-1' : minHeightClass}`}
        style={{
          touchAction: 'none',
          backgroundImage: 'radial-gradient(var(--dot-grid) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
      >
        {error ? (
          <div className="p-6 max-w-2xl w-full space-y-3">
            <p className="text-[14px] text-[var(--negative-ink)]">{error}</p>
            <pre className="p-4 rounded-[8px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12.5px] font-mono text-[var(--text-primary)] overflow-auto max-h-80">
              {chart}
            </pre>
          </div>
        ) : svgContent ? (
          <div
            ref={svgWrapperRef}
            onClick={handleSvgClick}
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
              transformOrigin: 'center center',
              transition: dragging ? 'none' : 'transform 110ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            dangerouslySetInnerHTML={{ __html: svgContent }}
            className={`mermaid-canvas-transform p-8 [&_svg]:max-w-none [&_svg]:h-auto ${
              onNodeSelect ? 'mermaid-interactive' : ''
            }`}
          />
        ) : (
          <div className="flex items-center gap-3 text-[14px] font-mono text-[var(--text-muted)]">
            <QueuedThinkingOrb size={32} label="Rendering diagram" />
            <span>Rendering diagram...</span>
          </div>
        )}
      </div>
    </Card>
  );

  if (fullscreen) {
    return createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="fixed inset-0 z-[110] p-4 sm:p-6 flex items-center justify-center backdrop-blur-sm"
        style={{ backgroundColor: 'var(--bg-overlay)' }}
        onClick={() => setFullscreen(false)}
      >
        <div
          ref={fullscreenRef}
          tabIndex={-1}
          className="w-full h-full max-w-[98vw] max-h-[96vh]"
          onClick={(e) => e.stopPropagation()}
        >
          {inner}
        </div>
      </div>,
      document.body
    );
  }

  return inner;
});

export default MermaidViewer;
