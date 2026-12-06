import React from 'react';
import { Activity, AlertCircle, BarChart3, ShieldCheck, TrendingUp, Zap } from 'lucide-react';
import { cn } from '../lib/utils';
import { TradeSignal } from '../engines/SignalEngine';
import { IndicatorData } from '../engines/IndicatorsEngine';
import { TrendStatus } from '../engines/MultiTimeframeEngine';
import { PressureStatus } from '../engines/OrderFlowEngine';
import { Regimes } from '../engines/VolatilityEngine';
import { MarketRegime } from '../engines/MarketRegimeEngine';
import { CircularScore } from '../LiveTrading/CircularScore';
import { getUserFacingDecisionReason } from '../lib/public-messages';
import type { OfficialChartAnalysis } from '../lib/chart-types';
import type { LucideIcon } from 'lucide-react';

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
  officialAnalysis?: OfficialChartAnalysis;
  officialAnalysisLoading?: boolean;
  isMobile?: boolean;
  className?: string;
}

export const InfoPanel: React.FC<InfoPanelProps> = ({
  currentSignal,
  trend1h,
  volatility,
  marketRegime,
  indicators,
  openInterestStatus,
  currentClose,
  officialAnalysis,
  officialAnalysisLoading,
  isMobile,
  className,
}) => {
  if (!indicators) return <section className="p-4 text-xs text-muted-foreground">Indicadores confirmados indisponiveis ou em aquecimento. Nenhum valor local substitui o snapshot oficial.</section>;

  const score = Number(officialAnalysis?.confidenceScore ?? currentSignal?.confidence ?? 0);
  const rawSignal = String(officialAnalysis?.rawSignal || officialAnalysis?.signal || '').toUpperCase();
  const officialDirection = rawSignal.includes('LONG') || rawSignal.includes('COMPRA')
    ? 'LONG'
    : rawSignal.includes('SHORT') || rawSignal.includes('VENDA')
      ? 'SHORT'
      : null;
  const direction = officialAnalysis ? officialDirection : currentSignal?.type;
  const reason = officialAnalysis?.signalReason || officialAnalysis?.noTradeReason || null;
  const blockers = Array.isArray(officialAnalysis?.executionBlockers) ? officialAnalysis.executionBlockers : [];
  const flowStatus = openInterestStatus === 'rising'
    ? 'SUBINDO'
    : openInterestStatus === 'falling'
      ? 'CAINDO'
      : openInterestStatus === 'stable' ? 'ESTAVEL' : 'INDISPONIVEL';
  const volatilityStatus = volatility === 'expanding'
    ? 'EXPANDINDO'
    : volatility === 'contracting'
      ? 'COMPRIMINDO'
      : 'NORMAL';

  const read = (name: string) => officialAnalysis?.indicators?.find(row => row.name.includes(name));
  const interpretation = (row?: { signal: string; interpretation?: string }) => ({ status: row?.signal || 'INDISPONIVEL', color: 'text-white/60', description: row?.interpretation || 'Sem interpretacao oficial disponivel.' });
  const trendInterp = { status: officialAnalysis?.publicLabel || 'CONTEXTO EM OBSERVACAO', color: 'text-white/60', description: officialAnalysis?.publicExplanation || 'EMA isolada nao confirma estrutura institucional.' };
  const rsiInterp = interpretation(read('RSI'));
  const macdInterp = interpretation(read('MACD'));

  const StepItem = ({ step, label, status, icon: Icon, color, description, subValue }: {
    step: number | string; label: string; status: string; icon: LucideIcon; color?: string;
    description?: string; subValue?: React.ReactNode;
  }) => (
    <div className="relative pl-8 pb-5 group">
      <div className="absolute left-3 top-2 bottom-0 w-px bg-white/5 group-last:hidden" />
      <div className={cn(
        'absolute left-0 top-1 w-6 h-6 rounded-lg flex items-center justify-center text-[10px] font-black border z-10',
        status === 'POSITIVE' || status === 'BULLISH'
          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
          : status === 'NEGATIVE' || status === 'BEARISH'
            ? 'bg-red-500/10 border-red-500/30 text-red-500'
            : 'bg-white/5 border-white/10 text-white/40'
      )}>
        {step}
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Icon size={12} className="text-white/30" />
            <h4 className="text-[10px] font-black text-white/45 uppercase tracking-widest">{label}</h4>
          </div>
          {subValue && <span className="text-[10px] font-mono font-bold text-white/60">{subValue}</span>}
        </div>
        <p className={cn('text-[11px] font-black uppercase', color)}>{status}</p>
        <p className="text-[10px] text-white/40 leading-relaxed">{description}</p>
      </div>
    </div>
  );

  return (
    <div className={cn(
      'bg-[#0B0F14]/95 border border-white/5 text-gray-200 p-6 flex flex-col gap-6 overflow-y-auto scrollbar-hide shadow-2xl relative',
      isMobile ? 'w-full h-full rounded-none' : 'w-[360px] h-full rounded-lg',
      className
    )}>
      <div className="flex flex-col items-center gap-4 text-center pt-2">
        <p className="text-[9px] font-black uppercase tracking-[0.22em] text-primary/75">
          {officialAnalysis ? 'Leitura oficial do Nexus' : officialAnalysisLoading ? 'Consultando Nexus' : 'Prévia visual local'}
        </p>
        <div className="relative">
          <CircularScore score={score} />
          <div className="absolute -bottom-4 left-1/2 -translate-x-1/2 w-max px-4 py-1 rounded-full bg-secondary border border-white/10">
            <span className={cn(
              'text-[10px] font-black uppercase tracking-widest',
              direction === 'LONG' ? 'text-emerald-400' : direction === 'SHORT' ? 'text-red-400' : 'text-white/50'
            )}>
              {direction === 'LONG' ? 'Compra em análise' : direction === 'SHORT' ? 'Venda em análise' : 'Aguardando oportunidade'}
            </span>
          </div>
        </div>
        <p className="max-w-xs text-[10px] leading-relaxed text-white/35">
          A pontuação resume critérios técnicos; não representa probabilidade de acerto nem promessa de retorno.
        </p>
      </div>

      <div className="mt-8 space-y-2">
        <div className="flex items-center gap-2 mb-4">
          <Zap size={14} className="text-primary" />
          <h3 className="text-[10px] font-black text-white uppercase tracking-[0.3em]">Linha de decisão</h3>
        </div>
        <StepItem
          step="01"
          label="Estrutura principal"
          icon={ShieldCheck}
          status={trendInterp.status}
          color={trendInterp.color}
          description={trendInterp.description}
          subValue={`EMA200: ${indicators.ema200.toFixed(2)}`}
        />
        <StepItem
          step="02"
          label="Momentum RSI"
          icon={Activity}
          status={rsiInterp.status}
          color={rsiInterp.color}
          description={rsiInterp.description}
          subValue={`RSI: ${indicators.rsi.toFixed(1)}`}
        />
        <StepItem
          step="03"
          label="Momentum MACD"
          icon={BarChart3}
          status={macdInterp.status}
          color={macdInterp.color}
          description="Forca e desaceleracao do movimento, sem confundir com fluxo de ordens."
          subValue={`VOL: ${(indicators.avgVolume20 / 1e6).toFixed(1)}M`}
        />
        <StepItem
          step="04"
          label="Interesse aberto"
          icon={Zap}
          status={flowStatus}
          color={openInterestStatus === 'rising' ? 'text-emerald-400' : 'text-white/50'}
          description="Posicionamento em contratos; disponivel no mercado de futuros."
        />
        <StepItem
          step="05"
          label="Volatilidade"
          icon={AlertCircle}
          status={volatilityStatus}
          color={volatility === 'expanding' ? 'text-amber-400' : 'text-white/50'}
          description="Expansao ou compressao de preco medida pelo ATR."
          subValue={`ATR: ${indicators.atr.toFixed(4)}`}
        />
        <StepItem
          step="06"
          label="Estado do mercado"
          icon={TrendingUp}
          status={marketRegime === 'ranging' ? 'LATERAL' : 'EM TENDENCIA'}
          color={marketRegime === 'ranging' ? 'text-red-400' : 'text-emerald-400'}
          description="Previa local visual; nao substitui o regime nem a autorizacao oficial do Nexus."
        />
      </div>

      <div className={cn(
        'mt-auto p-5 rounded-lg border relative overflow-hidden',
        score >= 80 ? 'bg-emerald-500/10 border-emerald-500/30' : score >= 40 ? 'bg-amber-500/10 border-amber-500/30' : 'bg-white/5 border-white/10'
      )}>
        <p className="text-[9px] font-black text-white/45 uppercase tracking-[0.2em]">Veredito Alpha</p>
        <p className="mt-1 text-sm font-black uppercase text-white">
          {officialAnalysis?.publicLabel || 'Sem autorizacao oficial disponivel'}
        </p>
        {reason && <p className="mt-3 text-[10px] leading-relaxed text-white/65">{getUserFacingDecisionReason(reason, 'Aguardar confirmação antes de agir.')}</p>}
        {blockers.length > 0 && (
          <div className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
            <p className="text-[9px] font-black uppercase tracking-wider text-amber-400">Por que nao entrou</p>
            <p className="mt-1 text-[10px] text-white/65">{getUserFacingDecisionReason(blockers[0], 'Aguardar confirmação antes de agir.')}</p>
          </div>
        )}
        <div className="w-full mt-4 py-3 rounded-lg bg-white/5 border border-white/10 text-white/60 font-black text-[10px] uppercase tracking-widest flex items-center justify-center gap-2">
          Sinal controlado pelo Nexus <ShieldCheck size={14} />
        </div>
      </div>
    </div>
  );
};
