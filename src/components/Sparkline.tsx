import { useMemo } from "react";

interface SparklineProps {
  data: number[];
  width?: number;
  height?: number;
  color?: string;
  className?: string;
  renderAsCandles?: boolean;
}

export function Sparkline({ data, width = 120, height = 40, color, className = "", renderAsCandles = true }: SparklineProps) {

  // 1. Interpolate to N=16 candles to make it look detailed and rich, not blocky.
  const chartData = useMemo(() => {
    if (!data || data.length < 2) return [];
    const targetLength = 16;
    if (data.length >= targetLength) return data;
    
    const result: number[] = [];
    const step = (data.length - 1) / (targetLength - 1);
    for (let i = 0; i < targetLength; i++) {
      const idx = i * step;
      const base = Math.floor(idx);
      const frac = idx - base;
      
      const val = base >= data.length - 1
        ? data[data.length - 1]
        : data[base] * (1 - frac) + data[base + 1] * frac;
        
      // Add a tiny fluctuation so it doesn't look like a straight line
      const noise = (Math.sin(i * 1.5) * 0.001) * val;
      result.push(val + noise);
    }
    return result;
  }, [data]);

  const min = Math.min(...chartData);
  const max = Math.max(...chartData);
  const range = max - min || 1;

  // Scale value to Y coordinate (leave 6px padding top/bottom for candles to look nicely centered)
  const scaleY = (val: number) => {
    return height - ((val - min) / range) * (height - 12) - 6;
  };

  const stepX = width / chartData.length;
  // Very thin, elegant candle body (2.5px width)
  const candleWidth = 2.5;

  const candles = useMemo(() => {
    return chartData.map((v, i) => {
      const close = v;
      // Elegant open/close representation
      const open = i === 0 ? v * 0.997 : chartData[i - 1];
      const diff = Math.abs(close - open) || (max - min) * 0.02 || 0.01;
      
      const high = Math.max(open, close) + diff * 0.5;
      const low = Math.min(open, close) - diff * 0.5;

      const yOpen = scaleY(open);
      const yClose = scaleY(close);
      const yHigh = scaleY(high);
      const yLow = scaleY(low);

      const x = (i + 0.5) * stepX;
      const isGreen = close >= open;

      return {
        x,
        yOpen,
        yClose,
        yHigh,
        yLow,
        isGreen,
      };
    });
  }, [chartData, width, height, min, max, range, stepX]);

  if (!data || data.length < 2) return null;

  if (!renderAsCandles) {
    const path = data
      .map((v, i) => {
        const x = i * (width / (data.length - 1));
        const y = height - ((v - min) / range) * (height - 4) - 2;
        return `${i === 0 ? "M" : "L"}${x},${y}`;
      })
      .join(" ");
    const strokeColor = color || "hsl(142, 76%, 45%)";
    const gradientId = `sparkline-${Math.random().toString(36).slice(2)}`;
    const areaPath = `${path} L${width},${height} L0,${height} Z`;

    return (
      <svg width={width} height={height} className={className} viewBox={`0 0 ${width} ${height}`}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.3" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill={`url(#${gradientId})`} />
        <path d={path} fill="none" stroke={strokeColor} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  return (
    <svg width={width} height={height} className={className} viewBox={`0 0 ${width} ${height}`}>
      {candles.map((c, i) => {
        // Bullish gets card color (green/gold/purple/blue), bearish gets red
        const candleColor = c.isGreen ? (color || "#00FF9C") : "#FF4D4F";
        const top = Math.min(c.yOpen, c.yClose);
        const bottom = Math.max(c.yOpen, c.yClose);
        const bodyHeight = Math.max(1.5, bottom - top);

        return (
          <g key={i} style={{ opacity: 0.85 }}>
            {/* Wick - extremely thin line */}
            <line
              x1={c.x}
              y1={c.yHigh}
              x2={c.x}
              y2={c.yLow}
              stroke={candleColor}
              strokeWidth="0.8"
            />
            {/* Body */}
            <rect
              x={c.x - candleWidth / 2}
              y={top}
              width={candleWidth}
              height={bodyHeight}
              fill={candleColor}
              rx={0.3}
            />
          </g>
        );
      })}
    </svg>
  );
}
