import React, { useEffect, useMemo, useRef, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, ChevronDown, Clock3, History, RefreshCw, ShieldCheck, SlidersHorizontal, Target, TrendingDown, TrendingUp, Sparkles, Lock, Loader2, Radar } from "lucide-react";
import { fetchAutoSignalFeed, fetchNexusRadarDetection, type AutoSignalFeed as AutoSignalFeedData, type AutoSignalFeedItem } from "@/lib/exchange-hub-api";
import { AuxiliaryOpinion } from './AuxiliaryOpinion';
import { formatAssetPrice } from "@/lib/price-format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { authApi } from "@/lib/auth-api";
import { useToast } from "@/hooks/use-toast";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { AndrosSignalCard, type SignalPresentationMode } from "@/components/andros-signal/SignalExperience";
import { ExperimentalPlanDiagnostic } from './ExperimentalPlanDiagnostic';
import { getUserFacingDecisionReason, getUserFacingErrorMessage, getUserFacingSetupLabel, getUserFacingStageLabel } from "@/lib/public-messages";

interface AutoSignalFeedProps {
  market: "spot" | "futures" | "forex" | "stock" | "commodity";
  isAdmin: boolean;
  isAuthenticated: boolean;
  onAnalyzeAsset?: (symbol: string) => void;
}

type SignalFeedTab = "active" | "watching" | "history";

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
    if (value === null) return "Indisponível";
    if (market === 'forex') {
      return `$${value.toFixed(5)}`;
    }
    if (market === 'stock') {
      return `$${value.toFixed(2)}`;
    }
    return formatAssetPrice(value, { currency: true, empty: "Indisponível" });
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
    if (!value) return "Indisponível";
    if (market === 'forex') return `$${value.toFixed(5)}`;
    if (market === 'stock') return `$${value.toFixed(2)}`;
    return formatAssetPrice(value, { currency: true, empty: "Indisponível" });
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
      ? `Oportunidade em observação: ${getUserFacingDecisionReason(signal.blockedReasonText || signal.blockedReason, "aguardando confirmação do mercado")}`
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
              <span className={cn(
                "animate-pulse rounded border px-2 py-0.5 text-[8px] font-black uppercase tracking-wider",
                isReadySignal
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/35 bg-amber-500/10 text-amber-300"
              )}>
                {isReadySignal ? "ENTRADA PRONTA" : watching ? "SETUP EM OBSERVACAO" : "AGUARDAR GATILHO"}
              </span>
            </div>
            <p className="mt-1 text-[10px] font-bold text-white/45">{signal.timeframe}</p>
          </div>
          <div className="text-right">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/20 bg-amber-400/[0.04] px-3 py-2 text-[10px] font-black uppercase text-amber-300">
              <Lock size={12} className="text-amber-400" />
              DETALHES PROTEGIDOS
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
            
            <h4 className="text-xs font-black uppercase tracking-wider text-white">Detalhes do plano protegidos</h4>
            <p className="mt-1 text-[10px] text-white/50 max-w-xs leading-normal">
              Consulte a entrada, o stop, os alvos e a explicação deste sinal por 10 créditos Nexus. Isso não garante resultado.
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
            <span className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[8px] font-black uppercase text-white/50">{getUserFacingStageLabel(signal.stage)}</span>
          </div>
          <p className="mt-1 text-[10px] font-bold text-white/45">
            {getUserFacingSetupLabel(signal.setup)} · {signal.timeframe}{watching ? ` · Direção em observação: ${isLong ? "compra" : "venda"}` : ""}
          </p>
          {isAdmin && <p className="mt-1 text-[9px] text-white/35">Pontuação técnica interna: {signal.score}/100; não representa probabilidade.</p>}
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
               {isAdmin && <p className="mt-2 text-[9px] text-white/45">Pontuação técnica interna: {signal.nexusMatch.initialScore}/100 · Período: {signal.nexusMatch.timeframe}</p>}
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
               <span className="text-[8px] font-black uppercase tracking-widest text-white/35">Relação risco/retorno no primeiro alvo</span>
               <strong className="block text-sm font-black text-primary">{signal.riskReward ? `1:${signal.riskReward.toFixed(2)}` : "Indisponível"}</strong>
             </div>
           </div>

           <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
             <div className="rounded-xl border border-amber-400/15 bg-amber-400/[0.045] p-3">
               <span className="block text-[8px] font-black uppercase tracking-widest text-amber-200/80">Trade so fica bom se</span>
               <p className="mt-1 text-[10px] leading-relaxed text-white/60">
                 {isActionable ? "Preço respeitar a zona de entrada e o stop continuar tecnicamente válido." : isExecutionBlocked ? "O motivo de espera ser resolvido e a confirmação prevista aparecer." : "O gatilho confirmar e o plano ter entrada, stop e alvo definidos."}
               </p>
             </div>
             <div className="rounded-xl border border-rose-400/15 bg-rose-400/[0.045] p-3">
               <span className="block text-[8px] font-black uppercase tracking-widest text-rose-200/80">Nao operar se</span>
               <p className="mt-1 text-[10px] leading-relaxed text-white/60">
                 {hasCompletePlan ? "Preco ja passou da zona ideal, perdeu a invalidacao ou o sinal expirou." : "Faltar entrada, stop, alvo ou validade objetiva do sinal."}
               </p>
             </div>
           </div>

           <AuxiliaryOpinion opinion={signal.auxiliaryOpinion} snapshotId={signal.indicatorSnapshotId} />
           {signal.reason && (
             <div className="rounded-xl border border-white/5 bg-white/[0.01] p-3 text-[10px] text-white/50 leading-relaxed">
               <span className="block text-[8px] font-black uppercase tracking-widest text-white/35 mb-1">Justificativa Técnica</span>
               {getUserFacingDecisionReason(signal.reason, "A leitura ainda precisa de confirmação.")}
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
  const requestSequence = useRef(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toggling, setToggling] = useState(false);
  const [, setClockTick] = useState(0);
  const [feedTab, setFeedTab] = useState<SignalFeedTab>("active");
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
    const requestId = ++requestSequence.current;
    if (showLoading) setLoading(true);
    try {
      const next = await fetchAutoSignalFeed(effectiveMarket, "safe");
      if (requestId !== requestSequence.current) return;
      setFeed(next);
      setError(null);
    } catch (loadError: unknown) {
      if (requestId !== requestSequence.current) return;
      setError(getUserFacingErrorMessage(loadError, "Não foi possível carregar os sinais automáticos agora. Tente novamente."));
    } finally {
      if (showLoading && requestId === requestSequence.current) setLoading(false);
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
    } catch (err: unknown) {
      toast({
        variant: "destructive",
        title: "Erro de Ativação",
        description: getUserFacingErrorMessage(err, "Não foi possível alterar os sinais agora. Tente novamente.")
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
    } catch (err: unknown) {
      toast({
        variant: "destructive",
        title: "Erro ao liberar sinal",
        description: getUserFacingErrorMessage(err, "Não foi possível liberar este sinal agora. Confira seu saldo e tente novamente.")
      });
    }
  };

  const handleViewNexusDetection = async (detectionId: string, symbol: string) => {
    try {
      const original = await fetchNexusRadarDetection(detectionId);
      const detection = original?.detection;
      toast({
        title: `Deteccao original do Nexus - ${detection?.symbol || symbol}`,
        description: `Detectada às ${formatSignalTime(detection?.detectedAt)} no período ${detection?.timeframe || 'não informado'}. Abrindo a análise do ativo.`
      });
      onAnalyzeAsset?.(detection?.symbol || symbol);
    } catch (viewError: unknown) {
      toast({ variant: 'destructive', title: 'Não foi possível abrir a detecção', description: getUserFacingErrorMessage(viewError, 'Tente novamente em instantes.') });
    }
  };

  useEffect(() => {
    if (!isAuthenticated || !isEnabled) return;
    setFeed(null); // Clear feed state immediately upon market switch
    void loadFeed(true);
    const poll = window.setInterval(() => void loadFeed(false), 60_000);
    return () => { requestSequence.current++; window.clearInterval(poll); };
  }, [effectiveMarket, isAuthenticated, isEnabled]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockTick(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const snapshotTime = feed?.generatedAt ? Date.parse(feed.generatedAt) : NaN;
  const snapshotFresh = Number.isFinite(snapshotTime) && Date.now() >= snapshotTime && Date.now() - snapshotTime <= 45 * 60_000;
  const feedUnavailable = !!error || !feed || feed.status !== 'ACTIVE' || !snapshotFresh || feed.market !== effectiveMarket;
  const signals = (feed?.signals || []).map(item => {
    const durations: Record<string, number> = { '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000 };
    const duration = durations[String(item.timeframe || item.analysisTimeframe || '').toLowerCase()];
    const observed = Date.parse(item.lastSeenAt || '');
    const currentCandle = duration && Number.isFinite(observed) && Date.now() >= observed && Date.now() < (Math.floor(observed / duration) + 1) * duration;
    const sourceFresh = typeof item.technicalValidUntil === 'number' && Number.isFinite(item.technicalValidUntil) && Date.now() <= item.technicalValidUntil;
    return feedUnavailable || !currentCandle || !sourceFresh ? { ...item, readyToTrade: false, revalidationRequired: true } : item;
  });
  const watchlist = useMemo(() => feed?.watchlist || [], [feed?.watchlist]);
  const tierCounts = feed?.tierCounts || {
    elite: signals.filter(item => item.signalTier === "ELITE").length,
    highConfidence: signals.filter(item => item.signalTier === "HIGH_CONFIDENCE").length,
    aggressiveRadar: [...signals, ...watchlist].filter(item => item.signalTier === "AGGRESSIVE_RADAR").length,
  };
  const feedIsStale = feedUnavailable;
  const currentItems = feedTab === "active" ? signals : feedTab === "watching" ? watchlist : (feed?.history || []);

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
      <section className="andros-auto-upgrade">
        <div className="andros-auto-upgrade-icon">
          <Lock size={22} />
        </div>

        <h3 className="text-lg md:text-xl font-black text-white">
          Sinais Automáticos
        </h3>
        <p className="mt-2 max-w-sm mx-auto text-xs leading-relaxed text-white/55">
          Recurso exclusivo para assinantes dos planos <strong>PLUS</strong> e <strong>PRO</strong>. Acompanhe setups e oportunidades em tempo real 24/7 sem precisar manter a tela aberta.
        </p>

        <div className="mt-6">
          <Button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('open-pricing-modal'))}
            className="andros-auto-upgrade-button"
          >
            Fazer Upgrade Agora
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-3">
      <div className="andros-auto-panel">
      <div className="andros-auto-header">
        <div className="andros-auto-title">
          <span className="andros-auto-title-icon"><Activity size={20} /></span>
          <div>
            <h2>Sinais Automáticos</h2>
            <p>Setups e contexto por ciclo.</p>
          </div>
        </div>

        <div className="andros-auto-controls">
          <button
            type="button"
            role="switch"
            aria-checked={isEnabled}
            aria-label={isEnabled ? "Desativar sinais automáticos" : "Ativar sinais automáticos"}
            onClick={() => handleToggle(!isEnabled)}
            disabled={toggling}
            className={cn("relative inline-flex h-9 w-[62px] items-center rounded-full border px-1 transition-colors disabled:opacity-60", isEnabled ? "border-[#E8BC58]/70 bg-[#E8BC58]/25" : "border-white/15 bg-white/5")}
          >
            <span className={cn("absolute left-1 grid h-7 w-7 place-items-center rounded-full transition-transform", isEnabled ? "translate-x-7 bg-[#FFDA82] text-[#17120a]" : "bg-[#58606b] text-white")}>
              {toggling ? <Loader2 size={13} className="animate-spin" /> : isEnabled ? <CheckCircle2 size={14} /> : <span className="h-1.5 w-1.5 rounded-full bg-white/70" />}
            </span>
          </button>
          <details className="andros-auto-config">
            <summary aria-label="Configurações dos sinais automáticos" title="Configurações dos sinais automáticos"><SlidersHorizontal size={16} /></summary>
            <div className="andros-auto-config-menu">
              <span className="andros-auto-config-label">Modo de apresentação</span>
              <div className="inline-flex min-h-10 w-full rounded-xl border border-white/10 bg-black/20 p-1" role="group" aria-label="Modo de apresentação dos sinais">
                {(["SIMPLE", "PRO"] as SignalPresentationMode[]).map((mode) => (
                  <button key={mode} type="button" aria-pressed={presentationMode === mode} onClick={() => setPresentationMode(mode)} className={cn("min-h-8 flex-1 rounded-lg px-3 text-[9px] font-black uppercase tracking-widest transition", presentationMode === mode ? "bg-[#E8BC58] text-[#15120b]" : "text-white/55 hover:text-white")}>
                    {mode === "SIMPLE" ? "Simples" : "Pro"}
                  </button>
                ))}
              </div>
              {isEnabled && <div className="andros-auto-config-cycle">
                <div className="min-w-0">
                  <span>{feedIsStale ? "Última atualização" : "Próximo ciclo"}</span>
                  <strong className={feedIsStale ? "is-stale" : ""}><Clock3 size={12} /> {feedIsStale ? formatElapsed(feed?.generatedAt) : formatCountdown(feed?.nextRunAt)}</strong>
                </div>
                <Button type="button" variant="outline" aria-label="Atualizar sinais" title="Atualizar sinais" onClick={() => void loadFeed(true)} disabled={loading} className="h-9 w-9 rounded-lg border-white/10 p-0 text-white/65 hover:text-white">
                  <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
                </Button>
              </div>}
            </div>
          </details>
        </div>
      </div>

      <div className="andros-auto-counts" aria-label="Resumo do monitoramento">
        <div className="andros-auto-count"><span>Ciclo</span><strong>{isEnabled && feed ? `${feed.intervalMinutes} min` : "—"}</strong></div>
        <div className="andros-auto-count"><span>Monitorados</span><strong>{isEnabled && feed ? feed.universe : "—"}</strong></div>
        <div className="andros-auto-count"><span>Prioritários</span><strong>{isEnabled && feed ? tierCounts.elite + tierCounts.highConfidence : "—"}</strong></div>
      </div>

      {!isEnabled ? (
        <div className="andros-auto-disabled rounded-xl border border-white/10 bg-black/20 p-4">
          <p className="max-w-xl text-xs leading-relaxed text-white/60">O monitoramento periódico está desligado nesta conta. A ativação consulta o serviço existente e não inicia uma varredura sob demanda.</p>
          {!isAdminUser && <p className="mt-2 text-[10px] text-white/45">A liberação dos detalhes de cada sinal pode consumir 10 créditos Nexus. Seu saldo: {user?.creditBalance ?? 0}.</p>}
          <Button type="button" disabled={toggling} onClick={() => handleToggle(true)} className="mt-3 h-10 rounded-lg bg-[#E8BC58] px-4 text-xs font-bold text-[#17120a] hover:bg-[#FFDA82]">
            {toggling ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Ativar sinais automáticos
          </Button>
        </div>
      ) : (
        <>
          {feed?.status && feed.status !== "ACTIVE" && feed.status !== "NO_SIGNALS" && (
            <div className={cn("andros-auto-status mb-3 flex items-start gap-2 rounded-lg border p-3 text-xs", feed.status === "DATABASE_WRITE_FAILED" || feed.status === "SCANNER_FAILED" ? "border-rose-400/25 bg-rose-400/[0.06] text-rose-100" : "border-amber-400/25 bg-amber-400/[0.06] text-amber-100")} role="status">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <span>{feed.status === "DATABASE_WRITE_FAILED" ? "Registro do ciclo incompleto; os dados podem estar desatualizados." : feed.status === "SCANNER_FAILED" ? "A última varredura falhou; resultados anteriores não devem ser tratados como atuais." : feed.status === "DATA_IDENTITY_MISMATCH" ? "A identidade dos dados não corresponde ao mercado solicitado." : "A leitura está atrasada. Confirme os dados antes de agir."}</span>
            </div>
          )}
          {error && <div role="alert" className="andros-auto-status mb-3 rounded-lg border border-rose-400/25 bg-rose-400/[0.06] p-3 text-xs text-rose-100">{error}</div>}

          {presentationMode === "PRO" && <details className="andros-tier-details">
            <summary>Qualidade e classificação técnica <ChevronDown size={15} /></summary>
            <div className="andros-tier-grid">
              <div className="andros-tier-item"><span>Planos completos</span><strong>{tierCounts.elite}</strong></div>
              <div className="andros-tier-item"><span>Confluência técnica alta</span><strong>{tierCounts.highConfidence}</strong></div>
              <div className="andros-tier-item"><span>Em observação</span><strong>{tierCounts.aggressiveRadar}</strong></div>
            </div>
            <p className="mt-2 text-[10px] text-white/45">Classificações técnicas do feed; não representam probabilidade de lucro.</p>
          </details>}
        </>
      )}
      </div>

      {isEnabled && <div className="andros-auto-tabs-wrap">
        <div className="andros-signal-tabs" role="tablist" aria-label="Categorias de sinais">
          <button id="signals-tab-active" type="button" role="tab" aria-controls="signals-panel" aria-selected={feedTab === "active"} className="andros-signal-filter" onClick={() => setFeedTab("active")}>Sinais Ativos<span className="andros-signal-filter-count">{signals.length}</span></button>
          <button id="signals-tab-watching" type="button" role="tab" aria-controls="signals-panel" aria-selected={feedTab === "watching"} className="andros-signal-filter" onClick={() => setFeedTab("watching")}>Em Observação<span className="andros-signal-filter-count">{watchlist.length}</span></button>
          <button id="signals-tab-history" type="button" role="tab" aria-controls="signals-panel" aria-selected={feedTab === "history"} className="andros-signal-filter" onClick={() => setFeedTab("history")}>Histórico<span className="andros-signal-filter-count">{feed?.history?.length || 0}</span></button>
        </div>
        <div id="signals-panel" aria-labelledby={`signals-tab-${feedTab}`} className="andros-auto-results" role="tabpanel">
          {!isEnabled ? (
            <div className="andros-signal-empty"><strong>Monitoramento desligado</strong><p>Ative os sinais automáticos para consultar as leituras periódicas desta conta.</p></div>
          ) : feedTab === "history" && !currentItems.length ? (
            <div className="andros-signal-empty"><History className="mx-auto mb-2 text-white/35" size={22} /><strong>Sem histórico recente</strong><p>Leituras não revalidadas aparecem aqui como histórico, não como operações encerradas.</p></div>
          ) : error ? null : loading && !feed ? (
            <div className="andros-signal-empty" role="status"><strong>Carregando último ciclo</strong><p>Aguardando a resposta do feed autorizado.</p></div>
          ) : currentItems.length ? (
            currentItems.map(signal => <div key={`${feedTab}:${signal.id}`} className="space-y-2">
              <AndrosSignalCard signal={signal} isAdmin={isAdmin} userId={user?.id} watching={feedTab !== "active"} mode={presentationMode} compact={presentationMode === "SIMPLE"} onAnalyzeAsset={onAnalyzeAsset} onUnlock={handleUnlockSignal} onViewNexusDetection={handleViewNexusDetection} />
              {isAdminUser && <ExperimentalPlanDiagnostic value={signal.experimentalPlanDiagnostic} />}
            </div>)
          ) : feedTab === "active" ? (
            <div className="andros-signal-empty"><Target className="mx-auto mb-2 text-white/30" size={24} /><strong>Nenhuma entrada validada neste ciclo.</strong><p>{watchlist.length ? `Existem ${watchlist.length} setup${watchlist.length === 1 ? "" : "s"} em observação, mas ainda não passaram pelas confirmações necessárias.` : "Nenhum sinal ativo foi publicado na leitura atual."}</p></div>
          ) : (
            <div className="andros-signal-empty"><ShieldCheck className="mx-auto mb-2 text-white/30" size={24} /><strong>Nenhum setup em observação.</strong><p>Novos estados condicionais aparecerão aqui quando forem fornecidos pelo feed real.</p></div>
          )}
        </div>
      </div>}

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

      <p className="andros-auto-disclaimer px-1 text-[9px] leading-relaxed text-white/30">
        Conteúdo informativo. Confirme o candle fechado e dimensione o risco antes de operar. No Spot, sinais de venda indicam proteção, saída ou espera; não representam short automático.
      </p>
    </section>
  );
}
