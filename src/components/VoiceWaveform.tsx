import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Mic, MicOff, Square } from 'lucide-react';

export type JarvisVisualState =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'success'
  | 'error';

interface VoiceWaveformProps {
  state: JarvisVisualState;
  audioLevel: number; // 0..1 live microphone RMS level
  speechPulse?: number; // timestamp updated on real speech boundary events
  statusDetail?: string;
  isLight?: boolean;
  onToggleMic?: () => void;
  onStopSpeaking?: () => void;
}

const STATE_LABELS: Record<JarvisVisualState, string> = {
  idle: 'Standing by',
  listening: 'Listening to microphone',
  processing: 'Processing command',
  speaking: 'Speaking response',
  success: 'Command completed',
  error: 'Attention required',
};

const STATE_HINTS: Record<JarvisVisualState, string> = {
  idle: 'Click orb to speak',
  listening: 'Click orb to stop',
  processing: 'Working...',
  speaking: 'Click orb to stop speaking',
  success: 'Ready for next command',
  error: 'Click orb to try again',
};

export function VoiceWaveform({
  state,
  audioLevel,
  speechPulse = 0,
  statusDetail,
  isLight = false,
  onToggleMic,
  onStopSpeaking,
}: VoiceWaveformProps) {
  const orbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Refs prevent RAF teardown/recreation on every audio frame
  const stateRef = useRef<JarvisVisualState>(state);
  const audioLevelRef = useRef(audioLevel);
  const lastBoundaryAtRef = useRef(0);
  const smoothedAmpRef = useRef(0.08);
  const phaseRef = useRef(0);
  const stateEnteredAtRef = useRef(performance.now());
  const drawFrameRef = useRef<(() => void) | null>(null);

  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  useEffect(() => {
    if (stateRef.current !== state) {
      stateRef.current = state;
      stateEnteredAtRef.current = performance.now();
    } else {
      stateRef.current = state;
    }
    drawFrameRef.current?.();
  }, [state]);

  useEffect(() => {
    audioLevelRef.current = audioLevel;
    if (reducedMotion) {
      drawFrameRef.current?.();
    }
  }, [audioLevel, reducedMotion]);

  useEffect(() => {
    if (speechPulse > 0) {
      lastBoundaryAtRef.current = performance.now();
    }
  }, [speechPulse]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    const orbCanvas = orbCanvasRef.current;
    const waveCanvas = waveCanvasRef.current;
    if (!orbCanvas || !waveCanvas) return;
    const orbCtx = orbCanvas.getContext('2d');
    const waveCtx = waveCanvas.getContext('2d');
    if (!orbCtx || !waveCtx) return;

    let rafId = 0;
    let lastTs = performance.now();

    const drawOrb = (
      now: number,
      curState: JarvisVisualState,
      amp: number,
      phase: number,
    ) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = orbCanvas.clientWidth || 80;
      const h = orbCanvas.clientHeight || 80;
      if (orbCanvas.width !== w * dpr || orbCanvas.height !== h * dpr) {
        orbCanvas.width = w * dpr;
        orbCanvas.height = h * dpr;
      }

      orbCtx.save();
      orbCtx.scale(dpr, dpr);
      orbCtx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;
      const baseR = Math.min(w, h) * 0.29;
      const elapsedInState = Math.max(0, (now - stateEnteredAtRef.current) / 1000);

      // Ambient outer glow
      const glowRadius = baseR * (1.75 + amp * 0.45);
      const aura = orbCtx.createRadialGradient(cx, cy, baseR * 0.35, cx, cy, glowRadius);
      if (curState === 'error') {
        aura.addColorStop(0, 'rgba(244, 63, 94, 0.34)');
        aura.addColorStop(0.6, 'rgba(244, 63, 94, 0.10)');
        aura.addColorStop(1, 'rgba(244, 63, 94, 0)');
      } else if (curState === 'speaking') {
        aura.addColorStop(0, 'rgba(34, 211, 238, 0.32)');
        aura.addColorStop(0.55, 'rgba(16, 185, 129, 0.16)');
        aura.addColorStop(1, 'rgba(16, 185, 129, 0)');
      } else if (curState === 'success') {
        aura.addColorStop(0, 'rgba(52, 211, 153, 0.42)');
        aura.addColorStop(0.6, 'rgba(16, 185, 129, 0.16)');
        aura.addColorStop(1, 'rgba(16, 185, 129, 0)');
      } else {
        const alphaScale = curState === 'idle' ? 0.55 : 1;
        aura.addColorStop(0, `rgba(16, 185, 129, ${(0.28 * alphaScale).toFixed(2)})`);
        aura.addColorStop(0.6, `rgba(34, 211, 238, ${(0.1 * alphaScale).toFixed(2)})`);
        aura.addColorStop(1, 'rgba(16, 185, 129, 0)');
      }
      orbCtx.fillStyle = aura;
      orbCtx.beginPath();
      orbCtx.arc(cx, cy, glowRadius, 0, Math.PI * 2);
      orbCtx.fill();

      // Fluid Siri-inspired organic energy lobes
      const layers =
        curState === 'error'
          ? [
              { color: 'rgba(244, 63, 94, 0.38)', freqA: 2, freqB: 4, speed: 0.7, offset: 0 },
              { color: 'rgba(251, 113, 133, 0.25)', freqA: 3, freqB: 5, speed: -0.5, offset: 1.8 },
            ]
          : [
              { color: 'rgba(16, 185, 129, 0.42)', freqA: 3, freqB: 5, speed: 1.0, offset: 0 },
              { color: 'rgba(34, 211, 238, 0.32)', freqA: 4, freqB: 3, speed: -0.85, offset: 2.1 },
              { color: 'rgba(110, 231, 183, 0.22)', freqA: 2, freqB: 6, speed: 0.65, offset: 4.2 },
            ];

      orbCtx.save();
      orbCtx.globalCompositeOperation = isLight ? 'source-over' : 'lighter';
      const steps = 44;
      const breathe = curState === 'idle' ? Math.sin(phase * 0.45) * 1.1 : 0;

      for (const layer of layers) {
        orbCtx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const theta = (i / steps) * Math.PI * 2;
          const wobble = reducedMotion
            ? 0
            : (Math.sin(theta * layer.freqA + phase * layer.speed + layer.offset) * 0.6 +
                Math.cos(theta * layer.freqB - phase * layer.speed * 0.8 + layer.offset) * 0.4) *
              (1.2 + amp * 6.5);
          const r = baseR + breathe + amp * 4.5 + wobble;
          const x = cx + Math.cos(theta) * r;
          const y = cy + Math.sin(theta) * r;
          if (i === 0) orbCtx.moveTo(x, y);
          else orbCtx.lineTo(x, y);
        }
        orbCtx.closePath();
        orbCtx.fillStyle = layer.color;
        orbCtx.fill();
      }
      orbCtx.restore();

      // State-specific precision accents
      if (curState === 'processing' && !reducedMotion) {
        orbCtx.strokeStyle = 'rgba(52, 211, 153, 0.72)';
        orbCtx.lineWidth = 1.6;
        orbCtx.lineCap = 'round';
        orbCtx.beginPath();
        orbCtx.arc(cx, cy, baseR + 7, phase * 1.9, phase * 1.9 + Math.PI * 0.75);
        orbCtx.stroke();

        orbCtx.strokeStyle = 'rgba(34, 211, 238, 0.65)';
        orbCtx.beginPath();
        orbCtx.arc(cx, cy, baseR + 10.5, -phase * 1.4, -phase * 1.4 + Math.PI * 0.55);
        orbCtx.stroke();

        // Orbiting light particles
        for (let p = 0; p < 4; p++) {
          const angle = phase * 1.6 + (p * Math.PI) / 2;
          const pr = baseR + 8.8;
          const px = cx + Math.cos(angle) * pr;
          const py = cy + Math.sin(angle) * pr;
          orbCtx.fillStyle = p % 2 === 0 ? 'rgba(52, 211, 153, 0.9)' : 'rgba(34, 211, 238, 0.9)';
          orbCtx.beginPath();
          orbCtx.arc(px, py, 1.7, 0, Math.PI * 2);
          orbCtx.fill();
        }
      } else if (curState === 'listening' && !reducedMotion) {
        const ringR = baseR + 4 + audioLevelRef.current * 11;
        orbCtx.strokeStyle = `rgba(16, 185, 129, ${(0.28 + audioLevelRef.current * 0.55).toFixed(2)})`;
        orbCtx.lineWidth = 1.4;
        orbCtx.beginPath();
        orbCtx.arc(cx, cy, ringR, 0, Math.PI * 2);
        orbCtx.stroke();
      } else if (curState === 'success') {
        const progress = reducedMotion ? 0.6 : Math.min(1, elapsedInState / 1.1);
        const pulseR = baseR + progress * 14;
        const alpha = Math.max(0, 1 - progress) * 0.65;
        orbCtx.strokeStyle = `rgba(52, 211, 153, ${alpha.toFixed(2)})`;
        orbCtx.lineWidth = 1.8;
        orbCtx.beginPath();
        orbCtx.arc(cx, cy, pulseR, 0, Math.PI * 2);
        orbCtx.stroke();
      } else if (curState === 'error') {
        const progress = reducedMotion ? 0.5 : Math.min(1, elapsedInState / 1.3);
        const pulseR = baseR + 4 + progress * 8;
        const alpha = Math.max(0.15, (1 - progress) * 0.65);
        orbCtx.strokeStyle = `rgba(244, 63, 94, ${alpha.toFixed(2)})`;
        orbCtx.lineWidth = 1.6;
        orbCtx.beginPath();
        orbCtx.arc(cx, cy, pulseR, 0, Math.PI * 2);
        orbCtx.stroke();
      }

      // Crisp inner rim
      orbCtx.strokeStyle =
        curState === 'error'
          ? 'rgba(244, 63, 94, 0.5)'
          : curState === 'speaking'
            ? 'rgba(34, 211, 238, 0.5)'
            : 'rgba(16, 185, 129, 0.45)';
      orbCtx.lineWidth = 1;
      orbCtx.beginPath();
      orbCtx.arc(cx, cy, baseR, 0, Math.PI * 2);
      orbCtx.stroke();

      orbCtx.restore();
    };

    const drawWaveform = (curState: JarvisVisualState, amp: number, phase: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = waveCanvas.clientWidth || 240;
      const h = waveCanvas.clientHeight || 40;
      if (waveCanvas.width !== w * dpr || waveCanvas.height !== h * dpr) {
        waveCanvas.width = w * dpr;
        waveCanvas.height = h * dpr;
      }

      waveCtx.save();
      waveCtx.scale(dpr, dpr);
      waveCtx.clearRect(0, 0, w, h);

      const midY = h / 2;
      const maxWaveH = h * 0.42;

      const ribbons =
        curState === 'error'
          ? [
              { freq: 2.2, speed: 0.9, shift: 0, alpha: 0.72, width: 1.8, c1: '#F43F5E', c2: '#FB7185' },
              { freq: 3.4, speed: -0.7, shift: 1.6, alpha: 0.35, width: 1.2, c1: '#FB7185', c2: '#FDA4AF' },
            ]
          : [
              { freq: 2.4, speed: 1.15, shift: 0, alpha: 0.85, width: 1.9, c1: '#10B981', c2: '#22D3EE' },
              { freq: 3.6, speed: -0.85, shift: 1.9, alpha: 0.52, width: 1.4, c1: '#34D399', c2: '#06B6D4' },
              { freq: 1.6, speed: 0.65, shift: 3.4, alpha: 0.28, width: 1.1, c1: '#6EE7B7', c2: '#67E8F9' },
            ];

      const points = 64;
      for (const ribbon of ribbons) {
        const grad = waveCtx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, 'rgba(16, 185, 129, 0)');
        grad.addColorStop(0.18, ribbon.c1);
        grad.addColorStop(0.55, ribbon.c2);
        grad.addColorStop(0.84, ribbon.c1);
        grad.addColorStop(1, 'rgba(34, 211, 238, 0)');

        waveCtx.save();
        waveCtx.globalAlpha = curState === 'idle' ? ribbon.alpha * 0.5 : ribbon.alpha;
        waveCtx.strokeStyle = grad;
        waveCtx.lineWidth = ribbon.width;
        waveCtx.beginPath();

        for (let i = 0; i <= points; i++) {
          const norm = i / points;
          const x = norm * w;
          // Smooth window tapering to 0 at edges
          const envelope = Math.pow(Math.sin(norm * Math.PI), 1.4);
          let yOffset = 0;

          if (reducedMotion) {
            yOffset =
              Math.sin(norm * Math.PI * ribbon.freq * 2 + ribbon.shift) *
              envelope *
              maxWaveH *
              (curState === 'idle' ? 0.12 : 0.45);
          } else {
            const waveVal =
              Math.sin(norm * Math.PI * ribbon.freq * 2 + phase * ribbon.speed + ribbon.shift) * 0.68 +
              Math.sin(norm * Math.PI * (ribbon.freq * 1.7) - phase * ribbon.speed * 0.6 + ribbon.shift) * 0.32;
            yOffset = waveVal * envelope * maxWaveH * amp;
          }

          const y = midY + yOffset;
          if (i === 0) waveCtx.moveTo(x, y);
          else waveCtx.lineTo(x, y);
        }
        waveCtx.stroke();
        waveCtx.restore();
      }

      waveCtx.restore();
    };

    const renderFrame = (now = performance.now()) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const curState = stateRef.current;
      let targetAmp = 0.08;
      let speed = 1.4;

      if (curState === 'listening') {
        const mic = audioLevelRef.current;
        targetAmp = Math.min(1, 0.22 + mic * 1.25);
        speed = 3.4 + mic * 2.2;
      } else if (curState === 'processing') {
        targetAmp = 0.34;
        speed = 3.8;
      } else if (curState === 'speaking') {
        const sinceBoundary = now - lastBoundaryAtRef.current;
        const wordPulse = sinceBoundary < 260 ? (1 - sinceBoundary / 260) * 0.42 : 0;
        const cadence = 0.36 + 0.18 * Math.abs(Math.sin(phaseRef.current * 1.1));
        targetAmp = Math.min(0.95, cadence + wordPulse);
        speed = 3.1;
      } else if (curState === 'success') {
        targetAmp = 0.28;
        speed = 1.8;
      } else if (curState === 'error') {
        targetAmp = 0.24;
        speed = 1.6;
      } else {
        targetAmp = 0.09;
        speed = 1.1;
      }

      if (!reducedMotion) {
        phaseRef.current += dt * speed;
      }
      // Smoothly interpolate amplitude so transitions are liquid
      const lerpFactor = reducedMotion ? 1 : 1 - Math.pow(0.0015, dt);
      smoothedAmpRef.current += (targetAmp - smoothedAmpRef.current) * lerpFactor;

      drawOrb(now, curState, smoothedAmpRef.current, phaseRef.current);
      drawWaveform(curState, smoothedAmpRef.current, phaseRef.current);
    };

    drawFrameRef.current = () => renderFrame(performance.now());

    if (reducedMotion) {
      renderFrame(performance.now());
      return;
    }

    const tick = (now: number) => {
      if (!document.hidden) {
        renderFrame(now);
      }
      rafId = requestAnimationFrame(tick);
    };

    const handleVisibility = () => {
      if (!document.hidden) {
        lastTs = performance.now();
        renderFrame(lastTs);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isLight, reducedMotion]);

  const handleOrbClick = () => {
    if (state === 'speaking') {
      onStopSpeaking?.();
      return;
    }
    if (state === 'processing') return;
    onToggleMic?.();
  };

  const orbActionLabel =
    state === 'speaking'
      ? 'Stop Jarvis speaking'
      : state === 'listening'
        ? 'Stop microphone listening'
        : state === 'processing'
          ? 'Processing command'
          : 'Activate microphone';

  return (
    <div className="flex items-center gap-4 min-h-[76px]">
      {/* Integrated Circular Energy Orb + Mic / Stop Control */}
      <div className="relative h-20 w-20 shrink-0 flex items-center justify-center">
        <canvas
          ref={orbCanvasRef}
          aria-hidden="true"
          className="h-20 w-20 block pointer-events-none"
        />
        <button
          type="button"
          onClick={handleOrbClick}
          disabled={state === 'processing'}
          aria-label={orbActionLabel}
          title={STATE_HINTS[state]}
          className={`absolute h-10 w-10 rounded-full flex items-center justify-center transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 active:scale-95 disabled:cursor-wait ${
            state === 'error'
              ? 'bg-rose-500/20 text-rose-300 border border-rose-400/45 hover:bg-rose-500/30'
              : state === 'speaking'
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50 hover:bg-cyan-500/30'
                : state === 'listening'
                  ? 'bg-emerald-500 text-[#05110B] border border-emerald-300 shadow-sm hover:bg-emerald-400'
                  : state === 'success'
                    ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/60 hover:bg-emerald-500/35'
                    : isLight
                      ? 'bg-white/90 text-emerald-700 border border-emerald-500/40 hover:bg-emerald-50'
                      : 'bg-[#08120E]/90 text-emerald-300 border border-emerald-400/40 hover:border-emerald-300 hover:text-white'
          }`}
        >
          {state === 'speaking' ? (
            <Square className="h-4 w-4 fill-current" />
          ) : state === 'listening' ? (
            <MicOff className="h-4 w-4" />
          ) : state === 'success' ? (
            <Check className="h-4 w-4" />
          ) : state === 'error' ? (
            <AlertCircle className="h-4 w-4" />
          ) : (
            <Mic className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* State Readout + Fluid Ribbon Waveform */}
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`font-medium truncate ${
                state === 'error'
                  ? 'text-rose-400'
                  : state === 'speaking'
                    ? 'text-cyan-300'
                    : state === 'listening' || state === 'success'
                      ? 'text-emerald-400'
                      : isLight
                        ? 'text-slate-700'
                        : 'text-slate-200'
              }`}
            >
              {STATE_LABELS[state]}
            </span>
            {statusDetail && (
              <>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-slate-400 truncate">{statusDetail}</span>
              </>
            )}
          </div>
          <span className="text-[11px] text-slate-500 whitespace-nowrap">
            {STATE_HINTS[state]}
          </span>
        </div>

        <canvas
          ref={waveCanvasRef}
          aria-label={`Voice interface waveform: ${state}`}
          className="h-10 w-full block"
        />
      </div>
    </div>
  );
}
