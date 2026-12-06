import React, { useState } from 'react';
import { usePaperTrading, type Position } from '@/hooks/usePaperTrading';
import { Wallet, TrendingUp, TrendingDown, X, History, RotateCcw, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';
import { getUserFacingErrorMessage } from '@/lib/public-messages';

interface PaperTradingPanelProps {
  currentPrice?: number;
  symbol?: string;
  onClose?: () => void;
}

export const PaperTradingPanel: React.FC<PaperTradingPanelProps> = ({ currentPrice, symbol, onClose }) => {
  const { balance, positions, history, openPosition, closePosition, resetAccount } = usePaperTrading();
  const [amount, setAmount] = useState<number>(1000);
  const [activeTab, setActiveTab] = useState<'positions' | 'history'>('positions');
  const { t } = useI18n();

  const handleOpenTrade = (type: 'LONG' | 'SHORT') => {
    if (!currentPrice || !symbol) return;
    try {
      openPosition(symbol, type, currentPrice, amount);
    } catch (err: unknown) {
      alert(getUserFacingErrorMessage(err, 'Não foi possível abrir a posição simulada. Confira os dados e tente novamente.'));
    }
  };

  const calculatePnL = (pos: Position) => {
    if (!currentPrice || pos.symbol !== symbol) return 0;
    let pnlPercent = 0;
    if (pos.type === 'LONG') {
      pnlPercent = (currentPrice - pos.entryPrice) / pos.entryPrice;
    } else {
      pnlPercent = (pos.entryPrice - currentPrice) / pos.entryPrice;
    }
    return pos.amount * pnlPercent;
  };

  return (
    <div className="flex flex-col h-full bg-[#0B0F14] text-white border-l border-white/5 w-full max-w-[400px] shadow-2xl">
      {/* Header */}
      <div className="p-6 border-b border-white/5 bg-white/2">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center border border-primary/20">
              <Wallet size={20} className="text-primary" />
            </div>
            <div>
              <h3 className="text-sm font-black uppercase tracking-widest leading-none">{t("paper_trading")}</h3>
              <p className="text-[10px] text-white/40 mt-1 uppercase font-bold tracking-tighter">{t("institutional_simulator")}</p>
            </div>
          </div>
          {onClose && (
            <button onClick={onClose} className="p-2 hover:bg-white/5 rounded-lg transition-colors">
              <X size={18} className="text-white/40" />
            </button>
          )}
        </div>

        {/* Balance Card */}
        <div className="bg-gradient-to-br from-primary/10 to-transparent p-5 rounded-2xl border border-primary/20 relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
            <Wallet size={64} />
          </div>
          <p className="text-[10px] font-black text-primary uppercase tracking-[0.2em] mb-1">{t("available_balance")}</p>
          <h2 className="text-3xl font-black tracking-tightest">
            <span className="text-primary/50 text-xl mr-1">$</span>
            {balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </h2>
          <div className="mt-4 flex items-center gap-2">
            <button onClick={resetAccount} className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-white/30 hover:text-destructive transition-colors">
              <RotateCcw size={10} /> {t("reset_bankroll")}
            </button>
          </div>
        </div>
      </div>

      {/* Trading Controls (only if symbol/price provided) */}
      {symbol && currentPrice && (
        <div className="p-6 border-b border-white/5 space-y-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-black text-white/40 uppercase tracking-widest">{t("current_asset")}: {symbol}</span>
            <span className="text-[11px] font-black text-primary uppercase tracking-widest">${currentPrice.toFixed(currentPrice > 1 ? 2 : 6)}</span>
          </div>
          
          <div className="space-y-2">
            <div className="flex justify-between items-center mb-1">
              <label className="text-[10px] font-black text-white/30 uppercase tracking-widest">{t("operation_value")} (USDT)</label>
              <span className="text-[10px] font-black text-primary">${amount}</span>
            </div>
            <input 
              type="range" 
              min="100" 
              max={Math.min(balance, 5000)} 
              step="100"
              value={amount}
              onChange={(e) => setAmount(parseInt(e.target.value))}
              className="w-full accent-primary bg-white/5 h-1.5 rounded-full appearance-none cursor-pointer"
            />
            <div className="flex justify-between text-[9px] font-bold text-white/20 uppercase">
              <span>$100</span>
              <span>$5,000</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button 
              onClick={() => handleOpenTrade('LONG')}
              className="flex flex-col items-center justify-center gap-1 py-4 rounded-xl bg-success/10 border border-success/20 hover:bg-success/20 transition-all group"
            >
              <TrendingUp size={18} className="text-success group-hover:scale-110 transition-transform" />
              <span className="text-[10px] font-black text-success uppercase tracking-widest">{t("open_long")}</span>
            </button>
            <button 
              onClick={() => handleOpenTrade('SHORT')}
              className="flex flex-col items-center justify-center gap-1 py-4 rounded-xl bg-destructive/10 border border-destructive/20 hover:bg-destructive/20 transition-all group"
            >
              <TrendingDown size={18} className="text-destructive group-hover:scale-110 transition-transform" />
              <span className="text-[10px] font-black text-destructive uppercase tracking-widest">{t("open_short")}</span>
            </button>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex border-b border-white/5 px-6">
        <button 
          onClick={() => setActiveTab('positions')}
          className={cn(
            "flex-1 py-4 text-[10px] font-black uppercase tracking-[0.2em] transition-all relative",
            activeTab === 'positions' ? "text-primary" : "text-white/30"
          )}
        >
          {t("active_positions", { count: positions.length.toString() })}
          {activeTab === 'positions' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />}
        </button>
        <button 
          onClick={() => setActiveTab('history')}
          className={cn(
            "flex-1 py-4 text-[10px] font-black uppercase tracking-[0.2em] transition-all relative",
            activeTab === 'history' ? "text-primary" : "text-white/30"
          )}
        >
          {t("history_tab")}
          {activeTab === 'history' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />}
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {activeTab === 'positions' ? (
          positions.length > 0 ? (
            positions.map(pos => {
              const pnl = calculatePnL(pos);
              const isProfit = pnl >= 0;
              return (
                <div key={pos.id} className="bg-white/2 border border-white/5 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={cn(
                        "px-2 py-0.5 rounded text-[9px] font-black uppercase",
                        pos.type === 'LONG' ? "bg-success/20 text-success" : "bg-destructive/20 text-destructive"
                      )}>
                        {pos.type}
                      </span>
                      <span className="text-xs font-black uppercase">{pos.symbol}</span>
                    </div>
                    <button 
                      onClick={() => closePosition(pos.id, currentPrice || pos.entryPrice)}
                      className="text-[9px] font-black uppercase text-white/40 hover:text-white bg-white/5 px-2 py-1 rounded transition-colors"
                    >
                      {t("close_position")}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-[9px] text-white/30 uppercase font-black mb-0.5">{t("entry_label")}</p>
                      <p className="text-xs font-bold">${pos.entryPrice.toLocaleString()}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[9px] text-white/30 uppercase font-black mb-0.5">{t("estimated_pnl")}</p>
                      <p className={cn("text-xs font-black", isProfit ? "text-success" : "text-destructive")}>
                        {isProfit ? '+' : ''}{pnl.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="flex flex-col items-center justify-center py-10 opacity-20">
              <AlertCircle size={32} className="mb-2" />
              <p className="text-[10px] font-black uppercase tracking-widest">{t("no_open_positions")}</p>
            </div>
          )
        ) : (
          history.length > 0 ? (
            history.map(trade => (
              <div key={trade.id} className="bg-white/2 border border-white/5 rounded-xl p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={cn(
                    "w-8 h-8 rounded-lg flex items-center justify-center border",
                    trade.pnl >= 0 ? "bg-success/10 border-success/20 text-success" : "bg-destructive/10 border-destructive/20 text-destructive"
                  )}>
                    {trade.type === 'LONG' ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                  </div>
                  <div>
                    <h4 className="text-xs font-black uppercase leading-none">{trade.symbol}</h4>
                    <p className="text-[9px] text-white/30 font-bold mt-1 uppercase">
                      {new Date(trade.closedAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className={cn("text-xs font-black", trade.pnl >= 0 ? "text-success" : "text-destructive")}>
                    {trade.pnl >= 0 ? '+' : ''}{trade.pnl.toFixed(2)}
                  </p>
                  <p className="text-[9px] text-white/40 font-bold uppercase mt-0.5">
                    {trade.pnlPercent.toFixed(2)}%
                  </p>
                </div>
              </div>
            ))
          ) : (
            <div className="flex flex-col items-center justify-center py-10 opacity-20">
              <History size={32} className="mb-2" />
              <p className="text-[10px] font-black uppercase tracking-widest">{t("no_trade_history")}</p>
            </div>
          )
        )}
      </div>
    </div>
  );
};
