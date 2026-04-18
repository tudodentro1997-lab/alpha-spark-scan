import React from 'react';
import { TrendingUp, TrendingDown, Minus, ShieldCheck, ShieldAlert } from 'lucide-react';
import { Sparkline } from './Sparkline';

interface MacroTrendCardProps {
  trend: 'bullish' | 'bearish' | 'neutral';
  description: string;
}

export const MacroTrendCard: React.FC<MacroTrendCardProps> = ({ trend, description }) => {
  const isUp = trend === 'bullish';
  const isDown = trend === 'bearish';

  const color = isUp ? "#00FF9C" : isDown ? "#FF4D4F" : "#F1C40F";
  const label = trend.toUpperCase();
  
  // Mock history for the big trend sparkline
  const chartData = isUp ? [20, 25, 22, 35, 30, 48, 45, 60] : isDown ? [60, 55, 58, 45, 48, 30, 32, 20] : [30, 32, 28, 35, 33, 38, 33];

  return (
    <div className="glass-premium p-6 flex flex-col h-full min-h-[420px] relative overflow-hidden group">
      <div className="flex items-center gap-2 mb-8 border-b border-white/5 pb-4 relative z-10">
         <div className="w-1.5 h-4 bg-primary rounded-full shadow-[0_0_10px_rgba(0,255,156,0.5)]" />
         <h3 className="text-[11px] font-black text-muted-foreground uppercase tracking-[0.2em]">Tendência Macro</h3>
      </div>

      <div className="flex-1 space-y-4 relative z-10 pt-4">
        <div className="flex items-center gap-4">
          <h2 className={`text-4xl font-black tracking-tighter ${
            isUp ? "text-primary drop-shadow-[0_0_15px_rgba(0,255,156,0.3)]" : 
            isDown ? "text-destructive drop-shadow-[0_0_15px_rgba(255,77,79,0.3)]" : 
            "text-amber-400"
          }`}>
            {label}
          </h2>
          {isUp ? <TrendingUp size={36} className="text-primary" /> : isDown ? <TrendingDown size={36} className="text-destructive" /> : <Minus size={36} className="text-amber-400" />}
        </div>

        <p className="text-sm text-muted-foreground/80 leading-relaxed font-medium">
          {description}
        </p>

        <div className="pt-6">
           <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[10px] font-black uppercase tracking-widest ${
             isUp ? "bg-primary/10 border-primary/30 text-primary" : "bg-amber-400/10 border-amber-400/30 text-amber-400"
           }`}>
              {isUp ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
              RISK: {isUp ? "ON" : "WATCH"}
           </div>
        </div>
      </div>

      {/* Large Background Sparkline */}
      <div className="absolute bottom-0 left-0 w-full h-1/2 opacity-30 pointer-events-none group-hover:opacity-50 transition-opacity">
         <Sparkline 
           data={chartData} 
           width={400} 
           height={200} 
           color={color} 
           className="w-full h-full"
         />
      </div>
    </div>
  );
};
