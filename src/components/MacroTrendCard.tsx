import React from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { Sparkline } from './Sparkline';

interface MacroTrendCardProps {
  trend: 'bullish' | 'bearish' | 'neutral';
  description: string;
  compact?: boolean;
}

export const MacroTrendCard: React.FC<MacroTrendCardProps> = ({ trend, description, compact = false }) => {
  const isUp = trend === 'bullish';
  const isDown = trend === 'bearish';
  const color = isUp ? "#00FF9C" : isDown ? "#FF4D4F" : "#F1C40F";
  const label = isUp ? "BULLISH" : isDown ? "BEARISH" : "NEUTRO";
  const Icon = isUp ? TrendingUp : isDown ? TrendingDown : Minus;
  const riskLabel = isUp ? "RISK: ON" : isDown ? "RISK: OFF" : "RISK: NEUTRO";
  const chartData = isUp
    ? [20, 25, 22, 35, 30, 48, 45, 60, 55, 65, 70, 68, 85]
    : isDown
      ? [82, 76, 78, 64, 69, 55, 58, 43, 46, 34, 30, 32, 18]
      : [45, 48, 44, 51, 49, 50, 47, 52, 50, 49, 51, 48, 50];

  if (compact) {
    return (
      <div className="glass-premium p-4 min-h-[158px] relative overflow-hidden">
        <div className="relative z-10 flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1">
              <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ backgroundColor: color }} />
              <h3 className="text-[10px] font-black uppercase tracking-[0.16em]" style={{ color }}>TENDÊNCIA MACRO</h3>
            </div>
            <div className="mt-4 flex items-center gap-3">
              <h2 className="text-3xl font-black text-white tracking-tight uppercase" style={{ color }}>
                {label}
              </h2>
              <Icon size={28} style={{ color }} />
            </div>
          </div>
          <div
            className="shrink-0 rounded-full border px-2.5 py-1 text-[9px] font-black uppercase tracking-widest"
            style={{ color, borderColor: `${color}55`, backgroundColor: `${color}14` }}
          >
            {riskLabel}
          </div>
        </div>

        <p className="relative z-10 mt-3 text-[11px] text-[#8B9CAD]/75 leading-snug line-clamp-2">
          {description}
        </p>

        <div className="absolute bottom-0 left-0 w-full h-[58px] opacity-30 pointer-events-none -mb-3">
          <Sparkline data={chartData} width={360} height={70} color={color} className="w-full h-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="glass-premium p-6 flex flex-col h-full min-h-[320px] relative overflow-hidden group">
      <div className="flex items-center gap-2 mb-8 relative z-10">
        <div className="p-1 px-2 rounded-lg bg-white/5 border border-white/10 flex items-center gap-2">
          <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ backgroundColor: color }} />
          <h3 className="text-[10px] font-black uppercase tracking-[0.1em]" style={{ color }}>TENDÊNCIA MACRO</h3>
        </div>
      </div>

      <div className="flex-1 space-y-4 relative z-10 pt-2">
        <div className="flex items-center gap-4">
          <h2 className="text-5xl font-black tracking-tightest uppercase" style={{ color }}>
            {label}
          </h2>
          <Icon size={44} style={{ color }} />
        </div>

        <p className="text-[13px] text-[#8B9CAD] leading-relaxed font-semibold max-w-[320px]">
          {description}
        </p>

        <div className="pt-4">
          <div
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border text-[10px] font-black uppercase tracking-widest"
            style={{ color, borderColor: `${color}55`, backgroundColor: `${color}14` }}
          >
            {riskLabel}
          </div>
        </div>
      </div>

      <div className="absolute bottom-0 left-0 w-full h-[46%] opacity-35 pointer-events-none -mb-2">
        <Sparkline data={chartData} width={500} height={180} color={color} className="w-full h-full" />
      </div>
    </div>
  );
};
