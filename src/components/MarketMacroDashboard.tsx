import React, { useState, useEffect } from "react";
import { useI18n } from "@/lib/i18n";
import { formatCurrency, type MarketSentiment } from "@/lib/crypto-data";
import { MetricsGrid } from "./MetricsGrid";
import { SmartSummary } from "./SmartSummary";
import { MarketScore } from "./MarketScore";
import { TrendingUp, TrendingDown, Briefcase, BarChart4, MoveUpRight, MoveDownLeft, AlertCircle, RefreshCw } from "lucide-react";
import { fetchMarketOverview, type MarketOverview, getApiBaseUrl } from "@/lib/exchange-hub-api";
import { useWebSocket } from "@/hooks/useWebSocket";

export const MarketMacroDashboard = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => {
    const { t } = useI18n();
    const [data, setData] = useState<MarketOverview | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const loadData = async () => {
      try {
        setError(null);
        const res = await fetchMarketOverview();
        setData(res);
      } catch (err) {
        setError("Erro ao carregar dados do mercado.");
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    const { isLive } = useWebSocket({
      url: getApiBaseUrl().replace(/^http/, 'ws').replace('/api', '') + '/ws',
      onMessage: (msg) => {
        if (msg.type === "MARKET_OVERVIEW_UPDATE") {
          setData(msg.data);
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
        <div ref={ref} className={`flex flex-col items-center justify-center p-20 space-y-4 glass-card ${className || ""}`} {...props}>
          <RefreshCw size={32} className="text-primary animate-spin" />
          <p className="text-sm text-muted-foreground">Sincronizando com as Corretoras...</p>
        </div>
      );
    }

    if (error && !data) {
      return (
        <div ref={ref} className={`flex flex-col items-center justify-center p-10 space-y-4 glass-card border-destructive/20 ${className || ""}`} {...props}>
          <AlertCircle size={32} className="text-destructive" />
          <p className="text-sm text-foreground font-semibold">{error}</p>
          <button 
            onClick={loadData}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-xs font-bold"
          >
            Tentar Novamente
          </button>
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

    return (
      <div ref={ref} className={`space-y-4 animate-in fade-in duration-500 ${className || ""}`} {...props}>
        <MarketScore />

        <div className={`glass-card p-5 border-l-4 flex items-center justify-between ${
          data?.trend === 'bullish' ? 'border-l-success' : data?.trend === 'bearish' ? 'border-l-destructive' : 'border-l-warning'
        }`}>
          <div>
            <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider mb-1">{t("macro_trend")}</p>
            <div className="flex items-center gap-2">
              <h2 className={`text-2xl font-black uppercase tracking-tight ${
                data?.trend === 'bullish' ? 'text-success' : data?.trend === 'bearish' ? 'text-destructive' : 'text-warning'
              }`}>
                {data?.trend === 'bullish' ? 'Bullish' : data?.trend === 'bearish' ? 'Bearish' : 'Neutral'}
              </h2>
              {data?.trend === 'bullish' ? <TrendingUp className="text-success" size={24} /> : <TrendingDown className="text-destructive" size={24} />}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {data?.trend === 'bullish' 
                ? "Volume institucional crescente com dominância do BTC estável." 
                : "Aguardando confirmação de volume para definição de tendência."}
            </p>
          </div>
          <div className="text-right hidden sm:block">
            <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider mb-1">Status Global</p>
            <span className={`px-2 py-1 rounded text-[10px] font-black border ${
              data?.trend === 'bullish' ? 'bg-success/10 text-success border-success/20' : 'bg-warning/10 text-warning border-warning/20'
            }`}>
              {data?.trend === 'bullish' ? 'RISK-ON' : 'NEUTRAL'}
            </span>
          </div>
        </div>

        <SmartSummary sentiment={sentimentAdapter} />

        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <BarChart4 size={14} className="text-primary" />
              <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">{t("market_analysis")}</h3>
            </div>
            {loading && <RefreshCw size={12} className="text-muted-foreground animate-spin" />}
          </div>
          <MetricsGrid 
            sentiment={sentimentAdapter} 
            proMode={true}
            fundingRate={data?.fundingRate ?? null}
            openInterest={data?.openInterest ?? null}
            longShortRatio={data?.longShortRatio ?? null}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="glass-card p-4 space-y-4">
            <div className="flex items-center gap-2">
              <Briefcase size={15} className="text-accent" />
              <h3 className="text-sm font-bold text-foreground">{t("correlation_btc")}</h3>
            </div>
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <p className="text-2xl font-bold number-mono text-foreground">85%</p>
                <p className="text-[10px] text-muted-foreground">Alta correlação positiva</p>
              </div>
              <div className="w-16 h-16 rounded-full border-4 border-accent/20 border-t-accent flex items-center justify-center">
                <span className="text-[10px] font-bold">ALTA</span>
              </div>
            </div>
            <div className="pt-2 border-t border-border/30">
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                O mercado está acompanhando o Bitcoin em ${data?.btcPrice.toLocaleString()}. Altcoins apresentam maior beta em movimentos de expansão.
              </p>
            </div>
          </div>

          <div className="glass-card p-4">
            <div className="flex items-center gap-2 mb-4">
              <TrendingUp size={15} className="text-success" />
              <h3 className="text-sm font-bold text-foreground">{t("top_movers")}</h3>
            </div>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <p className="text-[10px] font-bold text-success uppercase">Ganhadores</p>
                  {data?.topGainers.map((coin) => (
                    <div key={coin.symbol} className="flex items-center justify-between bg-success/5 p-2 rounded-lg border border-success/10">
                      <span className="text-xs font-bold">{coin.symbol}</span>
                      <span className="text-[10px] font-bold text-success flex items-center gap-0.5">
                        <MoveUpRight size={10} /> +{coin.change.toFixed(1)}%
                      </span>
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  <p className="text-[10px] font-bold text-destructive uppercase">Perdedores</p>
                  {data?.topLosers.map((coin) => (
                    <div key={coin.symbol} className="flex items-center justify-between bg-destructive/5 p-2 rounded-lg border border-destructive/10">
                      <span className="text-xs font-bold">{coin.symbol}</span>
                      <span className="text-[10px] font-bold text-destructive flex items-center gap-0.5">
                        <MoveDownLeft size={10} /> {coin.change.toFixed(1)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
);

MarketMacroDashboard.displayName = "MarketMacroDashboard";
