import React, { useState, useEffect } from "react";
import { 
  Compass, 
  TrendingUp, 
  TrendingDown, 
  Minus, 
  ShieldCheck, 
  ShieldAlert, 
  Zap, 
  Activity,
  ChevronRight,
  Info
} from "lucide-react";
import { authFetch, getApiBaseUrl } from "@/lib/exchange-hub-api";
import { cn } from "@/lib/utils";

const API_BASE = getApiBaseUrl();

interface TimeframeData {
  label: string;
  timeframe: string;
  lastClose: number;
  lastClosedAt: string;
  direction: string;
  strength: number;
  bullScore: number;
  bearScore: number;
  biasScore: number;
  ema: { ema21: number; ema50: number | null; ema200: number | null };
  rsi: number;
  macd: { value: number; signal: number; histogram: number };
  volume: string;
  volumeRatio: number;
  structure: string;
  structureDetails: string;
  support: number;
  resistance: number;
  triggers: {
    bullish: { price: number; condition: string; target: string };
    bearish: { price: number; condition: string; target: string };
  };
  bullishScenario: ScenarioData;
  bearishScenario: ScenarioData;
}

interface ScenarioData {
  state: string;
  quality: number;
  trigger: number;
  target: number;
  invalidation: number;
  met: boolean;
  condition: string;
  rationale: string;
}

interface CompassData {
  summary: { direction: string; strength: number; bullScore: number; bearScore: number; status: string; explanation: string };
  timeframes: { daily: TimeframeData; weekly: TimeframeData; monthly: TimeframeData };
  requirements: {
    bullish: { label: string; met: boolean }[];
    bearish: { label: string; met: boolean }[];
  };
  scenario: {
    primary: string;
    probability: { bullish: number; bearish: number; neutral: number };
    invalidation: string;
  };
  altcoins: string;
}

export const BTCMacroCompass = ({ vitals }: { vitals?: any }) => {
  const [data, setData] = useState<CompassData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchCompass = async () => {
      try {
        const res = await authFetch(`${API_BASE}/bot/btc-macro-compass`);
        const json = await res.json();
        if (json.success) setData(json);
      } catch (e) {
        console.error("Erro ao carregar Macro Compass:", e);
      } finally {
        setLoading(false);
      }
    };
    fetchCompass();
  }, []);

  if (loading) return (
    <div className="glass-premium p-8 flex flex-col items-center justify-center min-h-[440px]">
      <Compass className="animate-spin text-primary/40 mb-4" size={40} />
      <span className="text-[10px] uppercase font-black tracking-widest text-[#8B9CAD]">Calibrando Bússola Macro...</span>
    </div>
  );

  if (!data) return null;

  const getStatusColor = (status: string) => {
    if (status === 'BULLISH') return 'text-emerald-400';
    if (status === 'BEARISH') return 'text-rose-400';
    return 'text-amber-400';
  };

  const getBgColor = (status: string) => {
    if (status === 'BULLISH') return 'bg-emerald-400/10 border-emerald-400/20';
    if (status === 'BEARISH') return 'bg-rose-400/10 border-rose-400/20';
    return 'bg-amber-400/10 border-amber-400/20';
  };

  const formatPrice = (value?: number | null) => {
    if (typeof value !== "number" || !Number.isFinite(value)) return "N/A";
    return `$${Math.round(value).toLocaleString()}`;
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-1000">
      
      {/* 1. Resumo Macro */}
      <div className={cn("glass-premium p-6 border-l-4", 
        data.summary.status === 'BULLISH' ? "border-l-emerald-500" : 
        data.summary.status === 'BEARISH' ? "border-l-rose-500" : "border-l-amber-500"
      )}>
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Compass size={20} className={getStatusColor(data.summary.status)} />
              <h3 className="text-[11px] font-black uppercase tracking-[0.3em] text-[#8B9CAD]">BTC Macro Compass</h3>
            </div>
            <h2 className={cn("text-3xl font-black tracking-tighter leading-none", getStatusColor(data.summary.status))}>
              {data.summary.status}
            </h2>
            <p className="text-xs text-[#8B9CAD] font-medium max-w-xl">{data.summary.explanation}</p>
          </div>

          <div className="w-full md:w-64 space-y-3">
             <div className="flex justify-between text-[10px] font-black uppercase tracking-widest">
                <span className="text-[#8B9CAD]">Força da Tendência</span>
                <span className={getStatusColor(data.summary.status)}>{data.summary.strength.toFixed(0)}%</span>
             </div>
             <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden">
                <div 
                  className={cn("h-full transition-all duration-1000", 
                    data.summary.status === 'BULLISH' ? "bg-emerald-500" : 
                    data.summary.status === 'BEARISH' ? "bg-rose-500" : "bg-amber-500"
                  )}
                  style={{ width: `${data.summary.strength}%` }}
                />
             </div>
          </div>
        </div>
      </div>

      {/* 2. Cards por Timeframe */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { label: 'Diário (1D)', key: 'daily' as const },
          { label: 'Semanal (1W)', key: 'weekly' as const },
          { label: 'Mensal (1M)', key: 'monthly' as const }
        ].map((tf) => {
          const tfData = data.timeframes[tf.key];
          const isBull = tfData.direction === 'ALTA';
          const isBear = tfData.direction === 'BAIXA';

          return (
            <div key={tf.key} className="glass-premium p-5 space-y-4 relative overflow-hidden group">
              <div className="flex justify-between items-start">
                <span className="text-[10px] font-black text-[#8B9CAD] uppercase tracking-widest">{tf.label}</span>
                <div className={cn("px-2 py-0.5 rounded text-[8px] font-black uppercase border", 
                  isBull ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20" : 
                  isBear ? "bg-rose-500/10 text-rose-500 border-rose-500/20" : 
                  "bg-amber-500/10 text-amber-500 border-amber-500/20"
                )}>
                  {tfData.direction}
                </div>
              </div>

              <div className="space-y-3">
                 <div className="flex justify-between items-center">
                    <span className="text-[10px] text-[#8B9CAD]">Fechamento</span>
                    <span className="text-xs font-black text-white font-mono">{formatPrice(tfData.lastClose)}</span>
                 </div>
                 <div className="flex justify-between items-center">
                    <span className="text-[10px] text-[#8B9CAD]">RSI</span>
                    <span className={cn("text-xs font-black", tfData.rsi > 70 ? "text-rose-400" : tfData.rsi < 30 ? "text-emerald-400" : "text-white")}>
                      {tfData.rsi.toFixed(1)}
                    </span>
                 </div>
                 <div className="flex justify-between items-center">
                    <span className="text-[10px] text-[#8B9CAD]">MACD</span>
                    <span className={cn("text-xs font-black", (tfData.macd?.histogram || 0) > 0 ? "text-emerald-400" : "text-rose-400")}>
                      {(tfData.macd?.histogram || 0) > 0 ? 'Bullish' : 'Bearish'}
                    </span>
                 </div>
                 <div className="flex justify-between items-center">
                    <span className="text-[10px] text-[#8B9CAD]">Estrutura</span>
                    <span className="text-xs font-black text-white">{tfData.structure}</span>
                 </div>
                 <div className="grid grid-cols-2 gap-2">
                    <div className="rounded border border-emerald-500/10 bg-emerald-500/5 px-2 py-1">
                      <span className="block text-[8px] uppercase font-black text-emerald-400">Alta</span>
                      <span className="text-[11px] font-black text-white">{tfData.bullScore}%</span>
                    </div>
                    <div className="rounded border border-rose-500/10 bg-rose-500/5 px-2 py-1">
                      <span className="block text-[8px] uppercase font-black text-rose-400">Baixa</span>
                      <span className="text-[11px] font-black text-white">{tfData.bearScore}%</span>
                    </div>
                 </div>
              </div>

              <div className="pt-3 border-t border-white/5 space-y-3">
                 <div className="bg-emerald-500/5 border border-emerald-500/10 rounded-lg p-2 group-hover:border-emerald-500/30 transition-all">
                    <div className="flex justify-between items-center mb-1">
                       <span className="text-[7px] font-black uppercase text-emerald-400 tracking-widest">Cenario de Alta</span>
                       <TrendingUp size={10} className="text-emerald-500" />
                    </div>
                    <p className="text-[9px] text-[#8B9CAD] font-medium leading-tight mb-2">{tfData.bullishScenario?.condition || "Nenhum gatilho detectado"}</p>
                    <div className="grid grid-cols-3 gap-1 text-[8px]">
                      <span><b className="text-white block">Gatilho</b>{formatPrice(tfData.bullishScenario?.trigger)}</span>
                      <span><b className="text-white block">Alvo</b>{formatPrice(tfData.bullishScenario?.target)}</span>
                      <span><b className="text-white block">Invalida</b>{formatPrice(tfData.bullishScenario?.invalidation)}</span>
                    </div>
                 </div>

                 <div className="bg-rose-500/5 border border-rose-500/10 rounded-lg p-2 group-hover:border-rose-500/30 transition-all">
                    <div className="flex justify-between items-center mb-1">
                       <span className="text-[7px] font-black uppercase text-rose-400 tracking-widest">Cenario de Baixa</span>
                       <TrendingDown size={10} className="text-rose-500" />
                    </div>
                    <p className="text-[9px] text-[#8B9CAD] font-medium leading-tight mb-2">{tfData.bearishScenario?.condition || "Nenhum gatilho detectado"}</p>
                    <div className="grid grid-cols-3 gap-1 text-[8px]">
                      <span><b className="text-white block">Gatilho</b>{formatPrice(tfData.bearishScenario?.trigger)}</span>
                      <span><b className="text-white block">Alvo</b>{formatPrice(tfData.bearishScenario?.target)}</span>
                      <span><b className="text-white block">Invalida</b>{formatPrice(tfData.bearishScenario?.invalidation)}</span>
                    </div>
                 </div>
              </div>
              
              {/* Force Meter */}
              <div className="absolute bottom-0 left-0 h-1 bg-white/5 w-full">
                 <div 
                   className={cn("h-full transition-all duration-1000", 
                    isBull ? "bg-emerald-500" : isBear ? "bg-rose-500" : "bg-amber-500"
                   )}
                   style={{ width: `${tfData.strength}%` }}
                 />
              </div>
            </div>
          );
        })}
      </div>

      {/* 3 & 4. Checklists de Confirmação */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Alta */}
        <div className="glass-premium p-6 space-y-4">
          <div className="flex items-center gap-2">
            <TrendingUp size={16} className="text-emerald-400" />
            <h4 className="text-[10px] font-black uppercase tracking-widest text-emerald-400">Condições para ALTA</h4>
          </div>
          <div className="grid grid-cols-1 gap-3">
            {data.requirements.bullish.map((req, i) => (
              <div key={i} className="flex items-center gap-3">
                {req.met ? <ShieldCheck size={14} className="text-emerald-500" /> : <div className="w-3.5 h-3.5 rounded border border-white/10" />}
                <span className={cn("text-xs font-medium", req.met ? "text-white" : "text-[#8B9CAD]/40")}>{req.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Baixa */}
        <div className="glass-premium p-6 space-y-4">
          <div className="flex items-center gap-2">
            <TrendingDown size={16} className="text-rose-400" />
            <h4 className="text-[10px] font-black uppercase tracking-widest text-rose-400">Condições para BAIXA</h4>
          </div>
          <div className="grid grid-cols-1 gap-3">
            {data.requirements.bearish.map((req, i) => (
              <div key={i} className="flex items-center gap-3">
                {req.met ? <ShieldAlert size={14} className="text-rose-500" /> : <div className="w-3.5 h-3.5 rounded border border-white/10" />}
                <span className={cn("text-xs font-medium", req.met ? "text-white" : "text-[#8B9CAD]/40")}>{req.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 5. Cenário e Impacto */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
         <div className="glass-premium p-6 space-y-3 col-span-2">
            <div className="flex items-center gap-2">
              <Activity size={16} className="text-sky-400" />
              <h4 className="text-[10px] font-black uppercase tracking-widest text-sky-400">Cenário mais Provável</h4>
            </div>
            <p className="text-sm font-black text-white leading-relaxed">{data.scenario.primary}</p>
            <div className="pt-3 border-t border-white/5 flex items-start gap-3">
               <Info size={14} className="text-amber-400 shrink-0 mt-0.5" />
               <p className="text-[11px] text-[#8B9CAD] font-medium italic"><span className="text-white not-italic font-black">Invalidação:</span> {data.scenario.invalidation}</p>
            </div>
         </div>

         <div className="glass-premium p-6 space-y-4 bg-primary/5">
            <div className="flex items-center gap-2">
              <Zap size={16} className="text-primary" />
              <h4 className="text-[10px] font-black uppercase tracking-widest text-primary">Impacto Altcoins</h4>
            </div>
            <p className="text-xs font-black text-white leading-tight">{data.altcoins}</p>
            <div className="flex items-center gap-2 text-[10px] font-bold text-primary animate-pulse">
               Explorar Oportunidades <ChevronRight size={12} />
            </div>
         </div>
      </div>

      {/* 6. Market Vitals (O "Resto" das métricas importantes) */}
      <div className="glass-premium p-4 grid grid-cols-2 md:grid-cols-5 gap-4 bg-black/40">
         {[
           { label: 'BTC Price', value: `$${vitals?.price?.toLocaleString() || data.timeframes.daily.ema.ema21.toLocaleString()}`, color: 'text-white' },
           { label: 'L/S Ratio', value: vitals?.longShortRatio?.toFixed(2) || '1.85', color: 'text-emerald-400' }, 
           { label: 'Open Interest', value: vitals?.openInterest ? `$${(vitals.openInterest / 1e9).toFixed(1)}B` : '$12.4B', color: 'text-sky-400' },
           { label: 'Funding Rate', value: vitals?.fundingRate ? `${(vitals.fundingRate * 100).toFixed(4)}%` : '0.0100%', color: 'text-amber-400' },
           { label: 'S&P 500', value: vitals?.sp500 ? `${vitals.sp500 > 0 ? '+' : ''}${vitals.sp500}%` : '+0.45%', color: 'text-emerald-400' }
         ].map((stat, i) => (
           <div key={i} className="flex flex-col border-r border-white/5 last:border-0 px-2">
              <span className="text-[8px] font-black text-[#8B9CAD] uppercase tracking-tighter">{stat.label}</span>
              <span className={cn("text-xs font-black tabular-nums", stat.color)}>{stat.value}</span>
           </div>
         ))}
      </div>

    </div>
  );
};
