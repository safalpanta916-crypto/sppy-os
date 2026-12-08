import { useEffect, useRef } from 'react';

interface VoiceWaveformProps {
  state: 'idle' | 'listening' | 'processing' | 'speaking';
  audioLevel: number; // 0..1
}

export function VoiceWaveform({ state, audioLevel }: VoiceWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    const bars = 36;

    const render = () => {
      const dpr = window.devicePixelRatio || 1;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      phaseRef.current += state === 'idle' ? 0.025 : state === 'processing' ? 0.14 : 0.1;

      const barGap = 4;
      const barWidth = Math.max(2, (width - barGap * (bars - 1)) / bars);
      const centerY = height / 2;

      for (let i = 0; i < bars; i++) {
        const norm = i / (bars - 1);
        const envelope = Math.sin(norm * Math.PI);
        let amp = 0.08;

        if (prefersReducedMotion) {
          amp = state === 'idle' ? 0.08 : 0.45 * envelope;
        } else if (state === 'listening') {
          const liveBoost = Math.max(0.18, audioLevel * 1.45);
          amp =
            (0.18 +
              0.65 *
                liveBoost *
                Math.abs(Math.sin(phaseRef.current * 1.3 + i * 0.42))) *
            (0.45 + 0.55 * envelope);
        } else if (state === 'speaking') {
          amp =
            (0.2 +
              0.55 *
                Math.abs(
                  Math.sin(phaseRef.current * 1.15 + i * 0.35) *
                    Math.cos(phaseRef.current * 0.55 - i * 0.18),
                )) *
            (0.4 + 0.6 * envelope);
        } else if (state === 'processing') {
          const wave = Math.sin(phaseRef.current - i * 0.32) * 0.5 + 0.5;
          amp = (0.12 + 0.38 * wave) * (0.4 + 0.6 * envelope);
        } else {
          amp = 0.07 + 0.04 * Math.sin(phaseRef.current + i * 0.25) * envelope;
        }

        const barHeight = Math.max(3, Math.min(height - 6, amp * (height - 8)));
        const x = i * (barWidth + barGap);
        const y = centerY - barHeight / 2;

        if (state === 'speaking') {
          ctx.fillStyle = 'rgba(34, 211, 238, 0.85)';
        } else if (state === 'listening') {
          ctx.fillStyle = 'rgba(16, 185, 129, 0.92)';
        } else if (state === 'processing') {
          ctx.fillStyle = 'rgba(52, 211, 153, 0.72)';
        } else {
          ctx.fillStyle = 'rgba(16, 185, 129, 0.28)';
        }

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 2);
        ctx.fill();
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [state, audioLevel]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={`Voice interface waveform: ${state}`}
      className="h-14 w-full block"
    />
  );
}
