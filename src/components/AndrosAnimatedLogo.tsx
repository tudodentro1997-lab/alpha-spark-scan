import { useEffect, useRef } from 'react';

type Mode = 'metal' | 'particles' | 'energy';
const paths = [
  'M47 15L18 72H36L46 62H38L48 32L47 15Z',
  'M52 22L82 72H62L54 62H62L52 42V22Z',
  'M50 35L54 72H46L50 35Z',
];

export function AndrosAnimatedLogo({ mode, className }: { mode: Mode; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const shapes = paths.map(path => new Path2D(path));
    let seed = 12;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const points: { x: number; y: number; a: number; r: number; d: number }[] = [];
    if (mode === 'particles') for (let i = 0; i < 1400; i++) {
      const x = rand() * 70 + 15, y = rand() * 64 + 12;
      if (shapes.some(shape => ctx.isPointInPath(shape, x, y))) points.push({ x, y, a: rand() * 6.28, r: 35 + rand() * 65, d: rand() });
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0, visible = true, started = performance.now();
    const draw = (now: number) => {
      if (!visible || document.hidden) return;
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(width * dpr), h = Math.round(height * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.setTransform(w / 100, 0, 0, h / 100, 0, 0);
      ctx.clearRect(0, 0, 100, 100);
      const t = reduced.matches ? 3 : (now - started) / 1000;
      if (mode === 'particles') {
        let k = Math.min(1, (t % 7) / 2.6); k = k * k * (3 - 2 * k);
        for (const p of points) {
          const a = p.a + t * .2;
          ctx.fillStyle = `rgba(255,${170 + Math.floor(p.d * 70)},65,${.45 + .5 * Math.sin(t * 2 + p.a) ** 2})`;
          ctx.beginPath(); ctx.arc(p.x * k + (50 + Math.cos(a) * p.r) * (1 - k), p.y * k + (45 + Math.sin(a) * p.r) * (1 - k), .4 + p.d * .32, 0, 6.28); ctx.fill();
        }
      } else {
        const g = ctx.createLinearGradient(18, 15, 82, 72);
        [[0, '#795018'], [.25, '#ffe9a0'], [.48, '#c79435'], [.7, '#fff0b3'], [1, '#90601e']].forEach(([offset, color]) => g.addColorStop(offset as number, color as string));
        for (const shape of shapes) { ctx.fillStyle = g; ctx.shadowColor = '#b98b35'; ctx.shadowBlur = mode === 'energy' ? 5 + 3.5 * Math.sin(t * 2) : 2.5; ctx.fill(shape); ctx.shadowBlur = 0; ctx.strokeStyle = '#e8c26d'; ctx.lineWidth = .35; ctx.stroke(shape); }
        if (mode === 'metal') {
          ctx.save(); const clip = new Path2D(); shapes.forEach(shape => clip.addPath(shape)); ctx.clip(clip);
          const x = -60 + (t % 4) / 4 * 220; const shine = ctx.createLinearGradient(x - 14, 0, x + 14, 0);
          shine.addColorStop(0, 'transparent'); shine.addColorStop(.5, 'rgba(255,255,220,.95)'); shine.addColorStop(1, 'transparent');
          ctx.transform(1, 0, -.45, 1, 0, 0); ctx.fillStyle = shine; ctx.fillRect(x - 15, 0, 30, 100); ctx.restore();
        } else {
          for (const shape of shapes) { ctx.strokeStyle = '#fff0ac'; ctx.lineWidth = 1.1; ctx.setLineDash([9, 80]); ctx.lineDashOffset = -t * 32.5; ctx.shadowColor = '#ffbd38'; ctx.shadowBlur = 7; ctx.stroke(shape); ctx.setLineDash([]); ctx.shadowBlur = 0; }
          for (let i = 0; i < 3; i++) { const r = 39 + (t * 11.5 + i * 16) % 48; ctx.strokeStyle = `rgba(214,168,79,${.12 * (1 - (r - 39) / 48)})`; ctx.lineWidth = .35; ctx.beginPath(); ctx.arc(50, 44, r, 0, 6.28); ctx.stroke(); }
        }
      }
      if (!reduced.matches) frame = requestAnimationFrame(draw);
    };
    const refresh = () => { cancelAnimationFrame(frame); if (visible && !document.hidden) frame = requestAnimationFrame(draw); };
    const observer = new IntersectionObserver(entries => { visible = entries[0]?.isIntersecting ?? false; refresh(); });
    observer.observe(canvas); document.addEventListener('visibilitychange', refresh); reduced.addEventListener('change', refresh);
    refresh();
    return () => { cancelAnimationFrame(frame); observer.disconnect(); document.removeEventListener('visibilitychange', refresh); reduced.removeEventListener('change', refresh); };
  }, [mode]);
  return <canvas ref={ref} className={className} aria-hidden="true" style={{ display: 'block', aspectRatio: '1 / 1' }} />;
}
