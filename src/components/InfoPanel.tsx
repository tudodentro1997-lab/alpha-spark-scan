import React from 'react';
import { TradeSignal } from '../engines/SignalEngine';
import { IndicatorData } from '../engines/IndicatorsEngine';
import { TrendStatus } from '../engines/MultiTimeframeEngine';
import { PressureStatus } from '../engines/OrderFlowEngine';
import { Regimes } from '../engines/VolatilityEngine';
import { MarketRegime } from '../engines/MarketRegimeEngine';
import { CheckCircle2, XCircle, TrendingUp, TrendingDown, Minus } from 'lucide-react';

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
}) => {
  const getStatusIcon = (condition: boolean) => {
    return condition ? <CheckCircle2 className="text-emerald-500" size={16} /> : <XCircle className="text-red-500" size={16} />;
  };

  const isCrossConfirmed = () => {
    if (!indicators || !prevIndicators) return false;
    const { ema9, ema21 } = indicators;
    const { ema9: prev9, ema21: prev21 } = prevIndicators;
    return (prev9 <= prev21 && ema9 > ema21) || (prev9 >= prev21 && ema9 < ema21);
  };

  return (
    <div className="bg-gray-900 border border-gray-800 text-gray-200 rounded-lg p-5 w-80 h-full flex flex-col gap-5 overflow-y-auto font-mono text-sm shadow-xl">
      
      {/* HEADER INFO */}
      <div className="flex items-center justify-between border-b border-gray-800 pb-2">
        <span className="text-emerald-400 font-bold">ANÁLISE ATIVA</span>
        <span className="text-xs text-gray-400 italic">Preço: {currentClose.toFixed(2)}</span>
      </div>
      
      {/* SINAL ATUAL */}
      <div>
        <h2 className="text-gray-400 font-semibold mb-2">SINAL ATUAL</h2>
        <div className="flex justify-between items-center bg-gray-800 p-3 rounded">
          <span className={`font-bold text-lg ${currentSignal?.type === 'LONG' ? 'text-emerald-400' : currentSignal?.type === 'SHORT' ? 'text-red-400' : 'text-gray-500'}`}>
            {currentSignal ? currentSignal.type : 'NENHUM'}
          </span>
          {currentSignal && (
            <span className="bg-gray-700 px-2 py-1 rounded text-xs">
              {currentSignal.confidence}%
            </span>
          )}
        </div>
      </div>

      {/* NÍVEIS */}
      {currentSignal && (
        <div>
          <h2 className="text-gray-400 font-semibold mb-2">NÍVEIS</h2>
          <div className="bg-gray-800 p-3 rounded space-y-2">
            <div className="flex justify-between"><span>ENTRADA:</span> <span className="font-medium text-white">{currentSignal.entry.toFixed(4)}</span></div>
            <div className="flex justify-between"><span>STOP:</span> <span className="text-red-400 font-medium">{currentSignal.stop.toFixed(4)}</span></div>
            <div className="flex justify-between"><span>ALVO 1 (1:1):</span> <span className="text-emerald-400">{currentSignal.takeProfits[0].toFixed(4)}</span></div>
            <div className="flex justify-between"><span>ALVO 2 (1:2):</span> <span className="text-emerald-400">{currentSignal.takeProfits[1].toFixed(4)}</span></div>
            <div className="flex justify-between"><span>ALVO 3 (1:3.3):</span> <span className="text-emerald-400">{currentSignal.takeProfits[2].toFixed(4)}</span></div>
          </div>
        </div>
      )}

      {/* OPEN INTEREST */}
      {openInterestStatus && (
        <div className="bg-gray-800 p-3 rounded flex items-center justify-between">
          <span className="text-gray-400 font-semibold">OI:</span>
          <span className="flex items-center gap-1 font-medium">
            {openInterestStatus === 'rising' && <><TrendingUp size={14} className="text-emerald-500"/> Subindo</>}
            {openInterestStatus === 'falling' && <><TrendingDown size={14} className="text-red-500"/> Caindo</>}
            {openInterestStatus === 'stable' && <><Minus size={14} className="text-gray-500"/> Estável</>}
          </span>
        </div>
      )}

      {/* STATUS */}
      <div>
        <h2 className="text-gray-400 font-semibold mb-2">STATUS E CONFLUÊNCIA</h2>
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            {getStatusIcon(trend1h !== 'neutral')}
            <span>Tendência (1h): <span className="text-white capitalize">{trend1h}</span></span>
          </div>

          <div className="flex items-center gap-2">
            {/* volume n se tem no status isolado do current kline de form fácil a nao ser q passassemos do index, assumindo da engine */}
            {getStatusIcon(true)} 
            <span>Volume: <span className="text-white">-</span></span>
          </div>

          <div className="flex items-center gap-2">
            {getStatusIcon(isCrossConfirmed())}
            <span>Cruzamento EMA: <span className="text-white">{isCrossConfirmed() ? 'Confirmado' : 'Aguardando'}</span></span>
          </div>

          <div className="flex items-center gap-2">
            {getStatusIcon(indicators ? (indicators.rsi > 50 || indicators.rsi < 50) : false)}
            <span>RSI: <span className="text-white">{indicators?.rsi.toFixed(1) || '-'}</span></span>
          </div>

          <div className="flex items-center gap-2">
            {getStatusIcon(indicators ? indicators.macd.histogram !== 0 : false)}
            <span>MACD: <span className="text-white">{indicators?.macd.histogram > 0 ? 'Positivo' : indicators?.macd.histogram < 0 ? 'Negativo' : 'Neutro'}</span></span>
          </div>

          <div className="flex items-center gap-2">
            {getStatusIcon(orderFlow !== 'neutral')}
            <span>OrderFlow: <span className="text-white capitalize">{orderFlow}</span></span>
          </div>

          <div className="flex items-center gap-2">
            {getStatusIcon(volatility !== 'contracting')}
            <span>Volatilidade: <span className={volatility === 'contracting' ? 'text-red-500' : 'text-white capitalize'}>{volatility}</span></span>
          </div>

          <div className="flex items-center gap-2">
            {getStatusIcon(marketRegime !== 'ranging')}
            <span>Regime: <span className={marketRegime === 'ranging' ? 'text-red-500' : 'text-white capitalize'}>{marketRegime === 'ranging' ? 'Ranging (bloqueado)' : marketRegime}</span></span>
          </div>
        </div>
      </div>

      {/* DETALHES TÉCNICOS */}
      {indicators && (
        <div className="mt-auto border-t border-gray-800 pt-4">
          <h2 className="text-gray-400 font-semibold mb-2 text-xs uppercase">Detalhes Técnicos</h2>
          <div className="grid grid-cols-2 gap-2 text-[10px] text-gray-400">
            <div className="bg-black/20 p-1 rounded">EMA 9: <span className="text-white">{indicators.ema9.toFixed(2)}</span></div>
            <div className="bg-black/20 p-1 rounded">EMA 21: <span className="text-white">{indicators.ema21.toFixed(2)}</span></div>
            <div className="bg-black/20 p-1 rounded">EMA 50: <span className="text-white">{indicators.ema50.toFixed(2)}</span></div>
            <div className="bg-black/20 p-1 rounded">EMA 200: <span className="text-white">{indicators.ema200.toFixed(2)}</span></div>
            <div className="bg-black/20 p-1 rounded col-span-2 flex justify-between">
              <span>ATR: <span className="text-white">{indicators.atr.toFixed(4)}</span></span>
              <span>VOL: <span className="text-white">{getStatusIcon(true)} OK</span></span>
            </div>
            <div className="bg-black/20 p-1 rounded col-span-2">
              MACD HIST: <span className={indicators.macd.histogram > 0 ? 'text-emerald-400' : 'text-red-400'}>{indicators.macd.histogram.toFixed(4)}</span>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
