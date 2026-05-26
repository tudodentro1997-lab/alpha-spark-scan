import React, { useMemo } from 'react';

interface TechWorldMapProps {
  /** Tab index used to rotate the globe (0..n) */
  rotationIndex?: number;
  /** Total number of tabs — used to compute rotation step */
  total?: number;
}

/**
 * TechWorldMap
 * Futuristic dotted world map background that rotates as the user
 * navigates between tabs. Pure SVG, no extra deps.
 */
export const TechWorldMap: React.FC<TechWorldMapProps> = ({
  rotationIndex = 0,
  total = 7,
}) => {
  // Rotate the longitude offset based on which tab is active.
  // Each tab shifts the world by a fixed slice — feels like scrolling around the globe.
  const lonOffset = (rotationIndex / Math.max(total, 1)) * 360;

  const dots = useMemo(() => {
    const out: { x: number; y: number; bright: number; size: number }[] = [];
    const W = 1600;
    const H = 800;
    const stepX = 14;
    const stepY = 14;

    // Rough land-mass mask: returns true if (lon,lat) is "land".
    // Hand-tuned ellipses approximating continents on an equirectangular map.
    const isLand = (lonDeg: number, latDeg: number) => {
      const lon = lonDeg; // -180..180
      const lat = latDeg; // -90..90

      // North America
      if (lon > -130 && lon < -55 && lat > 15 && lat < 70) {
        const cx = -100, cy = 45;
        if (((lon - cx) ** 2) / (40 * 40) + ((lat - cy) ** 2) / (28 * 28) < 1) return true;
      }
      // Central + South America
      if (lon > -82 && lon < -34 && lat > -55 && lat < 12) {
        const cx = -60, cy = -15;
        if (((lon - cx) ** 2) / (22 * 22) + ((lat - cy) ** 2) / (38 * 38) < 1) return true;
      }
      // Greenland
      if (lon > -55 && lon < -20 && lat > 60 && lat < 82) return Math.random() > 0.3;
      // Europe
      if (lon > -10 && lon < 40 && lat > 36 && lat < 70) {
        const cx = 15, cy = 52;
        if (((lon - cx) ** 2) / (28 * 28) + ((lat - cy) ** 2) / (18 * 18) < 1) return true;
      }
      // Africa
      if (lon > -18 && lon < 52 && lat > -35 && lat < 37) {
        const cx = 18, cy = 2;
        if (((lon - cx) ** 2) / (28 * 28) + ((lat - cy) ** 2) / (35 * 35) < 1) return true;
      }
      // Middle East / Asia
      if (lon > 35 && lon < 145 && lat > 5 && lat < 70) {
        const cx = 90, cy = 45;
        if (((lon - cx) ** 2) / (55 * 55) + ((lat - cy) ** 2) / (25 * 25) < 1) return true;
      }
      // India
      if (lon > 68 && lon < 90 && lat > 8 && lat < 32) return true;
      // Southeast Asia / Indonesia
      if (lon > 95 && lon < 145 && lat > -10 && lat < 20) return Math.random() > 0.35;
      // Australia
      if (lon > 112 && lon < 155 && lat > -40 && lat < -10) {
        const cx = 134, cy = -25;
        if (((lon - cx) ** 2) / (22 * 22) + ((lat - cy) ** 2) / (15 * 15) < 1) return true;
      }
      // Antarctica strip
      if (lat < -65) return Math.random() > 0.4;
      return false;
    };

    for (let y = 0; y < H; y += stepY) {
      for (let x = 0; x < W; x += stepX) {
        const lon = (x / W) * 360 - 180;
        const lat = 90 - (y / H) * 180;
        if (isLand(lon, lat)) {
          const bright = 0.35 + Math.random() * 0.55;
          const size = Math.random() < 0.04 ? 2.2 : 1.1;
          out.push({ x, y, bright, size });
        }
      }
    }
    return out;
  }, []);

  // A few pulsing "data hubs"
  const hubs = useMemo(
    () => [
      { x: 380, y: 280, label: 'NYC' },
      { x: 780, y: 260, label: 'LDN' },
      { x: 1180, y: 320, label: 'TYO' },
      { x: 1320, y: 540, label: 'SYD' },
      { x: 480, y: 540, label: 'SAO' },
      { x: 880, y: 380, label: 'DXB' },
    ],
    []
  );

  return (
    <div className="fixed inset-0 -z-0 pointer-events-none overflow-hidden select-none">
      {/* Radial vignette */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,#0B0F14_85%)]" />

      {/* Top scan glow */}
      <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[1200px] h-[600px] bg-primary/[0.06] blur-[140px] rounded-full" />

      {/* The rotating world */}
      <div
        className="absolute inset-0 flex items-center justify-center transition-transform [transition-duration:1400ms] [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]"
        style={{
          transform: `translate3d(${-lonOffset * 1.2}px, 0, 0)`,
          opacity: 0.55,
        }}
      >
        <svg
          viewBox="0 0 1600 800"
          className="w-[180vw] max-w-none h-auto"
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            <radialGradient id="hubGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#00FF9C" stopOpacity="0.9" />
              <stop offset="60%" stopColor="#00FF9C" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#00FF9C" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="meridian" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#00FF9C" stopOpacity="0" />
              <stop offset="50%" stopColor="#00FF9C" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#00FF9C" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Latitude grid */}
          {[100, 200, 300, 400, 500, 600, 700].map((y) => (
            <line key={`lat-${y}`} x1="0" y1={y} x2="1600" y2={y} stroke="#00FF9C" strokeOpacity="0.05" strokeDasharray="2 6" />
          ))}
          {/* Longitude grid */}
          {Array.from({ length: 13 }).map((_, i) => {
            const x = (i / 12) * 1600;
            return <line key={`lon-${i}`} x1={x} y1="0" x2={x} y2="800" stroke="url(#meridian)" strokeOpacity="0.6" />;
          })}

          {/* Land dots */}
          {dots.map((d, i) => (
            <circle
              key={i}
              cx={d.x}
              cy={d.y}
              r={d.size}
              fill="#00FF9C"
              fillOpacity={d.bright * 0.55}
            />
          ))}

          {/* Connection arcs between hubs */}
          {hubs.map((a, i) =>
            hubs.slice(i + 1).map((b, j) => {
              const mx = (a.x + b.x) / 2;
              const my = (a.y + b.y) / 2 - 80;
              return (
                <path
                  key={`arc-${i}-${j}`}
                  d={`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`}
                  stroke="#00FF9C"
                  strokeWidth="0.6"
                  strokeOpacity="0.18"
                  fill="none"
                />
              );
            })
          )}

          {/* Pulsing data hubs */}
          {hubs.map((h, i) => (
            <g key={`hub-${i}`}>
              <circle cx={h.x} cy={h.y} r="22" fill="url(#hubGlow)">
                <animate attributeName="r" values="14;28;14" dur={`${3 + (i % 3)}s`} repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.9;0.3;0.9" dur={`${3 + (i % 3)}s`} repeatCount="indefinite" />
              </circle>
              <circle cx={h.x} cy={h.y} r="3" fill="#00FF9C" />
            </g>
          ))}
        </svg>
      </div>

      {/* Horizontal scan line */}
      <div
        className="absolute left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-primary/40 to-transparent"
        style={{ animation: 'twm-scan 7s linear infinite', top: 0 }}
      />

      {/* HUD corner brackets */}
      <div className="absolute top-4 left-4 w-8 h-8 border-l border-t border-primary/30" />
      <div className="absolute top-4 right-4 w-8 h-8 border-r border-t border-primary/30" />
      <div className="absolute bottom-4 left-4 w-8 h-8 border-l border-b border-primary/30" />
      <div className="absolute bottom-4 right-4 w-8 h-8 border-r border-b border-primary/30" />

      <style>{`
        @keyframes twm-scan {
          0% { transform: translateY(0); opacity: 0; }
          10% { opacity: 1; }
          90% { opacity: 1; }
          100% { transform: translateY(100vh); opacity: 0; }
        }
      `}</style>
    </div>
  );
};
