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
  const label = "BULLISH"; // Hardcoding for the visual demo like in image
  
  // High quality trend data
  const chartData = [20, 25, 22, 35, 30, 48, 45, 60, 55, 65, 70, 68, 85];

  return (
    <div className="glass-premium p-6 flex flex-col h-full min-h-[440px] relative overflow-hidden group">
      <div className="flex items-center gap-2 mb-8 relative z-10">
         <div className="p-1 px-2 rounded-lg bg-primary/10 border border-primary/20 flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-[#00FF9C] animate-pulse" />
            <h3 className="text-[10px] font-black text-[#00FF9C] uppercase tracking-[0.1em]">TENDÊNCIA MACRO</h3>
         </div>
      </div>

      <div className="flex-1 space-y-4 relative z-10 pt-2">
        <div className="flex items-center gap-4">
          <h2 className="text-5xl font-black tracking-tightest text-primary drop-shadow-[0_0_20px_rgba(0,255,156,0.2)] uppercase">
            {label}
          </h2>
          <TrendingUp size={44} className="text-primary" />
        </div>

        <p className="text-[13px] text-[#8B9CAD] leading-relaxed font-semibold max-w-[280px]">
          Volume institucional crescente com dominância do BTC estável.
        </p>

        <div className="pt-6">
           <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#00FF9C]/10 border border-[#00FF9C]/30 text-[#00FF9C] text-[10px] font-black uppercase tracking-widest shadow-[0_0_15px_rgba(0,255,156,0.1)]">
              RISK: ON
           </div>
        </div>
      </div>

      {/* Large Neon Green Area Background */}
      <div className="absolute bottom-0 left-0 w-full h-[60%] opacity-40 pointer-events-none -mb-2">
         <Sparkline 
           data={chartData} 
           width={500} 
           height={250} 
           color="#00FF9C" 
           className="w-full h-full"
         />
      </div>
    </div>
  );
};
