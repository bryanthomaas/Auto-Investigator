import React, { useEffect, useRef, useState } from 'react';
import mermaid from 'mermaid';
import { Copy, Check, ZoomIn, ZoomOut, RotateCcw, Maximize2, Minimize2 } from 'lucide-react';
import { Button, Card } from '../ui/primitives';

export default function MermaidViewer({ chart, title = 'System architecture flow', minHeightClass = 'h-[560px]' }) {
  const [svgContent, setSvgContent] = useState('');
  const [copied, setCopied] = useState(false);
  const [scale, setScale] = useState(1.25);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [error, setError] = useState(null);

  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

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
      themeVariables: {
        fontFamily: 'Geist, -apple-system, sans-serif',
        fontSize: '15px',
        background: '#FFFFFF',
        primaryColor: '#FFFFFF',
        primaryTextColor: '#171717',
        primaryBorderColor: '#CBD5E1',
        lineColor: '#2563EB',
        secondaryColor: '#F4F4F5',
        tertiaryColor: '#EFF6FF',
        edgeLabelBackground: '#FFFFFF',
      },
    });

    if (!chart) return;

    let active = true;
    const renderDiagram = async () => {
      try {
        setError(null);
        const uid = `mermaid-svg-${Math.random().toString(36).slice(2, 9)}`;
        const { svg } = await mermaid.render(uid, chart.trim());
        if (active) {
          setSvgContent(svg);
          setScale(1.25);
          setPan({ x: 0, y: 0 });
        }
      } catch (err) {
        if (active) {
          console.warn('Mermaid render error:', err);
          setError('Diagram syntax could not be rendered.');
        }
      }
    };

    renderDiagram();
    return () => {
      active = false;
    };
  }, [chart]);

  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handlePointerMove = (e) => {
    if (!dragging) return;
    setPan({
      x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
    });
  };

  const handlePointerUp = () => setDragging(false);

  const handleCopy = () => {
    navigator?.clipboard?.writeText(chart || '').catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const resetView = () => {
    setScale(1.25);
    setPan({ x: 0, y: 0 });
  };

  const inner = (
    <Card className={`overflow-hidden flex flex-col ${fullscreen ? 'w-full h-full rounded-[14px]' : ''}`}>
      <div className="px-5 py-3.5 bg-[#FFFFFF] border-b border-[rgba(23,23,23,0.08)] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[16px] font-medium text-[#171717]">{title}</h3>
          <p className="text-[12px] text-[#737373]">Drag canvas to pan · use zoom controls for large graphs</p>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[12px] font-mono text-[#737373] mr-1 tabular">{Math.round(scale * 100)}%</span>
          <Button size="sm" variant="secondary" onClick={() => setScale((s) => Math.max(0.5, +(s - 0.2).toFixed(2)))} title="Zoom out">
            <ZoomOut className="w-3.5 h-3.5" strokeWidth={1.5} />
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setScale((s) => Math.min(2.6, +(s + 0.2).toFixed(2)))} title="Zoom in">
            <ZoomIn className="w-3.5 h-3.5" strokeWidth={1.5} />
          </Button>
          <Button size="sm" variant="secondary" onClick={resetView} title="Reset view">
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
          </Button>
          <Button size="sm" variant="secondary" onClick={handleCopy}>
            {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" strokeWidth={1.75} /> : <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setFullscreen((f) => !f)} title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}>
            {fullscreen ? <Minimize2 className="w-3.5 h-3.5" strokeWidth={1.5} /> : <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.5} />}
          </Button>
        </div>
      </div>

      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative overflow-hidden bg-[#FAFAFA] select-none flex items-center justify-center ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        } ${fullscreen ? 'flex-1' : minHeightClass}`}
        style={{
          backgroundImage: 'radial-gradient(rgba(23,23,23,0.08) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
      >
        {error ? (
          <div className="p-6 max-w-2xl w-full space-y-3">
            <p className="text-[14px] text-[#DC2626]">{error}</p>
            <pre className="p-4 rounded-[8px] bg-[#FFFFFF] border border-[rgba(23,23,23,0.08)] text-[12px] font-mono text-[#171717] overflow-auto max-h-80">
              {chart}
            </pre>
          </div>
        ) : svgContent ? (
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
              transformOrigin: 'center center',
              transition: dragging ? 'none' : 'transform 140ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            dangerouslySetInnerHTML={{ __html: svgContent }}
            className="p-8 [&_svg]:max-w-none [&_svg]:h-auto"
          />
        ) : (
          <div className="text-[13px] font-mono text-[#737373]">Rendering diagram...</div>
        )}
      </div>
    </Card>
  );

  if (fullscreen) {
    return (
      <div className="fixed inset-0 z-50 bg-[#171717]/40 backdrop-blur-xs p-5 flex items-center justify-center">
        {inner}
      </div>
    );
  }

  return inner;
}
