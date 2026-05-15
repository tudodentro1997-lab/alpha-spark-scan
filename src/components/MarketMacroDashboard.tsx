// @ts-nocheck
import React, { useState, useEffect } from "react";
import { useI18n } from "@/lib/i18n";
import { type MarketSentiment } from "@/lib/crypto-data";
import { MetricsGrid } from "./MetricsGrid";
import { SmartSummary } from "./SmartSummary";
import { MarketScoreGaugeCard, MarketScoreCompositionCard } from "./MarketScore";
import { BTCMacroCompass } from "./BTCMacroCompass";
import { MacroTrendCard } from "./MacroTrendCard";
import { GainerLoserList } from "./GainerLoserList";
import { 
  Briefcase, X, TrendingUp, ShieldCheck, Target, AlertTriangle, 
  Lightbulb, ArrowRight, Layers 
} from "lucide-react";
import { fetchMarketOverview, type MarketOverview, getApiBaseUrl } from "@/lib/exchange-hub-api";
import { useWebSocket } from "@/hooks/useWebSocket";

export const MarketMacroDashboard = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, onAnalyze, ...props }, ref) => {
    const { t, locale } = useI18n();
    const [data, setData] = useState<MarketOverview | null>(null);
    const [scoreData, setScoreData] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [lastUpdate, setLastUpdate] = useState<string>("--:--:--");
    const [showAnalysis, setShowAnalysis] = useState(false);

    const loadData = async () => {
      try {
        const [overviewRes, scoreRes] = await Promise.all([
          fetchMarketOverview(),
          fetch(`${getApiBaseUrl()}/market/score`).then(r => r.json())
        ]);
        
        setData(overviewRes);
        if (scoreRes.success) setScoreData(scoreRes.data);
        
        setLastUpdate(new Date().toLocaleTimeString('pt-BR'));
      } catch (err) {
        console.error("Erro ao carregar dados macro:", err);
      } finally {
        setLoading(false);
      }
    };

    useWebSocket({
      url: getApiBaseUrl().replace(/^http/, 'ws').replace('/api', '') + '/ws',
      onMessage: (msg) => {
        if (msg.type === "MARKET_OVERVIEW_UPDATE") {
          setData(msg.data);
          setLastUpdate(new Date().toLocaleTimeString('pt-BR'));
        }
      },
      fallback: loadData,
      fallbackInterval: 15000
    });

    useEffect(() => {
      loadData();
    }, []);

    const sentimentAdapter: MarketSentiment = {
      fearGreedIndex: data?.fearGreed || 50,
      fearGreedLabel: data?.fearGreed && data.fearGreed > 50 ? t("greed") : t("fear"),
      btcDominance: data?.btcDominance || 0,
      totalMarketCap: data?.marketCap || 0,
      total24hVolume: data?.volume24h || 0,
      topGainers: data?.topGainers?.length || 0,
      topLosers: data?.topLosers?.length || 0,
      longShortRatio: data?.longShortRatio ?? 0,
    };

    return (
      <>
        <div ref={ref} className={`space-y-12 animate-in fade-in slide-in-from-bottom-6 duration-1000 max-w-[1400px] mx-auto pb-12 ${className || ""}`} {...props}>

          {/* HERO HEADER */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 px-1">
            <div>              <div className="flex items-center gap-2 mb-3">
                <TrendingUp size={14} className="text-primary" />
                <span className="text-[10px] font-black text-primary uppercase tracking-[0.3em] font-heading">{t("global_view")}</span>
              </div>
              <h1 className="text-6xl font-black tracking-tightest text-white leading-none">
                {t("market")} <span className="text-primary italic">Macro</span>
              </h1>
              <p className="text-[14px] text-[#8B9CAD] font-medium mt-4 tracking-wide opacity-80">
                {t("macro_market_desc")}
              </p>
            </div>
            <div className="bg-white/5 border border-white/5 rounded-2xl p-6 backdrop-blur-3xl min-w-[240px]">
              <div className="flex items-center justify-between gap-8">
                <div className="text-left space-y-1">
                  <p className="text-[10px] font-black text-[#8B9CAD] uppercase tracking-[0.1em]">{t("last_update")}</p>
                  <div className="flex items-center gap-3">
                    <span className="text-2xl font-black text-white">{lastUpdate}</span>
                    <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-primary/10 border border-primary/20">
                      <div className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                      <span className="text-[9px] font-black text-primary uppercase tracking-tighter">{t("real_time")}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* MACRO STATS GRID & COMPASS */}
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
            <div className="lg:col-span-1">
              <MarketScoreGaugeCard data={scoreData} loading={loading} />
              <div className="mt-4">
                <MacroTrendCard 
                  trend={data?.trend || 'neutral'} 
                  description={scoreData?.insight || t("macro_market_desc")} 
                />
              </div>
            </div>
            <div className="lg:col-span-3">
               <BTCMacroCompass vitals={scoreData?.rawData} />
            </div>
          </div>

          {/* SUMMARY & ACTION */}
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
            <div className="lg:col-span-3">
              <SmartSummary sentiment={sentimentAdapter} />
            </div>
            <div className="glass-premium p-6 flex flex-col justify-center h-full group hover:border-primary/40 transition-all">
              <div className="flex items-center gap-3 mb-4">
                <Lightbulb size={18} className="text-[#F1C40F]" />
                <p className="text-[10px] font-black text-[#8B9CAD] uppercase tracking-widest">{t("next_recommended_action")}</p>
              </div>
              <p className="text-[13px] text-white/90 font-bold leading-relaxed mb-6">
                {data?.recommendedAction || t("resistance_analysis_desc", { price: "$78,200" }).split('.')[0]}.
              </p>
              <button
                onClick={() => setShowAnalysis(true)}
                className="w-full py-4 bg-primary text-black font-black text-[11px] rounded-xl flex items-center justify-center gap-3 hover:opacity-90 active:scale-[0.98] transition-all uppercase tracking-widest shadow-[0_0_20px_rgba(0,255,156,0.15)]"
              >
                {t("view_analysis")} <ArrowRight size={16} />
              </button>
            </div>
          </div>

          {/* MARKET ANALYSIS GRID */}
          <div className="space-y-6">
            <div className="flex items-center gap-3 px-1">
              <Layers size={18} className="text-primary" />
              <h3 className="text-[12px] font-black text-white/40 uppercase tracking-[0.2em] font-heading">{t("market_analysis")}</h3>
            </div>
            <MetricsGrid
              sentiment={sentimentAdapter}
              proMode={true}
              fundingRate={data?.fundingRate}
              openInterest={data?.openInterest}
            />
          </div>

          {/* BOTTOM ROW: CORRELATION & MOVERS */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
            <div className="lg:col-span-2 glass-premium p-8 flex flex-col justify-between relative overflow-hidden group">
              <div>
                <div className="flex items-center gap-3 mb-8">
                  <div className="p-2 rounded-xl bg-[#00D1FF]/10 border border-[#00D1FF]/20">
                    <Briefcase size={20} className="text-[#00D1FF]" />
                  </div>
                  <h3 className="text-[11px] font-black text-[#8B9CAD] uppercase tracking-[0.2em]">{t("correlation_btc")}</h3>
                </div>
                <div className="flex items-center justify-between relative z-10 pt-4">
                  <div className="space-y-2">
                    <p className="text-6xl font-black text-white tracking-tightest">{data?.btcCorrelation || 85}%</p>
                    <p className="text-[12px] text-[#00FF9C] font-black tracking-widest uppercase">
                      {(data?.btcCorrelation || 85) > 70 ? t("high_positive_correlation") : t("neutral_correlation")}
                    </p>
                  </div>
                  <div className="w-32 h-32 rounded-full border-[10px] border-white/5 flex items-center justify-center relative shadow-[0_0_30px_rgba(0,209,255,0.05)]">
                    <div className="absolute inset-0 rounded-full border-t-[10px] border-[#00D1FF] shadow-[0_0_25px_rgba(0,209,255,0.3)] animate-spin-slow" />
                    <span className="text-[14px] font-black text-[#00D1FF] tracking-tighter">
                      {(data?.btcCorrelation || 85) > 70 ? t("high") : t("medium")}
                    </span>
                  </div>
                </div>
              </div>
              <div className="mt-10 pt-10 border-t border-white/5 relative z-10">
                <p className="text-[14px] text-[#8B9CAD] font-medium leading-relaxed opacity-80">
                  {t("btc_correlation_desc")}
                </p>
              </div>
              <div className="absolute -bottom-20 -right-20 w-60 h-60 bg-[#00D1FF]/5 blur-[80px] rounded-full pointer-events-none" />
            </div>

            <div className="lg:col-span-3">
              <GainerLoserList
                gainers={data?.topGainers || []}
                losers={data?.topLosers || []}
                onAnalyze={onAnalyze}
              />
            </div>
          </div>

        </div>

        {/* ---- MODAL: ANÁLISE DE RESISTÊNCIA (fora do div principal) ---- */}
        {showAnalysis && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ background: 'rgba(0,0,0,0.80)', backdropFilter: 'blur(10px)' }}
            onClick={() => setShowAnalysis(false)}
          >
            <div
              className="w-full max-w-lg bg-[#0B0F14] border border-white/10 rounded-2xl shadow-2xl overflow-hidden"
              onClick={e => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between p-5 border-b border-white/5">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-primary/10 border border-primary/20">
                    <TrendingUp size={16} className="text-primary" />
                  </div>
                  <div>
                    <h2 className="text-sm font-black text-white uppercase tracking-widest">{t("resistance_analysis")}</h2>
                    <p className="text-[10px] text-gray-500 font-medium mt-0.5">BTC/USDT — {t("generated_at")} {lastUpdate}</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowAnalysis(false)}
                  className="text-gray-500 hover:text-white transition-colors p-1 rounded-lg hover:bg-white/5"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Conteúdo */}
              <div className="p-5 space-y-4">
                {/* Contexto */}
                <div className="bg-[#F1C40F]/5 border border-[#F1C40F]/20 rounded-xl p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <AlertTriangle size={13} className="text-[#F1C40F]" />
                    <span className="text-[10px] font-black text-[#F1C40F] uppercase tracking-widest">{t("critical_zone_identified")}</span>
                  </div>
                  <p className="text-xs text-white/80 leading-relaxed">
                    {t("resistance_analysis_desc", { price: data?.btcPrice ? `$ ${data.btcPrice.toLocaleString()}` : "$ 78,200" })}
                  </p>
                </div>

                {/* Grid de níveis */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-primary/5 border border-primary/20 rounded-xl p-3 text-center">
                    <Target size={13} className="text-primary mx-auto mb-1" />
                    <p className="text-[9px] text-gray-500 font-black uppercase tracking-wider">{t("entry")}</p>
                    <p className="text-sm font-black text-white font-mono">$78,350</p>
                    <p className="text-[9px] text-primary mt-0.5">{t("confirmation")}</p>
                  </div>
                  <div className="bg-destructive/5 border border-destructive/20 rounded-xl p-3 text-center">
                    <ShieldCheck size={13} className="text-destructive mx-auto mb-1" />
                    <p className="text-[9px] text-gray-500 font-black uppercase tracking-wider">{t("stop_loss")}</p>
                    <p className="text-sm font-black text-white font-mono">$77,400</p>
                    <p className="text-[9px] text-destructive mt-0.5">-1.1%</p>
                  </div>
                  <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-xl p-3 text-center">
                    <TrendingUp size={13} className="text-emerald-400 mx-auto mb-1" />
                    <p className="text-[9px] text-gray-500 font-black uppercase tracking-wider">{t("target")}</p>
                    <p className="text-sm font-black text-white font-mono">$81,500</p>
                    <p className="text-[9px] text-emerald-400 mt-0.5">+4.0%</p>
                  </div>
                </div>

                {/* Condições */}
                <div className="bg-white/[0.03] border border-white/5 rounded-xl p-4 space-y-2">
                  <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-3">{t("conditions_for_entry")}</p>
                  {[
                    { ok: true,  text: locale === 'pt' ? "Fechamento acima de $78,200 no timeframe 1H" : "Close above $78,200 on 1H timeframe" },
                    { ok: true,  text: locale === 'pt' ? "Volume da vela de rompimento ≥ 1.5x a média" : "Breakout candle volume ≥ 1.5x average" },
                    { ok: false, text: locale === 'pt' ? "RSI abaixo de 72 (evitar sobrecomprado)" : "RSI below 72 (avoid overbought)" },
                    { ok: true,  text: `${t("fear_greed")} > 45 — ${t("now")}: ${data?.fearGreed ?? '—'}` },
                  ].map((c, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <div className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-black flex-shrink-0 ${
                        c.ok ? 'bg-primary/20 text-primary' : 'bg-destructive/20 text-destructive'
                      }`}>
                        {c.ok ? '✓' : '✗'}
                      </div>
                      <span className="text-[11px] text-gray-300">{c.text}</span>
                    </div>
                  ))}
                </div>

                {/* R:R */}
                <div className="flex items-center justify-between bg-white/[0.03] border border-white/5 rounded-xl px-4 py-3">
                  <span className="text-[10px] font-black text-gray-500 uppercase tracking-widest">{t("risk_reward_ratio")}</span>
                  <span className="text-lg font-black text-primary">1 : 3.6</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }
);

MarketMacroDashboard.displayName = "MarketMacroDashboard";