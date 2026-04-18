import React, { useState, useEffect } from "react";
import { useI18n } from "@/lib/i18n";
import { type MarketSentiment } from "@/lib/crypto-data";
import { MetricsGrid } from "./MetricsGrid";
import { SmartSummary } from "./SmartSummary";
import { MarketScoreGaugeCard, MarketScoreCompositionCard } from "./MarketScore";
import { MacroTrendCard } from "./MacroTrendCard";
import { GainerLoserList } from "./GainerLoserList";
import { Briefcase, BarChart4, RefreshCw, AlertCircle, PlayCircle } from "lucide-react";
import { fetchMarketOverview, type MarketOverview, getApiBaseUrl } from "@/lib/exchange-hub-api";
import { useWebSocket } from "@/hooks/useWebSocket";

export const MarketMacroDashboard = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => {
    const { t } = useI18n();
    const [data, setData] = useState<MarketOverview | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [lastUpdate, setLastUpdate] = useState<string>(new Date().toLocaleTimeString());

    const loadData = async () => {
      try {
        setError(null);
        const res = await fetchMarketOverview();
        setData(res);
        setLastUpdate(new Date().toLocaleTimeString());
      } catch (err) {
        setError("Erro ao carregar dados do mercado.");
      } finally {
        setLoading(false);
      }
    };

    const { isLive } = useWebSocket({
      url: getApiBaseUrl().replace(/^http/, 'ws').replace('/api', '') + '/ws',
      onMessage: (msg) => {
        if (msg.type === "MARKET_OVERVIEW_UPDATE") {
          setData(msg.data);
          setLastUpdate(new Date().toLocaleTimeString());
          setError(null);
        }
      },
      fallback: loadData,
      fallbackInterval: 15000
    });

    useEffect(() => {
      loadData();
    }, []);

    if (loading && !data) {
      return (
        <div ref={ref} className="flex flex-col items-center justify-center p-24 space-y-6 glass-premium">
          <div className="w-16 h-16 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
          <div className="text-center space-y-2">
            <p className="text-xs font-black text-primary uppercase tracking-[0.4em] animate-pulse">Sincronizando Core</p>
            <p className="text-[10px] text-muted-foreground italic">Inteligência Institucional Alpha Spark</p>
          </div>
        </div>
      );
    }

    const sentimentAdapter: MarketSentiment = {
      fearGreedIndex: data?.fearGreed || 50,
      fearGreedLabel: data?.fearGreed && data.fearGreed > 50 ? "Ganância" : "Medo",
      btcDominance: data?.btcDominance || 0,
      totalMarketCap: data?.marketCap || 0,
      total24hVolume: data?.volume24h || 0,
      topGainers: data?.topGainers?.length || 0,
      topLosers: data?.topLosers?.length || 0,
      longShortRatio: data?.longShortRatio ?? 0,
    };

    const scoreDataMock = {
        score: Math.round(((data?.fearGreed || 50) + (data?.btcDominance || 50)) / 2),
        signal: (data?.trend?.toUpperCase() as any) || "NEUTRO",
        breakdown: [
            { name: "Fear & Greed Index", pts: data?.fearGreed ? Math.round(data.fearGreed/10) : 5, max: 10, color: (data?.fearGreed || 50) > 50 ? "bullish" : "bearish", label: "Sentimento de mercado" },
            { name: "BTC Dominance", pts: data?.btcDominance ? Math.round(data.btcDominance/10) : 5, max: 10, color: "bullish", label: "Fluxo de capital" },
            { name: "Tendência BTC", pts: data?.trend === 'bullish' ? 9 : 3, max: 10, color: "bullish", label: "Estrutura de preço" },
        ],
        insight: `Mercado em fase de ${data?.trend === 'bullish' ? 'expansão' : 'consolidação'}. Dominância do BTC em ${data?.btcDominance}% sugere apetite institucional.`,
        available: 8,
        missing: 0,
        timestamp: Date.now(),
        rawData: {
            price: data?.btcPrice,
            fundingRate: data?.fundingRate,
            rsi: 58.34,
            longShortRatio: data?.longShortRatio,
            openInterest: data?.openInterest
        }
    };

    return (
      <div ref={ref} className={`space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-1000 ${className || ""}`} {...props}>
        
        {/* HEADER SECTION */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-2">
           <div>
              <p className="text-[10px] font-black text-primary uppercase tracking-[0.3em] mb-1">VISÃO GLOBAL</p>
              <h1 className="text-4xl font-black tracking-tighter text-white">Mercado <span className="text-primary italic">Macro</span></h1>
              <p className="text-[11px] text-muted-foreground max-w-md mt-2 font-medium opacity-70">
                 Inteligência de mercado para decisões institucionais de alto impacto em tempo real.
              </p>
           </div>
           <div className="text-right">
              <p className="text-[9px] font-black text-muted-foreground uppercase tracking-widest mb-1">Última Atualização</p>
              <div className="flex items-center justify-end gap-2">
                 <span className="text-xl font-black number-mono text-white">{lastUpdate}</span>
                 <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-primary/10 border border-primary/20">
                    <div className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                    <span className="text-[9px] font-bold text-primary uppercase">Tempo Real</span>
                 </div>
              </div>
           </div>
        </div>

        {/* TOP ROW: SCORE | COMPOSITION | TREND */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 auto-rows-fr">
           <MarketScoreGaugeCard data={scoreDataMock as any} loading={loading} />
           <MarketScoreCompositionCard data={scoreDataMock as any} />
           <MacroTrendCard 
             trend={data?.trend as any || 'neutral'} 
             description={data?.trend === 'bullish' 
                ? "Volume institucional crescente com dominância do BTC estável em níveis macro." 
                : "Aguardando confirmação de volume para definição de tendência clara."} 
           />
        </div>

        {/* SUMMARY SECTION */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-center">
            <div className="lg:col-span-3">
               <SmartSummary sentiment={sentimentAdapter} />
            </div>
            <div className="glass-premium p-6 flex flex-col justify-center h-full group hover:border-primary/40 transition-all cursor-pointer">
               <div className="flex items-center gap-2 mb-3">
                  <div className="w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(241,196,15,0.5)]" />
                  <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">Ação Recomendada</p>
               </div>
               <p className="text-xs text-foreground/80 font-bold mb-4 leading-snug">
                  Acompanhe ruptura da resistência em $78,200 para sinal Alpha.
               </p>
               <button className="w-full py-3 bg-primary text-black font-black text-[11px] rounded-xl flex items-center justify-center gap-2 hover:opacity-90 transition-opacity uppercase tracking-widest">
                  VER ANÁLISE <PlayCircle size={14} />
               </button>
            </div>
        </div>

        {/* ANALYSIS GRID */}
        <div className="space-y-4">
           <div className="flex items-center gap-2 px-1">
              <BarChart4 size={16} className="text-primary" />
              <h3 className="text-[11px] font-black text-muted-foreground uppercase tracking-[0.2em]">Análise de Mercado</h3>
           </div>
           <MetricsGrid 
              sentiment={sentimentAdapter} 
              proMode={true}
              fundingRate={data?.fundingRate ?? null}
              openInterest={data?.openInterest ?? null}
              longShortRatio={data?.longShortRatio ?? null}
           />
        </div>

        {/* BOTTOM ROW: CORRELATION | MOVERS */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
           <div className="md:col-span-2 glass-premium p-6 flex flex-col justify-between relative overflow-hidden group">
              <div>
                <div className="flex items-center gap-2 mb-6">
                  <div className="p-1.5 rounded-lg bg-accent/10 border border-accent/20">
                     <Briefcase size={16} className="text-accent" />
                  </div>
                  <h3 className="text-[11px] font-black text-muted-foreground uppercase tracking-[0.2em]">Correlação BTC</h3>
                </div>
                
                <div className="flex items-center justify-between relative z-10">
                   <div className="space-y-1">
                      <p className="text-5xl font-black text-foreground tracking-tighter">85%</p>
                      <p className="text-[11px] text-muted-foreground font-bold opacity-60">Alta correlação positiva</p>
                   </div>
                   <div className="w-24 h-24 rounded-full border-8 border-accent/5 flex items-center justify-center relative">
                      <div className="absolute inset-0 rounded-full border-t-8 border-accent shadow-[0_0_20px_rgba(0,209,255,0.2)]" />
                      <span className="text-[11px] font-black text-accent tracking-tighter">ALTA</span>
                   </div>
                </div>
              </div>
              
              <p className="text-[12px] text-muted-foreground/70 mt-8 leading-relaxed font-medium pt-6 border-t border-white/5 relative z-10">
                 O mercado está acompanhando o Bitcoin em <span className="text-foreground font-bold">${data?.btcPrice.toLocaleString()}</span>. Altcoins apresentam maior beta em movimentos de expansão.
              </p>

              {/* Decorative radial blur */}
              <div className="absolute -bottom-10 -right-10 w-40 h-40 bg-accent/5 blur-[60px] rounded-full pointer-events-none" />
           </div>

           <div className="md:col-span-3 h-full">
              <GainerLoserList 
                gainers={data?.topGainers || []} 
                losers={data?.topLosers || []} 
              />
           </div>
        </div>

      </div>
    );
  }
);

MarketMacroDashboard.displayName = "MarketMacroDashboard";
