import { useEffect, useRef, useState } from 'react';

export function RadarInstrument() {
  const ref = useRef<HTMLDivElement>(null);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    let visible = typeof IntersectionObserver === 'undefined';
    const update = () => setRunning(visible && !document.hidden);
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); });
    if (ref.current) observer?.observe(ref.current);
    document.addEventListener('visibilitychange', update);
    update();
    return () => { observer?.disconnect(); document.removeEventListener('visibilitychange', update); };
  }, []);
  return <div ref={ref} aria-hidden="true" className="radar-instrument pointer-events-none absolute -right-1 top-1/2 h-36 w-36 -translate-y-1/2 overflow-hidden rounded-full sm:right-3 sm:h-44 sm:w-44">
    <img src="/brand/nexus-radar-globe.png" alt="" className="absolute inset-0 h-full w-full object-cover" />
    <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full" fill="none">
      <circle cx="100" cy="100" r="73" stroke="#efca70" strokeOpacity=".22" />
      <circle cx="100" cy="100" r="49" stroke="#efca70" strokeOpacity=".2" />
      <path d="M100 10v180M10 100h180" stroke="#efca70" strokeOpacity=".18" />
      {Array.from({ length: 24 }, (_, i) => <path key={i} d="M100 7v5" stroke="#e8c374" strokeOpacity=".65" transform={`rotate(${i * 15} 100 100)`} />)}
    </svg>
    <div data-testid="radar-sweep" className="absolute inset-[8%] rounded-full motion-safe:animate-[spin_14s_linear_infinite]" style={{ animationPlayState: running ? 'running' : 'paused', background: 'conic-gradient(from 0deg, transparent 0deg, transparent 320deg, rgba(255,205,82,0.55) 360deg)' }} />
    <div className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ffe397] shadow-[0_0_12px_#ffdb78]" />
  </div>;
}
