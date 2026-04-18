import React from 'react';

interface CircularScoreProps {
  score: number;
  size?: number;
  strokeWidth?: number;
}

export const CircularScore: React.FC<CircularScoreProps> = ({ 
  score, 
  size = 120, 
  strokeWidth = 10 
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

  const getShadow = () => {
    if (isElite) return "drop-shadow(0 0 8px rgba(212, 175, 55, 0.4))";
    if (score >= 70) return "drop-shadow(0 0 8px rgba(0, 255, 156, 0.4))";
    return "none";
  };

  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="transform -rotate-90">
        <defs>
          <linearGradient id="gold-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" style={{ stopColor: '#D4AF37', stopOpacity: 1 }} />
            <stop offset="50%" style={{ stopColor: '#F9E27D', stopOpacity: 1 }} />
            <stop offset="100%" style={{ stopColor: '#D4AF37', stopOpacity: 1 }} />
          </linearGradient>
        </defs>
        
        {/* Background Circle */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="#1F2937"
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
          style={{ 
            transition: 'stroke-dashoffset 0.8s ease-out, stroke 0.3s ease',
            filter: getShadow()
          }}
        />
      </svg>
      
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-4xl font-black font-mono leading-none ${isElite ? 'bg-gradient-to-br from-[#D4AF37] via-[#F9E27D] to-[#D4AF37] bg-clip-text text-transparent' : 'text-white'}`}>
          {score}
        </span>
        <span className="text-[9px] font-bold text-gray-500 uppercase tracking-widest mt-1">Confidence</span>
      </div>
      
      {isElite && (
        <div className="absolute -top-1 right-2 bg-gradient-to-r from-[#D4AF37] to-[#F9E27D] text-black text-[8px] font-black px-1.5 py-0.5 rounded-full shadow-lg animate-bounce">
          ELITE
        </div>
      )}
    </div>
  );
};
