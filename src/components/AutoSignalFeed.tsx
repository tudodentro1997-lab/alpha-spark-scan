import React, { useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, Clock3, RefreshCw, ShieldCheck, Target, TrendingDown, TrendingUp } from "lucide-react";
import { fetchAutoSignalFeed, type AutoSignalFeed as AutoSignalFeedData, type AutoSignalFeedItem } from "@/lib/exchange-hub-api";
import { formatAssetPrice } from "@/lib/price-format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface AutoSignalFeedProps {
  market: "spot" | "futures";
  isAdmin: boolean;
  isAuthenticated: boolean;
  onAnalyzeAsset?: (symbol: string) => void;
}

function formatElapsed(date?: string | null) {
  if (!date) return "Aguardando primeiro ciclo";
  const elapsedMs = Math.max(0, Date.now() - new Date(date).getTime());
  const minutes = Math.floor(elapsedMs / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  return `há ${Math.floor(minutes / 60)} h`;
}

function formatCountdown(date?: string | null) {
  if (!date) return "--:--";
  const remaining = new Date(date).getTime() - Date.now();
  if (remaining <= 0) return "ATRASADO";
  const minutes = Math.floor(remaining / 60_000);
  const seconds = Math.floor((remaining % 60_000) / 1000);
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function SignalLevel({ label, value, tone }: { label: string; value: number | null; tone: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/25 p-3">
      <span className="block text-[8px] font-black uppercase tracking-widest text-white/40">{label}</span>
      <strong className={cn("mt-1 block text-xs font-black tabular-nums", tone)}>
        {formatAssetPrice(value, { currency: true, empty: "N/D" })}
      </strong>
    </div>
  );
}

function AutoSignalCard({ signal, isAdmin, watching = false, onAnalyzeAsset }: { signal: AutoSignalFeedItem; isAdmin: boolean; watching?: boolean; onAnalyzeAsset?: (symbol: string) => void }) {
  const isLong = signal.direction === "LONG";
  const tradeDirectionLabel = isLong ? "COMPRA" : isAdmin && signal.market === "futures" ? "VENDA / SHORT" : "VENDA / PROTEÇÃO";
  const directionLabel = watching ? "AGUARDAR" : tradeDirectionLabel;
  const directionTone = watching
    ? "border-amber-400/35 bg-amber-400/10 text-amber-300"
    : isLong
    ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-300"
    : "border-rose-400/35 bg-rose-400/10 text-rose-300";

  return (
    <article className={cn(
      "relative overflow-hidden rounded-2xl border bg-[#080B12]/90 p-4 shadow-[0_12px_35px_rgba(0,0,0,0.28)]",
      isLong ? "border-emerald-400/20" : "border-rose-400/20"
    )}>
      <div className={cn("absolute inset-y-0 left-0 w-1", isLong ? "bg-emerald-400" : "bg-rose-400")} />

      <div className="flex items-start justify-between gap-3 pl-1">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-lg font-black text-white tracking-tight">{signal.symbol}</h4>
            <span className="rounded border border-sky-400/20 bg-sky-400/10 px-1.5 py-0.5 text-[8px] font-black uppercase text-sky-300">AI</span>
            <span className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[8px] font-black uppercase text-white/50">{signal.stage}</span>
          </div>
          <p className="mt-1 text-[10px] font-bold text-white/45">
            {signal.setup} · {signal.timeframe} · Score {signal.score}/100{watching ? ` · Viés ${tradeDirectionLabel}` : ""}
          </p>
        </div>
        <div className="text-right">
          <span className={cn("inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-[10px] font-black uppercase", directionTone)}>
            {isLong ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
            {directionLabel}
          </span>
          <span className="mt-1.5 block text-[9px] font-bold text-white/35">{formatElapsed(signal.detectedAt)}</span>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <SignalLevel label={watching ? "Entrada planejada" : "Entrada"} value={signal.entry} tone="text-sky-300" />
        <SignalLevel label="Stop loss" value={signal.stopLoss} tone="text-rose-300" />
        <SignalLevel label="TP1" value={signal.takeProfit1} tone="text-emerald-300" />
        <SignalLevel label="TP2" value={signal.takeProfit2} tone="text-emerald-300" />
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
        <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
          <div className="flex items-start gap-2">
            <AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-300" />
            <div>
              <span className="block text-[8px] font-black uppercase tracking-widest text-white/35">Invalidação</span>
              <p className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-white/65">{signal.invalidation}</p>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.025] px-4 py-3 sm:block sm:min-w-[108px] sm:text-right">
          <span className="text-[8px] font-black uppercase tracking-widest text-white/35">R:R no TP1</span>
          <strong className="block text-sm font-black text-primary">{signal.riskReward ? `1:${signal.riskReward.toFixed(2)}` : "N/D"}</strong>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 border-t border-white/5 pt-3">
        <p className="line-clamp-1 text-[9px] text-white/40">{signal.reason}</p>
        {onAnalyzeAsset ? (
          <button
            type="button"
            onClick={() => onAnalyzeAsset(signal.symbol)}
            className="shrink-0 text-[9px] font-black uppercase tracking-widest text-primary transition hover:text-primary/75"
          >
            Analisar gráfico
          </button>
        ) : null}
      </div>
    </article>
  );
}

export function AutoSignalFeed({ market, isAdmin, isAuthenticated, onAnalyzeAsset }: AutoSignalFeedProps) {
  const [feed, setFeed] = useState<AutoSignalFeedData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, setClockTick] = useState(0);

  const effectiveMarket = isAdmin ? market : "spot";

  const loadFeed = async (showLoading = false) => {
    if (!isAuthenticated) return;
    if (showLoading) setLoading(true);
    try {
      const next = await fetchAutoSignalFeed(effectiveMarket, "safe");
      setFeed(next);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar os sinais automáticos.");
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  useEffect(() => {
    if (!isAuthenticated) return;
    void loadFeed(true);
    const poll = window.setInterval(() => void loadFeed(false), 60_000);
    return () => window.clearInterval(poll);
  }, [effectiveMarket, isAuthenticated]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockTick(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const signals = useMemo(() => feed?.signals || [], [feed?.signals]);
  const watchlist = useMemo(() => feed?.watchlist || [], [feed?.watchlist]);
  const feedIsStale = feed?.status === "STALE";

  if (!isAuthenticated) {
    return (
      <section className="rounded-2xl border border-white/10 bg-white/[0.025] p-6 text-center">
        <ShieldCheck className="mx-auto text-primary/60" size={30} />
        <h3 className="mt-3 text-sm font-black uppercase tracking-widest text-white">Sinais automáticos</h3>
        <p className="mt-2 text-xs text-white/45">Entre na sua conta para acompanhar o Autoscan de 15 minutos.</p>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-primary/15 bg-gradient-to-r from-primary/[0.06] via-white/[0.025] to-cyan-400/[0.05] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/25 bg-primary/10">
            <Activity size={19} className="text-primary" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-black uppercase tracking-[0.18em] text-white">Sinais automáticos</h3>
              <span className="rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[8px] font-black uppercase tracking-widest text-primary">Autoscan 15 min</span>
            </div>
            <p className="mt-1 text-[10px] text-white/45">
              Entradas prontas e setups em observação ficam separados. Última leitura: {formatElapsed(feed?.generatedAt)}
              {feed ? ` · ${feed.analyzed || 0} priorizados de ${feed.universe || feed.analyzed || 0} monitorados em ${effectiveMarket === "futures" ? "Futuros" : "Spot"}.` : "."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-right">
            <span className="block text-[8px] font-black uppercase tracking-widest text-white/35">{feedIsStale ? "Atualização" : "Próximo ciclo"}</span>
            <strong className={cn("flex items-center gap-1.5 text-xs font-black", feedIsStale ? "text-amber-300" : "text-white")}><Clock3 size={12} className={feedIsStale ? "text-amber-300" : "text-primary"} /> {feedIsStale ? "ATRASADA" : formatCountdown(feed?.nextRunAt)}</strong>
          </div>
          <Button type="button" variant="outline" onClick={() => void loadFeed(true)} disabled={loading} className="h-10 w-10 rounded-xl border-white/10 p-0 text-white/60 hover:text-white">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
          </Button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-400/20 bg-rose-400/[0.06] p-4 text-xs text-rose-200">{error}</div>
      ) : loading && !feed ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-8 text-center text-xs font-bold text-white/40">Carregando último ciclo do Autoscan...</div>
      ) : feedIsStale ? (
        <div className="rounded-2xl border border-amber-400/20 bg-amber-400/[0.04] p-7 text-center">
          <AlertTriangle className="mx-auto text-amber-300/70" size={30} />
          <h4 className="mt-3 text-sm font-black text-white">Autoscan aguardando nova leitura</h4>
          <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-white/45">
            O último ciclo de {effectiveMarket === "futures" ? "Futuros" : "Spot"} ficou desatualizado. Nenhum sinal antigo será mostrado como oportunidade atual.
          </p>
        </div>
      ) : signals.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-7 text-center">
          <Target className="mx-auto text-white/20" size={30} />
          <h4 className="mt-3 text-sm font-black text-white">Nenhuma entrada válida neste ciclo</h4>
          <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-white/45">
            O Autoscan não publica ativos apenas para preencher a tela. Candidatos em observação continuam no Radar até confirmarem entrada, stop e alvo coerentes.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {signals.map(signal => (
            <AutoSignalCard key={signal.id} signal={signal} isAdmin={isAdmin} onAnalyzeAsset={onAnalyzeAsset} />
          ))}
        </div>
      )}

      {!feedIsStale && watchlist.length > 0 ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3 px-1">
            <div>
              <h4 className="text-xs font-black uppercase tracking-widest text-amber-200">Em observação</h4>
              <p className="mt-1 text-[10px] text-white/40">Plano técnico existente, mas ainda sem gatilho liberado. Não entrar antes da confirmação.</p>
            </div>
            <span className="rounded-full border border-amber-400/20 bg-amber-400/10 px-2.5 py-1 text-[9px] font-black text-amber-200">{watchlist.length} setup{watchlist.length === 1 ? "" : "s"}</span>
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {watchlist.map(signal => (
              <AutoSignalCard key={`watch:${signal.id}`} signal={signal} isAdmin={isAdmin} watching onAnalyzeAsset={onAnalyzeAsset} />
            ))}
          </div>
        </div>
      ) : null}

      <p className="px-1 text-[9px] leading-relaxed text-white/30">
        Conteúdo informativo. Confirme o candle fechado e dimensione o risco antes de operar. No Spot, sinais de venda indicam proteção, saída ou espera; não representam short automático.
      </p>
    </section>
  );
}
