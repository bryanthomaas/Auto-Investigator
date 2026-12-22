import React, { useState, useEffect } from 'react';
import Waves from '../reactbits/Waves/Waves';

export default function OceanBackground() {
  const [enableWaves, setEnableWaves] = useState(false);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    try {
      const canvas = document.createElement('canvas');
      if (canvas.getContext('webgl2')) setEnableWaves(true);
    } catch {
      /* solid fallback */
    }
  }, []);

  return (
    <div aria-hidden="true" className="fixed inset-0 pointer-events-none z-0 overflow-hidden bg-[#013CD3]">
      {enableWaves && (
        <Waves
          lineColor="rgba(254, 253, 254, 0.12)"
          backgroundColor="#013CD3"
          accentColor="#C7FC02"
          waveSpeedX={0.004}
          waveSpeedY={0.0025}
          waveAmpX={12}
          waveAmpY={6}
          friction={0.95}
          tension={0.005}
          maxCursorMove={32}
          className="opacity-20"
        />
      )}
    </div>
  );
}
