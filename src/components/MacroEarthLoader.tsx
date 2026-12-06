import { useEffect, useRef } from 'react';
import DottedMap from 'dotted-map';

const map = new DottedMap({ height: 60, grid: 'diagonal', projection: { name: 'equirectangular' } });
const points = map.getPoints();
const hubs = [[40.71,-74], [51.5,-0.12], [35.68,139.69], [-23.55,-46.63], [1.35,103.82], [-33.87,151.21], [22.32,114.17], [25.2,55.27], [37.77,-122.42]]
  .map(([lat, lng]) => map.getPin({ lat, lng }));
const routes = [[0,1],[1,2],[0,3],[1,4],[2,5],[3,4],[8,0],[8,2],[6,4],[7,1],[7,4]].map(([from, to]) => {
  const a = hubs[from]; const b = hubs[to];
  return `M ${a.x} ${a.y} Q ${(a.x+b.x)/2} ${Math.min(a.y,b.y)-6} ${b.x} ${b.y}`;
});

export default function MacroEarthLoader() {
  const svgRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = typeof IntersectionObserver === 'undefined';
    const sync = () => {
      if (visible && !document.hidden && !media.matches) svg.unpauseAnimations?.();
      else svg.pauseAnimations?.();
    };
    svg.pauseAnimations?.();
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      sync();
    }, { threshold: 0.01 });
    observer?.observe(svg);
    document.addEventListener('visibilitychange', sync);
    media.addEventListener('change', sync);
    sync();
    return () => { observer?.disconnect(); document.removeEventListener('visibilitychange', sync); media.removeEventListener('change', sync); };
  }, []);

  return <div className="andros-macro-network" aria-hidden="true">
    <svg ref={svgRef} viewBox="0 0 159 60" preserveAspectRatio="xMidYMid slice" focusable="false">
      <defs><radialGradient id="macro-hub-glow"><stop stopColor="#f6d995" stopOpacity=".55"/><stop offset="1" stopColor="#d1a758" stopOpacity="0"/></radialGradient></defs>
      <g fill="#d8b96d" opacity=".65">{points.map((point, index) => <circle key={index} cx={point.x} cy={point.y} r=".19" />)}</g>
      <g fill="none" stroke="#e6c77a" strokeWidth=".12" opacity=".42">{routes.map(route => <path key={route} d={route} />)}</g>
      {routes.map((route, index) => <circle key={route} r=".24" fill="#ffe4a0" opacity=".85"><animateMotion path={route} dur={`${7 + index}s`} repeatCount="indefinite" /></circle>)}
      {hubs.map(({x,y}) => <g key={`${x}-${y}`}><circle cx={x} cy={y} r="2.2" fill="url(#macro-hub-glow)" /><circle cx={x} cy={y} r=".38" fill="#f3d58f" /><circle cx={x} cy={y} r=".7" fill="none" stroke="#e8c97c" strokeWidth=".1"><animate attributeName="r" values=".5;1.5;.5" dur="4s" repeatCount="indefinite" /><animate attributeName="opacity" values=".5;0;.5" dur="4s" repeatCount="indefinite" /></circle></g>)}
    </svg>
  </div>;
}
