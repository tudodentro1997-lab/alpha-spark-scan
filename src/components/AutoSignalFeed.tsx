import React, { useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, Clock3, RefreshCw, ShieldCheck, Target, TrendingDown, TrendingUp, Sparkles, Lock, Loader2, Radar } from "lucide-react";
import { fetchAutoSignalFeed, fetchNexusRadarDetection, type AutoSignalFeed as AutoSignalFeedData, type AutoSignalFeedItem } from "@/lib/exchange-hub-api";
import { formatAssetPrice } from "@/lib/price-format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { authApi } from "@/lib/auth-api";
import { useToast } from "@/hooks/use-toast";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { AndrosSignalCard, type SignalPresentationMode } from "@/components/andros-signal/SignalExperience";

interface AutoSignalFeedProps {
  market: "spot" | "futures" | "forex" | "stock" | "commodity";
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

function formatSignalTime(dateStr?: string | null) {
  if (!dateStr) return "";
  try {
    const date = new Date(dateStr);
    return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    return "";
  }
}

function formatCountdown(date?: string | null) {
  if (!date) return "--:--";
  const remaining = new Date(date).getTime() - Date.now();
  if (remaining <= 0) return "ATRASADO";
  const minutes = Math.floor(remaining / 60_000);
  const seconds = Math.floor((remaining % 60_000) / 1000);
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatLeadTime(seconds?: number) {
  const totalMinutes = Math.max(0, Math.floor(Number(seconds || 0) / 60));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}min`;
  return `${minutes} min`;
}

function SignalLevel({ label, value, tone, market }: { label: string; value: number | null; tone: string; market?: string }) {
  const formatted = React.useMemo(() => {
    if (value === null) return "N/D";
    if (market === 'forex') {
      return `$${value.toFixed(5)}`;
    }
    if (market === 'stock') {
      return `$${value.toFixed(2)}`;
    }
    return formatAssetPrice(value, { currency: true, empty: "N/D" });
  }, [value, market]);

  return (
    <div className="rounded-xl border border-white/10 bg-black/25 p-3">
      <span className="block text-[8px] font-black uppercase tracking-widest text-white/40">{label}</span>
      <strong className={cn("mt-1 block text-xs font-black tabular-nums", tone)}>
        {formatted}
      </strong>
    </div>
  );
}

function SignalRangeLevel({ label, low, high, fallback, tone, market }: { label: string; low?: number | null; high?: number | null; fallback: number | null; tone: string; market?: string }) {
  const formatValue = React.useCallback((value: number | null | undefined) => {
    if (!value) return "N/D";
    if (market === 'forex') return `$${value.toFixed(5)}`;
    if (market === 'stock') return `$${value.toFixed(2)}`;
    return formatAssetPrice(value, { currency: true, empty: "N/D" });
  }, [market]);

  const formatted = React.useMemo(() => {
    const lowValue = Number(low || 0);
    const highValue = Number(high || 0);
    if (lowValue > 0 && highValue > 0 && Math.abs(highValue - lowValue) > 0) {
      return `${formatValue(lowValue)} - ${formatValue(highValue)}`;
    }
    return formatValue(fallback);
  }, [fallback, formatValue, high, low]);

  return (
    <div className="rounded-xl border border-white/10 bg-black/25 p-3">
      <span className="block text-[8px] font-black uppercase tracking-widest text-white/40">{label}</span>
      <strong className={cn("mt-1 block text-[11px] font-black tabular-nums", tone)}>
        {formatted}
      </strong>
    </div>
  );
}

function AutoSignalCard({ signal, isAdmin, watching = false, onAnalyzeAsset, onUnlock, onViewNexusDetection }: { signal: AutoSignalFeedItem & { isLocked?: boolean }; isAdmin: boolean; watching?: boolean; onAnalyzeAsset?: (symbol: string) => void; onUnlock?: (signalId: string) => void; onViewNexusDetection?: (detectionId: string, symbol: string) => void }) {
  const [unlocking, setUnlocking] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const isLong = signal.direction === "LONG";
  const hasCompletePlan = Number(signal.entry) > 0 && Number(signal.stopLoss) > 0 && Number(signal.takeProfit1) > 0;
  const readyStage = ["ENTRY", "EXECUTABLE"].includes(String(signal.stage || "").toUpperCase());
  const isReadySignal = !watching && signal.readyToTrade === true && readyStage;
  const isExecutionBlocked = signal.executionBlocked === true || (signal.executionBlockers || []).length > 0;
  const isActionable = isReadySignal && hasCompletePlan && !isExecutionBlocked;
  const isTraditional = ["forex", "commodity"].includes(signal.market || "");
  const tradeDirectionLabel = isLong ? "COMPRA" : (isTraditional || (isAdmin && signal.market === "futures") ? "VENDA / SHORT" : "VENDA / PROTEÇÃO");
  const directionLabel = watching ? "AGUARDAR" : isActionable ? tradeDirectionLabel : "AGUARDAR CONFIRMACAO";
  const directionTone = watching || !isActionable
    ? "border-amber-400/35 bg-amber-400/10 text-amber-300"
    : isLong
    ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-300"
    : "border-rose-400/35 bg-rose-400/10 text-rose-300";
  const statusText = watching
    ? "Plano condicional: nao entrar antes da confirmacao."
    : isExecutionBlocked
      ? `Oportunidade no radar agressivo: ${signal.blockedReasonText || signal.blockedReason || "aguardando confirmacao operacional"}.`
    : isActionable
      ? "Sinal acionavel: entrada, stop, alvo e validade do ciclo definidos."
      : "Ainda nao e sinal acionavel: aguarde gatilho completo antes de operar.";
  const statusTone = isActionable
    ? "border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-200"
    : "border-amber-400/20 bg-amber-400/[0.07] text-amber-200";

  const marketLabel = (() => {
    const m = String(signal.market || '').toLowerCase();
    if (m === 'spot' || m === 'futures' || m === 'crypto') return 'CRIPTO';
    if (m === 'forex') return 'FOREX';
    if (m === 'stock') return 'AÇÃO';
    if (m === 'commodity') return 'COMMODITY';
    return m.toUpperCase();
  })();

  const marketBadgeTone = (() => {
    const m = String(signal.market || '').toLowerCase();
    if (m === 'spot' || m === 'futures' || m === 'crypto') return 'border-purple-500/20 bg-purple-500/10 text-purple-300';
    if (m === 'forex') return 'border-blue-400/20 bg-blue-400/10 text-blue-300';
    if (m === 'stock') return 'border-amber-500/20 bg-amber-500/10 text-amber-300';
    if (m === 'commodity') return 'border-pink-500/20 bg-pink-500/10 text-pink-300';
    return 'border-white/10 bg-white/5 text-white/50';
  })();
  const tierLabel = signal.signalTierLabel || (
    signal.signalTier === "ELITE"
      ? "Elite"
      : signal.signalTier === "HIGH_CONFIDENCE"
      ? "Alta Confianca"
      : "Agressivo/Radar"
  );
  const tierTone = signal.signalTier === "ELITE"
    ? "border-emerald-300/30 bg-emerald-300/10 text-emerald-200"
    : signal.signalTier === "HIGH_CONFIDENCE"
    ? "border-sky-300/25 bg-sky-300/10 text-sky-200"
    : "border-amber-300/25 bg-amber-300/10 text-amber-200";

  if (signal.isLocked) {
    return (
      <article className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#080B12]/90 p-4 shadow-[0_12px_35px_rgba(0,0,0,0.28)]">
        <div className="absolute inset-y-0 left-0 w-1 bg-[#D6B66C] animate-pulse" />

        <div className="flex items-start justify-between gap-3 pl-1">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-lg font-black text-white tracking-tight">{signal.symbol}</h4>
              <span className={cn("rounded border px-1.5 py-0.5 text-[8px] font-black uppercase", marketBadgeTone)}>{marketLabel}</span>
              <span className="rounded border border-sky-400/20 bg-sky-400/10 px-1.5 py-0.5 text-[8px] font-black uppercase text-sky-300">AI</span>
              <span className={cn("rounded border px-1.5 py-0.5 text-[8px] font-black uppercase", tierTone)}>{tierLabel}</span>
              <span className={cn(
                "animate-pulse rounded border px-2 py-0.5 text-[8px] font-black uppercase tracking-wider",
                isReadySignal
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/35 bg-amber-500/10 text-amber-300"
              )}>
                {isReadySignal ? "ENTRADA PRONTA" : watching ? "SETUP EM OBSERVACAO" : "AGUARDAR GATILHO"}
              </span>
            </div>
            <p className="mt-1 text-[10px] font-bold text-white/45">
              {signal.timeframe} · Score {signal.score}/100
            </p>
          </div>
          <div className="text-right">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/20 bg-amber-400/[0.04] px-3 py-2 text-[10px] font-black uppercase text-amber-300">
              <Lock size={12} className="text-amber-400" />
              BLOQUEADO
            </span>
            <span className="mt-1.5 block text-[9px] font-bold text-white/35">
              Detectado às {formatSignalTime(signal.lastSeenAt || signal.publishedAt || signal.detectedAt)}
            </span>
          </div>
        </div>

        <div className="relative mt-4 rounded-xl border border-white/5 bg-white/[0.01] p-5 text-center overflow-hidden">
          <div className="absolute inset-0 backdrop-blur-[4px] bg-black/40 pointer-events-none" />
          
          <div className="relative z-10 flex flex-col items-center justify-center py-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#D6B66C]/30 bg-[#D6B66C]/10 shadow-[0_0_15px_rgba(214,182,108,0.2)] mb-3">
              <Lock size={16} className="text-[#D6B66C]" />
            </div>
            
            <h4 className="text-xs font-black uppercase tracking-wider text-white">CONEXÃO INSTITUCIONAL PROTEGIDA</h4>
            <p className="mt-1 text-[10px] text-white/50 max-w-xs leading-normal">
              Desbloqueie este sinal de alta precisão por 10 créditos Nexus.
            </p>
            
            <Button
              type="button"
              disabled={unlocking}
              onClick={async () => {
                if (!onUnlock) return;
                setUnlocking(true);
                try {
                  await onUnlock(signal.id);
                } finally {
                  setUnlocking(false);
                }
              }}
              className="mt-4 bg-[#D6B66C] hover:bg-[#E4C87C] text-black font-black text-xs uppercase tracking-wider h-11 sm:h-9 px-6 rounded-xl shadow-andros-sm transition-all duration-75 active:scale-95"
            >
              {unlocking ? (
                <Loader2 size={13} className="animate-spin mr-1.5" />
              ) : (
                <Sparkles size={13} className="mr-1.5" />
              )}
              LIBERAR SINAL (10 CRÉDITOS)
            </Button>
          </div>
        </div>
      </article>
    );
  }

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
            <span className={cn("rounded border px-1.5 py-0.5 text-[8px] font-black uppercase", marketBadgeTone)}>{marketLabel}</span>
            <span className="rounded border border-sky-400/20 bg-sky-400/10 px-1.5 py-0.5 text-[8px] font-black uppercase text-sky-300">AI</span>
            <span className={cn("rounded border px-1.5 py-0.5 text-[8px] font-black uppercase", tierTone)}>{tierLabel}</span>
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
          <span className="mt-1.5 block text-[9px] font-bold text-white/35">Atualizado às {formatSignalTime(signal.lastSeenAt || signal.publishedAt || signal.detectedAt)}</span>
        </div>
      </div>

      <div className={cn("mt-4 rounded-xl border px-3 py-2", statusTone)}>
        <div className="flex items-start gap-2">
          {isActionable ? <ShieldCheck size={14} className="mt-0.5 shrink-0" /> : <Clock3 size={14} className="mt-0.5 shrink-0" />}
          <div>
            <span className="block text-[8px] font-black uppercase tracking-widest opacity-70">Veredito Andros</span>
            <p className="mt-0.5 text-[10px] font-bold leading-relaxed">{statusText}</p>
          </div>
        </div>
      </div>

       {/* Níveis operacionais - Sempre visíveis */}
       <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
         <SignalRangeLevel label={watching ? "Zona planejada" : "Zona de entrada"} low={signal.entryLow || signal.entryRange?.low} high={signal.entryHigh || signal.entryRange?.high} fallback={signal.entry} tone="text-sky-300" market={signal.market} />
         <SignalLevel label="Stop loss" value={signal.stopLoss} tone="text-rose-300" market={signal.market} />
         <SignalLevel label="TP1" value={signal.takeProfit1} tone="text-emerald-300" market={signal.market} />
         <SignalLevel label="TP2" value={signal.takeProfit2} tone="text-emerald-300" market={signal.market} />
       </div>

       {/* Detalhes expansíveis no mobile ou sempre visíveis no desktop */}
       {(!isMobile || isExpanded) ? (
         <div className="space-y-3 mt-3 animate-in fade-in duration-200">
           {signal.nexusMatch?.matched && (
             <div className="rounded-xl border border-cyan-300/25 bg-cyan-400/[0.06] p-3">
               <div className="flex items-center gap-2 text-cyan-100">
                 <Radar size={14} className="text-cyan-300" />
                 <span className="text-[9px] font-black uppercase tracking-widest">Detectado antecipadamente pelo Nexus Radar</span>
               </div>
               <p className="mt-2 text-[11px] font-bold text-white/80">O Nexus identificou este movimento {formatLeadTime(signal.nexusMatch.leadTimeSeconds)} antes.</p>
               <div className="mt-3 grid grid-cols-2 gap-2 text-[10px] text-white/60 sm:grid-cols-3">
                 <span>Preco Nexus <strong className="block text-cyan-100">{formatAssetPrice(signal.nexusMatch.detectedPrice, { currency: true })}</strong></span>
                 <span>Preco confirmado <strong className="block text-cyan-100">{formatAssetPrice(signal.nexusMatch.confirmedPrice, { currency: true })}</strong></span>
                 <span>{signal.nexusMatch.movementType === 'ADVERSE' ? 'Movimento contrario' : 'Movimento ate confirmar'} <strong className={cn("block", signal.nexusMatch.movementType === 'ADVERSE' ? 'text-rose-300' : 'text-emerald-300')}>{signal.nexusMatch.movementPercent >= 0 ? '+' : ''}{signal.nexusMatch.movementPercent.toFixed(2)}%</strong></span>
               </div>
               <p className="mt-2 text-[9px] text-white/45">Score inicial {signal.nexusMatch.initialScore}/100 · Timeframe {signal.nexusMatch.timeframe}</p>
               {onViewNexusDetection && <button type="button" onClick={() => onViewNexusDetection(signal.nexusMatch!.nexusDetectionId, signal.symbol)} className="mt-3 text-[10px] font-black uppercase tracking-widest text-cyan-200 hover:text-white">Ver deteccao original</button>}
             </div>
           )}

           <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
             <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
               <div className="flex items-start gap-2">
                 <AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-300" />
                 <div>
                   <span className="block text-[8px] font-black uppercase tracking-widest text-white/35">Invalidação</span>
                   <p className="mt-1 text-[10px] leading-relaxed text-white/65">{signal.invalidation}</p>
                 </div>
               </div>
             </div>
             <div className="flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.025] px-4 py-3 sm:block sm:min-w-[108px] sm:text-right">
               <span className="text-[8px] font-black uppercase tracking-widest text-white/35">R:R no TP1</span>
               <strong className="block text-sm font-black text-primary">{signal.riskReward ? `1:${signal.riskReward.toFixed(2)}` : "N/D"}</strong>
             </div>
           </div>

           <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
             <div className="rounded-xl border border-amber-400/15 bg-amber-400/[0.045] p-3">
               <span className="block text-[8px] font-black uppercase tracking-widest text-amber-200/80">Trade so fica bom se</span>
               <p className="mt-1 text-[10px] leading-relaxed text-white/60">
                 {isActionable ? "Preco respeitar a zona de entrada e o stop continuar tecnicamente valido." : isExecutionBlocked ? "O blocker operacional sumir e a confirmacao prevista pelo motor aparecer." : "O gatilho confirmar e o plano sair com entrada, stop e alvo completos."}
               </p>
             </div>
             <div className="rounded-xl border border-rose-400/15 bg-rose-400/[0.045] p-3">
               <span className="block text-[8px] font-black uppercase tracking-widest text-rose-200/80">Nao operar se</span>
               <p className="mt-1 text-[10px] leading-relaxed text-white/60">
                 {hasCompletePlan ? "Preco ja passou da zona ideal, perdeu a invalidacao ou o sinal expirou." : "Faltar entrada, stop, alvo ou validade objetiva do sinal."}
               </p>
             </div>
           </div>

           {signal.reason && (
             <div className="rounded-xl border border-white/5 bg-white/[0.01] p-3 text-[10px] text-white/50 leading-relaxed">
               <span className="block text-[8px] font-black uppercase tracking-widest text-white/35 mb-1">Justificativa Técnica</span>
               {signal.reason}
             </div>
           )}

           {isMobile && (
             <button 
               type="button" 
               onClick={() => setIsExpanded(false)}
               className="w-full py-2.5 text-[9px] font-black uppercase tracking-widest text-white/35 hover:text-white/60 bg-white/5 border border-white/10 rounded-xl transition-all min-h-[44px]"
             >
               Recolher detalhes ×
             </button>
           )}
         </div>
       ) : (
         <button 
           type="button" 
           onClick={() => setIsExpanded(true)}
           className="w-full mt-3 py-2.5 text-[9px] font-black uppercase tracking-widest text-[#9CA3D4] hover:text-white bg-white/[0.03] border border-white/10 hover:bg-white/[0.06] rounded-xl transition-all min-h-[44px]"
         >
           Ver Justificativa e Invalidação (+detalhes)
         </button>
       )}

       <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/5 pt-3">
         <p className="line-clamp-1 text-[9px] text-white/40">Frequência: {signal.timeframe} · Atualização automática</p>
         {onAnalyzeAsset && (
           <button
             type="button"
             onClick={() => onAnalyzeAsset(signal.symbol)}
             className="shrink-0 text-xs font-black uppercase tracking-widest text-primary transition hover:text-primary/75 px-3.5 py-2 bg-white/5 border border-white/10 rounded-lg active:scale-95 duration-75 min-h-[40px] flex items-center justify-center"
           >
             Analisar gráfico
           </button>
         )}
       </div>
    </article>
  );
}

export function AutoSignalFeed({ market, isAdmin, isAuthenticated, onAnalyzeAsset }: AutoSignalFeedProps) {
  const { user, refreshProfile } = useAuth();
  const { toast } = useToast();
  const [feed, setFeed] = useState<AutoSignalFeedData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toggling, setToggling] = useState(false);
  const [, setClockTick] = useState(0);
  const [presentationMode, setPresentationMode] = useLocalStorage<SignalPresentationMode>("andros_signal_presentation_mode_v1", "SIMPLE");

  const adminEmail = import.meta.env.VITE_ADMIN_EMAIL || "admin@andros.app";
  const isAdminUser = isAdmin || user?.email === adminEmail;
  const isEnabled = Boolean(user?.autoSignalsEnabled);
  const effectiveMarket = ['forex', 'stock', 'commodity', 'futures', 'all', 'todos'].includes(market)
    ? market
    : (isAdminUser ? market : "spot");
  const isFreePlan = !isAdminUser && (!user?.plano || user?.plano.toLowerCase() === 'free');

  const loadFeed = async (showLoading = false) => {
    if (!isAuthenticated) return;
    if (!isEnabled) return;
    if (showLoading) setLoading(true);
    try {
      const next = await fetchAutoSignalFeed(effectiveMarket, "safe");
      setFeed(next);
      setError(null);
    } catch (loadError: any) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar os sinais automáticos.");
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  const handleToggle = async (enable: boolean) => {
    setToggling(true);
    try {
      await authApi.toggleAutoSignals(enable);
      await refreshProfile();
      toast({
        title: enable ? "Sinais Automáticos Ligados ⚡" : "Sinais Automáticos Desligados ⏳",
        description: enable 
          ? "Você ativou o feed de sinais automáticos." 
          : "Você desativou o feed de sinais automáticos.",
      });
      if (enable) {
        setTimeout(() => void loadFeed(true), 500);
      } else {
        setFeed(null);
      }
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Erro de Ativação",
        description: err.message || "Não foi possível alterar o estado dos sinais."
      });
    } finally {
      setToggling(false);
    }
  };

  const handleUnlockSignal = async (signalId: string) => {
    try {
      await authApi.unlockSignal(signalId);
      toast({
        title: "Sinal Liberado! 🔓",
        description: "Os detalhes da operação já estão disponíveis para você.",
      });
      await refreshProfile();
      await loadFeed(false);
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Erro ao liberar sinal",
        description: err.message || "Não foi possível descontar os créditos."
      });
    }
  };

  const handleViewNexusDetection = async (detectionId: string, symbol: string) => {
    try {
      const original = await fetchNexusRadarDetection(detectionId);
      const detection = original?.detection;
      toast({
        title: `Deteccao original do Nexus - ${detection?.symbol || symbol}`,
        description: `Detectada em ${formatSignalTime(detection?.detectedAt)} no ${detection?.timeframe || 'N/D'} com score ${detection?.score ?? 'N/D'}. Abrindo a analise do ativo.`
      });
      onAnalyzeAsset?.(detection?.symbol || symbol);
    } catch (viewError: any) {
      toast({ variant: 'destructive', title: 'Nao foi possivel abrir a deteccao', description: viewError?.message || 'Tente novamente.' });
    }
  };

  useEffect(() => {
    if (!isAuthenticated || !isEnabled) return;
    setFeed(null); // Clear feed state immediately upon market switch
    void loadFeed(true);
    const poll = window.setInterval(() => void loadFeed(false), 60_000);
    return () => window.clearInterval(poll);
  }, [effectiveMarket, isAuthenticated, isEnabled]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockTick(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const signals = useMemo(() => feed?.signals || [], [feed?.signals]);
  const watchlist = useMemo(() => feed?.watchlist || [], [feed?.watchlist]);
  const tierCounts = feed?.tierCounts || {
    elite: signals.filter(item => item.signalTier === "ELITE").length,
    highConfidence: signals.filter(item => item.signalTier === "HIGH_CONFIDENCE").length,
    aggressiveRadar: [...signals, ...watchlist].filter(item => item.signalTier === "AGGRESSIVE_RADAR").length,
  };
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

  if (isFreePlan) {
    return (
      <section className="relative overflow-hidden rounded-3xl border border-[#4F46E5]/20 bg-[#080C14]/90 p-6 md:p-8 text-center shadow-[0_20px_50px_rgba(0,0,0,0.3)]">
        <div className="absolute inset-0 bg-gradient-to-b from-[#4F46E5]/5 via-transparent to-cyan-500/5 pointer-events-none" />
        
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#4F46E5]/30 bg-[#4F46E5]/10 shadow-[0_0_15px_rgba(79,70,229,0.3)] mb-4">
          <Lock size={26} className="text-[#00D1FF]" />
        </div>

        <h3 className="text-lg md:text-xl font-black uppercase tracking-[0.2em] text-white">
          Sinais Automáticos
        </h3>
        <p className="mt-2 text-xs text-white/50 max-w-sm mx-auto leading-relaxed">
          Recurso exclusivo para assinantes dos planos <strong>PLUS</strong> e <strong>PRO</strong>. Acompanhe setups e oportunidades em tempo real 24/7 sem precisar manter a tela aberta.
        </p>

        <div className="mt-6">
          <Button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('open-pricing-modal'))}
            className="w-full max-w-xs bg-gradient-to-r from-[#4F46E5] to-[#00D1FF] hover:opacity-90 font-black text-white text-xs uppercase tracking-widest h-11 rounded-xl shadow-[0_4px_20px_rgba(79,70,229,0.3)] transition-all hover:scale-[1.02]"
          >
            Fazer Upgrade Agora
          </Button>
        </div>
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

        <div className="flex flex-wrap items-center justify-end gap-2">
          <div className="inline-flex min-h-10 rounded-xl border border-white/10 bg-black/20 p-1" role="group" aria-label="Modo de apresentação dos sinais">
            {(["SIMPLE", "PRO"] as SignalPresentationMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={presentationMode === mode}
                onClick={() => setPresentationMode(mode)}
                className={cn("min-h-8 rounded-lg px-3 text-[9px] font-black uppercase tracking-widest transition", presentationMode === mode ? "bg-white text-slate-950" : "text-white/45 hover:text-white")}
              >
                {mode === "SIMPLE" ? "Simples" : "Pro"}
              </button>
            ))}
          </div>
          {isEnabled && (
            <button
              onClick={() => handleToggle(false)}
              disabled={toggling}
              className="mr-2 inline-flex items-center gap-1.5 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 h-10 text-[10px] font-black uppercase tracking-wider text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
            >
              {toggling ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <div className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#10B981] animate-pulse" />
              )}
              Desligar Sinais
            </button>
          )}

          {isEnabled && (
            <>
              <div className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-right">
                <span className="block text-[8px] font-black uppercase tracking-widest text-white/35">{feedIsStale ? "Atualização" : "Próximo ciclo"}</span>
                <strong className={cn("flex items-center gap-1.5 text-xs font-black", feedIsStale ? "text-amber-300" : "text-white")}><Clock3 size={12} className={feedIsStale ? "text-amber-300" : "text-primary"} /> {feedIsStale ? "ATRASADA" : formatCountdown(feed?.nextRunAt)}</strong>
              </div>
              <Button type="button" variant="outline" onClick={() => void loadFeed(true)} disabled={loading} className="h-10 w-10 rounded-xl border-white/10 p-0 text-white/60 hover:text-white">
                <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
              </Button>
            </>
          )}
        </div>
      </div>

      {!isEnabled ? (
        <div className="relative overflow-hidden rounded-3xl border border-primary/20 bg-[#080C14]/90 p-6 md:p-8 text-center shadow-[0_20px_50px_rgba(0,0,0,0.3)]">
          <div className="absolute inset-0 bg-gradient-to-b from-primary/5 via-transparent to-cyan-500/5 pointer-events-none" />
          
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 shadow-[0_0_15px_rgba(79,70,229,0.3)] mb-4">
            <Sparkles size={26} className="text-primary animate-pulse" />
          </div>

          <h3 className="text-lg md:text-xl font-black uppercase tracking-[0.2em] text-white">
            Sinais Automáticos
          </h3>
          <p className="mt-2 text-xs text-white/50 max-w-md mx-auto leading-relaxed">
            Monitore setups e oportunidades em tempo real 24/7 sem precisar manter a tela aberta. Nosso robô varre os principais ativos de mercado continuamente.
          </p>

          <div className="mt-6 max-w-sm mx-auto rounded-2xl border border-white/5 bg-white/[0.02] p-4 text-left space-y-3">
            <div className="flex items-center gap-3">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400 shrink-0 text-[10px] font-bold">
                ✓
              </div>
              <span className="text-[11px] font-bold text-white/80">Varredura contínua a cada 15 minutos</span>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400 shrink-0 text-[10px] font-bold">
                ✓
              </div>
              <span className="text-[11px] font-bold text-white/80">Quality Gate estrito (score mínimo e estrutura)</span>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400 shrink-0 text-[10px] font-bold">
                ✓
              </div>
              <span className="text-[11px] font-bold text-white/80">Planos de Trade completos (Entrada, SL, TPs)</span>
            </div>
          </div>

          <div className="mt-4 max-w-sm mx-auto rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] p-4 text-left space-y-2">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="text-amber-400 shrink-0 mt-0.5" size={16} />
              <div>
                <h4 className="text-xs font-black uppercase text-amber-300">Acesso ao Feed & Rigor</h4>
                <p className="mt-1 text-[10.5px] leading-relaxed text-amber-200/80">
                  A visualização do feed é **gratuita** para assinantes PLUS e PRO. A liberação detalhada de cada sinal/setup custa **10 créditos Nexus**. A varredura é altamente rigorosa.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col items-center justify-center gap-3">
            <div className="text-center">
              <span className="block text-[9px] font-black uppercase tracking-widest text-white/40">Custo de liberação</span>
              <strong className="text-lg font-black text-[#D6B66C]">10 Nexus Credits <span className="text-xs font-normal text-white/60">/ sinal</span></strong>
            </div>

            <div className="text-center text-[11px] text-white/50">
              Seu saldo atual: <strong className="text-white font-bold">{user?.creditBalance ?? 0} créditos</strong>
            </div>

            <Button
              type="button"
              disabled={toggling}
              onClick={() => handleToggle(true)}
              className="mt-2 w-full max-w-xs bg-gradient-to-r from-primary to-cyan-500 hover:opacity-90 font-black text-white text-xs uppercase tracking-widest h-11 rounded-xl shadow-[0_4px_20px_rgba(79,70,229,0.3)] transition-all hover:scale-[1.02]"
            >
              {toggling ? <Loader2 className="h-4 w-4 animate-spin" /> : "Ligar Sinais Automáticos"}
            </Button>

            <p className="mt-3 text-[9px] text-white/30 max-w-xs leading-normal">
              Ative o feed para iniciar o monitoramento. Nenhum crédito é cobrado para manter o scanner ativo.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-amber-500/15 bg-amber-500/[0.04] p-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="text-amber-400 shrink-0 mt-0.5" size={14} />
              <p className="text-[10.5px] leading-relaxed text-amber-200/80">
                <strong>Varredura ativa:</strong> entradas prontas podem ser enviadas ao Nexus. Setups em observacao nao sao executados na Binance ate virarem ENTRY ou EXECUTABLE.
              </p>
            </div>
          </div>

          {/* Banner de Erro/Status Operacional */}
          {feed?.status && feed.status !== "ACTIVE" && feed.status !== "NO_SIGNALS" && (
            <div className={cn(
              "rounded-2xl border p-4 text-xs flex items-start gap-3",
              feed.status === "DATABASE_WRITE_FAILED"
                ? "border-red-500/20 bg-red-500/[0.06] text-red-200"
                : feed.status === "SCANNER_FAILED"
                ? "border-rose-500/20 bg-rose-500/[0.06] text-rose-200"
                : "border-amber-500/20 bg-amber-500/[0.06] text-amber-200"
            )}>
              {feed.status === "DATABASE_WRITE_FAILED" ? (
                <>
                  <AlertTriangle className="text-red-400 shrink-0 mt-0.5" size={16} />
                  <div>
                    <strong className="block uppercase font-black text-red-300">Falha de persistência (MongoDB)</strong>
                    <p className="mt-1 leading-relaxed text-red-200/80">
                      O servidor não conseguiu gravar dados no banco de dados. Exibindo dados em cache de backup local do disco para evitar tela vazia.
                    </p>
                  </div>
                </>
              ) : feed.status === "SCANNER_FAILED" ? (
                <>
                  <AlertTriangle className="text-rose-400 shrink-0 mt-0.5" size={16} />
                  <div>
                    <strong className="block uppercase font-black text-rose-300">Instabilidade no Motor do Scanner</strong>
                    <p className="mt-1 leading-relaxed text-rose-200/80">
                      A varredura automática falhou no último ciclo. Mostrando os últimos dados capturados e em cache estável de backup local.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <AlertTriangle className="text-amber-400 shrink-0 mt-0.5" size={16} />
                  <div>
                    <strong className="block uppercase font-black text-amber-300">Leitura desatualizada (Stale)</strong>
                    <p className="mt-1 leading-relaxed text-amber-200/80">
                      O último ciclo ficou desatualizado por ausência de novas leituras do scheduler. Exibindo dados acumulados estáveis para referência.
                    </p>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-emerald-400/15 bg-emerald-400/[0.045] p-3">
              <span className="block text-[8px] font-black uppercase tracking-widest text-emerald-200/60">Elite</span>
              <strong className="mt-1 block text-2xl font-black text-emerald-200">{tierCounts.elite}</strong>
              <p className="mt-1 text-[10px] leading-relaxed text-emerald-100/55">EXECUTABLE forte, sem blocker operacional.</p>
            </div>
            <div className="rounded-2xl border border-sky-400/15 bg-sky-400/[0.045] p-3">
              <span className="block text-[8px] font-black uppercase tracking-widest text-sky-200/60">Alta Confianca</span>
              <strong className="mt-1 block text-2xl font-black text-sky-200">{tierCounts.highConfidence}</strong>
              <p className="mt-1 text-[10px] leading-relaxed text-sky-100/55">ENTRY limpo com plano completo para revalidacao.</p>
            </div>
            <div className="rounded-2xl border border-amber-400/15 bg-amber-400/[0.045] p-3">
              <span className="block text-[8px] font-black uppercase tracking-widest text-amber-200/60">Agressivo/Radar</span>
              <strong className="mt-1 block text-2xl font-black text-amber-200">{tierCounts.aggressiveRadar}</strong>
              <p className="mt-1 text-[10px] leading-relaxed text-amber-100/55">Setup, ENTRY com blocker ou tese que ainda exige confirmacao.</p>
            </div>
          </div>

          {error ? (
            <div className="rounded-xl border border-rose-400/20 bg-rose-400/[0.06] p-4 text-xs text-rose-200">{error}</div>
          ) : loading && !feed ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-8 text-center text-xs font-bold text-white/40">Carregando último ciclo do Autoscan...</div>
          ) : signals.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-7 text-center">
              <Target className="mx-auto text-white/20" size={30} />
              <h4 className="mt-3 text-sm font-black text-white">Nenhuma entrada Elite/Alta Confianca neste ciclo</h4>
              <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-white/45">
                O Autoscan encontrou {tierCounts.aggressiveRadar} oportunidade{tierCounts.aggressiveRadar === 1 ? "" : "s"} em Agressivo/Radar, mas nenhuma virou entrada limpa para o Nexus neste ciclo.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {signals.map(signal => (
                <AndrosSignalCard key={signal.id} signal={signal} isAdmin={isAdmin} mode={presentationMode} onAnalyzeAsset={onAnalyzeAsset} onUnlock={handleUnlockSignal} onViewNexusDetection={handleViewNexusDetection} />
              ))}
            </div>
          )}

          {watchlist.length > 0 ? (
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
                  <AndrosSignalCard key={`watch:${signal.id}`} signal={signal} isAdmin={isAdmin} watching mode={presentationMode} onAnalyzeAsset={onAnalyzeAsset} onUnlock={handleUnlockSignal} onViewNexusDetection={handleViewNexusDetection} />
                ))}
              </div>
            </div>
          ) : null}
        </>
      )}

      {isEnabled && !isAdminUser && user?.plano?.toLowerCase() !== 'pro' && (
        <div 
          onClick={() => window.dispatchEvent(new CustomEvent('open-pricing-modal'))}
          className="cursor-pointer rounded-2xl border border-primary/20 bg-primary/5 p-3.5 text-center shadow-md hover:bg-primary/10 transition-all duration-200"
        >
          <p className="text-xs font-black uppercase tracking-wider text-white flex items-center justify-center gap-2">
            <Sparkles size={14} className="text-primary animate-pulse" />
            PARA MAIS SINAIS, ASSINE O PRO E USE O ANDROS RADAR
          </p>
        </div>
      )}

      <p className="px-1 text-[9px] leading-relaxed text-white/30">
        Conteúdo informativo. Confirme o candle fechado e dimensione o risco antes de operar. No Spot, sinais de venda indicam proteção, saída ou espera; não representam short automático.
      </p>
    </section>
  );
}
