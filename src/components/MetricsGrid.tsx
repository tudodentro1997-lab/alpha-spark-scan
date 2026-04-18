import React from 'react';
import { type MarketSentiment, formatCurrency } from "@/lib/crypto-data";
import { useI18n } from "@/lib/i18n";
import { Sparkline } from "./Sparkline";
import * as LucideIcons from "lucide-react";

interface MetricsGridProps extends React.HTMLAttributes<HTMLDivElement> {
  sentiment: MarketSentiment;
  proMode: boolean;
  fundingRate?: number | null;
  openInterest?: number | null;
  longShortRatio?: number | null;
  volatilityIndex?: number | null;
}

export const MetricsGrid = React.forwardRef<HTMLDivElement, MetricsGridProps>(
  ({ sentiment, proMode, fundingRate, openInterest, longShortRatio, volatilityIndex, className, ...props }, ref) => {
    const { t } = useI18n();

    const metrics = [
      {
        label: "MÉDIA DE GANÂNCIA",
        value: "57",
        sub: "Ganância",
        icon: LucideIcons.Zap,
        color: "#00FF9C",
        chart: [20, 35, 45, 50, 48, 55, 57],
      },
      {
        label: "DOMINÂNCIA BTC",
        value: "52.4%",
        sub: "Dominância estável",
        icon: LucideIcons.Activity,
        color: "#00D1FF",
        chart: [52.1, 52.4, 52.2, 52.5, 52.4],
      },
      {
        label: "VOLUME 24H",
        value: "$98.50B",
        sub: "Volume institucional",
        icon: LucideIcons.BarChart3,
        color: "#00D1FF",
        chart: [90, 95, 88, 102, 98.5],
      },
      {
        label: "MARKET CAP GLOBAL",
        value: "$2.60T",
        sub: "Capitalização global",
        icon: LucideIcons.Globe,
        color: "#AA80FF",
        chart: [2.5, 2.55, 2.52, 2.6, 2.6],
      },
      {
        label: "LONG/SHORT RATIO",
        value: "0.00",
        sub: "Vendedores dominam",
        icon: LucideIcons.CircleDot,
        color: "#FF4D4F",
        chart: [1.1, 1.05, 1.0, 0.95, 0.9],
      },
      {
        label: "FUNDING RATE MÉDIO",
        value: "1.0000%",
        sub: "Longs pagam",
        icon: LucideIcons.Percent,
        color: "#00FF9C",
        chart: [0.01, 0.009, 0.011, 0.01],
      },
      {
        label: "OPEN INTEREST GLOBAL",
        value: "$18.50B",
        sub: "Interesse aberto total",
        icon: LucideIcons.LayoutGrid,
        color: "#00D1FF",
        chart: [18, 18.5, 18.2, 18.5, 18.5],
      },
      {
        label: "VOLATILIDADE",
        value: "2.34%",
        sub: "Normal",
        icon: LucideIcons.Waves,
        color: "#AA80FF",
        chart: [2.1, 2.5, 2.3, 2.4, 2.34],
      },
    ];

    return (
      <div 
        ref={ref} 
        className={`grid grid-cols-2 lg:grid-cols-4 gap-6 ${className || ""}`}
        {...props}
      >
        {metrics.map((m) => (
          <div
            key={m.label}
            className="glass-premium p-6 relative overflow-hidden group cursor-default min-h-[140px]"
          >
            <div className="relative z-10 flex flex-col h-full">
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2 rounded-xl bg-white/5 border border-white/10 group-hover:border-primary/40 transition-colors">
                   <m.icon size={16} style={{ color: m.color }} />
                </div>
                <span className="text-[10px] font-black text-[#8B9CAD] uppercase tracking-[0.15em]">{m.label}</span>
              </div>
              
              <div className="mt-auto">
                <p className="text-3xl font-black text-white tracking-tightest leading-none mb-1">{m.value}</p>
                <p className="text-[11px] text-[#8B9CAD] font-bold opacity-60 tracking-wide">{m.sub}</p>
              </div>
            </div>

            {/* Premium Blue Sparkline at the bottom area */}
            <div className="absolute bottom-0 left-0 w-full h-[60px] opacity-40 pointer-events-none group-hover:opacity-70 transition-opacity -mb-2">
               <Sparkline 
                data={m.chart} 
                width={300} 
                height={60} 
                color="#00D1FF" 
                className="w-full h-full"
               />
            </div>
          </div>
        ))}
      </div>
    );
  }
);

MetricsGrid.displayName = "MetricsGrid";
