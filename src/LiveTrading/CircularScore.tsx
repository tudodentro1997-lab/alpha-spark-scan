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
  const circumference = radius * 2 * Math.PI;
  const offset = circumference - (score / 100) * circumference;

  const isElite = score >= 90;
  
  const getColor = () => {
    if (isElite) return "url(#gold-gradient)";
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
        isElite ? "bg-[#D4AF37]" : score >= 70 ? "bg-emerald-500" : "bg-red-500"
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
        
        {/* Progress Circle */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={getColor()}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          fill="transparent"
          filter="url(#glow)"
          style={{ 
            transition: 'stroke-dashoffset 1.5s cubic-bezier(0.4, 0, 0.2, 1), stroke 0.5s ease',
          }}
        />
      </svg>
      
      <div className="absolute inset-0 flex flex-col items-center justify-center z-20">
        <div className="flex flex-col items-center">
            <span className={cn(
              "text-5xl font-black font-mono leading-none tracking-tighter",
              isElite ? 'bg-gradient-to-br from-[#D4AF37] via-[#F9E27D] to-[#D4AF37] bg-clip-text text-transparent drop-shadow-[0_0_10px_rgba(212,175,55,0.5)]' : 'text-white'
            )}>
              {score}
            </span>
            <div className="h-[2px] w-8 bg-white/10 my-1" />
            <span className="text-[10px] font-black text-white/40 uppercase tracking-[0.2em]">Alpha Score</span>
        </div>
      </div>
      
      {isElite && (
        <div className="absolute -top-4 right-0 bg-gradient-to-r from-[#D4AF37] to-[#F9E27D] text-black text-[9px] font-black px-3 py-1 rounded-full shadow-[0_10px_20px_rgba(212,175,55,0.4)] animate-bounce border border-white/20">
          ELITE SNIPER
        </div>
      )}
    </div>
  );
};
