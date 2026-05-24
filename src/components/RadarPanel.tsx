import React, { useEffect, useState } from 'react';
import { Radar, X, Zap, Clock, ShieldCheck, TrendingUp, TrendingDown, Target, AlertTriangle, RefreshCw } from 'lucide-react';
import { authFetch, getApiBaseUrl } from '@/lib/exchange-hub-api';
import { Button } from './ui/button';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { humanizeDecisionReason, humanizeWatcherState } from '@/lib/decision-reasons';

interface RadarAsset {
  _id: string;
  symbol: string;
  base: string;
  signal: 'LONG' | 'SHORT' | 'NO_TRADE';
  reason: string;
  score100: number;
  alphaScore: number;
  phase?: 'WATCHER' | 'TRIGGER';
  watcherState?: string;
  nextAction?: string;
  keyLevel?: number | null;
  invalidation?: number | null;
  executionMode?: 'WATCH' | 'SCOUT' | 'FULL';
  positionSizeMultiplier?: number;
  dominantRegime?: string;
  regimeAction?: string;
  suggestedRouter?: string;
  routeLabel?: string;
  genericScore?: number;
  routeScore?: number;
  firstDetectedAt?: string | null;
  firstDetectedPrice?: number | null;
  firstDetectedScore?: number;
  firstDetectedRoute?: string;
  firstDetectedSetupType?: string;
  lastObservedPrice?: number | null;
  scoutCandidate?: {
    ready?: boolean;
    reasons?: string[];
    blockers?: string[];
  } | null;
  scoreWeakChecks?: number;
  lastWeakReason?: string;
  executionPlan?: {
    state?: string;
    readyToExecute?: boolean;
    scoutReady?: boolean;
    candidateReady?: boolean;
    executionMode?: 'WATCH' | 'SCOUT' | 'FULL';
    positionSizeMultiplier?: number;
    scout?: {
      ready?: boolean;
      tier?: string;
      label?: string;
      allowMathematicalTarget?: boolean;
      sizeMultiplier?: number;
      reasons?: string[];
      blockers?: string[];
      softBlockers?: string[];
    };
    scoutCandidate?: RadarAsset['scoutCandidate'];
    route?: {
      key?: string;
      label?: string;
      watchFor?: string;
      router?: string;
    };
    nextAction?: string;
    summary?: string;
    levels?: {
      keyLevel?: number | null;
      invalidation?: number | null;
      currentPrice?: number | null;
    };
    checks?: {
      volumeConfirmed?: boolean;
      rrOk?: boolean;
      rr?: number;
      timingScore?: number;
      flowScore?: number;
      weakChecks?: number;
      routeLabel?: string;
      routeWatchFor?: string;
      genericScore?: number;
      routeModuleScore?: number;
      routeOpportunityScore?: number;
      routePreservedOpportunity?: boolean;
    };
    pattern?: {
      name?: string;
      lifecycleState?: string;
      tradable?: boolean;
    } | null;
  };

  expiresAt: string;
  createdAt: string;
  data?: {
    radarMinScore?: number;
    alphaEntryScore?: number;
    executionPlan?: RadarAsset['executionPlan'];
  };
}

interface RadarPanelProps {
  onAnalyzeAsset?: (symbol: string) => void;
}

export const RadarPanel = ({ onAnalyzeAsset }: RadarPanelProps) => {
  const [radarAssets, setRadarAssets] = useState<RadarAsset[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [diagnostics, setDiagnostics] = useState<any>(null);

  const fetchRadar = async () => {
    try {
      setError(null);
      const res = await authFetch(`${getApiBaseUrl()}/radar`, {
        headers: { 'Bypass-Tunnel-Reminder': 'true' }
      });
      const text = await res.text();

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const payload = JSON.parse(text);
      setRadarAssets(sortRadarAssets(normalizeRadarPayload(payload)));
      setLastUpdated(new Date());

      try {
        const diagRes = await authFetch(`${getApiBaseUrl()}/bot/operation-diagnostics?hours=3&sampleLimit=5000`, {
          headers: { 'Bypass-Tunnel-Reminder': 'true' }
        });
        if (diagRes.ok) setDiagnostics(await diagRes.json());
      } catch {
        // Diagnostico auxiliar; o Radar principal continua carregando normalmente.
      }
    } catch (err) {
      console.error("Erro ao buscar radar:", err);
      setError(err instanceof Error ? err.message : "Erro ao buscar Alpha Radar.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRadar();
    const interval = setInterval(fetchRadar, 15000); // Atualiza a cada 15s
    return () => clearInterval(interval);
  }, []);

  const handleCancel = async (symbol: string) => {
    try {
      const res = await authFetch(`${getApiBaseUrl()}/radar/${encodeURIComponent(symbol)}`, {
        method: 'DELETE',
        headers: { 'Bypass-Tunnel-Reminder': 'true' }
      });
      if (res.ok) {
        toast.success(`Monitoramento de ${symbol} cancelado.`);
        setRadarAssets(prev => prev.filter(a => a.symbol !== symbol));
      }
    } catch (err) {
      toast.error("Erro ao cancelar monitoramento.");
    }
  };

  const handleAnalyze = (asset: RadarAsset) => {
    const symbol = asset.base || asset.symbol.split('/')[0] || asset.symbol;
    if (!symbol || !onAnalyzeAsset) return;
    onAnalyzeAsset(symbol);
  };

  const toUserText = (value?: string | null) => {
    const text = String(value || '').trim();
    if (!text) return '';
    if (text.includes('_') || /^[A-Z0-9_\s-]+$/.test(text)) return humanizeDecisionReason(text);
    return text;
  };

  const formatLevel = (value?: number | null) => {
    const n = Number(value || 0);
    if (!Number.isFinite(n) || n === 0) return "--";
    if (n >= 100) return n.toFixed(2);
    if (n >= 1) return n.toFixed(4);
    return n.toFixed(6);
  };

  const stateTone = (state?: string) => {
    if (state === 'READY_TO_EXECUTE') return "bg-success/15 text-success border-success/25";
    if (state === 'SCOUT_READY') return "bg-amber-400/15 text-amber-300 border-amber-400/25";
    if (state === 'SCOUT_CANDIDATE') return "bg-cyan-400/15 text-cyan-300 border-cyan-400/25";
    if (state === 'INVALIDATED' || state === 'CONTEXT_BLOCKED') return "bg-destructive/15 text-destructive border-destructive/25";
    if (state === 'WAIT_SCORE_RECOVERY') return "bg-amber-400/15 text-amber-300 border-amber-400/25";
    if (state === 'WAIT_VOLUME' || state === 'WAIT_RR') return "bg-warning/15 text-warning border-warning/25";
    return "bg-primary/10 text-primary border-primary/20";
  };

  if (isLoading && radarAssets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <Radar size={48} className="text-primary animate-pulse" />
        <p className="text-white/40 font-black uppercase tracking-widest text-[10px]">Iniciando Motor de Monitoramento...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header Informativo */}
      <div className="glass-premium p-6 md:p-10 flex flex-col md:flex-row items-center gap-6 md:gap-10 border-primary/20 bg-primary/5 relative overflow-hidden">
        <div className="absolute top-0 right-0 p-4 opacity-5">
           <Radar size={120} />
        </div>
        <div className="w-16 h-16 rounded-2xl bg-primary/20 flex items-center justify-center shrink-0">
          <ShieldCheck size={32} className="text-primary" />
        </div>
        <div className="space-y-2 text-center md:text-left">
          <h2 className="text-xl md:text-2xl font-black uppercase italic tracking-tighter">Alpha Radar Proativo</h2>
          <p className="text-white/60 text-xs md:text-sm max-w-2xl leading-relaxed">
            Aqui o robo monitora em <span className="text-primary font-bold">ciclos rapidos</span> os ativos com tese aberta. Ele espera rompimento, confirmacao de padrao, reteste ou aceitacao direta, depois valida volume, RR e microestrutura antes do Nexus executar.
          </p>
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 pt-2">
            <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[9px] font-black uppercase tracking-widest text-white/50">
              {radarAssets.length} monitorados
            </span>
            {lastUpdated && (
              <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[9px] font-black uppercase tracking-widest text-white/50">
                Atualizado {lastUpdated.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
            <Button
              onClick={fetchRadar}
              variant="ghost"
              size="sm"
              className="h-7 px-3 rounded-full text-[9px] font-black uppercase tracking-widest text-primary hover:text-black hover:bg-primary"
            >
              <RefreshCw size={12} className="mr-1.5" />
              Atualizar
            </Button>
          </div>
        </div>
      </div>

      {Array.isArray(diagnostics?.recentWindow?.regimeMetrics) && diagnostics.recentWindow.regimeMetrics.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {diagnostics.recentWindow.regimeMetrics.slice(0, 5).map((regime: any) => (
            <div key={regime.regime} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[9px] font-black uppercase tracking-widest text-white/35">{regime.label || regime.regime}</p>
              <p className="mt-1 text-lg font-black text-white">{regime.signals || 0}</p>
              <div className="mt-2 grid grid-cols-4 gap-1 text-[9px] font-bold text-white/45">
                <span>Pequena {regime.scouts || 0}</span>
                <span>Cheia {regime.full || 0}</span>
                <span>Bloq {regime.blocked || 0}</span>
                <span>Perd {regime.missed || 0}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {error ? (
        <div className="glass-premium p-8 text-center space-y-3 border-destructive/20 bg-destructive/5">
          <AlertTriangle size={24} className="text-destructive mx-auto" />
          <p className="text-destructive font-black uppercase tracking-widest text-[10px]">Falha ao carregar Alpha Radar</p>
          <p className="text-white/50 text-xs">{error}</p>
        </div>
      ) : radarAssets.length === 0 ? (
        <div className="glass-premium p-20 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center mx-auto mb-2">
            <Target size={24} className="text-white/20" />
          </div>
          <p className="text-white/40 font-black uppercase tracking-widest text-[10px]">Nenhum ativo promissor detectado no radar global no momento.</p>
          {diagnostics?.lastExecutable && (
            <div className="mx-auto mt-6 max-w-xl rounded-2xl border border-amber-400/20 bg-amber-400/[0.04] p-4 text-left">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[9px] font-black uppercase tracking-widest text-amber-300">Ultimo executavel detectado</p>
                  <p className="mt-1 text-sm font-black text-white">
                    {diagnostics.lastExecutable.symbol} <span className="text-white/35">{diagnostics.lastExecutable.direction}</span>
                  </p>
                  <p className="mt-1 text-[10px] text-white/45">
                    Score {diagnostics.lastExecutable.score} | {formatDiagnosticTime(diagnostics.lastExecutable.timestamp)}
                  </p>
                </div>
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[9px] font-black uppercase tracking-widest text-white/45">
                  {diagnostics.lastExecutable.signalStage}
                </span>
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-white/55">
                {diagnostics.lastExecutable.executionReason
                  ? toUserText(diagnostics.lastExecutable.executionReasonLabel || diagnostics.lastExecutable.executionReason)
                  : diagnostics?.verdict?.message
                    ? toUserText(diagnostics.verdict.message)
                    : 'O sinal ficou executavel, mas nao ha tese ativa no Radar neste momento.'}
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {radarAssets.map((asset) => {
            const plan = asset.executionPlan || asset.data?.executionPlan;
            const state = asset.watcherState || plan?.state || 'WATCHING';
            const nextAction = toUserText(asset.nextAction || plan?.nextAction || plan?.summary || asset.reason);
            const keyLevel = asset.keyLevel ?? plan?.levels?.keyLevel;
            const invalidation = asset.invalidation ?? plan?.levels?.invalidation;
            const checks = plan?.checks || {};
            const pattern = plan?.pattern;
            const executionMode = asset.executionMode || plan?.executionMode || 'WATCH';
            const sizeMultiplier = asset.positionSizeMultiplier ?? plan?.positionSizeMultiplier ?? plan?.scout?.sizeMultiplier ?? 0;
            const scoutTier = String(plan?.scout?.tier || '').toUpperCase();
            const scoutLabel = scoutTier === 'MICRO' ? 'Micro' : 'Pequena';
            const scoutPct = Math.round(Number(sizeMultiplier || 0) * 100);
            const candidateReady = asset.scoutCandidate?.ready === true || plan?.candidateReady === true || plan?.scoutCandidate?.ready === true;
            const routeLabel = asset.routeLabel || plan?.route?.label || checks.routeLabel || humanizeDecisionReason(asset.dominantRegime || '');
            const routeWatchFor = plan?.route?.watchFor || checks.routeWatchFor || '';
            const currentGenericScore = Number(checks.genericScore ?? asset.genericScore ?? asset.score100);
            const currentRouteScore = Number(checks.routeOpportunityScore ?? asset.routeScore ?? asset.score100);
            const plainReasons = (plan?.displayReasons || plan?.reasons || asset.reasons || [])
              .map((item: any) => typeof item === 'string' ? toUserText(item) : toUserText(item?.label || item?.code || item?.reason || ''))
              .filter(Boolean)
              .slice(0, 3);

            return (
            <div
              key={asset._id}
              role="button"
              tabIndex={0}
              aria-label={`Analisar grafico de ${asset.base || asset.symbol.split('/')[0] || asset.symbol}`}
              onClick={() => handleAnalyze(asset)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  handleAnalyze(asset);
                }
              }}
              className="glass-premium p-6 border-white/5 hover:border-primary/30 transition-all group relative cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
            >
              {/* Radar Animation Pulse */}
              <div className="absolute top-4 right-4 flex items-center gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-primary animate-ping" />
                <span className="text-[9px] font-black text-primary uppercase tracking-widest">{phaseLabel(asset.phase)}</span>
              </div>

              <div className="flex items-center gap-4 mb-6">
                 <div className={cn(
                   "w-12 h-12 rounded-xl flex items-center justify-center font-black text-xs shadow-lg",
                   asset.signal === 'LONG' ? "bg-success/20 text-success border border-success/30" : "bg-destructive/20 text-destructive border border-destructive/30"
                 )}>
                   {asset.signal === 'LONG' ? <TrendingUp size={20} /> : <TrendingDown size={20} />}
                 </div>
                 <div>
                   <div className="flex items-center gap-2">
                      <h4 className="text-lg font-black text-white">{asset.symbol.split('/')[0]}</h4>
                      <span className="text-[10px] font-bold text-white/30 uppercase tracking-widest">USDT</span>
                   </div>
                   <div className="flex items-center gap-2 text-[10px] font-bold text-white/40">
                      <Clock size={10} />
                      Monitorando há {Math.floor((Date.now() - new Date(asset.createdAt).getTime()) / 60000)} min
                   </div>
                 </div>
              </div>

              <div className="mb-4 flex flex-wrap gap-2">
                <span className={cn("rounded-full border px-2.5 py-1 text-[9px] font-black uppercase tracking-widest", stateTone(state))}>
                  {humanizeWatcherState(state)}
                </span>
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[9px] font-black uppercase tracking-widest text-white/45">
                  Visivel {formatRemainingUntil(asset.expiresAt)}
                </span>
                {executionMode === 'SCOUT' && (
                  <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-2.5 py-1 text-[9px] font-black uppercase tracking-widest text-amber-300">
                    {scoutLabel} {scoutPct || (scoutTier === 'MICRO' ? 15 : 30)}%
                  </span>
                )}
                {executionMode === 'WATCH' && candidateReady && (
                  <span className="rounded-full border border-cyan-400/25 bg-cyan-400/10 px-2.5 py-1 text-[9px] font-black uppercase tracking-widest text-cyan-300">
                    Candidato
                  </span>
                )}
                {executionMode === 'FULL' && (
                  <span className="rounded-full border border-success/25 bg-success/10 px-2.5 py-1 text-[9px] font-black uppercase tracking-widest text-success">
                    Entrada cheia
                  </span>
                )}
                {routeLabel && (
                  <span
                    title={routeWatchFor || undefined}
                    className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[9px] font-black uppercase tracking-widest text-white/45"
                  >
                    {routeLabel}
                  </span>
                )}
                {pattern?.name && (
                  <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[9px] font-black uppercase tracking-widest text-white/45">
                    {pattern.name}
                  </span>
                )}
                {state === 'WAIT_SCORE_RECOVERY' && (
                  <span className="rounded-full border border-amber-400/20 bg-amber-400/10 px-2.5 py-1 text-[9px] font-black uppercase tracking-widest text-amber-300">
                    Recheck {asset.scoreWeakChecks || checks.weakChecks || 1}
                  </span>
                )}
              </div>

              <div className="space-y-4 mb-6">
                <div className="space-y-1.5">
                   <div className="flex justify-between text-[9px] font-black uppercase tracking-widest text-white/40">
                      <span>Forca da oportunidade</span>
                      <span className="text-white">{asset.score100}%</span>
                   </div>
                   <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
                      <div 
                        className={cn("h-full transition-all duration-1000", asset.signal === 'LONG' ? "bg-success" : "bg-destructive")}
                        style={{ width: `${asset.score100}%` }}
                      />
                   </div>
                   {currentGenericScore > 0 && currentGenericScore !== Number(asset.score100) && (
                     <p className="text-[9px] font-semibold text-cyan-300/80">
                       Rota {currentRouteScore}% | score geral {currentGenericScore}%
                     </p>
                   )}
                </div>

                <div className="bg-white/5 rounded-xl p-4 border border-white/5">
                  <div className="flex items-center gap-2 mb-2">
                    <AlertTriangle size={12} className="text-amber-500" />
                    <span className="text-[9px] font-black text-amber-500 uppercase">Proxima decisao</span>
                  </div>
                  <p className="text-[11px] text-white/70 italic leading-tight">
                    {nextAction}
                  </p>
                  {plainReasons.length > 0 && (
                    <div className="mt-3 space-y-1.5 border-t border-white/5 pt-3">
                      <p className="text-[8px] font-black uppercase tracking-widest text-white/30">O que ainda esta segurando</p>
                      {plainReasons.map((reason, index) => (
                        <p key={`${asset._id}-reason-${index}`} className="text-[10px] font-semibold leading-snug text-white/55">
                          {reason}
                        </p>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-cyan-400/10 bg-cyan-400/[0.04] p-3">
                    <p className="text-[8px] font-black uppercase tracking-widest text-cyan-300/60">Descoberta em</p>
                    <p className="mt-1 text-xs font-black text-white number-mono">{formatLevel(asset.firstDetectedPrice)}</p>
                    <p className="mt-1 text-[8px] font-bold text-white/35">{formatRadarDetectionTime(asset.firstDetectedAt)}</p>
                  </div>
                  <div className="rounded-xl border border-cyan-400/10 bg-cyan-400/[0.04] p-3">
                    <p className="text-[8px] font-black uppercase tracking-widest text-cyan-300/60">Tese inicial</p>
                    <p className="mt-1 text-xs font-black text-white">{humanizeDecisionReason(asset.firstDetectedRoute || asset.firstDetectedSetupType || routeLabel || '--')}</p>
                    <p className="mt-1 text-[8px] font-bold text-white/35">Score inicial {asset.firstDetectedScore || asset.score100}%</p>
                  </div>
                  <div className="rounded-xl border border-white/5 bg-black/20 p-3">
                    <p className="text-[8px] font-black uppercase tracking-widest text-white/30">Nivel-chave</p>
                    <p className="mt-1 text-xs font-black text-white number-mono">{formatLevel(keyLevel)}</p>
                  </div>
                  <div className="rounded-xl border border-white/5 bg-black/20 p-3">
                    <p className="text-[8px] font-black uppercase tracking-widest text-white/30">Invalidacao</p>
                    <p className="mt-1 text-xs font-black text-white number-mono">{formatLevel(invalidation)}</p>
                  </div>
                  <div className="rounded-xl border border-white/5 bg-black/20 p-3">
                    <p className="text-[8px] font-black uppercase tracking-widest text-white/30">Volume</p>
                    <p className={cn("mt-1 text-xs font-black", checks.volumeConfirmed ? "text-success" : "text-warning")}>
                      {checks.volumeConfirmed ? "OK" : "Aguardar"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/5 bg-black/20 p-3">
                    <p className="text-[8px] font-black uppercase tracking-widest text-white/30">RR</p>
                    <p className={cn("mt-1 text-xs font-black", checks.rrOk ? "text-success" : "text-warning")}>
                      {checks.rr ? `${Number(checks.rr).toFixed(2)}R` : "--"}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <Button 
                  onClick={(event) => {
                    event.stopPropagation();
                    handleCancel(asset.symbol);
                  }}
                  variant="outline" 
                  className="flex-1 border-white/10 text-white/40 hover:text-white hover:bg-destructive/10 hover:border-destructive/20 h-10 text-[10px] font-black uppercase tracking-widest rounded-xl"
                >
                  <X size={14} className="mr-2" />
                  Cancelar
                </Button>
                <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shadow-inner">
                  <Zap size={16} />
                </div>
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

function normalizeRadarPayload(payload: unknown): RadarAsset[] {
  if (Array.isArray(payload)) return payload as RadarAsset[];
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    if (Array.isArray(record.data)) return record.data as RadarAsset[];
    if (Array.isArray(record.assets)) return record.assets as RadarAsset[];
    if (Array.isArray(record.value)) return record.value as RadarAsset[];
  }
  return [];
}

function sortRadarAssets(assets: RadarAsset[]): RadarAsset[] {
  return [...assets].sort((a, b) => (b.score100 || 0) - (a.score100 || 0));
}

function phaseLabel(phase?: string) {
  return phase === 'TRIGGER' ? 'Gatilho' : 'Observando';
}

function formatRemainingUntil(value?: string) {
  if (!value) return '--';
  const remainingMs = new Date(value).getTime() - Date.now();
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return 'expirando';
  const totalMinutes = Math.ceil(remainingMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return `${minutes}min`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}min`;
}

function formatDiagnosticTime(value?: number) {
  if (!value) return 'sem horario';
  return new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function formatRadarDetectionTime(value?: string | null) {
  if (!value) return 'sem horario';
  return new Date(value).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
