import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExperimentalPlanDiagnostic } from './ExperimentalPlanDiagnostic';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Crosshair,
  Crown,
  Eye,
  Loader2,
  Lock,
  Power,
  PowerOff,
  Radar,
  RefreshCw,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import { authFetch, getApiBaseUrl } from '@/lib/exchange-hub-api';
import { getUserFacingDecisionReason, getUserFacingErrorMessage, getUserFacingSetupLabel, getUserFacingStageLabel } from '@/lib/public-messages';
import { cn } from '@/lib/utils';
import { formatAssetPrice } from '@/lib/price-format';
import { Button } from './ui/button';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { authApi } from '@/lib/auth-api';
import { WhaleRadarFeed } from './WhaleRadarFeed';
import { RadarOverview } from './RadarOverview';
import { RadarAdminSummary } from './RadarAdminSummary';
import { DisclaimerBanner } from './DisclaimerBanner';

type Direction = 'LONG' | 'SHORT' | 'NO_TRADE';
type ExecutionMode = 'WATCH' | 'SCOUT' | 'FULL';

interface TimingPresentation {
  tag?: string;
  label?: string;
  radarTone?: 'neutral' | 'amber' | 'green' | 'red' | 'cyan';
  priority?: number;
  shouldHighlight?: boolean;
  nextAction?: string;
}

interface EntryTiming {
  phase?: string;
  action?: string;
  blocked?: boolean;
  blockers?: string[];
  warnings?: string[];
  reasons?: string[];
  presentation?: TimingPresentation;
}

interface OpportunityQuality {
  score?: number;
  stage?: string;
  label?: string;
  action?: string;
  executionAllowed?: boolean;
  setup?: string;
  rr?: number;
  hardBlockers?: string[];
  softBlockers?: string[];
  reasons?: string[];
}

interface RadarAsset {
  _id: string;
  exchange?: string;
  opportunityId?: string | null;
  stageObservation?: {
    status?: string; stage?: string | null; opportunityId?: string; decisionAt?: number; validUntil?: number;
    operational?: boolean; executionPermission?: string; technicalConfirmation?: string; entryCondition?: string;
    snapshotHash?: string; identity?: { exchange?: string; marketType?: string; symbol?: string };
  } | null;
  initialThesis?: { snapshotId?: string | null; direction?: string | null; priceSource?: string; priceAsOf?: number | null; priceTimeframe?: string | null } | null;
  triggerObservation?: {
    status?: string; opportunityId?: string; detectionSnapshotId?: string; movementSnapshotId?: string;
    identity?: { exchange?: string; marketType?: string; symbol?: string };
    direction?: string; triggerTimeframe?: string; triggerClosedAt?: number; validUntil?: number;
    mode?: string; operational?: boolean; entryStatus?: string;
    quote?: {
      status?: string; opportunityId?: string; detectionSnapshotId?: string; movementSnapshotId?: string;
      identity?: { exchange?: string; marketType?: string; symbol?: string };
      bid?: number; ask?: number; eventAt?: number; receivedAt?: number; validUntil?: number;
      operational?: boolean; entryStatus?: string;
    } | null;
    planDiagnostic?: {
      status?: string; opportunityId?: string; detectionSnapshotId?: string; movementSnapshotId?: string;
      identity?: { exchange?: string; marketType?: string; symbol?: string }; direction?: string; mode?: string;
      quoteEventAt?: number; validUntil?: number; ask?: number; plannedEntry?: number; stop?: number; target?: number;
      entryZone?: { bottom?: number; top?: number }; riskRewardAtAsk?: number; operational?: boolean;
      entryStatus?: string; feesIncluded?: boolean; slippageIncluded?: boolean;
    } | null;
  } | null;
  movementObservation?: {
    opportunityId?: string | null;
    detectionSnapshotId?: string | null;
    snapshotId?: string | null;
    identity?: { exchange?: string; marketType?: string; symbol?: string; timeframe?: string };
    status?: string;
    operational?: boolean;
    confirmation?: string;
    entryStatus?: string;
    lastClosedPrice?: number;
    baselinePriceAsOf?: number;
    baselinePriceTimeframe?: string;
    lastClosedAt?: number;
    validUntil?: number;
    priceChangePct?: number;
  } | null;
  marketType?: 'spot' | 'futures';
  symbol: string;
  base: string;
  signal: Direction;
  reason: string;
  score100: number;
  qualityScore?: number;
  qualityStage?: string;
  qualityLabel?: string;
  qualityAction?: string;
  opportunityQuality?: OpportunityQuality | null;
  alphaScore: number;
  volume24h?: number;
  change24h?: number;
  timeframe?: string;
  phase?: 'WATCHER' | 'TRIGGER';
  watcherState?: string;
  nextAction?: string;
  keyLevel?: number | null;
  invalidation?: number | null;
  executionMode?: ExecutionMode;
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
  scoreWeakChecks?: number;
  lastWeakReason?: string;
  reasons?: Array<string | { code?: string; reason?: string; label?: string }>;
  scoutCandidate?: {
    ready?: boolean;
    reasons?: string[];
    blockers?: string[];
  } | null;
  entryTiming?: EntryTiming;
  executionPlan?: ExecutionPlan;
  expiresAt: string;
  createdAt: string;
  data?: {
    volume24h?: number;
    radarMinScore?: number;
    alphaEntryScore?: number;
    executionPlan?: ExecutionPlan;
    opportunityQuality?: OpportunityQuality | null;
    nexusAgentsShadow?: NexusAgentsShadow | null;
  };
}

interface NexusAgentsShadow {
  mode?: string;
  operational?: boolean;
  final?: {
    radarMode?: 'PRE_MOVEMENT' | 'CONFIRMATION_PENDING' | 'CONFIRMED';
    finalStatus?: string;
    finalDirection?: 'LONG' | 'SHORT' | 'NEUTRAL';
    confirmed?: boolean;
    finalConfidence?: number;
    winningThesis?: string;
    entryZone?: { bottom?: number; top?: number; midpoint?: number } | null;
    stopLoss?: number | null;
    takeProfit?: number[];
    riskReward?: number | null;
    blockers?: string[];
    confirmations?: string[];
    warnings?: string[];
    mergedAgents?: string[];
    decisionTrace?: {
      route?: string;
      reasons?: string[];
      stableId?: string;
    };
  };
  outputs?: NexusAgentOutput[];
  legacyComparison?: {
    agreement?: boolean;
    legacyStatus?: string;
    agentsStatus?: string;
  };
}

interface NexusAgentOutput {
    agent?: string;
    status?: string;
    direction?: 'LONG' | 'SHORT' | 'NEUTRAL';
    phase?: string;
    pattern?: string | null;
    triggerPrice?: number | null;
    invalidationPrice?: number | null;
    stopLoss?: number | null;
    reason?: string;
    confirmations?: string[];
    warnings?: string[];
    blockers?: string[];
}

interface PreMovementGuide {
  title: string;
  statusLabel: string;
  directionLabel: string;
  thesis: string;
  confirmation: string;
  invalidation: string;
  warnings: string[];
}

interface ExecutionPlan {
  state?: string;
  readyToExecute?: boolean;
  scoutReady?: boolean;
  candidateReady?: boolean;
  executionMode?: ExecutionMode;
  positionSizeMultiplier?: number;
  direction?: Direction;
  entryTiming?: EntryTiming;
  entryTimingPresentation?: TimingPresentation | null;
  nextAction?: string;
  summary?: string;
  reasons?: string[];
  displayReasons?: string[];
  scout?: {
    ready?: boolean;
    tier?: string;
    label?: string;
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
  thesis?: {
    setupType?: string | null;
    signalStage?: string | null;
    dominantRegime?: string | null;
    regimeAction?: string | null;
  };
  levels?: {
    keyLevel?: number | null;
    invalidation?: number | null;
    currentPrice?: number | null;
    entry?: number | null;
    stopLoss?: number | null;
    takeProfit1?: number | null;
  };
  checks?: {
    volumeConfirmed?: boolean;
    rrOk?: boolean;
    rr?: number;
    timingScore?: number;
    flowScore?: number;
    weakChecks?: number;
    blockers?: string[];
    routeLabel?: string;
    routeWatchFor?: string;
    genericScore?: number;
    routeModuleScore?: number;
    routeOpportunityScore?: number;
    routePreservedOpportunity?: boolean;
    entryTimingPhase?: string | null;
    entryTimingAction?: string | null;
    entryTimingTag?: string | null;
    entryTimingLabel?: string | null;
  };
  pattern?: {
    name?: string;
    lifecycleState?: string;
    tradable?: boolean;
  } | null;
}

interface TradeGuidance {
  actionLabel: string;
  actionTone: 'green' | 'amber' | 'cyan';
  verdict: string;
  nowAction: string;
  setup: string;
  entry: string;
  stop: string;
  exit: string;
  waitFor: string;
  doNotOperate: string;
}

interface RadarPanelProps {
  onAnalyzeAsset?: (symbol: string, options?: { source?: 'radar'; timeframe?: string; marketType?: 'spot' | 'futures' }) => void;
  maxCoins?: number;
  active?: boolean;
}

type RouteKey = 'TREND' | 'REVERSAL' | 'BREAKOUT' | 'SQUEEZE' | 'RANGE' | 'UNKNOWN';
type RadarTabKey = 'LONG' | 'SHORT' | 'VOLUME' | 'TREND';

const RADAR_TABS: Array<{
  key: RadarTabKey;
  label: string;
  description: string;
}> = [
  { key: 'LONG', label: 'Compras em observação', description: 'Teses compradoras acompanhadas pelo Radar.' },
  { key: 'SHORT', label: 'Vendas em observação', description: 'Teses vendedoras acompanhadas pelo Radar.' },
  { key: 'VOLUME', label: 'Maior volume', description: 'Ativos mais negociados em 24h. Volume alto, sozinho, nao confirma entrada.' },
  { key: 'TREND', label: 'Tendencia forte', description: 'Ativos cuja estrutura foi classificada como continuacao de tendencia.' },
];

const ROUTE_VIEW: Record<RouteKey, {
  title: string;
  initialTitle: string;
  explanation: string;
  watchFor: string;
  color: 'green' | 'red' | 'cyan' | 'amber' | 'slate';
}> = {
  TREND: {
    title: 'Continuação de tendência',
    initialTitle: 'Continuidade em formação',
    explanation: 'O movimento já tem direção. A entrada boa depende de retomada ou pullback com risco controlado.',
    watchFor: 'pullback saudável, retomada da direção e volume apoiando o movimento',
    color: 'green',
  },
  REVERSAL: {
    title: 'Possível reversão',
    initialTitle: 'Virada em observação',
    explanation: 'A tendência anterior pode estar cansando, mas a reversão precisa confirmar antes de virar ordem.',
    watchFor: 'varredura de liquidez, mudança de estrutura e rejeição clara',
    color: 'amber',
  },
  BREAKOUT: {
    title: 'Rompimento em preparação',
    initialTitle: 'Rompimento monitorado',
    explanation: 'O preço está testando uma barreira. O Nexus espera provar que não é falso rompimento.',
    watchFor: 'fechamento fora do nível, reteste ou aceitação com volume',
    color: 'cyan',
  },
  SQUEEZE: {
    title: 'Compressão em observação',
    initialTitle: 'Compressão detectada',
    explanation: 'O preço está apertado em uma faixa. Ainda não é entrada, mas pode nascer um movimento rápido ao romper.',
    watchFor: 'expansão, rompimento da faixa e volume entrando na direção da saída',
    color: 'cyan',
  },
  RANGE: {
    title: 'Lateralização em vigilância',
    initialTitle: 'Range detectado',
    explanation: 'O preço está preso. Só existe vantagem real perto das bordas ou depois de uma varredura clara.',
    watchFor: 'rejeição na borda, varredura de liquidez ou rompimento confirmado',
    color: 'slate',
  },
  UNKNOWN: {
    title: 'Tese em avaliação',
    initialTitle: 'Tese identificada',
    explanation: 'O Radar encontrou sinais iniciais, mas ainda precisa definir o tipo de oportunidade.',
    watchFor: 'direção, estrutura e risco mais claros',
    color: 'slate',
  },
};

export const RadarPanel = ({ onAnalyzeAsset, maxCoins, active = true }: RadarPanelProps) => {
  const { user, refreshProfile, isAdmin } = useAuth();
  const isEnabled = Boolean(user?.alphaRadarEnabled);
  const [toggling, setToggling] = useState(false);
  const [radarAssets, setRadarAssets] = useState<RadarAsset[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [diagnostics, setDiagnostics] = useState<import('@/lib/radar-context-types').RadarDiagnostics>(null);
  const [activeTab, setActiveTab] = useState<RadarTabKey>('LONG');

  const handleToggle = useCallback(async (enable: boolean) => {
    setToggling(true);
    try {
      await authApi.toggleAlphaRadar(enable);
      await refreshProfile();
      if (enable) {
        toast.success('Nexus Radar ativado! Monitorando o mercado em tempo real.');
      } else {
        toast.success('Nexus Radar desativado.');
        setRadarAssets([]);
        setLastUpdated(null);
      }
    } catch (err: unknown) {
      toast.error(getUserFacingErrorMessage(err, 'Não foi possível alterar o Radar agora. Tente novamente.'));
    } finally {
      setToggling(false);
    }
  }, [refreshProfile]);

  const fetchRadar = useCallback(async () => {
    if (!isEnabled) return;
    try {
      setError(null);
      const res = await authFetch(`${getApiBaseUrl()}/radar`, {
        headers: { 'Bypass-Tunnel-Reminder': 'true' },
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const parsedAssets = sortRadarAssets(normalizeRadarPayload(JSON.parse(text)));
      setRadarAssets(parsedAssets);
      setLastUpdated(new Date());

      try {
        const diagRes = await authFetch(`${getApiBaseUrl()}/bot/operation-diagnostics?hours=3&sampleLimit=5000`, {
          headers: { 'Bypass-Tunnel-Reminder': 'true' },
        });
        if (diagRes.ok) setDiagnostics(await diagRes.json());
        else setDiagnostics(null);
      } catch {
        setDiagnostics(null);
        // O diagnostico e auxiliar; o Radar segue utilizavel sem ele.
      }
    } catch (err) {
      console.error('Erro ao buscar radar:', err);
      setDiagnostics(null);
      setError(getUserFacingErrorMessage(err, 'Não foi possível carregar o Radar agora. Tente novamente em instantes.'));
    } finally {
      setIsLoading(false);
    }
  }, [isEnabled]);

  useEffect(() => {
    if (!isEnabled) {
      setIsLoading(false);
      return;
    }
    fetchRadar();
    const interval = setInterval(fetchRadar, 15000);
    return () => clearInterval(interval);
  }, [isEnabled, fetchRadar]);

  const handleCancel = useCallback(async (symbol: string) => {
    try {
      const res = await authFetch(`${getApiBaseUrl()}/radar/${encodeURIComponent(symbol)}`, {
        method: 'DELETE',
        headers: { 'Bypass-Tunnel-Reminder': 'true' },
      });
      if (res.ok) {
        toast.success(`Monitoramento de ${symbol} cancelado.`);
        setRadarAssets((previous) => previous.filter((asset) => asset.symbol !== symbol));
      }
    } catch {
      toast.error('Erro ao cancelar monitoramento.');
    }
  }, []);

  const handleAnalyze = useCallback((asset: RadarAsset) => {
    const symbol = asset.base || asset.symbol.split('/')[0] || asset.symbol;
    if (symbol && onAnalyzeAsset) {
      onAnalyzeAsset(symbol, {
        source: 'radar',
        timeframe: asset.timeframe || '1h',
        // Preserve the Radar identity when opening the manual view. Without
        // this, a Futures card could be re-analysed as Spot from the page tab.
        marketType: asset.marketType === 'spot' ? 'spot' : 'futures'
      });
    }
  }, [onAnalyzeAsset]);

  // ── Todos os hooks devem estar acima desta linha ──────────────────────────
  const tabAssets = useMemo(() => buildRadarTabAssets(radarAssets), [radarAssets]);
  const activeTabConfig = RADAR_TABS.find((tab) => tab.key === activeTab) || RADAR_TABS[0];
  const visibleAssets = maxCoins && maxCoins > 0
    ? tabAssets[activeTab].slice(0, maxCoins)
    : tabAssets[activeTab];
  const summary = useMemo(() => ({
    preExplosion: radarAssets.filter((asset) => getRadarPresentation(asset).isCurrentSqueeze).length,
    scouts: radarAssets.filter((asset) => ['SCOUT_READY', 'SCOUT_CANDIDATE'].includes(getRadarPresentation(asset).state)).length,
    executable: radarAssets.filter((asset) => getRadarPresentation(asset).state === 'READY_TO_EXECUTE').length,
  }), [radarAssets]);

  // ── Tela de ativação (sem early return — hooks já foram todos chamados) ───
  if (!isEnabled) {
    return (
      <div>
      <div className="grid grid-cols-1 gap-2 min-[621px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"><RadarOverview diagnostics={null} /></div>
      <div style={{ padding: '48px 16px', fontFamily: "'Inter', sans-serif" }}>
        <div style={{ maxWidth: '520px', margin: '0 auto', textAlign: 'center' }}>
          {/* Concentric Rotating Radar Animation */}
          <div style={{ position: 'relative', width: '130px', height: '130px', margin: '0 auto 30px' }}>
            {/* Inject keyframes dynamically */}
            <style>{`
              @keyframes radar-sweep {
                from { transform: rotate(0deg); }
                to { transform: rotate(360deg); }
              }
              @keyframes radar-ping {
                0% { transform: scale(0.8); opacity: 0.5; }
                100% { transform: scale(1.3); opacity: 0; }
              }
            `}</style>
            
            {/* Concentric expanding wave effect */}
            <div style={{
              position: 'absolute', inset: 0, borderRadius: '50%',
              border: '2px solid rgba(6, 182, 212, 0.3)',
              animation: 'radar-ping 2.5s infinite linear'
            }} />
            <div style={{
              position: 'absolute', inset: '15px', borderRadius: '50%',
              border: '1.5px solid rgba(6, 182, 212, 0.2)',
              animation: 'radar-ping 2.5s infinite linear',
              animationDelay: '1.2s'
            }} />

            {/* Radar Screen Container */}
            <div style={{
              width: '130px', height: '130px', borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(15, 23, 42, 0.9) 30%, rgba(6, 182, 212, 0.15) 100%)',
              border: '2.5px solid rgba(6, 182, 212, 0.65)',
              boxShadow: '0 0 35px rgba(6, 182, 212, 0.45)',
              position: 'relative', overflow: 'hidden',
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              {/* Grid Lines */}
              <div style={{ position: 'absolute', inset: 0, border: '1px solid rgba(6, 182, 212, 0.08)', borderRadius: '50%' }} />
              <div style={{ position: 'absolute', inset: '25%', border: '1px solid rgba(6, 182, 212, 0.12)', borderRadius: '50%' }} />
              <div style={{ position: 'absolute', inset: '50%', border: '1px solid rgba(6, 182, 212, 0.15)', borderRadius: '50%' }} />
              
              {/* Crosshair lines */}
              <div style={{ position: 'absolute', width: '100%', height: '1px', background: 'rgba(6, 182, 212, 0.18)' }} />
              <div style={{ position: 'absolute', width: '1px', height: '100%', background: 'rgba(6, 182, 212, 0.18)' }} />

              {/* Rotating Sweep Line & Gradient */}
              <div style={{
                position: 'absolute', inset: 0,
                background: 'conic-gradient(from 0deg, rgba(6, 182, 212, 0.5) 0deg, rgba(6, 182, 212, 0.1) 45deg, transparent 180deg)',
                animation: 'radar-sweep 4s infinite linear',
                transformOrigin: 'center center',
                borderRadius: '50%'
              }} />

              {/* Center Beacon dot */}
              <div style={{
                width: '8px', height: '8px', borderRadius: '50%',
                background: '#22d3ee', zIndex: 10,
                boxShadow: '0 0 12px #22d3ee'
              }} />

              {/* Glowing Targets */}
              <div style={{
                position: 'absolute', top: '25%', left: '35%',
                width: '6px', height: '6px', borderRadius: '50%',
                background: '#22d3ee', opacity: 0.75,
                boxShadow: '0 0 8px #22d3ee', zIndex: 5
              }} />
              <div style={{
                position: 'absolute', bottom: '30%', right: '25%',
                width: '5px', height: '5px', borderRadius: '50%',
                background: '#a855f7', opacity: 0.6,
                boxShadow: '0 0 6px #a855f7', zIndex: 5
              }} />
            </div>

            {/* Locked Badge at bottom right of Radar */}
            <div style={{
              position: 'absolute', bottom: '4px', right: '4px',
              width: '28px', height: '28px', background: '#0f172a',
              borderRadius: '50%', border: '2px solid rgba(6, 182, 212, 0.6)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 4px 12px rgba(0,0,0,0.5)', zIndex: 15
            }}>
              <Lock size={12} color="#22d3ee" />
            </div>
          </div>

          <h2 style={{ margin: '0 0 10px', fontSize: '20px', fontWeight: 900, color: '#f1f5f9' }}>ANDROS Radar</h2>
          <p style={{ margin: '0 0 6px', fontSize: '13px', color: '#94a3b8', lineHeight: 1.7 }}>
            Acompanhe possíveis movimentos do mercado e veja quando houver confirmação para revisar um plano. Uma leitura do Radar não garante entrada nem resultado.
          </p>
          <p style={{ margin: '0 0 28px', fontSize: '12px', color: '#475569', lineHeight: 1.7 }}>
            ⚠️ Teses iniciais podem mudar ou ser invalidadas. Confira o preço, o stop e o risco antes de decidir. A ativação é gratuita.
          </p>

          {/* Cards de benefícios */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', marginBottom: '28px', textAlign: 'left' }}>
            {[
              { icon: <Zap size={14} />, label: 'Teses em foco', desc: 'Oportunidades em observação' },
              { icon: <Waves size={14} />, label: 'Compressão', desc: 'Aguardando confirmação' },
              { icon: <Sparkles size={14} />, label: 'Planos', desc: 'Entrada, stop e alvo para revisar' },
            ].map((b) => (
              <div key={b.label} style={{ padding: '12px', background: 'rgba(6,182,212,0.06)', border: '1px solid rgba(6,182,212,0.18)', borderRadius: '12px' }}>
                <div style={{ color: '#22d3ee', marginBottom: '6px' }}>{b.icon}</div>
                <p style={{ margin: '0 0 3px', fontSize: '10px', fontWeight: 800, color: '#e2e8f0' }}>{b.label}</p>
                <p style={{ margin: 0, fontSize: '9px', color: '#64748b' }}>{b.desc}</p>
              </div>
            ))}
          </div>

          {/* Botão de ativar */}
          <button
            disabled={toggling}
            onClick={() => handleToggle(true)}
            style={{
              width: '100%', padding: '15px', borderRadius: '14px',
              background: toggling ? '#1e293b' : 'linear-gradient(135deg, #06b6d4, #0284c7)',
              border: 'none', cursor: toggling ? 'not-allowed' : 'pointer',
              color: 'white', fontWeight: 800, fontSize: '15px',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px',
              boxShadow: toggling ? 'none' : '0 8px 28px rgba(6,182,212,0.4)',
              fontFamily: "'Inter', sans-serif",
              transition: 'all 0.2s',
            }}
          >
            {toggling ? <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} /> : <Power size={18} />}
            {toggling ? 'Ativando...' : 'Habilitar Radar'}
          </button>

          <p style={{ marginTop: '14px', fontSize: '11px', color: '#334155' }}>
            Desative quando quiser · Ativação gratuita
          </p>
        </div>
      </div>
      </div>
    );
  }

  if (isLoading && radarAssets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-20">
        <Radar size={48} className="animate-pulse text-primary" />
        <p className="text-[10px] font-black uppercase tracking-widest text-white/40">Iniciando monitoramento...</p>
      </div>
    );
  }


  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-2 min-[621px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <RadarOverview diagnostics={diagnostics} showRisk={Boolean(isAdmin)} />
        {isAdmin && <RadarAdminSummary active={active} />}
      </div>
      <DisclaimerBanner />
      <div id="radar-monitoramento" className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="flex flex-col gap-5 border-b border-border p-5 md:flex-row md:items-center md:justify-between md:p-7">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-border bg-background">
              <Radar size={24} className="text-primary" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-white">Monitoramento de teses</h2>
                <span className="flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[9px] font-black text-primary">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
                  HABILITADO
                </span>
              </div>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
                Teses em formação e confirmações recentes para você revisar. Nenhuma leitura garante uma entrada ou um resultado.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 md:justify-end">
            <span className="rounded-md border border-white/10 bg-white/[0.04] px-3 py-2 text-[10px] font-bold text-white/60">
              {radarAssets.length} monitoradas
            </span>
            {lastUpdated && (
              <span className="rounded-md border border-white/10 bg-white/[0.04] px-3 py-2 text-[10px] font-bold text-white/60">
                Atualizado {lastUpdated.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
            <Button
              onClick={fetchRadar}
              variant="ghost"
              size="sm"
              className="h-9 rounded-md border border-cyan-400/20 px-3 text-[10px] font-bold text-cyan-300 hover:bg-cyan-400/10 hover:text-cyan-200"
            >
              <RefreshCw size={13} className="mr-1.5" />
              Atualizar
            </Button>
            <Button
              disabled={toggling}
              onClick={() => handleToggle(false)}
              variant="ghost"
              size="sm"
              className="h-9 rounded-md border border-red-500/25 px-3 text-[10px] font-bold text-red-400 hover:bg-red-500/10 hover:text-red-300"
            >
              {toggling ? <Loader2 size={13} className="mr-1.5 animate-spin" /> : <PowerOff size={13} className="mr-1.5" />}
              Desligar
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-3 divide-x divide-white/10">
          <RadarSummaryMetric label="Compressões" value={summary.preExplosion} helper="aguardando saída da faixa" tone="cyan" />
          <RadarSummaryMetric label="Teses em formação" value={summary.scouts} helper="em acompanhamento" tone="amber" />
          <RadarSummaryMetric label="Planos para revisar" value={summary.executable} helper="com entrada, stop e alvo" tone="green" />
        </div>
      </div>

      <WhaleRadarFeed />

      {Array.isArray(diagnostics?.recentWindow?.regimeMetrics) && diagnostics.recentWindow.regimeMetrics.length > 0 && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {diagnostics.recentWindow.regimeMetrics.slice(0, 5).map((regime) => (
            <div key={regime.regime} className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[9px] font-black uppercase tracking-widest text-white/35">{regime.label || regime.regime}</p>
              <p className="mt-1 text-lg font-black text-white">{regime.signals || 0}</p>
              <p className="mt-2 text-[9px] font-bold leading-relaxed text-white/45">
                Pequena {regime.scouts || 0} | Cheia {regime.full || 0} | Bloqueada {regime.blocked || 0} | Perdida {regime.missed || 0}
              </p>
            </div>
          ))}
        </div>
      )}

      {radarAssets.length > 0 && (
        <div>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" role="tablist" aria-label="Categorias do Nexus Radar">
            {RADAR_TABS.map((tab) => {
              const isActive = activeTab === tab.key;
              const Icon = tab.key === 'LONG'
                ? TrendingUp
                : tab.key === 'SHORT'
                  ? TrendingDown
                  : tab.key === 'VOLUME'
                    ? BarChart3
                    : Activity;
              return (
                <button
                  aria-selected={isActive}
                  className={cn(
                    'flex min-h-14 items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors',
                    isActive
                      ? 'border-cyan-300/40 bg-cyan-300/10 text-cyan-200'
                      : 'border-white/10 bg-white/[0.03] text-white/55 hover:border-white/20 hover:text-white/80'
                  )}
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  role="tab"
                  type="button"
                >
                  <span className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wide">
                    <Icon size={14} /> {tab.label}
                  </span>
                  <span className="rounded border border-current/20 px-1.5 py-0.5 text-[10px] font-black">
                    {tabAssets[tab.key].length}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {maxCoins && maxCoins > 0 && tabAssets[activeTab].length > maxCoins && (
        <div className="relative overflow-hidden rounded-xl border border-amber-500/20 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4 shadow-[0_0_20px_rgba(245,158,11,0.05)]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-500/20 bg-amber-500/10 text-amber-500">
              <Crown size={18} className="animate-pulse" />
            </div>
            <div>
              <p className="text-[11px] font-black uppercase tracking-widest text-amber-400">Limite do Plano PLUS</p>
              <p className="text-xs text-white/70 mt-0.5">Exibindo apenas os {maxCoins} ativos principais desta categoria. Assine o plano <strong>PRO</strong> para ter acesso ilimitado.</p>
            </div>
          </div>
          <Button 
            onClick={() => window.dispatchEvent(new CustomEvent('open-pricing-modal'))}
            className="h-9 shrink-0 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-black font-black text-[10px] uppercase tracking-widest rounded-lg px-4"
          >
            FAZER UPGRADE
          </Button>
        </div>
      )}

      {error ? (
        <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-8 text-center">
          <AlertTriangle size={24} className="mx-auto text-destructive" />
          <p className="mt-3 text-[10px] font-black uppercase tracking-widest text-destructive">Falha ao carregar Nexus Radar</p>
          <p className="mt-2 text-xs text-white/50">{error}</p>
        </div>
      ) : radarAssets.length === 0 ? (
        <EmptyRadar diagnostics={diagnostics} />
      ) : visibleAssets.length === 0 ? (
        <div className="rounded-lg border border-white/10 bg-white/[0.025] p-8 text-center">
          <Eye size={22} className="mx-auto text-white/35" />
          <p className="mt-3 text-xs font-black text-white/70">Nenhum ativo nesta categoria agora</p>
          <p className="mt-1 text-[11px] text-white/45">O Radar nao vai preencher a lista com uma tese fraca apenas para mostrar resultado.</p>
        </div>
      ) : (
        <RadarGroup
          assets={visibleAssets}
          description={activeTabConfig.description}
          onAnalyze={handleAnalyze}
          onCancel={handleCancel}
          spotlight={activeTab === 'LONG' || activeTab === 'SHORT'}
          title={activeTabConfig.label}
        />
      )}
    </div>
  );
};

function RadarSummaryMetric({
  helper,
  label,
  tone,
  value,
}: {
  helper: string;
  label: string;
  tone: 'cyan' | 'amber' | 'green';
  value: number;
}) {
  const valueTone = tone === 'cyan' ? 'text-cyan-300' : tone === 'amber' ? 'text-amber-300' : 'text-success';
  return (
    <div className="px-3 py-4 text-center md:px-6">
      <p className="text-[9px] font-black uppercase tracking-widest text-white/40">{label}</p>
      <p className={cn('mt-1 text-2xl font-black number-mono', valueTone)}>{value}</p>
      <p className="mt-1 hidden text-[10px] text-white/45 sm:block">{helper}</p>
    </div>
  );
}

function RadarGroup({
  assets,
  description,
  onAnalyze,
  onCancel,
  spotlight = false,
  title,
}: {
  assets: RadarAsset[];
  description: string;
  onAnalyze: (asset: RadarAsset) => void;
  onCancel: (symbol: string) => void;
  spotlight?: boolean;
  title: string;
}) {
  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            {spotlight ? <Zap size={15} className="text-amber-300" /> : <Eye size={15} className="text-white/45" />}
            <h3 className="text-sm font-black text-white">{title}</h3>
            <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-bold text-white/45">
              {assets.length}
            </span>
          </div>
          <p className="mt-1 text-xs text-white/50">{description}</p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {assets.map((asset) => (
          <RadarOpportunityCard asset={asset} key={asset._id} onAnalyze={onAnalyze} onCancel={onCancel} />
        ))}
      </div>
    </section>
  );
}

function RadarOpportunityCard({
  asset,
  onAnalyze,
  onCancel,
}: {
  asset: RadarAsset;
  onAnalyze: (asset: RadarAsset) => void;
  onCancel: (symbol: string) => void;
}) {
  const [, refreshExpiredObservation] = useState(0);
  useEffect(() => {
    const timers = [asset.movementObservation?.validUntil, asset.triggerObservation?.validUntil, asset.triggerObservation?.quote?.validUntil, asset.stageObservation?.validUntil]
      .filter((expiry): expiry is number => typeof expiry === 'number' && Number.isFinite(expiry) && expiry > Date.now())
      .map(expiry => window.setTimeout(() => refreshExpiredObservation(value => value + 1), Math.min(expiry - Date.now() + 1, 2_147_483_647)));
    const refreshOnReturn = () => refreshExpiredObservation(value => value + 1);
    if (timers.length) {
      document.addEventListener('visibilitychange', refreshOnReturn);
      window.addEventListener('focus', refreshOnReturn);
    }
    return () => {
      timers.forEach(timer => window.clearTimeout(timer));
      document.removeEventListener('visibilitychange', refreshOnReturn);
      window.removeEventListener('focus', refreshOnReturn);
    };
  }, [asset.movementObservation?.validUntil, asset.triggerObservation?.validUntil, asset.triggerObservation?.quote?.validUntil, asset.stageObservation?.validUntil]);
  const presentation = getRadarPresentation(asset);
  const {
    checks,
    currentRoute,
    initialRoute,
    isCurrentSqueeze,
    isEarlyMove,
    movement,
    nextAction,
    pattern,
    plan,
    quality,
    qualityAction,
    qualityLabel,
    routeScore,
    state,
    timingPresentation,
  } = presentation;
  const direction = getRadarDirection(asset);
  const isLong = direction === 'LONG';
  const currentPrice = movement?.lastClosedPrice;
  const keyLevel = asset.keyLevel ?? plan?.levels?.keyLevel;
  const invalidation = asset.invalidation ?? plan?.levels?.invalidation;
  const cardTone = getCardTone(presentation);
  const status = getAttentionStatus(presentation);
  const stages = buildProgressStages(state);
  const reasons = getWaitingReasons(asset, plan);
  const tradeGuidance = buildTradeGuidance(asset, presentation, reasons);
  const preMovementGuide = buildPreMovementGuide(asset, presentation);
  const triggerObservation = getTechnicalTriggerObservation(asset, movement);
  const quoteObservation = triggerObservation ? getRadarQuoteObservation(asset, triggerObservation) : null;
  const planDiagnostic = triggerObservation && quoteObservation ? getRadarPlanDiagnostic(asset, triggerObservation, quoteObservation) : null;

  return (
    <article
      aria-label={`Analisar gráfico de ${asset.base || asset.symbol.split('/')[0] || asset.symbol}`}
      className={cn(
        'group relative cursor-pointer overflow-hidden rounded-lg border bg-[#071217] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60',
        cardTone.border,
        cardTone.hover
      )}
      onClick={() => onAnalyze(asset)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onAnalyze(asset);
        }
      }}
      role="button"
      tabIndex={0}
    >
      <div className={cn('h-1 w-full', cardTone.bar)} />
      <div className="p-4 md:p-5">
        <ExperimentalPlanDiagnostic value={(asset as unknown as { experimentalPlanDiagnostic?: unknown }).experimentalPlanDiagnostic} />
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={cn('flex h-11 w-11 items-center justify-center rounded-lg border', isLong ? 'border-success/30 bg-success/10 text-success' : 'border-destructive/30 bg-destructive/10 text-destructive')}>
              {isLong ? <TrendingUp size={20} /> : <TrendingDown size={20} />}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-lg font-black text-white">{asset.base || asset.symbol.split('/')[0]}</h4>
                <span className="text-[10px] font-bold text-white/35">USDT</span>
                <span className="rounded border border-white/10 px-1.5 py-0.5 text-[9px] font-bold text-white/50">
                  {asset.timeframe || '15m'}
                </span>
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-[10px] font-semibold text-white/45">
                <Clock size={11} /> Monitorando ha {minutesSince(asset.createdAt)} min
              </p>
              {getRadarVolume(asset) > 0 && (
                <p className="mt-1 text-[10px] font-semibold text-white/45">
                  Vol. 24h {formatCompactUsd(getRadarVolume(asset))}
                  {Number.isFinite(Number(asset.change24h)) ? ` | ${formatSignedPercent(asset.change24h)}` : ''}
                </p>
              )}
            </div>
          </div>
          <span className={cn('max-w-[145px] rounded-md border px-2 py-1 text-right text-[9px] font-black uppercase tracking-wider', status.tone)}>
            {status.label}
          </span>
        </div>

        {timingPresentation?.label && timingPresentation.tag !== 'STANDARD_CONFIRMATION' && (
          <div className={cn('mt-4 rounded-md border p-3', timingPresentationTone(timingPresentation.radarTone))}>
            <div className="flex items-start gap-2">
              <Target size={14} className="mt-0.5 shrink-0" />
              <div>
                <p className="text-[10px] opacity-80">Timing da entrada · horizonte específico não informado</p>
                <p className="text-[9px] font-black uppercase tracking-widest">{timingPresentation.label}</p>
                <p className="mt-1 text-[10px] leading-relaxed opacity-80">
                  {timingPresentation.nextAction || nextAction}
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="mt-3 text-[11px] leading-relaxed text-white/60" role="status">
          <span className="font-semibold text-white/80">Estágio observacional: </span>
          {getObservationalStageLabel(asset)}. Não confirma entrada nem prevê resultado.
        </div>

        {isCurrentSqueeze && (
          <div className="mt-4 flex items-start gap-3 rounded-md border border-cyan-300/25 bg-cyan-300/[0.07] p-3">
            <Waves size={16} className="mt-0.5 shrink-0 text-cyan-300" />
            <div>
              <p className="text-xs font-black text-cyan-200">Cenario de compressao em vigilancia</p>
              <p className="mt-1 text-[11px] leading-relaxed text-white/65">
                A variacao de preco, por si so, nao confirma rompimento. Confira a estrutura e a ultima analise antes de decidir.
              </p>
            </div>
          </div>
        )}

        <div className="mt-4 border-t border-white/10 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isCurrentSqueeze ? <Waves size={14} className="text-cyan-300" /> : isEarlyMove ? <Zap size={14} className="text-amber-300" /> : <Target size={14} className={cardTone.text} />}
              <span className="text-[10px] text-white/60">Tipo de setup:</span>
              <p className={cn('text-sm font-black', cardTone.text)}>{currentRoute.title}</p>
            </div>
            <span className={cn('rounded-md border px-2 py-1 text-[9px] font-black', stateTone(state))}>
              {getUserFacingStageLabel(state)}
            </span>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-white/60">{currentRoute.explanation}</p>
          {initialRoute.title !== currentRoute.title || asset.firstDetectedAt ? (
            <p className="mt-3 text-[10px] leading-relaxed text-white/45">
              <span className="font-bold text-white/65">Tese inicial:</span> {initialRoute.initialTitle}
              {asset.firstDetectedPrice ? ` a ${formatLevel(asset.firstDetectedPrice)}` : ''}
              {asset.firstDetectedAt ? ` em ${formatRadarDetectionTime(asset.firstDetectedAt)}` : ''}
              .
            </p>
          ) : null}
        </div>

        <TradeGuidancePanel guidance={tradeGuidance} />

        {triggerObservation && (
          <div className="mt-4 rounded-md border border-cyan-300/25 bg-cyan-300/[0.07] p-3" role="status">
            <p className="text-xs font-bold text-cyan-200">Gatilho técnico observado</p>
            <p className="mt-1 text-[11px] leading-relaxed text-white/70">
              Fechamento 5m em {formatRadarDetectionTime(new Date(triggerObservation.triggerClosedAt!).toISOString())}.
              A entrada, o stop e os alvos ainda precisam ser verificados no preço atual. Analise o ativo antes de decidir.
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-white/55">
              {quoteObservation
                ? `Oferta de venda observada: ${formatLevel(quoteObservation.ask)} em ${new Date(quoteObservation.eventAt!).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })}. A cotação pode mudar imediatamente.`
                : 'Cotação indisponível ou vencida; atualize a análise antes de decidir.'}
            </p>
            {planDiagnostic && (
              <p className="mt-1 text-[10px] leading-relaxed text-white/55">
                RR bruto no ask observado: {planDiagnostic.riskRewardAtAsk!.toFixed(2)}. Sem taxas, slippage ou garantia sobre toques intrabar; não confirma entrada nem risco pessoal.
              </p>
            )}
            {quoteObservation && triggerObservation.planDiagnostic?.status === 'ORIGINAL_TARGET_TOUCHED' && (
              <p className="mt-1 text-[10px] leading-relaxed text-amber-200">O alvo original foi tocado no preço observado ou em candle fechado posterior à detecção; reavalie a tese.</p>
            )}
            {quoteObservation && triggerObservation.planDiagnostic?.status === 'HISTORY_INCOMPLETE' && (
              <p className="mt-1 text-[10px] leading-relaxed text-amber-200">Histórico insuficiente para verificar o alvo original; entrada não avaliada.</p>
            )}
          </div>
        )}

        {preMovementGuide && (
          <PreMovementGuidePanel guide={preMovementGuide} />
        )}

        <div className="mt-4 grid grid-cols-[1fr_auto] items-end gap-4 border-t border-white/10 pt-4">
          <div>
            <p className="mb-1.5 text-[9px] font-black uppercase tracking-widest text-white/40">Próxima confirmação</p>
            <p className="text-[11px] leading-relaxed text-white/75">{getUserFacingDecisionReason(nextAction, 'Aguardar confirmação do preço e do volume.')}</p>
            {quality && <p className="mt-1.5 text-[10px] text-white/50">Situação do plano: {getUserFacingDecisionReason(qualityLabel, 'Em avaliação.')}</p>}
          </div>
          {movement && (
            <div className="text-right">
              <p className="text-[9px] font-black uppercase tracking-widest text-white/35">Desde a detecção</p>
              <p className={cn('mt-1 text-base font-black number-mono', movement.favorable ? 'text-success' : 'text-amber-300')}>
                {movement.label}
              </p>
              <p className="mt-1 text-[10px] text-white/50">Fechamento 15m em {formatRadarDetectionTime(new Date(movement.lastClosedAt).toISOString())}; nao confirma entrada.</p>
              <p className="mt-1 text-[10px] text-white/50">Base: fechamento {movement.baselinePriceTimeframe} em {formatRadarDetectionTime(new Date(movement.baselinePriceAsOf).toISOString())}.</p>
              <p className="mt-1 text-[10px] text-white/50">Não mostra quanto o preço andou antes da detecção.</p>
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-4 gap-1 border-t border-white/10 pt-4">
          {stages.map((stage) => (
            <div className="text-center" key={stage.label}>
              <div className={cn('mx-auto mb-1.5 flex h-5 w-5 items-center justify-center rounded-full border', stage.tone)}>
                {stage.done ? <CheckCircle2 size={11} /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
              </div>
              <p className={cn('text-[8px] font-bold uppercase', stage.active ? 'text-white/75' : 'text-white/35')}>
                {stage.label}
              </p>
            </div>
          ))}
        </div>

        {quality && (
          <div className="mt-3 rounded-md border border-white/10 bg-white/[0.035] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[9px] font-black uppercase tracking-widest text-white/45">Qualidade da oportunidade</p>
              <span className={cn('rounded border px-2 py-0.5 text-[9px] font-black', qualityTone(quality.stage))}>
                {getUserFacingDecisionReason(qualityLabel, 'Em avaliação')}
              </span>
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-white/60">{toUserText(qualityAction)}</p>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-y-3 border-y border-white/10 py-3 sm:grid-cols-5">
          <RadarDatum label="Detectado em" value={formatLevel(asset.firstDetectedPrice)} />
          <RadarDatum label="Fechamento 15m" value={formatLevel(currentPrice)} />
          <RadarDatum label="Nivel gatilho" value={formatLevel(keyLevel)} />
          <RadarDatum label="Invalidacao" value={formatLevel(invalidation)} />
          <RadarDatum
            label="Volume / RR"
            value={`${checks.volumeConfirmed ? 'OK' : 'Pendente'} / ${checks.rr ? `${Number(checks.rr).toFixed(2)}R` : '--'}`}
            valueClassName={checks.volumeConfirmed && checks.rrOk ? 'text-success' : 'text-amber-300'}
          />
        </div>

        <div className="mt-4 flex items-start gap-2">
          <Crosshair size={14} className="mt-0.5 shrink-0 text-cyan-300" />
          <div>
            <p className="text-[9px] font-black uppercase tracking-widest text-cyan-300/80">O que o Nexus espera agora</p>
            <p className="mt-1 text-[11px] leading-relaxed text-white/70">{nextAction}</p>
            <p className="mt-1 text-[10px] leading-relaxed text-white/45">
              Gatilho ideal: {plan?.route?.watchFor || checks.routeWatchFor || currentRoute.watchFor}.
            </p>
          </div>
        </div>

        {pattern?.name && (
          <p className="mt-3 flex items-center gap-2 text-[10px] text-white/55">
            <Activity size={12} className="text-cyan-300" />
            Padrão observado: <span className="font-bold text-white/75">{pattern.name}</span>
          </p>
        )}
        {reasons.length > 0 && (
          <div className="mt-3 border-t border-white/10 pt-3">
            <p className="text-[9px] font-black uppercase tracking-widest text-amber-300/80">Por que ainda não entrou</p>
            <p className="mt-1 text-[10px] leading-relaxed text-white/55">{reasons.join(' ')}</p>
          </div>
        )}

        <div className="mt-5 flex gap-2">
          <Button
            className="h-10 flex-1 rounded-md bg-cyan-400/10 text-[10px] font-black text-cyan-200 hover:bg-cyan-400/20"
            onClick={(event) => {
              event.stopPropagation();
              onAnalyze(asset);
            }}
            variant="ghost"
          >
            <ArrowRight size={14} className="mr-2" />
            Abrir análise
          </Button>
          <Button
            aria-label={`Cancelar monitoramento de ${asset.base || asset.symbol}`}
            className="h-10 rounded-md border-white/10 px-3 text-white/45 hover:border-destructive/30 hover:bg-destructive/10 hover:text-white"
            onClick={(event) => {
              event.stopPropagation();
              onCancel(asset.symbol);
            }}
            variant="outline"
          >
            <X size={14} />
          </Button>
        </div>
      </div>
    </article>
  );
}

function RadarDatum({
  label,
  value,
  valueClassName,
}: {
  label: string;
  value: string;
  valueClassName?: string;
}) {
  return (
    <div className="border-r border-white/10 px-2 last:border-r-0 first:pl-0 last:pr-0">
      <p className="text-[8px] font-black uppercase tracking-wider text-white/35">{label}</p>
      <p className={cn('mt-1 text-[11px] font-black number-mono text-white/80', valueClassName)}>{value}</p>
    </div>
  );
}

function TradeGuidancePanel({ guidance }: { guidance: TradeGuidance }) {
  return (
    <div className="mt-4 rounded-md border border-cyan-300/20 bg-cyan-300/[0.045] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[9px] font-black uppercase tracking-widest text-cyan-200/70">Veredito Andros</p>
          <p className="mt-0.5 text-sm font-black text-white">{guidance.verdict}</p>
        </div>
        <span className={cn('rounded border px-2 py-1 text-[9px] font-black uppercase tracking-wider', guidanceActionTone(guidance.actionTone))}>
          {guidance.actionLabel}
        </span>
      </div>
      <div className="mt-3 rounded border border-white/10 bg-black/20 p-3">
        <p className="text-[9px] font-black uppercase tracking-widest text-white/35">O que fazer agora</p>
        <p className="mt-1 text-[11px] font-bold leading-relaxed text-white/75">{guidance.nowAction}</p>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <TradeGuidanceItem label="Setup ideal" value={guidance.setup} />
        <TradeGuidanceItem label="Entrada" value={guidance.entry} />
        <TradeGuidanceItem label="Stop / invalidacao" value={guidance.stop} />
        <TradeGuidanceItem label="Saida / primeiro alvo" value={guidance.exit} />
      </div>
      <div className="mt-3 grid gap-3 border-t border-cyan-300/15 pt-3 sm:grid-cols-2">
        <div>
          <p className="text-[9px] font-black uppercase tracking-widest text-amber-200">Trade so fica bom se</p>
          <p className="mt-1 text-[10px] leading-relaxed text-white/65">{guidance.waitFor}</p>
        </div>
        <div>
          <p className="text-[9px] font-black uppercase tracking-widest text-red-200">Nao operar se</p>
          <p className="mt-1 text-[10px] leading-relaxed text-white/65">{guidance.doNotOperate}</p>
        </div>
      </div>
    </div>
  );
}

function PreMovementGuidePanel({ guide }: { guide: PreMovementGuide }) {
  return (
    <div className="mt-4 rounded-md border border-amber-300/25 bg-amber-300/[0.055] p-3.5">
      <div className="flex items-start gap-3">
        <Eye size={16} className="mt-0.5 shrink-0 text-amber-200" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[9px] font-black uppercase tracking-widest text-amber-200">{guide.title}</p>
            <span className="rounded border border-amber-200/25 px-2 py-0.5 text-[9px] font-black text-amber-100">
              {guide.statusLabel}
            </span>
          </div>
          <p className="mt-1 text-sm font-black text-white">{guide.directionLabel}</p>
          <p className="mt-1 text-[10px] leading-relaxed text-white/65">{guide.thesis}</p>
          <div className="mt-3 grid gap-3 border-t border-amber-200/15 pt-3 sm:grid-cols-2">
            <div>
              <p className="text-[9px] font-black uppercase tracking-widest text-cyan-200">Confirma se</p>
              <p className="mt-1 text-[10px] leading-relaxed text-white/70">{guide.confirmation}</p>
            </div>
            <div>
              <p className="text-[9px] font-black uppercase tracking-widest text-red-200">Falha se</p>
              <p className="mt-1 text-[10px] leading-relaxed text-white/70">{guide.invalidation}</p>
            </div>
          </div>
          {guide.warnings.length > 0 && (
            <p className="mt-1 text-[9px] leading-relaxed text-amber-100/65">
              Ainda pendente: {guide.warnings.join('; ')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function TradeGuidanceItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[8px] font-black uppercase tracking-wider text-white/35">{label}</p>
      <p className="mt-1 text-[10px] leading-relaxed text-white/70">{value}</p>
    </div>
  );
}

function EmptyRadar({ diagnostics }: { diagnostics: import('@/lib/radar-context-types').RadarDiagnostics }) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.025] p-12 text-center">
      <Target size={25} className="mx-auto text-white/20" />
      <p className="mt-4 text-[10px] font-black uppercase tracking-widest text-white/40">
        Nenhuma tese em monitoramento no momento.
      </p>
      {diagnostics?.lastExecutable && (
        <div className="mx-auto mt-6 max-w-xl border-t border-white/10 pt-4 text-left">
          <p className="text-[9px] font-black uppercase tracking-widest text-amber-300">Ultimo sinal forte</p>
          <p className="mt-1 text-sm font-black text-white">
            {diagnostics.lastExecutable.symbol} <span className="text-white/40">{diagnostics.lastExecutable.direction === 'LONG' ? 'Compra' : diagnostics.lastExecutable.direction === 'SHORT' ? 'Venda' : 'Em observação'}</span>
          </p>
          <p className="mt-1 text-[10px] text-white/45">
            {formatDiagnosticTime(diagnostics.lastExecutable.timestamp)}
          </p>
          <p className="mt-3 text-[11px] leading-relaxed text-white/55">
            {toUserText(diagnostics.lastExecutable.executionReasonLabel || diagnostics.lastExecutable.executionReason || diagnostics?.verdict?.message || 'O sinal deixou de estar ativo no Radar.')}
          </p>
        </div>
      )}
    </div>
  );
}

function getRadarPresentation(asset: RadarAsset) {
  const plan = asset.executionPlan || asset.data?.executionPlan;
  const checks = plan?.checks || {};
  const state = asset.watcherState || plan?.state || 'WATCHING';
  const quality = asset.opportunityQuality || asset.data?.opportunityQuality || null;
  const qualityScore = clampScore(Number(asset.qualityScore ?? quality?.score ?? asset.score100 ?? 0));
  const qualityStage = String(asset.qualityStage || quality?.stage || '').toUpperCase();
  const qualityLabel = asset.qualityLabel || quality?.label || humanizeQualityStage(qualityStage);
  const qualityAction = asset.qualityAction || quality?.action || '';
  const currentRouteKey = resolveRouteKey(plan?.route?.key || asset.dominantRegime || plan?.thesis?.setupType || asset.routeLabel || asset.firstDetectedRoute || asset.firstDetectedSetupType);
  const initialRouteKey = resolveRouteKey(asset.firstDetectedRoute || asset.firstDetectedSetupType || currentRouteKey);
  const searchText = [
    state,
    asset.reason,
    asset.nextAction,
    plan?.summary,
    plan?.route?.key,
    plan?.thesis?.setupType,
    asset.firstDetectedRoute,
  ].filter(Boolean).join(' ').toUpperCase();
  const routeScore = Number(checks.routeOpportunityScore ?? asset.routeScore ?? asset.score100) || 0;
  const genericScore = Number(checks.genericScore ?? asset.genericScore ?? asset.score100) || 0;
  const timingPresentation = getTimingPresentation(asset, plan);

  return {
    checks,
    currentRoute: ROUTE_VIEW[currentRouteKey],
    currentRouteKey,
    genericScore,
    initialRoute: ROUTE_VIEW[initialRouteKey],
    initialRouteKey,
    isCurrentSqueeze: currentRouteKey === 'SQUEEZE',
    isEarlyMove: /EARLY|NASCENDO|PREMOVEMENT|PRE_MOVEMENT/.test(searchText),
    movement: buildMovement(asset),
    nextAction: toUserText(asset.nextAction || plan?.nextAction || plan?.summary || asset.reason) || 'Aguardar nova confirmacao do Nexus.',
    pattern: plan?.pattern,
    plan,
    quality,
    qualityAction,
    qualityLabel,
    qualityScore,
    qualityStage,
    routeScore,
    state,
    timingPresentation,
  };
}

function buildPreMovementGuide(asset: RadarAsset, presentation: ReturnType<typeof getRadarPresentation>): PreMovementGuide | null {
  const shadow = asset.data?.nexusAgentsShadow;
  const final = shadow?.final;
  if (!final || final.finalStatus === 'NO_SIGNAL') return null;

  const isPreMovement = ['WATCHING', 'PRE_MOVEMENT', 'WAIT_CONFIRMATION', 'SCOUT_READY', 'SETUP', 'CONFLICT'].includes(String(final.finalStatus || '').toUpperCase())
    || final.confirmed === false
    || final.radarMode === 'PRE_MOVEMENT'
    || final.radarMode === 'CONFIRMATION_PENDING';
  if (!isPreMovement) return null;

  const output = pickPrimaryAgentOutput(shadow);
  const advancedTiming = presentation.timingPresentation?.tag === 'CONTINUATION_EXTENDED';
  const direction = final.finalDirection || output?.direction || getRadarDirection(asset);
  const triggerPrice = Number(output?.triggerPrice ?? final.entryZone?.midpoint ?? asset.keyLevel ?? presentation.plan?.levels?.keyLevel);
  const invalidationPrice = Number(output?.invalidationPrice ?? output?.stopLoss ?? presentation.plan?.levels?.invalidation ?? asset.invalidation);
  const directionLabel = direction === 'LONG'
    ? 'Hipotese de alta; confirmacao tecnica pendente'
    : direction === 'SHORT'
      ? 'Hipotese de queda; confirmacao tecnica pendente'
      : 'Zona de decisao ainda sem direcao confirmada';
  const statusLabel = advancedTiming
    ? 'Confirmação técnica pendente'
    : final.finalStatus === 'CONFLICT'
    ? 'Leituras divergentes'
    : final.finalStatus === 'WAIT_CONFIRMATION'
      ? 'Aguardando confirmacao'
    : final.finalStatus === 'SCOUT_READY'
      ? 'Gatilho em validação'
    : final.finalStatus === 'SETUP'
      ? 'Padrão em formação'
    : final.finalStatus === 'PRE_MOVEMENT'
      ? 'Observando'
      : 'Observando';

  return {
    title: 'Confirmação em observação',
    statusLabel,
    directionLabel,
    thesis: advancedTiming
      ? 'O timing indica continuação esticada; a confirmação técnica permanece separada da condição de entrada.'
      : 'A fase do movimento e a condição de entrada ainda precisam ser verificadas.',
    confirmation: advancedTiming
      ? 'Reavaliar a estrutura e os níveis atuais antes de considerar uma confirmação.'
      : buildConfirmationText(direction, output, triggerPrice, presentation),
    invalidation: advancedTiming
      ? 'Reavaliar a invalidação na análise atual; não presumir que os níveis iniciais continuam válidos.'
      : buildInvalidationText(direction, invalidationPrice, presentation),
    warnings: [
      ...(final.warnings || []),
      ...(output?.warnings || []),
      ...(final.blockers || []),
    ].map(humanizeAgentCode).filter(Boolean).slice(0, 4)
  };
}

function pickPrimaryAgentOutput(shadow?: NexusAgentsShadow | null) {
  const outputs = Array.isArray(shadow?.outputs) ? shadow.outputs : [];
  const finalDirection = shadow?.final?.finalDirection;
  const finalStatus = String(shadow?.final?.finalStatus || '').toUpperCase();
  const statusRank: Record<string, number> = { EXECUTABLE: 5, ENTRY: 4, SETUP: 3, WATCHING: 2, BLOCKED: 1, NO_SIGNAL: 0 };
  return [...outputs]
    .filter(output => output.status && output.status !== 'NO_SIGNAL')
    .filter(output => !finalDirection || finalDirection === 'NEUTRAL' || output.direction === finalDirection || output.direction === 'NEUTRAL')
    .sort((a, b) => {
      const aStatus = String(a.status || '').toUpperCase();
      const bStatus = String(b.status || '').toUpperCase();
      if (aStatus === finalStatus && bStatus !== finalStatus) return -1;
      if (bStatus === finalStatus && aStatus !== finalStatus) return 1;
      return (statusRank[bStatus] || 0) - (statusRank[aStatus] || 0);
    })[0] || null;
}

function buildConfirmationText(direction: string | undefined, output: NexusAgentOutput | null, triggerPrice: number, presentation: ReturnType<typeof getRadarPresentation>) {
  const levelText = Number.isFinite(triggerPrice) ? formatLevel(triggerPrice) : null;
  const phase = String(output?.phase || '').toLowerCase();
  const pattern = String(output?.pattern || '').toLowerCase();
  if (direction === 'LONG') {
    if (levelText) {
      return `Confirma melhor se fechar acima de ${levelText}${phase.includes('pre') || pattern.includes('breakout') ? ', depois respeitar o reteste e entrar volume comprador.' : ' com candle comprador e volume acima da media.'}`;
    }
    return `Confirma se romper a resistencia monitorada com fechamento, reteste valido e volume comprador.`;
  }
  if (direction === 'SHORT') {
    if (levelText) {
      return `Confirma melhor se fechar abaixo de ${levelText}${phase.includes('pre') || pattern.includes('breakout') ? ', depois respeitar o reteste e entrar volume vendedor.' : ' com candle vendedor e volume acima da media.'}`;
    }
    return `Confirma se perder o suporte monitorado com fechamento, reteste valido e volume vendedor.`;
  }
  return `Confirma quando uma direcao vencer a zona: ${presentation.currentRoute.watchFor}.`;
}

function buildInvalidationText(direction: string | undefined, invalidationPrice: number, presentation: ReturnType<typeof getRadarPresentation>) {
  const levelText = Number.isFinite(invalidationPrice) ? formatLevel(invalidationPrice) : null;
  if (direction === 'LONG') {
    return levelText
      ? `Falha se perder ${levelText} ou se romper sem volume e devolver a zona.`
      : 'Falha se perder a base da estrutura ou se o rompimento virar falso rompimento.';
  }
  if (direction === 'SHORT') {
    return levelText
      ? `Falha se recuperar acima de ${levelText} ou se a perda do suporte for devolvida.`
      : 'Falha se recuperar a resistencia/estrutura ou se a perda virar falso rompimento.';
  }
  return `Falha se continuar preso na faixa sem ${presentation.currentRoute.watchFor}.`;
}

function humanizeAgentCode(value: string) {
  const code = String(value || '').trim();
  if (!code) return '';
  const map: Record<string, string> = {
    WAIT_CLOSED_BREAKOUT: 'aguardar fechamento rompendo o nivel',
    WAIT_RETEST_BEFORE_ENTRY: 'aguardar reteste antes de entrada',
    WAIT_PULLBACK_CONFIRMATION: 'aguardar confirmacao do pullback',
    WAIT_COMPRESSION_BREAKOUT: 'aguardar saida da compressao',
    WAIT_SWEEP_OR_CHOCH: 'aguardar sweep ou mudanca de estrutura',
    BREAKOUT_WITHOUT_VOLUME: 'rompimento ainda sem volume',
    WEAK_BREAKOUT_CANDLE: 'candle de rompimento ainda fraco',
    SIGNAL_COUNTER_HIGHER_TIMEFRAME: 'contra tendencia maior',
    PLAN_INCOMPLETE: 'plano operacional ainda incompleto'
  };
  return map[code] || getUserFacingDecisionReason(code, '');
}

function getTimingPresentation(asset: RadarAsset, plan?: ExecutionPlan): TimingPresentation {
  const timing = asset.entryTiming || plan?.entryTiming || asset.data?.executionPlan?.entryTiming || {};
  const explicit = plan?.entryTimingPresentation || timing.presentation || asset.data?.executionPlan?.entryTimingPresentation || null;
  if (explicit?.tag || explicit?.label) {
    if (String(explicit.tag || '').toUpperCase() === 'EARLY_CONTINUATION_SCOUT') {
      const scoutReady = plan?.scoutReady === true || plan?.state === 'SCOUT_READY';
      return {
        ...explicit,
        label: scoutReady ? 'Confirmação inicial: exposição reduzida' : 'Movimento em formação',
        nextAction: scoutReady
          ? 'Aguardar a validação da entrada e das condições de risco; a confirmação inicial não autoriza operação.'
          : 'Aguardar. O movimento ainda precisa de confirmação de curto prazo.',
      };
    }
    return explicit;
  }

  const phase = String(timing.phase || plan?.checks?.entryTimingPhase || '').toUpperCase();
  const action = String(timing.action || plan?.checks?.entryTimingAction || '').toUpperCase();
  const tag = String(plan?.checks?.entryTimingTag || '').toUpperCase();
  const text = `${phase} ${action} ${tag}`;

  if (/IDEAL_PULLBACK_ENTRY|PULLBACK_READY/.test(text)) {
    return {
      tag: 'PULLBACK_READY',
      label: 'Pullback pronto',
      radarTone: 'green',
      priority: 96,
      shouldHighlight: true,
      nextAction: 'Pullback em zona operacional. Confirmar retomada no trigger.'
    };
  }
  if (/EARLY_CONTINUATION_SCOUT/.test(text)) {
    return {
      tag: 'EARLY_CONTINUATION_SCOUT',
      label: 'Movimento em formação',
      radarTone: 'amber',
      priority: 84,
      shouldHighlight: true,
      nextAction: 'Aguardar. O movimento ainda precisa de confirmação de curto prazo.'
    };
  }
  if (/WAIT_PULLBACK|CONTINUATION_EXTENDED|TOO_LATE/.test(text)) {
    return {
      tag: /TOO_LATE|CONTINUATION_EXTENDED/.test(text) ? 'CONTINUATION_EXTENDED' : 'WAIT_PULLBACK',
      label: /TOO_LATE|CONTINUATION_EXTENDED/.test(text) ? 'Continuacao esticada' : 'Aguardar pullback',
      radarTone: /TOO_LATE|CONTINUATION_EXTENDED/.test(text) ? 'red' : 'amber',
      priority: /TOO_LATE|CONTINUATION_EXTENDED/.test(text) ? 18 : 38,
      shouldHighlight: false,
      nextAction: 'Nao perseguir candle. Esperar pullback, VWAP/EMA segurando ou reteste.'
    };
  }
  if (/REVERSAL_WAIT_CONFIRMATION/.test(text)) {
    return {
      tag: 'REVERSAL_FORMING',
      label: 'Reversao formando',
      radarTone: 'amber',
      priority: 62,
      shouldHighlight: true,
      nextAction: 'Aguardar sweep, reclaim e CHOCH antes da entrada.'
    };
  }
  if (/SLIGHTLY_LATE|SCOUT_ONLY/.test(text)) {
    return {
      tag: 'REDUCED_SIZE_SCOUT',
      label: 'Entrada reduzida',
      radarTone: 'amber',
      priority: 56,
      shouldHighlight: false,
      nextAction: 'Timing atrasado. Aceitar so tamanho reduzido e RR limpo.'
    };
  }
  return {
    tag: 'STANDARD_CONFIRMATION',
    label: 'Confirmação padrão',
    radarTone: 'neutral',
    priority: 50,
    shouldHighlight: false,
    nextAction: ''
  };
}

function isSpotlightOpportunity(asset: RadarAsset) {
  const view = getRadarPresentation(asset);
  const tag = String(view.timingPresentation?.tag || '').toUpperCase();
  if (/WAIT_PULLBACK|CONTINUATION_EXTENDED|TOO_LATE/.test(tag)) return false;
  return view.timingPresentation?.shouldHighlight === true
    || ['READY_TO_EXECUTE', 'SCOUT_READY', 'SCOUT_CANDIDATE'].includes(view.state)
    || view.isCurrentSqueeze
    || view.isEarlyMove;
}

function getCardTone(view: ReturnType<typeof getRadarPresentation>) {
  const timingTone = view.timingPresentation?.radarTone;
  const timingTag = String(view.timingPresentation?.tag || '').toUpperCase();
  if (timingTag === 'PULLBACK_READY') {
    return { border: 'border-success/35', hover: 'hover:border-success/55', bar: 'bg-success', text: 'text-success' };
  }
  if (timingTag === 'EARLY_CONTINUATION_SCOUT') {
    return { border: 'border-amber-300/30', hover: 'hover:border-amber-300/50', bar: 'bg-amber-300', text: 'text-amber-300' };
  }
  if (timingTone === 'red') {
    return { border: 'border-destructive/25', hover: 'hover:border-destructive/40', bar: 'bg-destructive/70', text: 'text-destructive' };
  }
  if (view.qualityStage === 'SINAL_FORTE') {
    return { border: 'border-success/35', hover: 'hover:border-success/55', bar: 'bg-success', text: 'text-success' };
  }
  if (view.qualityStage === 'SETUP_BOM') {
    return { border: 'border-cyan-300/30', hover: 'hover:border-cyan-300/50', bar: 'bg-cyan-300', text: 'text-cyan-300' };
  }
  if (view.qualityStage === 'RISCO_ALTO') {
    return { border: 'border-destructive/25', hover: 'hover:border-destructive/40', bar: 'bg-destructive/70', text: 'text-destructive' };
  }
  if (view.state === 'READY_TO_EXECUTE') {
    return { border: 'border-success/35', hover: 'hover:border-success/55', bar: 'bg-success', text: 'text-success' };
  }
  if (view.state === 'SCOUT_READY' || view.isEarlyMove) {
    return { border: 'border-amber-300/30', hover: 'hover:border-amber-300/50', bar: 'bg-amber-300', text: 'text-amber-300' };
  }
  if (view.isCurrentSqueeze || view.state === 'SCOUT_CANDIDATE') {
    return { border: 'border-cyan-300/30', hover: 'hover:border-cyan-300/50', bar: 'bg-cyan-300', text: 'text-cyan-300' };
  }
  return { border: 'border-white/10', hover: 'hover:border-white/25', bar: 'bg-white/40', text: 'text-white/75' };
}

function getAttentionStatus(view: ReturnType<typeof getRadarPresentation>) {
  const timingTag = String(view.timingPresentation?.tag || '').toUpperCase();
  if (timingTag === 'PULLBACK_READY') return { label: 'Pullback pronto', tone: 'border-success/30 bg-success/10 text-success' };
  if (timingTag === 'EARLY_CONTINUATION_SCOUT' && (view.state === 'SCOUT_READY' || view.plan?.scoutReady === true)) {
    return { label: 'Confirmação inicial', tone: 'border-amber-300/30 bg-amber-300/10 text-amber-300' };
  }
  if (timingTag === 'EARLY_CONTINUATION_SCOUT') return { label: 'Aguardar confirmação', tone: 'border-amber-300/30 bg-amber-300/10 text-amber-300' };
  if (timingTag === 'CONTINUATION_EXTENDED') return { label: 'Esticada', tone: 'border-destructive/30 bg-destructive/10 text-destructive' };
  if (timingTag === 'WAIT_PULLBACK') return { label: 'Esperar pullback', tone: 'border-amber-300/30 bg-amber-300/10 text-amber-300' };
  if (timingTag === 'REVERSAL_FORMING') return { label: 'Reversao formando', tone: 'border-amber-300/30 bg-amber-300/10 text-amber-300' };
  if (view.qualityStage === 'SINAL_FORTE') return { label: 'Sinal forte', tone: 'border-success/30 bg-success/10 text-success' };
  if (view.qualityStage === 'SETUP_BOM') return { label: 'Setup bom', tone: 'border-cyan-300/30 bg-cyan-300/10 text-cyan-300' };
  if (view.qualityStage === 'RISCO_ALTO') return { label: 'Risco alto', tone: 'border-destructive/30 bg-destructive/10 text-destructive' };
  if (view.state === 'READY_TO_EXECUTE') return { label: 'Sinal forte', tone: 'border-success/30 bg-success/10 text-success' };
  if (view.state === 'SCOUT_READY') return { label: 'Confirmação inicial', tone: 'border-amber-300/30 bg-amber-300/10 text-amber-300' };
  if (view.isCurrentSqueeze) return { label: 'Olhar agora', tone: 'border-cyan-300/30 bg-cyan-300/10 text-cyan-300' };
  if (view.isEarlyMove) return { label: 'Movimento em observação', tone: 'border-amber-300/30 bg-amber-300/10 text-amber-300' };
  if (view.state === 'SCOUT_CANDIDATE') return { label: 'Movimento em observação', tone: 'border-cyan-300/30 bg-cyan-300/10 text-cyan-300' };
  return { label: 'Monitorando', tone: 'border-white/10 bg-white/[0.04] text-white/50' };
}

function getObservationalStageLabel(asset: RadarAsset): string {
  const observed = asset.stageObservation;
  const now = Date.now();
  if (!observed || observed.status !== 'AVAILABLE' || !asset.opportunityId || observed.opportunityId !== asset.opportunityId ||
      observed.operational !== false || observed.executionPermission !== 'NOT_EVALUATED' ||
      observed.technicalConfirmation !== 'NOT_EVALUATED' || !['NOT_EVALUATED', 'WAIT_PULLBACK'].includes(observed.entryCondition || '') ||
      !observed.identity || !asset.exchange || !asset.marketType ||
      observed.identity.exchange !== asset.exchange || observed.identity.marketType !== asset.marketType || observed.identity.symbol !== asset.symbol ||
      typeof observed.decisionAt !== 'number' || !Number.isFinite(observed.decisionAt) || observed.decisionAt > now ||
      typeof observed.validUntil !== 'number' || !Number.isFinite(observed.validUntil) || observed.validUntil <= now ||
      !/^[a-f0-9]{64}$/.test(observed.snapshotHash || '')) return 'indeterminado';
  const labels: Record<string, string> = {
    PREPARATION: 'preparação em observação', STARTED: 'movimento em desenvolvimento',
    CONTINUATION: 'continuação em observação', EXTENDED_TREND: 'possível movimento esticado',
    POSSIBLE_EXHAUSTION: 'possível perda de força', REVERSAL_CANDIDATE: 'possível reversão em formação',
    UNKNOWN: 'indeterminado',
  };
  return labels[observed.stage || ''] || 'indeterminado';
}

function qualityTone(stage?: string) {
  const normalized = String(stage || '').toUpperCase();
  if (normalized === 'SINAL_FORTE') return 'border-success/25 bg-success/10 text-success';
  if (normalized === 'SETUP_BOM') return 'border-cyan-300/25 bg-cyan-300/10 text-cyan-200';
  if (normalized === 'AGUARDAR_ENTRADA') return 'border-amber-300/25 bg-amber-300/10 text-amber-200';
  if (normalized === 'RISCO_ALTO') return 'border-destructive/25 bg-destructive/10 text-destructive';
  return 'border-white/10 bg-white/[0.04] text-white/55';
}

function timingPresentationTone(tone?: TimingPresentation['radarTone']) {
  if (tone === 'green') return 'border-success/25 bg-success/10 text-success';
  if (tone === 'amber') return 'border-amber-300/25 bg-amber-300/10 text-amber-200';
  if (tone === 'red') return 'border-destructive/25 bg-destructive/10 text-destructive';
  if (tone === 'cyan') return 'border-cyan-300/25 bg-cyan-300/10 text-cyan-200';
  return 'border-white/10 bg-white/[0.035] text-white/55';
}

function humanizeQualityStage(stage?: string) {
  const normalized = String(stage || '').toUpperCase();
  if (normalized === 'SINAL_FORTE') return 'Sinal forte';
  if (normalized === 'SETUP_BOM') return 'Setup bom';
  if (normalized === 'AGUARDAR_ENTRADA') return 'Aguardar entrada';
  if (normalized === 'RISCO_ALTO') return 'Risco alto';
  return 'Observando';
}

function stateTone(state?: string) {
  if (state === 'READY_TO_EXECUTE') return 'border-success/25 bg-success/15 text-success';
  if (state === 'SCOUT_READY') return 'border-amber-400/25 bg-amber-400/15 text-amber-300';
  if (state === 'SCOUT_CANDIDATE') return 'border-cyan-400/25 bg-cyan-400/15 text-cyan-300';
  if (state === 'INVALIDATED' || state === 'CONTEXT_BLOCKED') return 'border-destructive/25 bg-destructive/15 text-destructive';
  if (state === 'WAIT_VOLUME' || state === 'WAIT_RR' || state === 'WAIT_SCORE_RECOVERY') return 'border-amber-400/25 bg-amber-400/15 text-amber-300';
  return 'border-white/10 bg-white/[0.04] text-white/60';
}

function buildProgressStages(state: string) {
  const currentStep = state === 'READY_TO_EXECUTE' || state === 'SCOUT_READY'
    ? 3
    : ['WAIT_BREAK', 'WAIT_PATTERN_CONFIRMATION', 'WAIT_RETEST', 'WAIT_ACCEPTANCE', 'WAIT_VOLUME', 'WAIT_RR', 'SCOUT_CANDIDATE'].includes(state)
      ? 2
      : 1;
  return ['Detectada', 'Vigiando', 'Confirmar', 'Entrada'].map((label, index) => ({
    active: index === currentStep,
    done: index < currentStep,
    label,
    tone: index < currentStep
      ? 'border-success/35 bg-success/15 text-success'
      : index === currentStep
        ? 'border-cyan-300/40 bg-cyan-300/10 text-cyan-300'
        : 'border-white/10 bg-white/[0.02] text-white/25',
  }));
}

function getWaitingReasons(asset: RadarAsset, plan?: ExecutionPlan) {
  const checks = plan?.checks || {};
  const quality = asset.opportunityQuality || asset.data?.opportunityQuality || null;
  const qualityReasons = [
    ...(quality?.hardBlockers || []),
    ...(quality?.softBlockers || []),
  ];
  const source = qualityReasons.length > 0
    ? qualityReasons
    : plan?.displayReasons || plan?.reasons || checks.blockers || asset.reasons || [];
  return source
    .map((item) => typeof item === 'string' ? toUserText(item) : toUserText(item.label || item.code || item.reason || ''))
    .filter(Boolean)
    .slice(0, 2);
}

function buildTradeGuidance(
  asset: RadarAsset,
  view: ReturnType<typeof getRadarPresentation>,
  reasons: string[]
): TradeGuidance {
  const plan = view.plan;
  const direction = plan?.direction || asset.signal;
  const directionLabel = direction === 'SHORT' ? 'para venda' : direction === 'LONG' ? 'para compra' : 'com direcao confirmada';
  const routeWatchFor = getUserFacingDecisionReason(plan?.route?.watchFor || plan?.checks?.routeWatchFor, view.currentRoute.watchFor);
  const keyLevel = asset.keyLevel ?? plan?.levels?.keyLevel;
  const invalidation = asset.invalidation ?? plan?.levels?.invalidation;
  const entry = plan?.levels?.entry;
  const stopLoss = plan?.levels?.stopLoss;
  const takeProfit1 = plan?.levels?.takeProfit1;
  const patternSuffix = plan?.pattern?.name
    ? ` com ${getUserFacingSetupLabel(plan.pattern.name, 'padrão de mercado')}`
    : '';
  const waitDetails = [
    `Confirmar ${routeWatchFor}.`,
    ...reasons.map((reason) => `${reason}${/[.!?]$/.test(reason) ? '' : '.'}`),
  ].join(' ');

  let actionLabel = 'Ainda nao entrar';
  let actionTone: TradeGuidance['actionTone'] = 'cyan';
  let verdict = 'Oportunidade em observacao';
  let nowAction = 'Nao operar agora. Acompanhar ate o gatilho, entrada, stop e alvo ficarem coerentes.';
  let doNotOperate = 'Nao operar se o gatilho nao confirmar, se o preco ficar esticado longe da entrada ou se o risco/retorno ficar fraco.';
  if (view.state === 'READY_TO_EXECUTE' || plan?.readyToExecute === true) {
    actionLabel = 'Plano para revisão';
    actionTone = 'green';
    verdict = 'Plano estruturado para revisão';
    nowAction = 'Analise o ativo e confirme preço, zona, stop e risco atual antes de decidir. O plano não garante execução.';
    doNotOperate = 'Nao operar se o preco ja passou da zona ideal, se perder a invalidacao ou se o candle fechar contra o setup.';
  } else if (view.state === 'SCOUT_READY' || plan?.scoutReady === true) {
    actionLabel = 'Aguardar confirmação';
    actionTone = 'amber';
    verdict = 'Confirmação inicial; não é uma entrada completa';
    nowAction = 'Analise o ativo e aguarde confirmação de curto prazo. O cenário reduzido não é uma entrada completa nem garante execução.';
    doNotOperate = 'Não aumentar a posição antes da confirmação. Evite agir sem volume, se o rompimento falhar ou se não houver stop técnico claro.';
  }

  return {
    actionLabel,
    actionTone,
    verdict,
    nowAction,
    setup: `${view.currentRoute.title} ${directionLabel}${patternSuffix}.`,
    entry: entry
      ? `Entrada planejada em ${formatLevel(entry)}, somente depois da confirmacao do gatilho.`
      : keyLevel
        ? `Esperar confirmacao no nivel ${formatLevel(keyLevel)}; nao antecipar a entrada.`
        : 'Preco de entrada ainda nao confirmado; aguardar o Nexus definir o gatilho.',
    stop: stopLoss
      ? `Stop tecnico em ${formatLevel(stopLoss)}${invalidation && invalidation !== stopLoss ? `; tese invalida em ${formatLevel(invalidation)}` : ''}.`
      : invalidation
        ? `Tese invalida em ${formatLevel(invalidation)}; aguardar stop tecnico antes de entrar.`
        : 'Stop ainda nao confirmado; nao entrar sem invalidacao objetiva.',
    exit: takeProfit1
      ? `Primeira saida em ${formatLevel(takeProfit1)}; depois proteger a posicao conforme nova confirmacao.`
      : 'Primeiro alvo ainda nao confirmado; aguardar alvo estrutural e RR valido.',
    waitFor: waitDetails,
    doNotOperate,
  };
}

function guidanceActionTone(tone: TradeGuidance['actionTone']) {
  if (tone === 'green') return 'border-success/30 bg-success/10 text-success';
  if (tone === 'amber') return 'border-amber-300/30 bg-amber-300/10 text-amber-200';
  return 'border-cyan-300/30 bg-cyan-300/10 text-cyan-200';
}

function buildMovement(asset: RadarAsset) {
  const observed = asset.movementObservation;
  const now = Date.now();
  if (!observed || observed.operational !== false || observed.confirmation !== 'NOT_EVALUATED' ||
      observed.entryStatus !== 'NOT_EVALUATED' || !observed.snapshotId || !asset.opportunityId ||
      observed.opportunityId !== asset.opportunityId || !asset.initialThesis?.snapshotId ||
      observed.detectionSnapshotId !== asset.initialThesis.snapshotId ||
      asset.initialThesis.priceSource !== 'CLOSED_ANALYSIS_CANDLE' ||
      !Number.isFinite(observed.baselinePriceAsOf) || observed.baselinePriceAsOf !== asset.initialThesis.priceAsOf ||
      !observed.baselinePriceTimeframe || observed.baselinePriceTimeframe !== asset.initialThesis.priceTimeframe ||
      observed.identity?.timeframe !== '15m' || observed.identity.symbol !== asset.symbol ||
      observed.identity.marketType !== asset.marketType || observed.identity.exchange !== asset.exchange ||
      !Number.isFinite(observed.lastClosedAt) || !Number.isFinite(observed.validUntil) ||
      !Number.isFinite(observed.lastClosedPrice) || !Number.isFinite(observed.priceChangePct) ||
      observed.lastClosedAt! > now || observed.validUntil! <= now ||
      observed.validUntil! > observed.lastClosedAt! + 16 * 60_000 || observed.lastClosedPrice! <= 0 ||
      !['MOVEMENT_FAVORABLE', 'MOVEMENT_ADVERSE', 'MOVEMENT_UNCHANGED'].includes(observed.status || '')) return null;
  const percent = observed.priceChangePct!;
  const favorable = observed.status === 'MOVEMENT_FAVORABLE';
  return {
    favorable,
    label: `${percent >= 0 ? '+' : ''}${percent.toFixed(2)}%`,
    lastClosedPrice: observed.lastClosedPrice,
    lastClosedAt: observed.lastClosedAt!,
    baselinePriceAsOf: observed.baselinePriceAsOf!,
    baselinePriceTimeframe: observed.baselinePriceTimeframe!,
  };
}

function getTechnicalTriggerObservation(asset: RadarAsset, movement: ReturnType<typeof buildMovement>) {
  const trigger = asset.triggerObservation;
  const observed = asset.movementObservation;
  const now = Date.now();
  if (asset.marketType !== 'spot' || !movement || !observed || observed.status !== 'MOVEMENT_FAVORABLE' ||
      !trigger || trigger.status !== 'TECHNICAL_TRIGGER_OBSERVED' || trigger.operational !== false ||
      trigger.entryStatus !== 'NOT_EVALUATED' || trigger.opportunityId !== asset.opportunityId ||
      trigger.detectionSnapshotId !== asset.initialThesis?.snapshotId || trigger.movementSnapshotId !== observed.snapshotId ||
      trigger.direction !== 'LONG' || trigger.direction !== asset.initialThesis?.direction || trigger.identity?.exchange !== asset.exchange ||
      trigger.identity?.marketType !== asset.marketType || trigger.identity?.symbol !== asset.symbol ||
      trigger.triggerTimeframe !== '5m' || !['FULL', 'SCOUT'].includes(trigger.mode || '') ||
      !Number.isFinite(trigger.triggerClosedAt) || !Number.isFinite(trigger.validUntil) ||
      trigger.triggerClosedAt! > now || trigger.triggerClosedAt! < movement.lastClosedAt || trigger.validUntil! <= now ||
      trigger.validUntil! > trigger.triggerClosedAt! + 6 * 60_000 || trigger.validUntil! > observed.validUntil!) return null;
  return trigger;
}

function getRadarQuoteObservation(asset: RadarAsset, trigger: NonNullable<RadarAsset['triggerObservation']>) {
  const quote = trigger.quote;
  const now = Date.now();
  if (!quote || quote.status !== 'QUOTE_OBSERVED' || quote.operational !== false || quote.entryStatus !== 'NOT_EVALUATED' ||
      quote.opportunityId !== asset.opportunityId || quote.detectionSnapshotId !== trigger.detectionSnapshotId ||
      quote.movementSnapshotId !== trigger.movementSnapshotId || quote.identity?.exchange !== asset.exchange ||
      quote.identity?.marketType !== asset.marketType || quote.identity?.symbol !== asset.symbol ||
      !Number.isFinite(quote.bid) || !Number.isFinite(quote.ask) || quote.bid! <= 0 || quote.ask! < quote.bid! ||
      !Number.isFinite(quote.eventAt) || !Number.isFinite(quote.receivedAt) || !Number.isFinite(quote.validUntil) ||
      quote.eventAt! < trigger.triggerClosedAt! || quote.eventAt! > quote.receivedAt! || quote.receivedAt! > now ||
      quote.validUntil! <= now || quote.validUntil! > quote.eventAt! + 15_000 ||
      quote.validUntil! > quote.receivedAt! + 15_000 || quote.validUntil! > trigger.validUntil!) return null;
  return quote;
}

function getRadarPlanDiagnostic(asset: RadarAsset, trigger: NonNullable<RadarAsset['triggerObservation']>, quote: NonNullable<NonNullable<RadarAsset['triggerObservation']>['quote']>) {
  const plan = trigger.planDiagnostic;
  if (!plan || plan.status !== 'DIAGNOSTIC_AVAILABLE' || plan.operational !== false || plan.entryStatus !== 'NOT_EVALUATED' ||
      plan.feesIncluded !== false || plan.slippageIncluded !== false || plan.opportunityId !== asset.opportunityId ||
      plan.detectionSnapshotId !== trigger.detectionSnapshotId || plan.movementSnapshotId !== trigger.movementSnapshotId ||
      plan.identity?.exchange !== asset.exchange || plan.identity?.marketType !== asset.marketType || plan.identity?.symbol !== asset.symbol ||
      plan.direction !== 'LONG' || plan.mode !== trigger.mode || plan.quoteEventAt !== quote.eventAt || plan.validUntil !== quote.validUntil ||
      !Number.isFinite(plan.ask) || plan.ask !== quote.ask || !Number.isFinite(plan.plannedEntry) || !Number.isFinite(plan.stop) ||
      !Number.isFinite(plan.target) || !Number.isFinite(plan.riskRewardAtAsk) || plan.riskRewardAtAsk! <= 0 ||
      !Number.isFinite(plan.entryZone?.bottom) || !Number.isFinite(plan.entryZone?.top) ||
      !(plan.stop! < plan.ask! && plan.ask! < plan.target!) || plan.entryZone!.bottom! > plan.entryZone!.top! ||
      plan.ask! < plan.entryZone!.bottom! || plan.ask! > plan.entryZone!.top! ||
      plan.plannedEntry! < plan.entryZone!.bottom! || plan.plannedEntry! > plan.entryZone!.top!) return null;
  return plan;
}

function resolveRouteKey(value?: string | RouteKey | null): RouteKey {
  const raw = String(value || '').toUpperCase();
  if (/SQUEEZE|COMPRESSION|PRE_BREAKOUT/.test(raw)) return 'SQUEEZE';
  if (/REVERSAL|REVERSAO|REVERSION/.test(raw)) return 'REVERSAL';
  if (/BREAKOUT|BREAKDOWN|ROMPIMENTO/.test(raw)) return 'BREAKOUT';
  if (/TREND|CONTINUATION|PULLBACK|CONTINUA/.test(raw)) return 'TREND';
  if (/RANGE|LATERAL|SIDEWAYS/.test(raw)) return 'RANGE';
  return 'UNKNOWN';
}

function toUserText(value?: string | null) {
  const text = String(value || '').trim();
  if (!text) return '';
  return getUserFacingDecisionReason(text, '');
}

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

function buildRadarTabAssets(assets: RadarAsset[]): Record<RadarTabKey, RadarAsset[]> {
  const directionalSort = (left: RadarAsset, right: RadarAsset) => {
    const priorityDelta = opportunityPriority(right) - opportunityPriority(left);
    const qualityDelta = getRadarQualityScore(right) - getRadarQualityScore(left);
    return priorityDelta || qualityDelta || Number(right.score100 || 0) - Number(left.score100 || 0);
  };
  const directional = assets.filter((asset) => ['LONG', 'SHORT'].includes(getRadarDirection(asset)));

  return {
    LONG: directional.filter((asset) => getRadarDirection(asset) === 'LONG').sort(directionalSort),
    SHORT: directional.filter((asset) => getRadarDirection(asset) === 'SHORT').sort(directionalSort),
    VOLUME: [...assets]
      .filter((asset) => getRadarVolume(asset) > 0)
      .sort((left, right) => getRadarVolume(right) - getRadarVolume(left) || directionalSort(left, right)),
    TREND: directional
      .filter((asset) => getRadarPresentation(asset).currentRouteKey === 'TREND')
      .sort((left, right) => trendPriority(right) - trendPriority(left) || directionalSort(left, right)),
  };
}

function getRadarDirection(asset: RadarAsset): Direction {
  const direction = String(asset.executionPlan?.direction || asset.data?.executionPlan?.direction || asset.signal || '').toUpperCase();
  return direction === 'LONG' || direction === 'SHORT' ? direction : 'NO_TRADE';
}

function getRadarVolume(asset: RadarAsset) {
  const volume = Number(asset.volume24h ?? asset.data?.volume24h ?? 0);
  return Number.isFinite(volume) && volume > 0 ? volume : 0;
}

function getRadarQualityScore(asset: RadarAsset) {
  return Number(asset.qualityScore ?? asset.opportunityQuality?.score ?? asset.data?.opportunityQuality?.score ?? 0) || 0;
}

function trendPriority(asset: RadarAsset) {
  const view = getRadarPresentation(asset);
  const timing = Number(view.timingPresentation?.priority || 0);
  const confirmedVolume = view.checks.volumeConfirmed ? 20 : 0;
  const ready = ['READY_TO_EXECUTE', 'SCOUT_READY'].includes(view.state) ? 30 : 0;
  return getRadarQualityScore(asset) * 2 + Number(view.routeScore || 0) + timing + confirmedVolume + ready;
}

function sortRadarAssets(assets: RadarAsset[]) {
  return [...assets].sort((left, right) => {
    const priorityDelta = opportunityPriority(right) - opportunityPriority(left);
    const qualityDelta = Number(right.qualityScore || right.opportunityQuality?.score || right.data?.opportunityQuality?.score || 0) -
      Number(left.qualityScore || left.opportunityQuality?.score || left.data?.opportunityQuality?.score || 0);
    return priorityDelta || qualityDelta || (right.score100 || 0) - (left.score100 || 0);
  });
}

function opportunityPriority(asset: RadarAsset) {
  const view = getRadarPresentation(asset);
  const timingPriority = Number(view.timingPresentation?.priority || 0);
  const timingTag = String(view.timingPresentation?.tag || '').toUpperCase();
  const waitPullback = /WAIT_PULLBACK|CONTINUATION_EXTENDED|TOO_LATE/.test(timingTag);
  if (timingTag === 'PULLBACK_READY') return 760 + timingPriority;
  if (timingTag === 'EARLY_CONTINUATION_SCOUT') return 620 + timingPriority;
  if (timingTag === 'REVERSAL_FORMING') return 360 + timingPriority;
  if (waitPullback) return 80 + timingPriority;
  if (view.qualityStage === 'SINAL_FORTE') return 650;
  if (view.qualityStage === 'SETUP_BOM') return 520;
  if (view.qualityStage === 'AGUARDAR_ENTRADA') return 275;
  if (view.state === 'READY_TO_EXECUTE') return 500;
  if (view.state === 'SCOUT_READY') return 400;
  if (view.isCurrentSqueeze) return 350;
  if (view.isEarlyMove) return 325;
  if (view.state === 'SCOUT_CANDIDATE') return 300;
  return 100;
}

function clampScore(value: number) {
  return Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
}

function minutesSince(value?: string) {
  const started = new Date(value || '').getTime();
  if (!Number.isFinite(started)) return 0;
  return Math.max(0, Math.floor((Date.now() - started) / 60000));
}

function formatLevel(value?: number | null) {
  const number = Number(value || 0);
  if (!Number.isFinite(number) || number === 0) return '--';
  return formatAssetPrice(number);
}

function formatCompactUsd(value: number) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'USD',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

function formatSignedPercent(value?: number | null) {
  const number = Number(value || 0);
  if (!Number.isFinite(number)) return '--';
  return `${number >= 0 ? '+' : ''}${number.toFixed(2)}%`;
}

function formatDiagnosticTime(value?: number) {
  if (!value) return 'sem horario';
  return new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function formatRadarDetectionTime(value?: string | null) {
  if (!value) return 'sem horario';
  return new Date(value).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
