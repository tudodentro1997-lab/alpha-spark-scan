import React, { useState, useEffect } from "react";
import { useI18n } from "@/lib/i18n";
import { type MarketSentiment } from "@/lib/crypto-data";
import { MetricsGrid } from "./MetricsGrid";
import { SmartSummary } from "./SmartSummary";
import { MarketScoreGaugeCard } from "./MarketScore";
import { BTCMacroCompass } from "./BTCMacroCompass";
import { MacroTrendCard } from "./MacroTrendCard";
import { LiquidityMap } from "./LiquidityMap";
import { HoldPortfolioPanel } from "./HoldPortfolioPanel";
import { OverviewOpportunities } from "./OverviewOpportunities";
import { PatternHunterCards } from "./PatternHunterCards";
import { 
  X, TrendingUp, ShieldCheck, Target, AlertTriangle, 
  Layers, Search, Zap 
} from "lucide-react";
import { fetchMarketOverview, type MarketOverview, getApiBaseUrl } from "@/lib/exchange-hub-api";
import { useWebSocket } from "@/hooks/useWebSocket";
import { OverviewNewsBrief } from "./OverviewNewsBrief";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { CryptoHeatmap } from "./CryptoHeatmap";
import type { MarketNavigationAsset } from "@/lib/market-navigation";

export interface MarketMacroDashboardProps extends React.HTMLAttributes<HTMLDivElement> {
  onAnalyze?: (symbol: string) => void;
  onOpenNews?: () => void;
  onSwitchTab?: (tab: string) => void;
  heatmapPairs?: string[];
  onHeatmapAnalyze?: (asset: MarketNavigationAsset) => void;
  onHeatmapLive?: (asset: MarketNavigationAsset) => void;
  onHeatmapNews?: (asset: MarketNavigationAsset) => void;
}

export const MarketMacroDashboard = React.forwardRef<HTMLDivElement, MarketMacroDashboardProps>(
  ({ className, onAnalyze, onOpenNews, onSwitchTab, heatmapPairs = [], onHeatmapAnalyze, onHeatmapLive, onHeatmapNews, ...props }, ref) => {
    const { t, locale } = useI18n();
    const { user, isAdmin, isAuthenticated } = useAuth();
    const [data, setData] = useState<MarketOverview | null>(null);
    const [scoreData, setScoreData] = useState<import('./MarketScore').MarketScoreData>(null);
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

    useWebSocket<MarketOverview>({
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
      fearGreedIndex: data?.fearGreed ?? 0,
      fearGreedLabel: data?.fearGreed == null ? "Indisponivel" : data.fearGreed > 50 ? t("greed") : t("fear"),
      btcDominance: data?.btcDominance ?? 0,
      totalMarketCap: data?.marketCap ?? 0,
      total24hVolume: data?.volume24h ?? 0,
      topGainers: data?.topGainers?.length || 0,
      topLosers: data?.topLosers?.length || 0,
      longShortRatio: data?.longShortRatio ?? 0,
    };

    // Mobile responsive state & sub-tab selector
    const [isMobile, setIsMobile] = useState(false);
    const [activeSubTab, setActiveSubTab] = useState("radar");
    
    useEffect(() => {
      const checkMobile = () => setIsMobile(window.innerWidth < 768);
      checkMobile();
      window.addEventListener('resize', checkMobile);
      return () => window.removeEventListener('resize', checkMobile);
    }, []);

    return (
      <>
        <div ref={ref} className={`${isMobile ? "space-y-4" : "space-y-8"} animate-in fade-in slide-in-from-bottom-6 duration-1000 w-full max-w-none pb-12 ${className || ""}`} {...props}>

          {/* HERO HEADER */}
          {isMobile ? (
            <div className="px-1 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <TrendingUp size={13} className="text-primary animate-pulse" />
                  <span className="text-[9px] font-black text-primary uppercase tracking-[0.2em] font-heading">{t("global_view")}</span>
                </div>
                <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-primary/10 border border-primary/20">
                  <div className="w-1 h-1 rounded-full bg-primary animate-pulse" />
                  <span className="text-[8px] font-black text-primary uppercase tracking-wider">{t("real_time")}</span>
                </div>
              </div>
              <div className="flex items-baseline justify-between">
                <h1 className="text-3xl font-black tracking-tightest text-white leading-none">
                  {t("market")} <span className="text-primary italic">Macro</span>
                </h1>
                <span className="text-[11px] text-[#8B9CAD] font-bold">Att: {lastUpdate}</span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 px-1">
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <TrendingUp size={14} className="text-primary" />
                  <span className="text-[10px] font-black text-primary uppercase tracking-[0.3em] font-heading">{t("global_view")}</span>
                </div>
                <h1 className="text-4xl md:text-6xl font-black tracking-tightest text-white leading-none">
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
          )}

          <CryptoHeatmap overview={data} pairs={heatmapPairs} onAnalyze={asset => onHeatmapAnalyze?.(asset)} onLive={asset => onHeatmapLive?.(asset)} onNews={asset => onHeatmapNews?.(asset)} />

          {/* ── RESPONSIVE MAIN CONTENT ── */}
          {isMobile ? (
            <div className="space-y-5">
              {/* 1. Saldo de Créditos e Plano (Largura Total Premium) */}
              <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-between font-heading">
                <div>
                  <span className="text-[9px] font-black text-white/40 uppercase tracking-widest">Meu Plano</span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="text-sm font-black text-white uppercase tracking-wider">
                      {(user?.plano || "FREE").toUpperCase()} MEMBER
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[9px] font-black text-white/40 uppercase tracking-widest">Nexus Credits</span>
                  <p className="text-base font-black text-[#C7A85F] mt-0.5">
                    {isAdmin ? "INCLUÍDO / ADMIN" : `${user?.creditBalance ?? 0} Credits`}
                  </p>
                </div>
              </div>

              {/* 2. Ação Principal (Botão de 48px de altura, largura total) */}
              <Button 
                onClick={() => onSwitchTab?.('manual-analysis')}
                className="w-full h-14 rounded-2xl font-black text-sm uppercase tracking-wider bg-white text-slate-950 hover:bg-white/90 shadow-lg flex items-center justify-center gap-2"
              >
                <Search size={18} />
                Analisar Novo Ativo
              </Button>

              {/* 3. Oportunidade em Destaque */}
              <div className="space-y-2">
                <span className="text-[10px] font-black text-white/45 uppercase tracking-[0.2em] px-1 font-heading">Oportunidade em Destaque</span>
                <OverviewOpportunities />
              </div>

              {/* 4. Resumo de Mercado (Linear, sem grade de caixas espremidas) */}
              <div className="space-y-4">
                <span className="text-[10px] font-black text-white/45 uppercase tracking-[0.2em] px-1 font-heading">Resumo do Mercado</span>
                <div className="space-y-4">
                  <MarketScoreGaugeCard data={scoreData} loading={loading} />
                  <MacroTrendCard 
                    trend={data?.trend || 'neutral'} 
                    description={scoreData?.insight || t("macro_market_desc")} 
                  />
                  <BTCMacroCompass vitals={scoreData?.rawData} />
                </div>
              </div>

              {/* 5. Restante do Conteúdo */}
              <div className="relative rounded-2xl border border-white/[0.08] bg-[#050608]/92 p-1 shadow-andros-xs">
                <div className="flex items-center gap-1">
                  {[
                    { id: 'radar', label: 'Alertas Radar' },
                    { id: 'hold', label: 'Portfólio' }
                  ].map((subT) => {
                    const isActive = activeSubTab === subT.id;
                    return (
                      <button
                        key={subT.id}
                        type="button"
                        onClick={() => {
                          if (subT.id === 'radar') {
                            setActiveSubTab('radar');
                          } else {
                            setActiveSubTab('hold');
                          }
                        }}
                        className={`flex-1 py-2.5 px-2 text-[10px] font-black uppercase tracking-widest text-center transition-all rounded-xl border border-transparent whitespace-nowrap min-h-[44px] ${
                          isActive 
                            ? "bg-white text-slate-950 shadow-andros-xs border-white" 
                            : "text-white/48 hover:text-white/80 hover:bg-white/[0.06]"
                        }`}
                      >
                        {subT.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-4 mt-1">
                {activeSubTab === 'radar' && (
                  <div className="space-y-4 animate-in fade-in duration-300">
                    <PatternHunterCards />
                    {data?.importantNews && data.importantNews.length > 0 && (
                      <OverviewNewsBrief items={data.importantNews} onOpenNews={onOpenNews} />
                    )}
                  </div>
                )}

                {activeSubTab === 'hold' && (
                  <div className="space-y-4 animate-in fade-in duration-300">
                    <HoldPortfolioPanel onAnalyze={onAnalyze} />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-3 space-y-4">
                <MarketScoreGaugeCard data={scoreData} loading={loading} compact />
                <MacroTrendCard 
                  trend={data?.trend || 'neutral'} 
                  description={scoreData?.insight || t("macro_market_desc")} 
                  compact
                />
                <HoldPortfolioPanel onAnalyze={onAnalyze} />
                <OverviewOpportunities />
                <PatternHunterCards />
                
                {data?.importantNews && data.importantNews.length > 0 && (
                  <OverviewNewsBrief items={data.importantNews} onOpenNews={onOpenNews} />
                )}
              </div>
              <div className="xl:col-span-9 space-y-6">
                <BTCMacroCompass vitals={scoreData?.rawData} />
                <LiquidityMap defaultSymbol="BTCUSDT" compact />
              </div>
            </div>
          )}

          <SmartSummary sentiment={sentimentAdapter} />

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
