import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, AlertTriangle, Play, RefreshCw, 
  TrendingUp, TrendingDown, Clock, Database, 
  Activity, Cpu, CheckCircle2, XCircle, ArrowUpRight, ArrowDownRight, Zap,
  Plus, Minus, Layers
} from 'lucide-react';
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, 
  Tooltip, ResponsiveContainer 
} from 'recharts';
import { RiskGuardPanel } from './RiskGuardPanel';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { authFetch, checkHealth, getApiBaseUrl } from '@/lib/exchange-hub-api';
import { humanizeDecisionReason, humanizeWatcherState } from '@/lib/decision-reasons';
import { startPollingLoop } from '@/lib/polling';

interface IndicatorSnapshot {
  rsi?: number;
  macdHistogram?: number;
  adx?: number;
  atr?: number;
  atrPct?: number;
  vwap?: number;
  ema21?: number;
  ema50?: number;
  oiChangePct?: number;
  fundingRate?: number;
  flowDeltaRatio?: number | null;
  proxyVolumeMomentum?: number;
}

interface ActionLogEntry {
  type: string;
  reason: string;
  scoreBefore?: number | null;
  scoreAfter?: number;
  at: string;
}

interface SignalItem {
  key: string;
  label: string;
  weight: number;
  structural: boolean;
  timeframe: string | null;
}

interface MonitorData {
  rMultiple?: number;
  currentPrice?: number;
  healthScore?: number;
  previousHealthScore?: number | null;
  state?: string;
  reversalProbability?: number;
  continuationProbability?: number;
  trendStrength?: number;
  protectionReason?: string;
  summary?: string;
  categoryScores?: Record<string, number>;
  reversalSignals?: SignalItem[];
  continuationSignals?: SignalItem[];
  recommendedActions?: string[];
  lastExecutedActions?: string[];
  indicatorSnapshot?: IndicatorSnapshot;
  actionLog?: ActionLogEntry[];
  dynamicStopLoss?: number;
  dynamicTargetsExpanded?: boolean;
  adaptivePartialApplied?: boolean;
}

interface OpenTrade {
  id: string;
  symbol: string;
  type: 'LONG' | 'SHORT';
  side: string;
  mode: 'REAL' | 'TEST';
  amount: number;
  requestedAmount?: number;
  partialApplied?: boolean;
  leverage?: number;
  entryPrice: number;
  stopLoss?: number;
  takeProfit?: number;
  takeProfit2?: number;
  takeProfit3?: number;
  timestamp: string;
  isManual?: boolean;
  autoManage?: boolean;
  monitorActionCount: number;
  monitorLastActionAt?: string;
  monitor?: MonitorData;
}

const apiFetch = (path: string, init: RequestInit = {}) => {
  const headers = new Headers(init.headers);
  headers.set('Bypass-Tunnel-Reminder', 'true');
  return authFetch(`${getApiBaseUrl()}${path}`, { ...init, headers });
};

const publicActivityType = (type: string) => ({
  BUY: 'Abertura',
  SELL: 'Encerramento',
  BALANCE: 'Saldo',
  SCAN: 'Mercado',
  ERROR: 'Atenção',
  WARNING: 'Atenção',
  STATUS: 'Status',
  INFO: 'Atividade',
}[String(type || '').toUpperCase()] || 'Atividade');

const waitForApiReady = async (attempts = 12, delayMs = 750) => {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (await checkHealth()) return true;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return false;
};

export const TradeMonitorPanel: React.FC<{ active?: boolean }> = ({ active = true }) => {
  const [trades, setTrades] = useState<OpenTrade[]>([]);
  const [isRunningCycle, setIsRunningCycle] = useState(false);
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // General Bot Activity State (Moved from Janela do Bot)
  const [tradingMode, setTradingMode] = useState<'TEST' | 'REAL'>('TEST');
  const [simBalance, setSimBalance] = useState<number | null>(null);
  const [simProfit, setSimProfit] = useState<number | null>(null);
  const [totalProfit, setTotalProfit] = useState<number | null>(null);
  const [winRate, setWinRate] = useState<number | null>(null);
  const [dailyPnlComplete, setDailyPnlComplete] = useState(false);
  const [unreconciledCount, setUnreconciledCount] = useState<number | null>(null);
  const [reversalTrades, setReversalTrades] = useState(0);
  const [reversalWins, setReversalWins] = useState(0);
  const [reversalWinrate, setReversalWinrate] = useState(0.00);
  const [continuationTrades, setContinuationTrades] = useState(0);
  const [continuationWins, setContinuationWins] = useState(0);
  const [continuationWinrate, setContinuationWinrate] = useState(0.00);
  const [showLayeredWinrate, setShowLayeredWinrate] = useState(false);
  const [botLogs, setBotLogs] = useState<Array<{ timestamp: string; type: string; message: string }>>([]);
  const [equityData, setEquityData] = useState<Array<{ date: string; equity: number }>>([]);
  const [scanInterval, setScanInterval] = useState(15);
  const [nextRunTime, setNextRunTime] = useState<number | null>(null);
  const [remainingTime, setRemainingTime] = useState<string>("00:00");
  const [botStatus, setBotStatus] = useState<'IDLE' | 'SCANNING'>('IDLE');
  const [operationDiagnostics, setOperationDiagnostics] = useState<import('@/lib/radar-context-types').RadarDiagnostics | null>(null);

  // Estados para edição manual de SL/TP
  const [editingTrade, setEditingTrade] = useState<OpenTrade | null>(null);
  const [editSl, setEditSl] = useState('');
  const [editTp, setEditTp] = useState('');

  const openEditModal = (trade: OpenTrade) => {
    setEditingTrade(trade);
    setEditSl(trade.stopLoss ? String(trade.stopLoss) : '');
    setEditTp(trade.takeProfit ? String(trade.takeProfit) : '');
  };

  const handleUpdateProtection = async () => {
    if (!editingTrade) return;
    try {
      const res = await apiFetch(`/bot/trades/${editingTrade.id}/update-protection`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stopLoss: editSl, takeProfit: editTp })
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Proteções atualizadas com sucesso!');
        setEditingTrade(null);
        fetchMonitorData();
      } else {
        toast.error(data.error || 'Falha ao atualizar proteções.');
      }
    } catch (err) {
      toast.error('Erro de conexão ao atualizar proteções.');
    }
  };

  const handleCloseTrade = async (tradeId: string) => {
    if (!window.confirm('Atenção: Você tem certeza que deseja FECHAR esta operação a mercado?')) return;
    try {
      const res = await apiFetch(`/bot/trades/${tradeId}/close`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        toast.success('Operação fechada com sucesso!');
        fetchMonitorData();
      } else {
        toast.error(data.error || 'Falha ao fechar operação.');
      }
    } catch (err) {
      toast.error('Erro de conexão ao fechar operação.');
    }
  };

  const fetchMonitorData = async () => {
    try {
      setIsRefreshing(true);
      const res = await apiFetch('/bot/trade-monitor');
      if (!res.ok) return false;
      const data = await res.json();
      if (data.success) {
        setTrades(data.trades || []);
        if (data.lastRunAt) {
          setLastRunAt(new Date(data.lastRunAt).toLocaleTimeString());
        }
      }
      return data.success !== false;
    } catch (err) {
      return false;
    } finally {
      setIsRefreshing(false);
    }
  };

  const fetchGeneralActivity = async () => {
    try {
      const savedMode = localStorage.getItem('alpha_bot_mode') as 'TEST' | 'REAL' || 'TEST';
      const logsRes = await apiFetch('/bot/logs');
      if (!logsRes.ok) { setSimBalance(null); setSimProfit(null); setTotalProfit(null); setWinRate(null); setUnreconciledCount(null); return false; }
      const logsData = await logsRes.json();
      
      if (logsData.success !== false) {
        const currentMode = logsData.mode || savedMode;
        setTradingMode(currentMode);
        if (logsData.logs) setBotLogs(logsData.logs);
        setSimBalance(typeof logsData.balance === 'number' && Number.isFinite(logsData.balance) ? logsData.balance : null);
        setSimProfit(typeof logsData.profit === 'number' && Number.isFinite(logsData.profit) ? logsData.profit : null);
        setTotalProfit(typeof logsData.totalProfit === 'number' && Number.isFinite(logsData.totalProfit) ? logsData.totalProfit : null);
        setWinRate(typeof logsData.winRate === 'number' && Number.isFinite(logsData.winRate) ? logsData.winRate : null);
        setDailyPnlComplete(logsData.dailyPnlComplete === true);
        setUnreconciledCount(Number.isSafeInteger(logsData.unreconciledCount) && logsData.unreconciledCount >= 0 ? logsData.unreconciledCount : null);
        if (logsData.reversalTrades !== undefined) setReversalTrades(logsData.reversalTrades);
        if (logsData.reversalWins !== undefined) setReversalWins(logsData.reversalWins);
        if (logsData.reversalWinrate !== undefined) setReversalWinrate(logsData.reversalWinrate);
        if (logsData.continuationTrades !== undefined) setContinuationTrades(logsData.continuationTrades);
        if (logsData.continuationWins !== undefined) setContinuationWins(logsData.continuationWins);
        if (logsData.continuationWinrate !== undefined) setContinuationWinrate(logsData.continuationWinrate);

        const equityRes = await apiFetch(`/bot/equity?mode=${currentMode}`);
        if (!equityRes.ok) return false;
        const equityDataJson = await equityRes.json();
        if (equityDataJson.success) setEquityData(equityDataJson.data);
      } else { setSimBalance(null); setSimProfit(null); setTotalProfit(null); setWinRate(null); setUnreconciledCount(null); }

      const schedRes = await apiFetch('/bot/scheduler');
      if (!schedRes.ok) return false;
      const schedData = await schedRes.json();
      if (schedData.success) {
        setScanInterval(schedData.interval);
        setNextRunTime(schedData.nextRunTime);
        setBotStatus(schedData.status || 'IDLE');
      }

      const diagRes = await apiFetch('/bot/operation-diagnostics?hours=3&sampleLimit=5000');
      if (!diagRes.ok) return false;
      const diagData = await diagRes.json();
      if (diagData.success) setOperationDiagnostics(diagData);
      return diagData.success !== false;
    } catch (err) {
      setSimBalance(null);
      setSimProfit(null); setTotalProfit(null); setWinRate(null);
      setUnreconciledCount(null);
      return false;
    }
  };

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let stopPolling: (() => void) | undefined;
    let nextSummaryAt = 0;

    const refreshAll = async () => {
      if (cancelled) return false;
      const monitorOk = await fetchMonitorData();
      if (!monitorOk || cancelled) return false;
      if (Date.now() >= nextSummaryAt) {
        nextSummaryAt = Date.now() + 60000;
        return await fetchGeneralActivity();
      }
      return true;
    };

    const startPolling = async () => {
      const ready = await waitForApiReady(1);
      if (cancelled) return;
      if (!ready) {
        console.warn('[TradeMonitorPanel] API ainda indisponivel apos health checks; polling mantido em modo tolerante.');
      }
      stopPolling = startPollingLoop(refreshAll, 10000);
    };

    startPolling();

    return () => {
      cancelled = true;
      stopPolling?.();
    };
  }, [active]);

  // Timer para o cronômetro regressivo da próxima varredura geral
  useEffect(() => {
    const timer = setInterval(() => {
      if (botStatus === 'SCANNING') {
        setRemainingTime("ESCANEANDO...");
        return;
      }
      if (nextRunTime) {
        const diff = nextRunTime - Date.now();
        if (diff <= 0) {
          setRemainingTime("AGUARDANDO...");
        } else {
          const mins = Math.floor(diff / 60000);
          const secs = Math.floor((diff % 60000) / 1000);
          setRemainingTime(`${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`);
        }
      } else {
        setRemainingTime("00:00");
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [nextRunTime, botStatus]);

  const handleRunManualCycle = async () => {
    if (isRunningCycle) return;
    setIsRunningCycle(true);
    try {
      const res = await apiFetch('/bot/trade-monitor/run', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        toast.success(`Ciclo executado: ${data.count || 0} trades analisados.`);
        fetchMonitorData();
      } else if (data.skipped) {
        toast.info('Ciclo já está em andamento em segundo plano.');
      } else {
        toast.error(data.error || 'Falha ao executar ciclo de monitoramento.');
      }
    } catch (err) {
      toast.error('Erro de conexão ao solicitar ciclo.');
    } finally {
      setIsRunningCycle(false);
    }
  };

  const handleToggleManagement = async (tradeId: string, currentVal: boolean) => {
    const newVal = !currentVal;
    try {
      const res = await apiFetch(`/bot/trades/${tradeId}/toggle-management`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoManage: newVal })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`Gestão de stops ${newVal ? 'ativada' : 'desativada'} com sucesso!`);
        setTrades(prevTrades => 
          prevTrades.map(t => t.id === tradeId ? { ...t, autoManage: newVal } : t)
        );
      } else {
        toast.error(data.error || 'Falha ao alterar gestão de stops.');
      }
    } catch (err) {
      toast.error('Erro de conexão ao alterar gestão de stops.');
    }
  };

  const getStateColor = (state?: string) => {
    switch (state) {
      case 'Forte': return 'text-primary border-primary/30 bg-primary/10';
      case 'Saudavel': return 'text-emerald-400 border-emerald-400/30 bg-emerald-400/10';
      case 'Enfraquecendo': return 'text-amber-400 border-amber-400/30 bg-amber-400/10';
      case 'Alto risco': return 'text-orange-500 border-orange-500/30 bg-orange-500/10';
      case 'Reversao provavel': return 'text-destructive border-destructive/30 bg-destructive/10';
      default: return 'text-white/60 border-white/10 bg-white/5';
    }
  };

  const getHealthScoreColor = (score: number) => {
    if (score >= 80) return 'bg-primary shadow-[0_0_12px_rgba(0,255,156,0.5)]';
    if (score >= 60) return 'bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.5)]';
    if (score >= 40) return 'bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.5)]';
    if (score >= 20) return 'bg-orange-500 shadow-[0_0_12px_rgba(249,115,22,0.5)]';
    return 'bg-destructive shadow-[0_0_12px_rgba(239,68,68,0.5)]';
  };

  const translateAction = (act: string) => {
    switch (act) {
      case 'manter_gestao_atual': return 'Manter Posição';
      case 'expandir_tp2_tp3': return 'Alvos Expandidos (TP2/TP3)';
      case 'trailing_mais_flexivel': return 'Trailing Flexível';
      case 'aproximar_stop': return 'Aproximar Stop Loss';
      case 'trailing_mais_agressivo': return 'Trailing Agressivo';
      case 'reduzir_posicao': return 'Reduzir Posição (Parcial)';
      case 'fechar_trade': return 'Fechar Emergencialmente';
      case 'bloquear_reentrada_imediata': return 'Bloquear Reentrada';
      case 'MOVE_STOP': return 'Stop Loss Movido';
      case 'REDUCE_POSITION': return 'Posição Reduzida';
      case 'CLOSE_TRADE': return 'Trade Encerrado';
      case 'EXPAND_TARGETS': return 'Alvos Expandidos';
      default: return act;
    }
  };

  const translateBlocker = (reason?: string, fallback?: string) => {
    const map: Record<string, string> = {
      SCORE_BELOW_DIRECTIONAL_MINIMUM: 'Score direcional insuficiente',
      TARGET_ZONE_RR_TOO_LOW: 'Alvo/RR insuficiente',
      RANGING_STRUCTURE: 'Estrutura lateral',
      AGAINST_ASSET_4H_TREND: 'Contra tendência 4H',
      TP1_MATHEMATICAL_NOT_EXECUTABLE: 'TP1 matemático sem execução',
      STRUCTURAL_STOP_TOO_WIDE: 'Stop estrutural largo demais',
      DIRECTIONAL_SCORE_TOO_LOW: 'Força direcional baixa',
      HARD_CHOP_REGIME: 'Chop/range duro',
      RANGE_OR_LOW_EDGE_NO_TRADE: 'Regime range/no-trade',
      SQUEEZE_IS_WATCHLIST_ONLY: 'Squeeze em watchlist',
      REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION: 'Reversão sem CHOCH',
      REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION: 'Reversão sem sweep',
      EXECUTION_BLOCKED: 'Execução bloqueada',
      MAX_CONCURRENT_TRADES_REACHED: 'Limite de posições atingido',
      BLOCKED_MAX_CONCURRENT_TRADES: 'Limite de posições atingido',
      BOT_INACTIVE: 'Nexus desligado',
      EXECUTOR_REJECTED: 'Executor recusou ordem',
      EXECUTABLE_SUPPRESSED_BY_COOLDOWN: 'Entrada pronta repetida. Painel segurou para evitar duplicidade',
      EXECUTABLE_SUPPRESSED_BY_COOLDWON: 'Entrada pronta repetida. Painel segurou para evitar duplicidade',
      CORRELATION_GUARD_ACTIVE: 'Guarda de correlação ativo',
      BLOCKED_CORRELATION_GUARD: 'Guarda de correlação ativo',
      EXECUTION_DISABLED_FOR_CALL: 'Execução desabilitada',
      NOT_ELITE: 'Não atingiu filtro elite',
      SCORE_BELOW_RADAR_MINIMUM_GRACE: 'Score caiu no recheck do Radar',
      SCORE_BELOW_RADAR_MINIMUM_GRACE_EXPIRED: 'Tese expirada por score fraco',
      NO_DIRECTIONAL_SIGNAL: 'Sem direção clara',
      WEAK_SMC_LIFECYCLE: 'SMC fraco/mitigado',
      LOW_RISK_REWARD_QUALITY: 'RR fraco',
    };
    const raw = reason || fallback || '';
    return map[raw] || humanizeDecisionReason(raw) || fallback || 'Motivo nao mapeado';
  };

  const formatDiagnosticTime = (value?: number) => {
    if (!value) return 'sem registro';
    return new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  };

  const diagnosticsWindow = operationDiagnostics?.recentWindow;
  const diagnosticsSample = operationDiagnostics?.fullSample;
  const diagnosticsTopReasons = diagnosticsWindow?.topExecutionBlockers?.length
    ? diagnosticsWindow.topExecutionBlockers
    : diagnosticsWindow?.topRejectionReasons || [];
  const diagnosticsMaxReasonCount = Math.max(1, ...diagnosticsTopReasons.map((item) => Number(item.count || 0)));
  const verdictSeverity = operationDiagnostics?.verdict?.severity || 'warning';
  const lastExecutable = operationDiagnostics?.lastExecutable;
  const lastPublished = operationDiagnostics?.lastPublished;
  const topExecutionOutcome = diagnosticsWindow?.topExecutionOutcomes?.[0];

  return (
    <div className="space-y-8 pb-12">
      {/* HEADER DE CONTROLE */}
      <div className="glass-premium p-6 rounded-[2rem] flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-primary/20 bg-primary/5">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center text-primary">
              <ShieldCheck size={22} className="animate-pulse" />
            </div>
            <div>
              <h2 className="text-lg md:text-xl font-black uppercase italic tracking-tight">
                Controle do Trade — <span className="text-primary">Nexus</span>
              </h2>
              <p className="text-[10px] text-white/50 font-bold uppercase tracking-widest">
                Gestão Pós-Entrada & Defesa Institucional em Tempo Real
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto justify-end">
          {lastRunAt && (
            <span className="text-[10px] text-white/40 font-mono hidden sm:inline">
              Último ciclo: {lastRunAt}
            </span>
          )}
          <Button 
            onClick={fetchMonitorData} 
            variant="outline" 
            size="icon" 
            disabled={isRefreshing}
            className="h-11 w-11 rounded-xl border-white/10 bg-white/5 hover:bg-white/10 text-white"
          >
            <RefreshCw size={16} className={cn(isRefreshing ? "animate-spin text-primary" : "")} />
          </Button>
          <Button 
            onClick={handleRunManualCycle}
            disabled={isRunningCycle}
            className="h-11 px-5 rounded-xl bg-primary hover:bg-primary/90 text-black font-black uppercase tracking-widest text-xs shadow-lg shadow-primary/20 transition-all flex items-center gap-2"
          >
            <Play size={14} fill="currentColor" />
            {isRunningCycle ? 'Analisando...' : 'Forçar Varredura do Trade'}
          </Button>
        </div>
      </div>

      {/* SECÇÃO TOPO: PAINEL DE ATIVIDADES GERAIS & PERFORMANCE DO NEXUS */}
      <div className="space-y-6">
        <div className="space-y-1 px-2">
          <h3 className="text-xs font-black text-white/40 uppercase tracking-[0.2em] flex items-center gap-2">
            <Cpu size={14} className="text-accent" />
            Performance Global & Atividades da Automação
          </h3>
          <p className="text-[10px] text-white/40 italic">
            Monitoramento centralizado de risco, evolução patrimonial e console de execução geral.
          </p>
        </div>

        {/* Componente de Proteção de Risco em Tempo Real */}
        {active && <RiskGuardPanel />}

        {/* Gráfico de Evolução do Patrimônio e Grid de Estatísticas */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Gráfico Ocupando 2 Colunas */}
          <div className="lg:col-span-2 p-6 rounded-[2.5rem] bg-black/40 border border-white/5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-[10px] font-black uppercase tracking-widest text-white/40 flex items-center gap-2">
                <TrendingUp size={12} className="text-primary" /> {tradingMode === 'REAL' ? 'Resultados acumulados' : 'Banca simulada estimada'}
              </h4>
              <span className="text-[9px] font-bold text-primary uppercase px-2 py-0.5 rounded bg-primary/10 border border-primary/20">
                PnL Acumulado ({tradingMode})
              </span>
            </div>
            <p className="text-[10px] text-white/60">{tradingMode === 'REAL' ? 'Resultado acumulado, não é saldo. ' : 'Simulação com banca inicial fixa. '}Taxas e funding não verificados.</p>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={equityData}>
                  <defs>
                    <linearGradient id="colorMonitorBalance" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#00ff9c" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#00ff9c" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ffffff05" vertical={false} />
                  <XAxis 
                    dataKey="date" 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{fontSize: 9, fill: '#ffffff30', fontWeight: 'bold'}}
                  />
                  <YAxis hide domain={['auto', 'auto']} />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: '#0D1117', 
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: '1rem',
                      fontSize: '10px',
                      color: '#fff'
                    }}
                    itemStyle={{ color: '#00ff9c', fontWeight: 'bold' }}
                  />
                  <Area 
                    type="monotone" 
                    dataKey="balance" 
                    stroke="#00ff9c" 
                    strokeWidth={3}
                    fillOpacity={1} 
                    fill="url(#colorMonitorBalance)" 
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Grid de Estatísticas Laterais */}
          <div className="grid grid-cols-2 lg:grid-cols-1 gap-4 flex-1">
            {/* 1. Resultado Diário */}
            <div className="p-5 rounded-[2rem] bg-black/40 border border-white/5 space-y-1 group hover:border-primary/20 transition-all">
              <div className="flex items-center justify-between mb-1">
                <TrendingUp size={14} className="text-primary" />
                <span className="text-[8px] font-black text-white/30 uppercase">Resultado Diário</span>
              </div>
              <p className={cn("text-2xl font-black number-mono", simProfit === null ? "text-white/70" : simProfit >= 0 ? "text-primary" : "text-destructive")}>
                {simProfit === null ? 'Indisponível' : `${simProfit >= 0 ? '+' : ''}${simProfit.toFixed(1)}`}
              </p>
              <p className="text-[9px] font-bold text-white/20 uppercase tracking-tighter">
                {dailyPnlComplete ? 'Resultado registrado hoje; sem manuais' : 'Resultado diário parcial; sem manuais'}
              </p>
            </div>

            {/* 2. PnL Total */}
            <div className="p-5 rounded-[2rem] bg-black/40 border border-white/5 space-y-1 group hover:border-emerald-500/20 transition-all">
              <div className="flex items-center justify-between mb-1">
                <CheckCircle2 size={14} className="text-emerald-500" />
                <span className="text-[8px] font-black text-white/30 uppercase">PnL Total</span>
              </div>
              <p className={cn("text-2xl font-black number-mono", totalProfit === null ? "text-white/70" : totalProfit >= 0 ? "text-emerald-500" : "text-destructive")}>
                {totalProfit === null ? 'Indisponível' : `${totalProfit >= 0 ? '+' : ''}${totalProfit.toFixed(1)}`}
              </p>
              <p className="text-[9px] font-bold text-white/20 uppercase tracking-tighter">
                Sem manuais; taxas e funding não verificados
              </p>
              {unreconciledCount !== null && unreconciledCount > 0 && <p className="text-[10px] text-white/60">{unreconciledCount} resultado(s) com reconciliação pendente fora do total</p>}
            </div>

            {/* 3. Taxa de Acerto (Toggle por Camadas) */}
            <div className={cn(
              "p-5 rounded-[2rem] bg-black/40 border border-white/5 space-y-1 group hover:border-amber-400/20 transition-all duration-300 relative",
              showLayeredWinrate ? "border-[#00FF9C]/25 bg-black/55 shadow-lg shadow-[#00FF9C]/5" : ""
            )}>
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-1.5">
                  <Zap size={14} className="text-amber-400" />
                  <span className="text-[8px] font-black text-white/30 uppercase">Taxa de Acerto</span>
                </div>
                <button
                  onClick={() => setShowLayeredWinrate(!showLayeredWinrate)}
                  className={cn(
                    "w-4 h-4 rounded-md border border-white/10 bg-white/5 hover:bg-white/10 hover:border-[#00FF9C]/30 text-white/40 hover:text-[#00FF9C] transition-all flex items-center justify-center",
                    showLayeredWinrate ? "bg-[#00FF9C]/10 border-[#00FF9C]/20 text-[#00FF9C] hover:bg-[#00FF9C]/20" : ""
                  )}
                  title="Ver Winrate por Camadas (Nexus)"
                >
                  {showLayeredWinrate ? <Minus size={8} /> : <Plus size={8} />}
                </button>
              </div>
              <p className="text-2xl font-black number-mono text-amber-400">
                {winRate === null ? 'Indisponível' : `${winRate.toFixed(1)}%`}
              </p>
              <p className="text-[9px] font-bold text-white/20 uppercase tracking-tighter">
                Com base no PnL registrado
              </p>

              {showLayeredWinrate && (
                <div className="mt-4 pt-3 border-t border-white/5 space-y-3 animate-in fade-in slide-in-from-top-2 duration-300">
                  <div className="flex items-center gap-1.5 mb-1">
                    <Layers size={10} className="text-[#00FF9C]" />
                    <span className="text-[8px] font-black text-white/60 uppercase tracking-wider">Nexus por Camada</span>
                  </div>
                  
                  {/* Camada Reversão */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[8px] font-bold">
                      <span className="text-white/50">🔄 Reversão</span>
                      <span className={cn(
                        "number-mono",
                        (reversalWinrate || 0) >= 50 ? "text-[#00FF9C]" : (reversalWinrate || 0) >= 40 ? "text-amber-400" : "text-[#FF4D4F]"
                      )}>
                        {(reversalWinrate || 0).toFixed(0)}% <span className="text-white/35 font-normal">({reversalWins || 0}/{reversalTrades || 0})</span>
                      </span>
                    </div>
                    <div className="w-full bg-white/5 h-1 rounded-full overflow-hidden">
                      <div 
                        className={cn("h-full transition-all duration-500", (reversalWinrate || 0) >= 50 ? "bg-[#00FF9C]" : "bg-amber-400")}
                        style={{ width: `${reversalWinrate || 0}%` }}
                      />
                    </div>
                  </div>

                  {/* Camada Continuidade */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[8px] font-bold">
                      <span className="text-white/50">🚀 Tendência</span>
                      <span className={cn(
                        "number-mono",
                        (continuationWinrate || 0) >= 50 ? "text-[#00FF9C]" : (continuationWinrate || 0) >= 40 ? "text-amber-400" : "text-[#FF4D4F]"
                      )}>
                        {(continuationWinrate || 0).toFixed(0)}% <span className="text-white/35 font-normal">({continuationWins || 0}/{continuationTrades || 0})</span>
                      </span>
                    </div>
                    <div className="w-full bg-white/5 h-1 rounded-full overflow-hidden">
                      <div 
                        className={cn("h-full transition-all duration-500", (continuationWinrate || 0) >= 50 ? "bg-[#00FF9C]" : "bg-amber-400")}
                        style={{ width: `${continuationWinrate || 0}%` }}
                      />
                    </div>
                  </div>
                  
                  <p className="text-[7.5px] text-white/30 leading-normal italic mt-1 bg-white/[0.01] p-1 rounded border border-white/5">
                    💡 Performance global dividida por setups.
                  </p>
                </div>
              )}
            </div>

            {/* 4. Banca Atual */}
            <div className="p-5 rounded-[2rem] bg-black/40 border border-white/5 space-y-1 group hover:border-accent/20 transition-all">
              <div className="flex items-center justify-between mb-1">
                <Database size={14} className="text-accent" />
                <span className="text-[8px] font-black text-white/30 uppercase">Banca Atual</span>
              </div>
              <p className="text-2xl font-black number-mono">
                {simBalance === null ? 'Indisponível' : `$${simBalance.toFixed(2)}`}
              </p>
              <p className="text-[9px] font-bold text-white/20 uppercase tracking-tighter">
                {tradingMode === 'REAL' ? 'Saldo Futuros' : 'Banca Simulação'}
              </p>
            </div>
          </div>
        </div>

        {/* Atividade recente & Timer */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="lg:col-span-3 space-y-3">
            <div className="flex items-center justify-between px-2">
              <span className="text-[10px] font-black uppercase tracking-widest text-white/40 flex items-center gap-2">
                <Activity size={12} /> Atividade do bot
              </span>
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                <span className="text-[8px] font-bold text-white/20 uppercase tracking-widest">
                  Atualizações recentes
                </span>
              </div>
            </div>

            <div className="bg-black/60 rounded-[2rem] border border-white/5 p-4 md:p-6 h-56 overflow-y-auto text-xs space-y-3 custom-scrollbar">
              {botLogs.length > 0 ? (
                botLogs.map((log, i) => (
                  <div key={i} className="flex items-start gap-3 border-b border-white/5 pb-2 last:border-0">
                    <span className="text-white/30 whitespace-nowrap">{log.timestamp}</span>
                    <span className={cn(
                      "min-w-20 font-bold",
                      log.type === 'BUY' ? "text-primary" :
                      log.type === 'SELL' ? "text-accent" :
                      log.type === 'ERROR' || log.type === 'WARNING' ? "text-destructive" : "text-white/60"
                    )}>
                      {publicActivityType(log.type)}
                    </span>
                    <span className="text-white/75">
                      {log.message}
                    </span>
                  </div>
                ))
              ) : (
                <div className="h-full flex flex-col items-center justify-center opacity-20 space-y-2">
                  <Activity size={24} className="animate-pulse" />
                  <p className="text-xs">Nenhuma atividade recente.</p>
                </div>
              )}
            </div>
          </div>

          {/* Coluna do Cronômetro */}
          <div className="p-6 rounded-[2.5rem] bg-black/40 border border-white/5 flex flex-col items-center justify-center space-y-4 group hover:border-blue-500/20 transition-all">
            <div className="w-12 h-12 rounded-full bg-blue-500/10 flex items-center justify-center text-blue-500">
              <Clock size={24} />
            </div>
            <div className="text-center space-y-1">
              <p className="text-[10px] font-black uppercase tracking-widest text-white/30">Próxima Varredura</p>
              <p className="text-3xl font-black number-mono text-blue-500">{remainingTime}</p>
              <p className="text-[9px] font-bold text-white/20 uppercase tracking-widest">Intervalo: {scanInterval}m</p>
            </div>
          </div>
        </div>
      </div>

      {/* MEIO: DIAGNOSTICO DE NAO EXECUCAO */}
      <div className="glass-premium p-6 rounded-[2rem] border border-amber-400/20 bg-amber-400/[0.03] space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className={cn(
              "w-11 h-11 rounded-2xl flex items-center justify-center border",
              verdictSeverity === 'success'
                ? "bg-primary/10 text-primary border-primary/30"
                : verdictSeverity === 'info'
                ? "bg-blue-500/10 text-blue-400 border-blue-500/30"
                : "bg-amber-400/10 text-amber-400 border-amber-400/30"
            )}>
              {verdictSeverity === 'success' ? <CheckCircle2 size={22} /> : <AlertTriangle size={22} />}
            </div>
            <div className="space-y-1">
              <h3 className="text-sm md:text-base font-black uppercase tracking-widest text-white/90">
                Por que o Nexus nao entrou?
              </h3>
              <p className="text-xs text-white/55 leading-relaxed max-w-3xl">
                {operationDiagnostics?.verdict?.message || 'Carregando diagnostico operacional da varredura...'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-[9px] font-black uppercase tracking-widest">
            <span className="px-3 py-1 rounded-xl bg-white/5 border border-white/10 text-white/40">
              Janela: {operationDiagnostics?.windowHours || 3}h
            </span>
            <span className="px-3 py-1 rounded-xl bg-white/5 border border-white/10 text-white/40">
              Amostra: {operationDiagnostics?.sampleSize || 0}
            </span>
            <span className="px-3 py-1 rounded-xl bg-white/5 border border-white/10 text-white/40">
              Atualizado: {formatDiagnosticTime(operationDiagnostics?.generatedAt)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="p-4 rounded-2xl bg-black/35 border border-white/5">
            <p className="text-[9px] font-black uppercase tracking-widest text-white/30">Analisados 3h</p>
            <p className="text-2xl font-black number-mono text-white">{diagnosticsWindow?.total ?? 0}</p>
          </div>
          <div className="p-4 rounded-2xl bg-black/35 border border-white/5">
            <p className="text-[9px] font-black uppercase tracking-widest text-white/30">Publicados</p>
            <p className="text-2xl font-black number-mono text-blue-400">{diagnosticsWindow?.published ?? 0}</p>
          </div>
          <div className="p-4 rounded-2xl bg-black/35 border border-white/5">
            <p className="text-[9px] font-black uppercase tracking-widest text-white/30">Executaveis</p>
            <p className="text-2xl font-black number-mono text-primary">{diagnosticsWindow?.executable ?? 0}</p>
          </div>
          <div className="p-4 rounded-2xl bg-black/35 border border-white/5">
            <p className="text-[9px] font-black uppercase tracking-widest text-white/30">Perdidas</p>
            <p className="text-2xl font-black number-mono text-rose-300">
              {diagnosticsWindow?.missedOpportunities ?? 0}
              <span className="text-xs text-white/30"> / {diagnosticsWindow?.potentialMissedR ?? 0}R</span>
            </p>
            {Number(diagnosticsWindow?.missedOpportunityRecords || 0) > Number(diagnosticsWindow?.missedOpportunities || 0) && (
              <p className="mt-1 text-[9px] font-bold uppercase tracking-widest text-white/30">
                {diagnosticsWindow.missedOpportunityRecords} registros no total
              </p>
            )}
          </div>
          <div className="p-4 rounded-2xl bg-black/35 border border-white/5">
            <p className="text-[9px] font-black uppercase tracking-widest text-white/30">Score max/p95</p>
            <p className="text-2xl font-black number-mono text-amber-400">
              {diagnosticsWindow?.scorePercentiles?.max ?? 0}
              <span className="text-xs text-white/30"> / {diagnosticsWindow?.scorePercentiles?.p95 ?? 0}</span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="p-4 rounded-2xl bg-black/35 border border-white/5 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[9px] font-black uppercase tracking-widest text-white/30">Ultimo executavel</p>
              <Zap size={13} className="text-primary" />
            </div>
            {lastExecutable ? (
              <div className="space-y-1">
                <p className="text-sm font-black text-white">
                  {lastExecutable.symbol} <span className="text-[10px] text-white/35">{lastExecutable.direction}</span>
                </p>
                <p className="text-[10px] text-white/45">
                  Score {lastExecutable.score} | {formatDiagnosticTime(lastExecutable.timestamp)}
                </p>
                <p className="text-[10px] text-amber-300/80">
                  {lastExecutable.executionReasonLabel
                    || lastExecutable.rejectionReasonLabel
                    || translateBlocker(lastExecutable.executionOutcome || lastExecutable.rejectionReason || lastExecutable.executionBlockers?.[0])}
                </p>
              </div>
            ) : (
              <p className="text-[10px] text-white/35">Nenhum executavel registrado na janela analisada.</p>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-black/35 border border-white/5 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[9px] font-black uppercase tracking-widest text-white/30">Decisao operacional</p>
              <AlertTriangle size={13} className="text-amber-400" />
            </div>
            {topExecutionOutcome ? (
              <div className="flex items-center justify-between gap-3">
                <span className="text-[10px] text-white/65">{translateBlocker(topExecutionOutcome.code || topExecutionOutcome.reason, topExecutionOutcome.reason)}</span>
                <span className="font-mono text-amber-400">{topExecutionOutcome.count}</span>
              </div>
            ) : (
              <p className="text-[10px] text-white/35">Sem bloqueio operacional especifico registrado.</p>
            )}
            {lastExecutable?.executionReason && (
              <p className="text-[10px] text-white/40 leading-relaxed">{translateBlocker(lastExecutable.executionReason)}</p>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-black/35 border border-white/5 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[9px] font-black uppercase tracking-widest text-white/30">Ultimo publicado</p>
              <Activity size={13} className="text-blue-400" />
            </div>
            {lastPublished ? (
              <div className="space-y-1">
                <p className="text-sm font-black text-white">
                  {lastPublished.symbol} <span className="text-[10px] text-white/35">{humanizeWatcherState(lastPublished.signalStage)}</span>
                </p>
                <p className="text-[10px] text-white/45">
                  Score {lastPublished.score} | {formatDiagnosticTime(lastPublished.timestamp)}
                </p>
                <p className="text-[10px] text-white/35">
                  {humanizeDecisionReason(lastPublished.regimeLabel || lastPublished.dominantRegime || 'Regime nao mapeado')}
                </p>
              </div>
            ) : (
              <p className="text-[10px] text-white/35">Nenhum setup publicado no recorte atual.</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <div className="lg:col-span-3 space-y-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-[10px] font-black uppercase tracking-widest text-white/40">
                Principais bloqueios da janela recente
              </span>
              <span className="text-[9px] font-bold text-white/25 uppercase">
                Motivo real do journal
              </span>
            </div>
            <div className="space-y-2">
              {diagnosticsTopReasons.length > 0 ? diagnosticsTopReasons.slice(0, 5).map((item) => (
                <div key={item.code || item.reason} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-[10px]">
                    <span className="font-bold text-white/75 truncate">{translateBlocker(item.code || item.reason, item.reason)}</span>
                    <span className="font-mono text-white/35 shrink-0">{item.count}</span>
                  </div>
                  <div className="h-2 bg-white/5 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-400/70 rounded-full"
                      style={{ width: `${Math.max(4, (Number(item.count || 0) / diagnosticsMaxReasonCount) * 100)}%` }}
                    />
                  </div>
                </div>
              )) : (
                <p className="text-xs text-white/35 italic">Nenhum bloqueio recente registrado.</p>
              )}
            </div>
          </div>

          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
            <div className="p-4 rounded-2xl bg-black/35 border border-white/5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-black uppercase tracking-widest text-white/30">Regime hard blocker</span>
                <ShieldCheck size={13} className="text-amber-400" />
              </div>
              {diagnosticsWindow?.topRegimeHardBlockers?.length > 0 ? (
                diagnosticsWindow.topRegimeHardBlockers.slice(0, 3).map((item) => (
                  <div key={item.code || item.reason} className="flex items-center justify-between text-[10px]">
                    <span className="text-white/65">{translateBlocker(item.code || item.reason, item.reason)}</span>
                    <span className="font-mono text-amber-400">{item.count}</span>
                  </div>
                ))
              ) : (
                <p className="text-[10px] text-white/35">Nenhum bloqueio duro de regime na janela recente.</p>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-black/35 border border-white/5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-black uppercase tracking-widest text-white/30">Amostra total</span>
                <Database size={13} className="text-blue-400" />
              </div>
              {(diagnosticsSample?.topExecutionBlockers?.length ? diagnosticsSample.topExecutionBlockers : diagnosticsSample?.topRejectionReasons || []).slice(0, 3).map((item) => (
                <div key={item.code || item.reason} className="flex items-center justify-between text-[10px] gap-3">
                  <span className="text-white/65 truncate">{translateBlocker(item.code || item.reason, item.reason)}</span>
                  <span className="font-mono text-white/35">{item.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* BASE: SECÇÃO DE TRADES ATIVOS EM MONITORAMENTO */}
      <div className="space-y-4">
        <div className="space-y-1 px-2">
          <h3 className="text-xs font-black text-white/40 uppercase tracking-[0.2em] flex items-center gap-2">
            <ShieldCheck size={14} className="text-primary" />
            Trades Ativos em Monitoramento
          </h3>
          <p className="text-[10px] text-white/40 italic">
            Posições em aberto gerenciadas ou monitoradas pelo Nexus em tempo real.
          </p>
        </div>

        {trades.length === 0 ? (
          <div className="glass-premium p-8 rounded-[2rem] text-center border-white/5 bg-white/[0.01]">
            <p className="text-sm text-white/40 font-medium">Nenhum trade ativo em monitoramento neste ciclo.</p>
          </div>
        ) : (
          <div className="space-y-6">
            {trades.map((trade) => {
              const monitor = trade.monitor || {};
              const score = Number(monitor.healthScore ?? 0);
              const rMultiple = Number(monitor.rMultiple ?? 0);
              return (
                <div key={trade.id} className="glass-premium p-6 rounded-[2rem] border border-white/5 bg-white/[0.02] space-y-6 relative overflow-hidden">
                  {/* TRADE HEADER & TOGGLE CONTROLS */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-white/5 pb-4">
                    <div className="flex items-center gap-3">
                      <span className={cn(
                        "text-xs font-black uppercase tracking-wider px-3 py-1 rounded-xl border",
                        trade.type === 'LONG' 
                          ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" 
                          : "bg-destructive/10 text-destructive border-destructive/20"
                      )}>
                        {trade.type}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-black font-mono text-white">{trade.symbol}</h3>
                          <span className={cn(
                            "text-[8px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg border",
                            trade.mode === 'REAL' 
                              ? "bg-primary/10 text-primary border-primary/20" 
                              : "bg-white/5 text-white/40 border-white/10"
                          )}>
                            {trade.mode}
                          </span>
                          {trade.isManual && (
                            <span className="text-[8px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 animate-pulse">
                              MANUAL
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-white/40 font-semibold tracking-wide mt-0.5">
                          ID: {trade.id} | Abertura: {new Date(trade.timestamp).toLocaleString()}
                        </p>
                        <div className="flex items-center gap-2 mt-1.5">
                           <span className="text-[9px] font-bold text-white/60 bg-white/5 px-2 py-0.5 rounded border border-white/10" title="Valor isolado usado da sua banca para abrir esta posição">
                             MARGEM (USDT): <span className="text-white font-mono">${((trade.amount * trade.entryPrice) / (trade.leverage || 1)).toFixed(2)}</span>
                           </span>
                           {trade.leverage && (
                             <span className="text-[9px] font-bold text-white/60 bg-white/5 px-2 py-0.5 rounded border border-white/10">
                               ALAVANCAGEM: <span className="text-amber-400 font-mono">{trade.leverage}x</span>
                             </span>
                           )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 bg-white/[0.02] border border-white/5 rounded-2xl px-4 py-2">
                      <div className="flex flex-col items-end">
                        <span className="text-[9px] font-black uppercase tracking-widest text-white/70">
                          Gestão de Stops pelo Nexus
                        </span>
                        <span className="text-[8px] text-white/40 font-medium">
                          {trade.autoManage !== false ? 'Nexus gerencia ativamente' : 'Nexus apenas monitora'}
                        </span>
                      </div>
                      <button
                        onClick={() => handleToggleManagement(trade.id, trade.autoManage !== false)}
                        className={cn(
                          "relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none",
                          trade.autoManage !== false ? "bg-primary" : "bg-white/10"
                        )}
                      >
                        <span
                          className={cn(
                            "pointer-events-none inline-block h-4 w-4 transform rounded-full bg-black shadow ring-0 transition duration-200 ease-in-out",
                            trade.autoManage !== false ? "translate-x-4" : "translate-x-0"
                          )}
                        />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="space-y-3 bg-black/40 p-4 rounded-2xl border border-white/5">
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-black uppercase tracking-widest text-white/40">
                          Trade Health Score
                        </span>
                        <span className="text-lg font-black font-mono">
                          {score}<span className="text-xs text-white/40">/100</span>
                        </span>
                      </div>
                      {/* Barra de Progresso Customizada */}
                      <div className="w-full h-3 bg-white/5 rounded-full overflow-hidden p-0.5 border border-white/5">
                        <div 
                          className={cn("h-full rounded-full transition-all duration-1000", getHealthScoreColor(score))}
                          style={{ width: `${score}%` }}
                        />
                      </div>
                      <p className="text-[9px] text-white/40 italic line-clamp-1">
                        Força geral ponderada de estrutura, fluxo e momentum.
                      </p>
                    </div>

                    {/* Coluna 2: Probabilidade de Continuação */}
                    <div className="space-y-3 bg-black/40 p-4 rounded-2xl border border-white/5">
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-black uppercase tracking-widest text-white/40">
                          Prob. Continuação
                        </span>
                        <span className="text-lg font-black font-mono text-emerald-400">
                          {monitor.continuationProbability ?? 0}%
                        </span>
                      </div>
                      <div className="w-full h-2 bg-white/5 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-emerald-400 rounded-full transition-all duration-500"
                          style={{ width: `${monitor.continuationProbability ?? 0}%` }}
                        />
                      </div>
                      <div className="flex gap-1 flex-wrap">
                        {monitor.continuationSignals?.slice(0, 2).map((sig, i) => (
                          <span key={i} className="text-[8px] bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded border border-emerald-500/20">
                            {sig.label}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Coluna 3: Probabilidade de Reversão */}
                    <div className="space-y-3 bg-black/40 p-4 rounded-2xl border border-white/5">
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-black uppercase tracking-widest text-white/40">
                          Prob. Reversão
                        </span>
                        <span className="text-lg font-black font-mono text-destructive">
                          {monitor.reversalProbability ?? 0}%
                        </span>
                      </div>
                      <div className="w-full h-2 bg-white/5 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-destructive rounded-full transition-all duration-500"
                          style={{ width: `${monitor.reversalProbability ?? 0}%` }}
                        />
                      </div>
                      <div className="flex gap-1 flex-wrap">
                        {monitor.reversalSignals?.slice(0, 2).map((sig, i) => (
                          <span key={i} className="text-[8px] bg-destructive/10 text-destructive px-1.5 py-0.5 rounded border border-destructive/20">
                            {sig.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Informações de Preço, Entradas e Distâncias */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 p-4 rounded-2xl bg-white/[0.02] border border-white/5">
                    <div>
                      <span className="text-[9px] font-bold text-white/30 uppercase block">Entrada</span>
                      <span className="text-xs font-mono font-bold">{trade.entryPrice}</span>
                    </div>
                    <div>
                      <span className="text-[9px] font-bold text-white/30 uppercase block">Preço Atual</span>
                      <span className="text-xs font-mono font-bold text-primary">{monitor.currentPrice ?? trade.entryPrice}</span>
                    </div>
                    <div>
                      <span className="text-[9px] font-bold text-white/30 uppercase block">Stop Loss Atual</span>
                      <span className="text-xs font-mono font-bold text-amber-500">{trade.stopLoss ?? 'Não definido'}</span>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[9px] font-bold text-white/30 uppercase block">Alvos (TP)</span>
                      
                      {(() => {
                        const currentP = monitor.currentPrice ?? trade.entryPrice;
                        
                        const isHit = (tp?: number, level: number = 1) => {
                          if (!tp) return false;
                          // 100% físico: confirmação do backend de que a parcial TP1 rodou
                          if (level === 1 && trade.partialApplied) return true;
                          
                          // Confirmação física aproximada baseada na queda drástica do lote
                          if (level === 2 && trade.requestedAmount && trade.amount < trade.requestedAmount * 0.45) return true;
                          if (level === 3 && trade.requestedAmount && trade.amount < trade.requestedAmount * 0.20) return true;
                          
                          // Fallback em tempo real caso o socket da Binance atrase
                          return (trade.type === 'LONG' ? currentP >= tp : currentP <= tp);
                        };
                        
                        const renderTP = (label: string, tp?: number, level: number = 1) => {
                          if (!tp) return null;
                          const hit = isHit(tp, level);
                          const pct = (((trade.type === 'LONG' ? tp - trade.entryPrice : trade.entryPrice - tp) / trade.entryPrice) * 100).toFixed(2);
                          
                          return (
                            <div className={cn("flex items-center gap-1.5", label === 'TP1:' ? "mt-0.5" : "")}>
                               <span className="text-[9px] font-bold text-white/50">{label}</span>
                               <span className={cn("text-xs font-mono font-bold", hit ? "text-emerald-500/50 line-through" : "text-[#00FF9C]")}>
                                 {tp}
                               </span>
                               {hit && <CheckCircle2 size={10} className="text-emerald-500" />}
                               {trade.entryPrice && !hit && (
                                 <span className="text-[8px] font-bold text-[#00FF9C] bg-[#00FF9C]/10 px-1 py-0.5 rounded">
                                   +{pct}%
                                 </span>
                               )}
                               {hit && (
                                 <span className="text-[8px] font-bold text-emerald-500/50 border border-emerald-500/20 px-1 py-0.5 rounded">
                                   HIT
                                 </span>
                               )}
                            </div>
                          );
                        };

                        return (
                          <>
                            {trade.takeProfit ? renderTP('TP1:', trade.takeProfit, 1) : (
                              <div className="flex items-center gap-1.5 mt-0.5">
                                 <span className="text-[9px] font-bold text-white/50">TP1:</span>
                                 <span className="text-xs font-mono font-bold text-[#00FF9C]">Não def.</span>
                              </div>
                            )}
                            {renderTP('TP2:', trade.takeProfit2, 2)}
                            {renderTP('TP3:', trade.takeProfit3, 3)}
                          </>
                        );
                      })()}
                    </div>
                    <div>
                      <span className="text-[9px] font-bold text-white/30 uppercase block">R-Múltiplo</span>
                      <span className={cn("text-xs font-mono font-bold", rMultiple >= 0 ? "text-emerald-400" : "text-destructive")}>
                        {rMultiple >= 0 ? '+' : ''}{rMultiple.toFixed(2)}R
                      </span>
                    </div>
                  </div>

                  {/* Decisão do Nexus & Raciocínio Técnico */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-black/20 p-4 rounded-2xl border border-white/5">
                    <div className="space-y-1.5 md:border-r border-white/5 pr-4">
                      <span className="text-[9px] font-black uppercase tracking-widest text-white/40 block">
                        Decisão do Nexus
                      </span>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {monitor.recommendedActions && monitor.recommendedActions.length > 0 ? (
                          monitor.recommendedActions.map((act, i) => (
                            <span 
                              key={i} 
                              className={cn(
                                "text-[10px] font-black uppercase tracking-wider px-2 py-1 rounded border",
                                act.includes('fechar') 
                                  ? "bg-destructive/20 text-destructive border-destructive/40" 
                                  : act.includes('reduzir') || act.includes('stop')
                                  ? "bg-amber-400/10 text-amber-400 border-amber-400/30"
                                  : "bg-primary/10 text-primary border-primary/30"
                              )}
                            >
                              {translateAction(act)}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-white/60 font-medium">Monitorando estabilidade...</span>
                        )}
                      </div>
                    </div>

                    <div className="md:col-span-2 space-y-1">
                      <span className="text-[9px] font-black uppercase tracking-widest text-white/40 block">
                        Justificativa Técnico Operacional
                      </span>
                      <p className="text-xs text-white/80 leading-relaxed font-medium">
                        {monitor.summary || monitor.protectionReason || 'Aguardando consolidação de dados ou fechamento do candle para emitir parecer técnico.'}
                      </p>
                    </div>
                  </div>

                  {/* Eventos Recentes / Timeline de Intervenções */}
                  <div className="space-y-2">
                    <span className="text-[9px] font-black uppercase tracking-widest text-white/30 block px-1">
                      Timeline de Intervenções do Robô
                    </span>
                    {monitor.actionLog && monitor.actionLog.length > 0 ? (
                      <div className="max-h-32 overflow-y-auto space-y-1.5 custom-scrollbar pr-2">
                        {monitor.actionLog.map((log, i) => (
                          <div key={i} className="flex items-start gap-2 text-[10px] font-mono bg-white/[0.01] p-2 rounded-lg border border-white/5">
                            <span className="text-white/30 shrink-0">[{new Date(log.at).toLocaleTimeString()}]</span>
                            <span className="text-primary font-bold shrink-0">{translateAction(log.type)}:</span>
                            <span className="text-white/70">{log.reason}</span>
                            {log.scoreAfter !== undefined && (
                              <span className="ml-auto text-white/40 shrink-0">Score: {log.scoreAfter}</span>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[10px] text-white/30 italic px-1">
                        Nenhuma intervenção protetiva ou ajuste de alvo aplicado até o momento.
                      </p>
                    )}
                  </div>

                  {/* Controles Manuais */}
                  <div className="flex items-center gap-3 pt-4 border-t border-white/5">
                    <Button
                       onClick={() => openEditModal(trade)}
                       className="h-8 px-4 text-[10px] uppercase font-black tracking-widest bg-white/5 hover:bg-white/10 text-white border border-white/10"
                    >
                      Mudar SL / TP
                    </Button>
                    <Button
                       onClick={() => handleCloseTrade(trade.id)}
                       className="h-8 px-4 text-[10px] uppercase font-black tracking-widest bg-destructive/10 hover:bg-destructive/20 text-destructive border border-destructive/20 ml-auto flex items-center"
                    >
                      <XCircle size={14} className="mr-1.5" /> Fechar Operação
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MODAL DE EDIÇÃO DE SL/TP */}
      {editingTrade && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="glass-premium w-full max-w-md rounded-[2rem] p-6 border border-white/10 relative">
            <h3 className="text-lg font-black text-white mb-2 uppercase tracking-widest">Ajustar Proteções</h3>
            <p className="text-xs text-white/50 mb-6">
              Alterando SL / TP para a operação em <span className="font-bold text-white">{editingTrade.symbol}</span>. 
              Ao salvar, a corretora será atualizada.
            </p>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-white/40 ml-1">Stop Loss</label>
                <input
                  type="number"
                  step="any"
                  value={editSl}
                  onChange={(e) => setEditSl(e.target.value)}
                  placeholder="Ex: 65000"
                  className="w-full h-12 bg-black/50 border border-white/10 rounded-2xl px-4 text-white font-mono placeholder:text-white/20 focus:outline-none focus:border-primary/50 transition-colors"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-white/40 ml-1">Take Profit (TP1)</label>
                <input
                  type="number"
                  step="any"
                  value={editTp}
                  onChange={(e) => setEditTp(e.target.value)}
                  placeholder="Ex: 70000"
                  className="w-full h-12 bg-black/50 border border-white/10 rounded-2xl px-4 text-white font-mono placeholder:text-white/20 focus:outline-none focus:border-[#00FF9C]/50 transition-colors"
                />
              </div>
            </div>

            <div className="flex gap-3 mt-8">
              <Button
                variant="outline"
                className="flex-1 rounded-xl h-11 text-xs font-black tracking-widest uppercase border-white/10 hover:bg-white/5"
                onClick={() => setEditingTrade(null)}
              >
                Cancelar
              </Button>
              <Button
                className="flex-1 rounded-xl h-11 text-xs font-black tracking-widest uppercase bg-primary hover:bg-primary/90 text-black"
                onClick={handleUpdateProtection}
              >
                Salvar Alterações
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
export default TradeMonitorPanel;
