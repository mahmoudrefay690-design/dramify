import { useEffect, useMemo, useState } from 'react';

const KEY = 'dramify.sound';

/** Sound preference is stored locally; sound is off until the user unmutes it. */
export function useSound() {
  const [muted, setMutedState] = useState(() => localStorage.getItem(KEY) !== 'on');
  const setMuted = (fn) => {
    setMutedState((m) => {
      const next = typeof fn === 'function' ? fn(m) : fn;
      localStorage.setItem(KEY, next ? 'off' : 'on');
      return next;
    });
  };
  return [muted, setMuted];
}

/** Synthesised with WebAudio, so no audio files are needed. Silent if audio is unavailable. */
export function playTone(kind) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const seq = kind === 'win' ? [523, 659, 784, 1046] : kind === 'miss' ? [330, 262] : [880];
    seq.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = kind === 'miss' ? 'sawtooth' : 'triangle';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.12);
      g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + i * 0.12 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.12 + 0.22);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.12);
      o.stop(ctx.currentTime + i * 0.12 + 0.25);
    });
    setTimeout(() => ctx.close().catch(() => {}), 1200);
  } catch { /* audio not available */ }
}

/** Gold confetti burst. Respects reduced-motion by skipping the animation entirely. */
export function Confetti({ count = 70 }) {
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const pieces = useMemo(() => Array.from({ length: count }, (_, i) => ({
    left: Math.random() * 100,
    delay: Math.random() * 0.6,
    dur: 2 + Math.random() * 1.6,
    color: ['#f7d774', '#e7b75a', '#fff3b0', '#8b5cf6', '#e5484d', '#3ecf8e'][i % 6],
    rot: Math.random() * 360,
  })), [count]);
  const [show, setShow] = useState(true);
  useEffect(() => { const t = setTimeout(() => setShow(false), 3600); return () => clearTimeout(t); }, []);
  if (reduce || !show) return null;
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <i key={i} style={{ left: `${p.left}%`, background: p.color, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, transform: `rotate(${p.rot}deg)` }} />
      ))}
    </div>
  );
}
