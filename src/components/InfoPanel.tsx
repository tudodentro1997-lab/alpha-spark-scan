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
}) => {
  if (!indicators) return null;

  const score = currentSignal?.confidence || 0;
  const isElite = score >= 90;

  // Interpretations
  const trendInterp = InterpretationEngine.getTrendInterpretation(trend1h, currentClose, indicators.ema200);
  const volumeInterp = InterpretationEngine.getVolumeInterpretation(indicators.avgVolume20, indicators.avgVolume20, currentSignal?.type || null);
  const rsiInterp = InterpretationEngine.getRSIInterpretation(indicators.rsi);
  const macdInterp = InterpretationEngine.getMACDInterpretation(indicators.macd.histogram);

  const getConfluenceItem = (label: string, icon: React.ReactNode, interp: any) => (
    <div className="bg-black/20 border border-gray-800/50 p-3 rounded-xl space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-gray-400 text-[10px] font-black uppercase tracking-wider">
          {icon}
          {label}
        </div>
        <span className={`text-[10px] font-black uppercase tracking-widest ${interp.color}`}>
          {interp.status}
        </span>
      </div>
      <p className="text-[11px] text-gray-500 font-medium leading-tight">
        {interp.description}
      </p>
    </div>
  );

  return (
    <div className={cn(
      "bg-[#0B0F14] border border-gray-800 text-gray-200 p-6 flex flex-col gap-6 overflow-y-auto scrollbar-hide shadow-2xl relative transition-all",
      isMobile ? "w-full h-full rounded-none" : "w-[360px] h-full rounded-2xl"
    )}>
      
      {/* HEADER SECTION - SCORE */}
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="relative">
          <CircularScore score={score} />
          <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-[#0B0F14] border border-gray-800 px-3 py-1 rounded-full shadow-lg">
             <span className={`text-[9px] font-black uppercase tracking-widest ${currentSignal?.type === 'LONG'? 'text-emerald-400' : currentSignal?.type === 'SHORT' ? 'text-red-400' : 'text-gray-500'}`}>
               {currentSignal ? `${currentSignal.type} ACTIVE` : 'SCANNING MARKET'}
             </span>
          </div>
        </div>
      </div>

      {/* INSTITUTIONAL CHECKLIST */}
      <div className="space-y-3">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-[10px] font-black text-gray-500 uppercase tracking-[0.2em]">Checklist Institucional</h3>
          <ShieldCheck size={14} className="text-primary" />
        </div>
        
        <div className="grid grid-cols-1 gap-2">
          {[
            { label: "Alinhamento EMA 9/21", ok: Math.abs(indicators.ema9 - indicators.ema21) / indicators.ema21 < 0.005 },
            { label: "Momentum de Volume", ok: indicators.avgVolume20 > 0 },
            { label: "Suporte EMA 200", ok: currentClose > indicators.ema200 },
            { label: "RSI em Zona de Força", ok: indicators.rsi > 45 && indicators.rsi < 65 },
          ].map((item, i) => (
            <div key={i} className="flex items-center justify-between bg-black/40 px-3 py-2 rounded-lg border border-white/5">
              <span className="text-[10px] font-bold text-gray-400 uppercase">{item.label}</span>
              {item.ok ? <Zap size={10} className="text-primary" /> : <Minus size={10} className="text-gray-600" />}
            </div>
          ))}
        </div>
      </div>

      {/* MARKET CONFLUENCE */}
      <div className="space-y-3">
        <h3 className="text-[10px] font-black text-gray-500 uppercase tracking-[0.2em]">Auditoria Técnica</h3>
        {getConfluenceItem("Tendência Macro", <TrendingUp size={12} />, trendInterp)}
        {getConfluenceItem("Fluxo de Ordens", <Activity size={12} />, macdInterp)}
        {getConfluenceItem("Força Relativa", <Zap size={12} />, rsiInterp)}
      </div>

      {/* MARKET INSIGHT BOX */}
      <div className="bg-primary/5 border border-primary/20 p-4 rounded-xl space-y-2 relative overflow-hidden group">
        <div className="flex items-center gap-2 text-primary">
          <MessageSquare size={14} />
          <h4 className="text-[10px] font-black uppercase tracking-[0.1em]">Análise Alpha IA</h4>
        </div>
        <div className="space-y-3">
          <p className="text-xs text-gray-300 italic leading-relaxed font-serif">
            "{currentSignal 
              ? `${symbol} apresenta confluência de ${score}% para ${currentSignal.type}. A barreira de ${indicators.ema200.toFixed(2)} é o pivô crítico agora.` 
              : `Aguarde confirmação nas EMAs curtas. O volume atual em ${symbol} sugere acumulação silenciosa antes de um rompimento.`}"
          </p>
          
          <div className="pt-2 border-t border-white/5 space-y-1.5">
            <div className="flex justify-between items-center">
              <span className="text-[9px] text-gray-500 uppercase font-black">OI Status:</span>
              <span className="text-[9px] text-primary font-black uppercase">{openInterestStatus || 'ESTÁVEL'}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-[9px] text-gray-500 uppercase font-black">Alinhamento Estrutural:</span>
              <span className={cn("text-[9px] font-black uppercase", trend1h === 'bullish' ? 'text-emerald-400' : trend1h === 'bearish' ? 'text-red-400' : 'text-gray-400')}>
                {trend1h}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* FINAL RECOMMENDATION */}
      <div className={`p-4 rounded-xl border-2 flex items-center gap-4 transition-all ${
        score >= 80 ? 'bg-emerald-500/10 border-emerald-500/30' : 
        score >= 90 ? 'bg-[#D4AF37]/10 border-[#D4AF37]/30' :
        'bg-gray-800/20 border-gray-800'
      }`}>
        <div className={`p-2 rounded-lg ${score >= 80 ? 'bg-emerald-500/20' : 'bg-gray-800'}`}>
          {score >= 80 ? <Trophy className={isElite ? 'text-[#D4AF37]' : 'text-emerald-400'} size={20} /> : <AlertCircle className="text-gray-400" size={20} />}
        </div>
        <div className="space-y-0.5">
          <h5 className={`text-[10px] font-black uppercase tracking-widest ${score >= 80 ? 'text-white' : 'text-gray-500'}`}>VEREDITO ALPHA</h5>
          <p className="text-[11px] font-bold text-gray-300">
            {score >= 90 ? "EXECUÇÃO ELITE: Setup Sniper detectado." : 
             score >= 80 ? "ENTRADA VÁLIDA: Confluência confirmada." :
             "AGUARDAR: Falta confirmação institucional."}
          </p>
        </div>
      </div>

      {/* TECHNICAL DETAILS GRID */}
      <div className="mt-auto pt-4 border-t border-gray-800 grid grid-cols-2 gap-2">
        <div className="bg-black/40 p-2 rounded-lg border border-gray-800/50">
          <p className="text-[8px] text-gray-500 font-bold uppercase">EMA 9</p>
          <p className="text-xs font-mono text-white">${indicators.ema9.toFixed(2)}</p>
        </div>
        <div className="bg-black/40 p-2 rounded-lg border border-gray-800/50">
          <p className="text-[8px] text-gray-500 font-bold uppercase">ATR (Volatility)</p>
          <p className="text-xs font-mono text-white">{indicators.atr.toFixed(4)}</p>
        </div>
        <div className="bg-black/40 p-2 rounded-lg border border-gray-800/50">
          <p className="text-[8px] text-gray-500 font-bold uppercase">Regime</p>
          <p className="text-xs font-mono text-white capitalize">{volatility}</p>
        </div>
        <div className="bg-black/40 p-2 rounded-lg border border-gray-800/50">
          <p className="text-[8px] text-gray-500 font-bold uppercase">Market State</p>
          <span className={`text-[10px] font-black uppercase tracking-widest ${marketRegime === 'ranging' ? 'text-red-400' : 'text-emerald-400'}`}>
            {marketRegime === 'ranging' ? 'RANGING' : 'TRENDING'}
          </span>
        </div>
      </div>
    </div>
  );
};
