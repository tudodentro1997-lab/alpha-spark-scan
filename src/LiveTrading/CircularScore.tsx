import React from 'react';
import { cn } from '../lib/utils';

interface CircularScoreProps {
  score: number;
  size?: number;
  strokeWidth?: number;
}

export const CircularScore: React.FC<CircularScoreProps> = ({ 
  score, 
  size = 140, 
  strokeWidth = 12 
}) => {
  const radius = (size - strokeWidth) / 2;
  const strengthLabel = score >= 70 ? "Alta" : score >= 40 ? "Moderada" : "Baixa";

  const getColor = () => {
    if (score >= 70) return "#00FF9C"; // Emerald
    if (score >= 40) return "#F1C40F"; // Yellow
    return "#FF4D4F"; // Red
  };

  return (
    <div className="relative flex items-center justify-center group" style={{ width: size, height: size }}>
      {/* Outer Rotating Ring (Decorative) */}
      <div className="absolute inset-0 rounded-full border border-white/5 animate-[spin_20s_linear_infinite]" />
      <div className="absolute inset-4 rounded-full border border-primary/5 animate-[spin_10s_linear_infinite_reverse]" />
      
      {/* Static Glow */}
      <div className={cn(
        "absolute inset-0 rounded-full blur-2xl opacity-20 transition-all duration-1000",
        score >= 70 ? "bg-emerald-500" : score >= 40 ? "bg-amber-400" : "bg-red-500"
      )} />

      <svg width={size} height={size} className="transform -rotate-90 relative z-10">
        <defs>
          <linearGradient id="gold-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" style={{ stopColor: '#D4AF37', stopOpacity: 1 }} />
            <stop offset="50%" style={{ stopColor: '#F9E27D', stopOpacity: 1 }} />
            <stop offset="100%" style={{ stopColor: '#D4AF37', stopOpacity: 1 }} />
          </linearGradient>
          <filter id="glow">
            <feGaussianBlur stdDeviation="3" result="coloredBlur"/>
            <feMerge>
              <feMergeNode in="coloredBlur"/>
              <feMergeNode in="SourceGraphic"/>
            </feMerge>
          </filter>
        </defs>
        
        {/* Background Circle */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="rgba(255,255,255,0.05)"
          strokeWidth={strokeWidth}
          fill="transparent"
        />
        
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={getColor()}
          strokeWidth={strokeWidth}
          fill="transparent"
          filter="url(#glow)"
        />
      </svg>
      
      <div className="absolute inset-0 flex flex-col items-center justify-center z-20">
        <div className="flex flex-col items-center">
            <span className="text-2xl font-black leading-none text-white">
              {strengthLabel}
            </span>
            <div className="h-[2px] w-8 bg-white/10 my-1" />
            <span className="text-[10px] font-black text-white/40 uppercase tracking-[0.2em]">Confluência técnica</span>
        </div>
      </div>
      
    </div>
  );
};
