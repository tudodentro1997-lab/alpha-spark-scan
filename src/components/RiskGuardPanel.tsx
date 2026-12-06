import { useState, useEffect } from "react";
import { Shield, AlertCircle, TrendingDown, Info, Zap } from "lucide-react";
import { authFetch, getApiBaseUrl } from "@/lib/exchange-hub-api";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

interface RiskStatus {
  dailyPnl: number;
  pnlPercentage: number;
  consecutiveLosses: number;
  tradesToday: number;
  isPaused: boolean;
  pauseReason: string | null;
  resumeTime: string | null;
  limits: {
    dailyLossLimitPct: number;
    maxConsecutiveLosses: number;
    maxTradesPerDay: number;
  };
}

export function RiskGuardPanel() {
  const { t } = useI18n();
  const [status, setStatus] = useState<RiskStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchStatus = async () => {
    try {
      const res = await authFetch(`${getApiBaseUrl()}/bot/risk`);
      const data = await res.json();
      if (data.success) {
        setStatus(data);
      }
    } catch (err) {
      console.error("Erro ao carregar Risk Guard:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 30000); // Atualiza a cada 30s
    return () => clearInterval(interval);
  }, []);

  if (loading || !status || !status.limits) return null;

  const isCritical = status.pnlPercentage <= -(status.limits?.dailyLossLimitPct || 3) * 0.8;
  const isCircuitBreakerActive = status.isPaused === true;
  const pauseStateKnown = typeof status.isPaused === 'boolean';

  return (
    <div className={cn(
      "glass-premium p-6 border-l-4 transition-all duration-500",
      isCircuitBreakerActive ? "border-l-destructive bg-destructive/5" : 
      isCritical ? "border-l-warning bg-warning/5" : "border-l-white/20 bg-white/[0.02]"
    )}>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className={cn(
            "p-2 rounded-xl",
            isCircuitBreakerActive ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"
          )}>
            <Shield size={20} />
          </div>
          <div>
            <h3 className="text-sm font-black text-white uppercase tracking-widest">Risk Guard Alpha</h3>
            <p className="text-[10px] text-white/40 font-bold uppercase tracking-tighter">Proteção Institucional Ativa</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
           {isCircuitBreakerActive ? (
             <div className="px-3 py-1 rounded-full bg-destructive/20 border border-destructive/30 flex items-center gap-2 animate-pulse">
                <AlertCircle size={12} className="text-destructive" />
                <span className="text-[9px] font-black text-destructive uppercase">CIRCUIT BREAKER ATIVADO</span>
             </div>
           ) : (
             <div className="px-3 py-1 rounded-full bg-white/5 border border-white/15 flex items-center gap-2">
                <Info size={12} className="text-white/60" />
                <span className="text-[9px] font-black text-white/70 uppercase">{pauseStateKnown ? 'Sem pausa informada' : 'Estado não confirmado'}</span>
             </div>
           )}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        {/* PnL Diário */}
        <div className="bg-black/20 p-3 rounded-xl border border-white/5">
           <p className="text-[9px] font-black text-white/40 uppercase mb-1">PnL Diário (Limite {status.limits.dailyLossLimitPct}%)</p>
           <div className="flex items-end gap-2">
              <span className={cn(
                "text-xl font-black number-mono",
                status.dailyPnl >= 0 ? "text-success" : "text-destructive"
              )}>
                {status.dailyPnl >= 0 ? "+" : ""}{status.dailyPnl.toFixed(2)}%
              </span>
           </div>
           <div className="w-full h-1 bg-white/5 rounded-full mt-2 overflow-hidden">
              <div 
                className={cn("h-full transition-all duration-1000", status.dailyPnl >= 0 ? "bg-success" : "bg-destructive")}
                style={{ width: `${Math.min(100, Math.abs(status.pnlPercentage / status.limits.dailyLossLimitPct * 100))}%` }}
              />
           </div>
        </div>

        {/* Perdas Consecutivas */}
        <div className="bg-black/20 p-3 rounded-xl border border-white/5">
           <p className="text-[9px] font-black text-white/40 uppercase mb-1">Losses Seguidos ({status.limits.maxConsecutiveLosses})</p>
           <div className="flex items-center gap-1 mt-1">
              {[...Array(status.limits.maxConsecutiveLosses)].map((_, i) => (
                <div 
                  key={i} 
                  className={cn(
                    "w-3 h-3 rounded-sm border transition-all",
                    i < status.consecutiveLosses ? "bg-destructive border-destructive" : "bg-white/5 border-white/10"
                  )} 
                />
              ))}
              <span className="ml-2 text-xs font-black text-white/60">{status.consecutiveLosses} / {status.limits.maxConsecutiveLosses}</span>
           </div>
        </div>

        {/* Trades Hoje */}
        <div className="bg-black/20 p-3 rounded-xl border border-white/5">
           <p className="text-[9px] font-black text-white/40 uppercase mb-1">Trades Hoje (Max {status.limits.maxTradesPerDay})</p>
           <div className="flex items-center gap-2">
              <Zap size={14} className={status.tradesToday >= status.limits.maxTradesPerDay ? "text-warning" : "text-primary"} />
              <span className="text-xl font-black text-white number-mono">{status.tradesToday}</span>
              <span className="text-[10px] font-bold text-white/20 uppercase">Executados</span>
           </div>
        </div>

        {/* Status Bot */}
        <div className="bg-black/20 p-3 rounded-xl border border-white/5 flex flex-col justify-center">
           <p className="text-[9px] font-black text-white/40 uppercase mb-1">Próximo Reset</p>
           <div className="flex items-center gap-2">
              <Info size={12} className="text-white/40" />
              <span className="text-xs font-black text-white/80">00:00 UTC</span>
           </div>
        </div>
      </div>

      {isCircuitBreakerActive && (
        <div className="p-4 bg-destructive/10 border border-destructive/20 rounded-xl flex items-start gap-4">
          <AlertCircle size={20} className="text-destructive shrink-0 mt-1" />
          <div>
            <p className="text-xs font-black text-white uppercase mb-1">Pausa de Segurança Ativada</p>
            <p className="text-[11px] text-destructive font-bold leading-relaxed">
              Motivo: {status.pauseReason || "Limite de risco atingido."}
            </p>
            {status.resumeTime && (
              <p className="text-[10px] text-white/40 mt-2 font-black uppercase">
                O bot voltará a operar em: <span className="text-white">{status.resumeTime}</span>
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
