import { type RiskLevel } from "@/lib/crypto-data";
import { Shield, ShieldAlert, ShieldCheck } from "lucide-react";

interface RiskIndicatorProps {
  level: RiskLevel;
}

export function RiskIndicator({ level }: RiskIndicatorProps) {
  const config = {
    Baixo: { icon: ShieldCheck, color: "text-success", label: "Risco Baixo" },
    Médio: { icon: Shield, color: "text-warning", label: "Risco Médio" },
    Alto: { icon: ShieldAlert, color: "text-destructive", label: "Risco Alto" },
  };

  const { icon: Icon, color, label } = config[level];

  return (
    <div className={`flex items-center gap-1.5 text-xs ${color}`}>
      <Icon size={14} />
      <span>{label}</span>
    </div>
  );
}
