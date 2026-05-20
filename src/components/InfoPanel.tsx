import React from 'react';
import { cn } from '../lib/utils';
import { TradeSignal } from '../engines/SignalEngine';
import { IndicatorData } from '../engines/IndicatorsEngine';
import { TrendStatus } from '../engines/MultiTimeframeEngine';
import { PressureStatus } from '../engines/OrderFlowEngine';
import { Regimes } from '../engines/VolatilityEngine';
import { MarketRegime } from '../engines/MarketRegimeEngine';
import { CircularScore } from '../LiveTrading/CircularScore';
import { InterpretationEngine } from '../engines/InterpretationEngine';
import { 
  Zap, 
  BarChart3, 
  Activity, 
  ShieldCheck, 
  AlertCircle, 
  TrendingUp, 
  TrendingDown, 
  Minus,
  MessageSquare,
  Trophy,
  ArrowRight
} from 'lucide-react';

interface InfoPanelProps {
  currentSignal: TradeSignal | null;
  trend1h: TrendStatus;
  orderFlow: PressureStatus;
  volatility: Regimes;
  marketRegime: MarketRegime;
  indicators: IndicatorData | null;
  prevIndicators: IndicatorData | null;
  openInterestStatus: 'rising' | 'falling' | 'stable' | null;
  currentClose: number;
  symbol: string;
  isMobile?: boolean;
  className?: string;
}

export const InfoPanel: React.FC<InfoPanelProps> = ({
  currentSignal,
  trend1h,
  orderFlow,
  volatility,
  marketRegime,
  indicators,
  prevIndicators,
  openInterestStatus,
  currentClose,
  symbol,
  isMobile,
  className,
}) => {
  if (!indicators) return null;

  const score = currentSignal?.confidence || 0;
  const isElite = score >= 90;
  const flowStatus = openInterestStatus === 'rising'
    ? 'ACUMULANDO'
    : openInterestStatus === 'falling'
      ? 'DISTRIBUINDO'
      : 'ESTAVEL';
  const volatilityStatus = volatility === 'expanding'
    ? 'EXPANDINDO'
    : volatility === 'contracting'
      ? 'COMPRIMINDO'
      : String(volatility || 'neutra').toUpperCase();

  // Interpretations
  const trendInterp = InterpretationEngine.getTrendInterpretation(trend1h, currentClose, indicators.ema200);
  const rsiInterp = InterpretationEngine.getRSIInterpretation(indicators.rsi);
  const macdInterp = InterpretationEngine.getMACDInterpretation(indicators.macd.histogram);

  const StepItem = ({ step, label, status, icon: Icon, color, description, subValue }: any) => (
    <div className="relative pl-8 pb-6 group">
      {/* Timeline Line */}
      <div className="absolute left-3 top-2 bottom-0 w-[1px] bg-white/5 group-last:hidden" />
      {/* Step Number Dot */}
      <div className={cn(
        "absolute left-0 top-1 w-6 h-6 rounded-lg flex items-center justify-center text-[10px] font-black border transition-all z-10",
        status === 'POSITIVE' || status === 'BULLISH' ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.2)]" :
        status === 'NEGATIVE' || status === 'BEARISH' ? "bg-red-500/10 border-red-500/30 text-red-500" :
        "bg-white/5 border-white/10 text-white/40"
      )}>
        {step}
      </div>
      
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Icon size={12} className="text-white/20" />
            <h4 className="text-[10px] font-black text-white/40 uppercase tracking-widest">{label}</h4>
          </div>
          {subValue && <span className="text-[10px] font-mono font-bold text-white/60">{subValue}</span>}
        </div>
        <div className="flex items-center justify-between">
          <p className={cn("text-[11px] font-black uppercase tracking-tight", color)}>
            {status}
          </p>
        </div>
        <p className="text-[10px] text-white/30 leading-tight">
          {description}
        </p>
      </div>
    </div>
  );

  return (
    <div className={cn(
      "bg-[#0B0F14]/95 backdrop-blur-3xl border border-white/5 text-gray-200 p-6 flex flex-col gap-6 overflow-y-auto scrollbar-hide shadow-2xl relative transition-all",
      isMobile ? "w-full h-full rounded-none" : "w-[360px] h-full rounded-[32px]",
      className
    )}>
      {/* Decorative Scanline */}
      <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.1)_50%),linear-gradient(90deg,rgba(255,0,0,0.02),rgba(0,255,0,0.01),rgba(0,0,255,0.02))] z-50 bg-[length:100%_2px,3px_100%] opacity-20" />
      
      {/* HEADER SECTION - SCORE */}
      <div className="flex flex-col items-center gap-4 text-center relative z-10 pt-2">
        <div className="relative">
          <CircularScore score={score} />
          <div className="absolute -bottom-4 left-1/2 -translate-x-1/2 w-max px-4 py-1 rounded-full bg-secondary border border-white/10 shadow-2xl">
             <span className={cn(
               "text-[10px] font-black uppercase tracking-widest",
               currentSignal?.type === 'LONG' ? 'text-emerald-400' : currentSignal?.type === 'SHORT' ? 'text-red-400' : 'text-white/40'
             )}>
               {currentSignal ? `${currentSignal.type} ATIVO NO TERMINAL` : 'PROCURANDO CONFLUENCIA'}
             </span>
          </div>
        </div>
      </div>

      <div className="mt-8 space-y-2 relative z-10">
        <div className="flex items-center gap-2 mb-4">
           <Zap size={14} className="text-primary" />
           <h3 className="text-[10px] font-black text-white uppercase tracking-[0.3em]">Linha de Decisao</h3>
        </div>

        <StepItem 
          step="01"
          label="Estrutura Macro"
          icon={ShieldCheck}
          status={trendInterp.status}
          color={trendInterp.color}
          description={trendInterp.description}
          subValue={`EMA200: ${indicators.ema200.toFixed(2)}`}
        />

        <StepItem 
          step="02"
          label="Momentum"
          icon={Activity}
          status={rsiInterp.status}
          color={rsiInterp.color}
          description={rsiInterp.description}
          subValue={`RSI: ${indicators.rsi.toFixed(1)}`}
        />

        <StepItem 
          step="03"
          label="Fluxo Real"
          icon={BarChart3}
          status={macdInterp.status}
          color={macdInterp.color}
          description="Agressão institucional via histograma MACD."
          subValue={`VOL: ${(indicators.avgVolume20 / 1e6).toFixed(1)}M`}
        />

        <StepItem 
          step="04"
          label="Liquidez (OI)"
          icon={Zap}
          status={flowStatus}
          color={openInterestStatus === 'rising' ? 'text-emerald-400' : 'text-white/40'}
          description="Interesse aberto e posicionamento de contratos."
        />

        <StepItem 
          step="05"
          label="Volatilidade"
          icon={AlertCircle}
          status={volatilityStatus}
          color={volatility === 'expanding' ? 'text-warning' : 'text-white/40'}
          description="Regime de expansão ou contração de preço (ATR)."
          subValue={`ATR: ${indicators.atr.toFixed(4)}`}
        />

        <StepItem 
          step="06"
          label="Estado de Mercado"
          icon={TrendingUp}
          status={marketRegime === 'ranging' ? 'LATERAL' : 'EM TENDENCIA'}
          color={marketRegime === 'ranging' ? 'text-red-400' : 'text-emerald-400'}
          description="Fase atual da estrutura de mercado (SMC)."
        />
      </div>

      {/* FINAL VERDICT BOX */}
      <div className={cn(
        "mt-auto p-5 rounded-[24px] border-2 relative overflow-hidden group transition-all",
        score >= 80 ? 'bg-emerald-500/10 border-emerald-500/30 shadow-[0_0_30px_rgba(16,185,129,0.1)]' : 
        score >= 40 ? 'bg-warning/10 border-warning/30' :
        'bg-white/5 border-white/10'
      )}>
        <div className="absolute top-0 right-0 w-24 h-24 bg-white/5 rounded-full -mr-12 -mt-12 blur-2xl group-hover:bg-white/10 transition-colors" />
        
        <div className="relative z-10 flex items-center gap-4">
           <div className={cn(
             "w-12 h-12 rounded-2xl flex items-center justify-center transition-all",
             score >= 80 ? 'bg-emerald-500/20 text-emerald-400 shadow-lg' : 'bg-white/5 text-white/20'
           )}>
             {score >= 80 ? <Trophy size={24} /> : <AlertCircle size={24} />}
           </div>
           <div className="space-y-0.5">
             <h5 className="text-[10px] font-black text-white/40 uppercase tracking-[0.2em]">Veredito Alpha</h5>
             <p className={cn(
               "text-sm font-black uppercase tracking-tight",
               score >= 80 ? 'text-white' : 'text-white/60'
             )}>
               {score >= 90 ? "EXECUÇÃO ELITE" : 
                score >= 80 ? "ENTRADA CONFIRMADA" :
                score >= 40 ? "AGUARDAR GATILHO" : "MERCADO NEUTRO"}
             </p>
           </div>
        </div>
        
        <button className="w-full mt-4 py-3 rounded-xl bg-white text-black font-black text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 hover:scale-[1.02] active:scale-95 transition-all shadow-xl">
           Operar Agora <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
};
