import React, { useMemo } from 'react';

interface TechWorldMapProps {
  /** Tab index used to shift/parallax the background (0..n) */
  rotationIndex?: number;
  /** Total number of tabs — used to compute shift */
  total?: number;
}

/**
 * TechWorldMap
 * Futuristic dotted Andros logo background that shifts as the user
 * navigates between tabs. Pure SVG, no extra deps.
 */
export const TechWorldMap: React.FC<TechWorldMapProps> = ({
  rotationIndex = 0,
  total = 7,
}) => {
  // Parallax shift based on active tab
  const shiftOffset = (rotationIndex / Math.max(total, 1)) * 360;

  const distToSegment = (x: number, y: number, x1: number, y1: number, x2: number, y2: number) => {
    const A = x - x1;
    const B = y - y1;
    const C = x2 - x1;
    const D = y2 - y1;

    const dot = A * C + B * D;
    const lenSq = C * C + D * D;
    let param = -1;
    if (lenSq !== 0) param = dot / lenSq;

    let xx, yy;
    if (param < 0) {
      xx = x1;
      yy = y1;
    } else if (param > 1) {
      xx = x2;
      yy = y2;
    } else {
      xx = x1 + param * C;
      yy = y1 + param * D;
    }

    const dx = x - xx;
    const dy = y - yy;
    return Math.sqrt(dx * dx + dy * dy);
  };

  const isDotInAndros = (x: number, y: number) => {
    // 1. Check A logo (centered around X: 800, Y: 240)
    // Left slanted bar: y in [120, 350], slope -0.85, x_ref = 800 + (y - 120) * -0.85
    if (y >= 120 && y <= 350) {
      const xRefLeft = 800 + (y - 120) * -0.85;
      if (Math.abs(x - xRefLeft) < 18) return true;
    }
    // Right slanted bar: y in [210, 350], slope 0.85, x_ref = 860 + (y - 210) * 0.85
    if (y >= 210 && y <= 350) {
      const xRefRight = 860 + (y - 210) * 0.85;
      if (Math.abs(x - xRefRight) < 18) return true;
    }
    // Middle slanted bar: y in [250, 350], slope -0.85, x_ref = 840 + (y - 250) * -0.85
    if (y >= 250 && y <= 350) {
      const xRefMiddle = 840 + (y - 250) * -0.85;
      if (Math.abs(x - xRefMiddle) < 16) return true;
    }

    // 2. Check "ANDROS" letters (centered around X: 800, Y: 460)
    if (y >= 420 && y <= 500) {
      const xStart = 500;
      const xEnd = 1100;
      if (x >= xStart && x <= xEnd) {
        const idx = Math.floor((x - xStart) / 100); // 0 to 5
        const cx = xStart + idx * 100 + 50;
        const cy = 460;
        const dx = x - cx;
        const dy = y - cy;
        
        const thickness = 5.5;
        const checkSegments = (segs: [number, number, number, number][]) => {
          for (const s of segs) {
            if (distToSegment(dx, dy, s[0], s[1], s[2], s[3]) < thickness) return true;
          }
          return false;
        };

        if (idx === 0) { // A
          return checkSegments([
            [-18, 30, 0, -30],
            [0, -30, 18, 30],
            [-9, 5, 9, 5]
          ]);
        }
        if (idx === 1) { // N
          return checkSegments([
            [-18, -30, -18, 30],
            [18, -30, 18, 30],
            [-18, -30, 18, 30]
          ]);
        }
        if (idx === 2) { // D
          return checkSegments([
            [-18, -30, -18, 30],
            [-18, -30, 6, -30],
            [-18, 30, 6, 30],
            [6, -30, 18, -15],
            [18, -15, 18, 15],
            [18, 15, 6, 30]
          ]);
        }
        if (idx === 3) { // R
          return checkSegments([
            [-18, -30, -18, 30],
            [-18, -30, 12, -30],
            [12, -30, 18, -15],
            [18, -15, 12, 0],
            [12, 0, -18, 0],
            [0, 0, 18, 30]
          ]);
        }
        if (idx === 4) { // O
          return checkSegments([
            [-12, -30, 12, -30],
            [-12, 30, 12, 30],
            [-18, -20, -18, 20],
            [18, -20, 18, 20],
            [-18, -20, -12, -30],
            [12, -30, 18, -20],
            [-18, 20, -12, 30],
            [12, 30, 18, 20]
          ]);
        }
        if (idx === 5) { // S
          return checkSegments([
            [-12, -30, 18, -30],
            [-18, -30, -18, 0],
            [-18, 0, 18, 0],
            [18, 0, 18, 30],
            [-18, 30, 12, 30]
          ]);
        }
      }
    }

    // 3. Subtext: "INTELIGÊNCIA • ESTRATÉGIA • RESULTADOS" representation
    if (y >= 558 && y <= 562) {
      if ((x >= 450 && x <= 610) || (x >= 670 && x <= 930) || (x >= 990 && x <= 1150)) {
        return true;
      }
    }

    return false;
  };

  const dots = useMemo(() => {
    const out: { x: number; y: number; bright: number; size: number }[] = [];
    const W = 1600;
    const H = 800;
    // Lower step size for higher resolution details
    const stepX = 9;
    const stepY = 9;

    for (let y = 0; y < H; y += stepY) {
      for (let x = 0; x < W; x += stepX) {
        if (isDotInAndros(x, y)) {
          const bright = 0.45 + Math.random() * 0.55;
          const size = Math.random() < 0.05 ? 2.5 : 1.35;
          out.push({ x, y, bright, size });
        }
      }
    }
    return out;
  }, []);

  const hubs = useMemo(
    () => [
      { x: 800, y: 120, label: 'APEX' },    // Apex of Left Diagonal Bar
      { x: 605, y: 350, label: 'L_BASE' },  // Base of Left Diagonal Bar
      { x: 860, y: 210, label: 'R_TOP' },   // Top of Right Diagonal Bar
      { x: 980, y: 350, label: 'R_BASE' },  // Base of Right Diagonal Bar
      { x: 755, y: 350, label: 'M_BASE' },  // Base of Middle Diagonal Bar
    ],
    []
  );

  return (
    <div className="fixed inset-0 -z-0 pointer-events-none overflow-hidden select-none">
      {/* Radial vignette */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,#0B0F14_85%)]" />

      {/* Top scan glow */}
      <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[1200px] h-[600px] bg-primary/[0.06] blur-[140px] rounded-full" />

      {/* Parallax shifted logo */}
      <div
        className="absolute inset-0 flex items-center justify-center transition-transform [transition-duration:1400ms] [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]"
        style={{
          transform: `translate3d(${-shiftOffset * 0.15}px, 0, 0)`,
          opacity: 0.45,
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

          {/* Concentric blueprint target circles */}
          {[150, 300, 450, 600].map((r) => (
            <circle key={`rad-${r}`} cx="800" cy="300" r={r} stroke="#00FF9C" strokeOpacity="0.03" fill="none" strokeWidth="1" strokeDasharray="4 8" />
          ))}

          {/* Crosshairs */}
          <line x1="800" y1="0" x2="800" y2="800" stroke="#00FF9C" strokeOpacity="0.04" strokeDasharray="4 4" />
          <line x1="0" y1="300" x2="1600" y2="300" stroke="#00FF9C" strokeOpacity="0.04" strokeDasharray="4 4" />

          {/* Logo dots */}
          {dots.map((d, i) => (
            <circle
              key={i}
              cx={d.x}
              cy={d.y}
              r={d.size}
              fill="#00FF9C"
              fillOpacity={d.bright * 0.45}
            />
          ))}

          {/* Connection arcs between logo vertices */}
          {hubs.map((a, i) =>
            hubs.slice(i + 1).map((b, j) => {
              const mx = (a.x + b.x) / 2;
              const my = (a.y + b.y) / 2 - 80;
              return (
                <path
                  key={`arc-${i}-${j}`}
                  d={`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`}
                  stroke="#00FF9C"
                  strokeWidth="0.8"
                  strokeOpacity="0.2"
                  fill="none"
                />
              );
            })
          )}

          {/* Pulsing vertices */}
          {hubs.map((h, i) => (
            <g key={`hub-${i}`}>
              <circle cx={h.x} cy={h.y} r="22" fill="url(#hubGlow)">
                <animate attributeName="r" values="14;28;14" dur={`${3 + (i % 3)}s`} repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.8;0.2;0.8" dur={`${3 + (i % 3)}s`} repeatCount="indefinite" />
              </circle>
              <circle cx={h.x} cy={h.y} r="3" fill="#00FF9C" />
            </g>
          ))}
        </svg>
      </div>

      {/* Horizontal HUD scan line */}
      <div
        className="absolute left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-primary/40 to-transparent"
        style={{ animation: 'twm-scan 8s linear infinite', top: 0 }}
      />

      {/* Corner brackets */}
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
