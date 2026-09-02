import React from 'react';
import { type RiskLevel } from "@/lib/crypto-data";
import { Shield, ShieldAlert, ShieldCheck } from "lucide-react";

interface RiskIndicatorProps extends React.HTMLAttributes<HTMLDivElement> {
  level: RiskLevel;
}

export const RiskIndicator = React.forwardRef<HTMLDivElement, RiskIndicatorProps>(
  ({ level, className, ...props }, ref) => {
    const config = {
      Baixo: { icon: ShieldCheck, color: "text-success", label: "Risco Baixo" },
      Médio: { icon: Shield, color: "text-warning", label: "Risco Médio" },
      Alto: { icon: ShieldAlert, color: "text-destructive", label: "Risco Alto" },
    };

    const { icon: Icon, color, label } = config[level];

    return (
      <div 
        ref={ref}
        className={`flex items-center gap-1.5 text-xs ${color} ${className || ""}`}
        {...props}
      >
        <Icon size={14} />
        <span>{label}</span>
      </div>
    );
  }
);

RiskIndicator.displayName = "RiskIndicator";
