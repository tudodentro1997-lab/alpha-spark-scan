import React from 'react';

/**
 * DigitalGlobe Component
 * Renders a stylized, partial digital globe made of 'shining drones' (dots).
 * Positioned for the top-right corner.
 */
export const DigitalGlobe: React.FC = () => {
  // Generate a set of points for a hemisphere
  const dots = [];
  const rows = 12;
  const cols = 24;
  const radius = 200;

  for (let i = 0; i < rows; i++) {
    const lat = (Math.PI / rows) * i - Math.PI / 2;
    for (let j = 0; j < cols; j++) {
      const lon = (2 * Math.PI / cols) * j;
      
      // We only want a portion (top-right focused)
      if (Math.sin(lon) > -0.2 && Math.cos(lat) > 0) {
        const x = radius * Math.cos(lat) * Math.cos(lon) + 250;
        const y = radius * Math.cos(lat) * Math.sin(lon) + 50;
        const opacity = Math.random() * 0.5 + 0.2;
        const size = Math.random() * 2 + 1;
        
        dots.push({ x, y, opacity, size, id: `${i}-${j}` });
      }
    }
  }

  return (
    <div className="absolute top-0 right-0 w-[500px] h-[500px] pointer-events-none opacity-40 overflow-hidden select-none z-0">
      <svg viewBox="0 0 500 500" className="w-full h-full">
        <defs>
          <radialGradient id="droneGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#00FF9C" stopOpacity="1" />
            <stop offset="100%" stopColor="#00FF9C" stopOpacity="0" />
          </radialGradient>
        </defs>
        
        {/* Draw subtle connections/lines */}
        {dots.slice(0, 40).map((dot, idx) => {
          const nextDot = dots[idx + 1];
          if (nextDot && Math.abs(dot.x - nextDot.x) < 40) {
            return (
              <line
                key={`line-${idx}`}
                x1={dot.x} y1={dot.y}
                x2={nextDot.x} y2={nextDot.y}
                stroke="#00FF9C"
                strokeWidth="0.5"
                strokeOpacity="0.1"
              />
            );
          }
          return null;
        })}

        {dots.map((dot) => (
          <g key={dot.id} className="animate-pulse" style={{ animationDelay: `${Math.random() * 3}s`, animationDuration: `${2 + Math.random() * 2}s` }}>
            <circle
              cx={dot.x}
              cy={dot.y}
              r={dot.size}
              fill="#00FF9C"
              fillOpacity={dot.opacity}
            />
            {/* Outer glow for 'drone' effect */}
            <circle
              cx={dot.x}
              cy={dot.y}
              r={dot.size * 3}
              fill="url(#droneGlow)"
              fillOpacity={dot.opacity * 0.5}
            />
          </g>
        ))}
      </svg>
      {/* Intense glow at the very edge */}
      <div className="absolute top-0 right-0 w-64 h-64 bg-primary/10 blur-[120px] rounded-full translate-x-1/2 -translate-y-1/2" />
    </div>
  );
};
