import React, { useState, useEffect } from 'react';
import { 
  Bot, Settings, Shield, Zap, Power, Activity, 
  RefreshCw, TrendingUp, Database, Cpu, Globe, Key, Lock,
  ChevronRight, LayoutDashboard, SlidersHorizontal, Clock, TrendingUp as ProfitIcon, X
} from 'lucide-react';
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, 
  Tooltip, ResponsiveContainer, AreaChart, Area 
} from 'recharts';
import { RiskGuardPanel } from './RiskGuardPanel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

export const TradingBotSettings = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'monitor' | 'config'>('monitor');
  const [isBotActive, setIsBotActive] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [tradingMode, setTradingMode] = useState<'TEST' | 'REAL'>('TEST');
  const [riskPerTrade, setRiskPerTrade] = useState(2);
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [status, setStatus] = useState<'DISCONNECTED' | 'CONNECTED' | 'ERROR'>('DISCONNECTED');
  const [botLogs, setBotLogs] = useState<any[]>([]);
  const [simBalance, setSimBalance] = useState(100.00);
  const [simProfit, setSimProfit] = useState(0.00);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [scanInterval, setScanInterval] = useState(15);
  const [nextRunTime, setNextRunTime] = useState<number | null>(null);
  const [remainingTime, setRemainingTime] = useState<string>("00:00");
  const [equityData, setEquityData] = useState<any[]>([]);
  const [botStatus, setBotStatus] = useState<'IDLE' | 'SCANNING'>('IDLE');

  // Novas Configurações de Risco
  const [maxLosses, setMaxLosses] = useState(3);
  const [maxDailyTrades, setMaxDailyTrades] = useState(5);
  const [minScore, setMinScore] = useState(85);
  const [dailyLossLimit, setDailyLossLimit] = useState(3);
  const [leverage, setLeverage] = useState(3);
  const [maxConcurrentTrades, setMaxConcurrentTrades] = useState(2);
  const [maxMarginPct, setMaxMarginPct] = useState(10);

  // Modo de Varredura
  const [scanMode, setScanMode] = useState<'GLOBAL' | 'FOCUS'>('GLOBAL');
  const [focusedAssets, setFocusedAssets] = useState<string>('');
  useEffect(() => {
    const fetchInitialStatus = async () => {
      try {
        const [statusRes, schedRes, riskRes] = await Promise.all([
          fetch('/api/bot/status'),
          fetch('/api/bot/scheduler'),
          fetch('/api/bot/risk')
        ]);
        const statusData = await statusRes.json();
        const schedData = await schedRes.json();
        const riskData = await riskRes.json();
        
        if (statusData.success) {
          setIsBotActive(statusData.active);
          if (statusData.hasApiKey) {
            setApiKey('****************');
            setStatus('CONNECTED');
          }
          if (statusData.hasApiSecret) setApiSecret('****************');
          
          if (statusData.scanConfig) {
            setScanMode(statusData.scanConfig.mode || 'GLOBAL');
            setFocusedAssets((statusData.scanConfig.focusedAssets || []).join(', '));
          }
        }
        if (schedData.success) {
          setScanInterval(schedData.interval);
          setNextRunTime(schedData.nextRunTime);
          setBotStatus(schedData.status || 'IDLE');
        }
        if (riskData.success && riskData.limits) {
          setMaxLosses(riskData.limits.maxConsecutiveLosses);
          setMaxDailyTrades(riskData.limits.maxTradesPerDay);
          setDailyLossLimit(riskData.limits.dailyLossLimitPct);
          setMinScore(riskData.limits.MIN_SCORE_ENTRY || 85);
          setLeverage(riskData.limits.leverage || 3);
          setMaxConcurrentTrades(riskData.limits.maxConcurrentTrades || 2);
          setMaxMarginPct(riskData.limits.maxMarginPctPerTrade || 10);
        }
      } catch (e) { console.error("Erro ao carregar status do bot", e); }
    };

    fetchInitialStatus();
    
    const savedMode = localStorage.getItem('alpha_bot_mode') as 'TEST' | 'REAL' || 'TEST';
    const savedRisk = parseInt(localStorage.getItem('alpha_bot_risk') || '2');
    
    setTradingMode(savedMode);
    setRiskPerTrade(savedRisk);

    const fetchLogs = async () => {
      try {
        setIsRefreshing(true);
        // Primeiro buscamos os logs e o status atual do robô no servidor
        const logsRes = await fetch('/api/bot/logs');
        const logsData = await logsRes.json();
        
        if (logsData.success !== false) {
          // 🔄 SINCRONIA: Se o servidor diz que é REAL, a UI tem que ser REAL
          if (logsData.mode && logsData.mode !== tradingMode) {
             setTradingMode(logsData.mode);
          }
          
          if (logsData.logs) setBotLogs(logsData.logs);
          if (logsData.balance !== undefined) setSimBalance(logsData.balance);
          if (logsData.profit !== undefined) setSimProfit(logsData.profit);
          setStatus('CONNECTED');

          // Agora buscamos a curva de patrimônio no modo correto
          const equityRes = await fetch(`/api/bot/equity?mode=${logsData.mode || tradingMode}`);
          const equityDataJson = await equityRes.json();
          if (equityDataJson.success) setEquityData(equityDataJson.data);
        }
      } catch (err) {
        console.error("Erro ao buscar logs do robô:", err);
      } finally {
        setIsRefreshing(false);
      }
    };

    fetchLogs();
    const interval = setInterval(() => {
      fetchLogs();
      fetchInitialStatus(); // Sincroniza scheduler periodicamente
    }, 10000); 
    
    // Timer para o cronômetro regressivo
    const countdownTimer = setInterval(() => {
      if (botStatus === 'SCANNING') {
        setRemainingTime("ESCANEANDO...");
        return;
      }

      if (nextRunTime) {
        const diff = nextRunTime - Date.now();
        if (diff <= 0) {
          setRemainingTime("AGUARDANDO...");
          // Re-fetch status imediato se parece que já deveria ter rodado
          if (diff < -30000) fetchInitialStatus();
        } else {
          const mins = Math.floor(diff / 60000);
          const secs = Math.floor((diff % 60000) / 1000);
          setRemainingTime(`${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`);
        }
      } else {
        setRemainingTime("00:00");
      }
    }, 1000);

    return () => {
      clearInterval(interval);
      clearInterval(countdownTimer);
    };
  }, [nextRunTime, botStatus]);

  const handleToggleBot = async (checked: boolean) => {
    setIsPending(true);
    const originalState = isBotActive;
    
    // Otimista
    setIsBotActive(checked);

    try {
      const res = await fetch('/api/bot/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: checked })
      });
      const data = await res.json();
      
      if (data.success) {
        if (checked) {
          toast.success('🤖 Automação BEBEL ATIVADA!', {
            description: `Vigiando o mercado em modo ${tradingMode}.`,
          });
        } else {
          toast.info('🤖 Automação desativada.', {
            description: 'A Bebel não executará novos trades.',
          });
        }
      } else {
        throw new Error("Falha no servidor");
      }
    } catch (e) {
      setIsBotActive(originalState);
      toast.error("Erro ao alterar status do bot. Verifique sua conexão.");
    } finally {
      setIsPending(false);
    }
  };

  const saveConfig = async () => {
    try {
      const response = await fetch('/api/bot/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          mode: tradingMode, 
          risk: riskPerTrade,
          apiKey: apiKey,
          apiSecret: apiSecret,
          scanInterval: scanInterval,
          riskConfig: {
            MAX_CONSECUTIVE_LOSSES: maxLosses,
            MAX_TRADES_PER_DAY: maxDailyTrades,
            DAILY_LOSS_LIMIT_PCT: dailyLossLimit,
            MIN_SCORE_ENTRY: minScore,
            leverage: leverage,
            maxConcurrentTrades: maxConcurrentTrades,
            MAX_MARGIN_PCT_PER_TRADE: maxMarginPct
          },
          scanConfig: {
            mode: scanMode,
            focusedAssets: focusedAssets.split(',').map(s => s.trim().toUpperCase()).filter(s => s !== '')
          }
        })
      });
      
      const data = await response.json();
      
      if (data.success) {
        localStorage.setItem('alpha_bot_mode', tradingMode);
        localStorage.setItem('alpha_bot_risk', riskPerTrade.toString());
        toast.success(`Setup aplicado: Modo ${tradingMode === 'REAL' ? 'AO VIVO' : 'SIMULADO'} Ativo!`);
        setStatus('CONNECTED');
      }
    } catch (err) {
      toast.error("Erro ao sincronizar configurações.");
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <button 
          className={cn(
            "relative px-4 py-2 rounded-xl border transition-all flex items-center gap-3 group overflow-hidden",
            isBotActive 
              ? "bg-primary/10 border-primary/40 text-primary shadow-[0_0_20px_rgba(0,255,156,0.15)]" 
              : "bg-white/5 border-white/10 text-white/40 hover:bg-white/10 hover:text-white"
          )}
        >
          <div className={cn(
            "w-2 h-2 rounded-full",
            isBotActive ? "bg-primary animate-pulse" : "bg-white/20"
          )} />
          <Bot size={18} className={cn("transition-transform group-hover:scale-110", isBotActive ? "animate-bounce" : "")} />
          <span className="text-[10px] font-black uppercase tracking-widest hidden lg:inline">
            {isBotActive ? 'Bebel ON' : 'Bebel OFF'}
          </span>
          
          {isBotActive && (
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent -translate-x-full group-hover:animate-shimmer" />
          )}
        </button>
      </DialogTrigger>

      <DialogContent className="p-0 border-none bg-transparent shadow-none max-w-4xl w-[95vw] h-auto overflow-visible focus:outline-none [&>button]:hidden">
        <div className="bg-[#0D1117] border border-white/10 rounded-[2rem] md:rounded-[3rem] shadow-[0_0_100px_rgba(0,0,0,0.8)] overflow-hidden flex flex-col md:flex-row min-h-[500px] md:h-[650px] max-h-[90vh]">
          
          {/* Sidebar / Top Tabs (Mobile) */}
          <div className="w-full md:w-64 bg-black/40 border-b md:border-b-0 md:border-r border-white/5 p-6 md:p-8 flex flex-row md:flex-col justify-between items-center md:items-stretch overflow-x-auto md:overflow-x-visible">
            <div className="flex flex-row md:flex-col items-center md:items-stretch gap-6 md:gap-8 w-full">
              <div className="flex items-center gap-3 shrink-0">
                <div className="w-10 h-10 rounded-2xl bg-primary/20 flex items-center justify-center text-primary shadow-[0_0_20px_rgba(0,255,156,0.1)]">
                  <Bot size={24} />
                </div>
                <div className="hidden sm:block">
                  <h2 className="text-sm font-black uppercase tracking-widest leading-none">Bebel Bot</h2>
                  <span className="text-[8px] font-bold text-white/30 uppercase tracking-tighter">Institutional v2.5</span>
                </div>
              </div>

              <nav className="flex flex-row md:flex-col gap-2 flex-1 md:flex-none">
                <button 
                  onClick={() => setActiveTab('monitor')}
                  className={cn(
                    "flex-1 md:flex-none flex items-center justify-center md:justify-start gap-3 px-4 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all",
                    activeTab === 'monitor' ? "bg-primary text-black" : "text-white/40 hover:bg-white/5"
                  )}
                >
                  <LayoutDashboard size={16} className="hidden sm:inline" /> Monitor
                </button>
                <button 
                  onClick={() => setActiveTab('config')}
                  className={cn(
                    "flex-1 md:flex-none flex items-center justify-center md:justify-start gap-3 px-4 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all",
                    activeTab === 'config' ? "bg-primary text-black" : "text-white/40 hover:bg-white/5"
                  )}
                >
                  <SlidersHorizontal size={16} className="hidden sm:inline" /> Config
                </button>
              </nav>
            </div>

            {/* Botão de Fechar Customizado na Base da Sidebar */}
            <div className="mt-auto pt-6 border-t border-white/5 w-full">
              <button 
                onClick={() => setIsOpen(false)}
                className="w-full flex items-center justify-center gap-3 px-4 py-4 rounded-2xl text-[10px] font-black uppercase tracking-widest text-white/40 hover:bg-red-500/10 hover:text-red-500 transition-all border border-transparent hover:border-red-500/20"
              >
                <X size={16} /> Fechar Painel
              </button>
            </div>
          </div>

          {/* Conteúdo Principal */}
          <div className="flex-1 flex flex-col overflow-hidden bg-gradient-to-b from-white/[0.02] to-transparent">
            
            {/* Header de Ação */}
            <div className="p-6 md:p-8 border-b border-white/5 flex items-center justify-between">
              <div>
                <h3 className="text-base md:text-xl font-black uppercase tracking-tight flex items-center gap-2">
                  {activeTab === 'monitor' ? 'Painel de Operações' : 'Parâmetros de Sistema'}
                  {isBotActive && <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />}
                </h3>
                <p className="text-[9px] md:text-[10px] text-white/40 font-medium italic mt-1 line-clamp-1">
                  {activeTab === 'monitor' ? 'Acompanhando execução e performance em tempo real.' : 'Ajuste a agressividade e conectividade da Bebel.'}
                </p>
              </div>

              {/* Power Toggle Redesigned */}
              <div className="flex items-center gap-3">
                <span className={cn(
                  "text-[9px] font-black uppercase tracking-widest transition-all",
                  isBotActive ? "text-primary" : "text-white/20"
                )}>
                  {isBotActive ? 'Ativo' : 'Inativo'}
                </span>
                <Switch 
                  checked={isBotActive}
                  onCheckedChange={handleToggleBot}
                  disabled={isPending}
                  className="data-[state=checked]:bg-primary"
                />
              </div>
            </div>

            {/* Corpo Variável */}
            <div className="flex-1 overflow-y-auto p-6 md:p-8 custom-scrollbar">
              {activeTab === 'monitor' ? (
                <div className="space-y-6 md:space-y-8 animate-in fade-in duration-300">
                  {/* 🛡️ NOVO: PROTEÇÃO DE RISCO EM TEMPO REAL */}
                  <RiskGuardPanel />

                  {/* 📈 NOVO: GRÁFICO DE CURVA DE PATRIMÔNIO */}
                  <div className="p-6 rounded-[2.5rem] bg-black/40 border border-white/5 space-y-4">
                    <div className="flex items-center justify-between">
                       <h4 className="text-[10px] font-black uppercase tracking-widest text-white/40 flex items-center gap-2">
                          <ProfitIcon size={12} className="text-primary" /> Evolução do Patrimônio
                       </h4>
                       <div className="flex items-center gap-2">
                          <span className="text-[9px] font-bold text-primary uppercase">Cumulative PnL</span>
                       </div>
                    </div>
                    
                    <div className="h-48 w-full">
                       <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={equityData}>
                             <defs>
                                <linearGradient id="colorBalance" x1="0" y1="0" x2="0" y2="1">
                                   <stop offset="5%" stopColor="#00ff9c" stopOpacity={0.3}/>
                                   <stop offset="95%" stopColor="#00ff9c" stopOpacity={0}/>
                                </linearGradient>
                             </defs>
                             <CartesianGrid strokeDasharray="3 3" stroke="#ffffff05" vertical={false} />
                             <XAxis 
                                dataKey="date" 
                                axisLine={false} 
                                tickLine={false} 
                                tick={{fontSize: 8, fill: '#ffffff20', fontWeight: 'bold'}}
                             />
                             <YAxis 
                                hide 
                                domain={['auto', 'auto']}
                             />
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
                                fill="url(#colorBalance)" 
                                animationDuration={1500}
                             />
                          </AreaChart>
                       </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Stats Grid */}
                  <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="p-4 md:p-6 rounded-[2rem] bg-black/40 border border-white/5 space-y-1 group hover:border-primary/20 transition-all">
                      <div className="flex items-center justify-between mb-2">
                        <TrendingUp size={14} className="text-primary" />
                        <span className="text-[8px] font-black text-white/30 uppercase">Lucro</span>
                      </div>
                      <p className="text-xl md:text-2xl font-black number-mono text-primary">
                        {tradingMode === 'REAL' ? '' : '+'}{simProfit.toFixed(1)}{tradingMode === 'REAL' ? ' USDT' : '%'}
                      </p>
                      <p className="text-[9px] font-bold text-white/20 uppercase tracking-tighter">
                        {tradingMode === 'REAL' ? 'Resultado Diário' : 'Banca Simulação'}
                      </p>
                    </div>
                    <div className="p-4 md:p-6 rounded-[2rem] bg-black/40 border border-white/5 space-y-1 group hover:border-accent/20 transition-all">
                      <div className="flex items-center justify-between mb-2">
                        <Database size={14} className="text-accent" />
                        <span className="text-[8px] font-black text-white/30 uppercase">Saldo</span>
                      </div>
                      <p className="text-xl md:text-2xl font-black number-mono">
                        {tradingMode === 'REAL' ? '$' : 'R$'} {simBalance.toFixed(2)}
                      </p>
                      <p className="text-[9px] font-bold text-white/20 uppercase tracking-tighter">
                        {tradingMode === 'REAL' ? 'Saldo Futuros' : 'Disponível'}
                      </p>
                    </div>
                    <div className="p-4 md:p-6 rounded-[2rem] bg-black/40 border border-white/5 space-y-1 group hover:border-blue-500/20 transition-all col-span-2 lg:col-span-1">
                      <div className="flex items-center justify-between mb-2">
                        <Clock size={14} className="text-blue-500" />
                        <span className="text-[8px] font-black text-white/30 uppercase">Próxima Varredura</span>
                      </div>
                      <p className="text-xl md:text-2xl font-black number-mono text-blue-500">
                        {remainingTime}
                      </p>
                      <p className="text-[9px] font-bold text-white/20 uppercase tracking-tighter">
                        Frequência: {scanInterval}m
                      </p>
                    </div>
                  </div>

                  {/* Console Log */}
                  <div className="space-y-4">
                    <div className="flex items-center justify-between px-2">
                      <h4 className="text-[10px] font-black uppercase tracking-widest text-white/40 flex items-center gap-2">
                        <Cpu size={12} /> Console de Atividade
                      </h4>
                      <div className="flex items-center gap-4">
                         {isRefreshing && <RefreshCw size={10} className="text-primary animate-spin" />}
                         <div className="flex items-center gap-1">
                            <div className="w-1 h-1 rounded-full bg-primary" />
                            <span className="text-[8px] font-bold text-white/20 uppercase">Live Stream</span>
                         </div>
                      </div>
                    </div>
                    <div className="bg-black/60 rounded-[2rem] border border-white/5 p-4 md:p-6 h-64 md:h-80 overflow-y-auto font-mono text-[10px] space-y-2 custom-scrollbar relative">
                      {botLogs.length > 0 ? botLogs.map((log, i) => (
                        <div key={i} className="flex gap-3 animate-in slide-in-from-left-2 duration-300">
                          <span className="text-white/20 whitespace-nowrap hidden sm:inline">[{log.timestamp}]</span>
                          <span className={cn(
                            "font-bold",
                            log.type === 'BUY' ? "text-primary" : 
                            log.type === 'SELL' ? "text-accent" : 
                            log.type === 'ERROR' ? "text-destructive" : "text-white/60"
                          )}>
                            {log.message}
                          </span>
                        </div>
                      )) : (
                        <div className="h-full flex flex-col items-center justify-center opacity-20 space-y-4">
                          <Activity size={32} className="animate-pulse" />
                          <p className="text-[10px] font-black uppercase tracking-widest">Aguardando fluxo institucional...</p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-6 md:space-y-8 animate-in slide-in-from-right-4 duration-300">
                  {/* Estratégia de Varredura */}
                  <div className="space-y-6 p-6 rounded-[2rem] bg-primary/5 border border-primary/20 animate-in zoom-in-95 duration-300">
                    <div className="flex items-center justify-between">
                      <div className="space-y-1">
                        <label className="text-[11px] font-black text-primary uppercase tracking-widest flex items-center gap-2">
                          <Zap size={14} /> Modo Sniper Focado
                        </label>
                        <p className="text-[9px] text-white/40 italic">Foque em moedas específicas para análises mais rápidas.</p>
                      </div>
                      <Switch 
                        checked={scanMode === 'FOCUS'}
                        onCheckedChange={(checked) => setScanMode(checked ? 'FOCUS' : 'GLOBAL')}
                        className="data-[state=checked]:bg-primary"
                      />
                    </div>

                    {scanMode === 'FOCUS' && (
                      <div className="space-y-3 animate-in fade-in slide-in-from-top-2">
                        <label className="text-[9px] font-black text-white/30 uppercase tracking-widest">
                          Ativos para Monitorar (máx 5)
                        </label>
                        <Input 
                          placeholder="Ex: BTC, ETH, SOL, AXS"
                          value={focusedAssets}
                          onChange={(e) => setFocusedAssets(e.target.value)}
                          className="bg-black/60 border-primary/20 h-12 rounded-xl text-xs font-mono focus:border-primary transition-all"
                        />
                        <div className="flex gap-2">
                          {focusedAssets.split(',').map(s => s.trim().toUpperCase()).filter(s => s !== '').map((asset, i) => (
                            <span key={i} className="px-2 py-1 bg-primary/20 text-primary text-[8px] font-black rounded-md border border-primary/30">
                              {asset}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Modo de Execução */}
                  <div className="space-y-4">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                      <Globe size={12} /> Ambiente de Execução
                    </label>
                    <div className="grid grid-cols-2 gap-3 p-1.5 bg-black/40 rounded-[2rem] border border-white/5">
                      <button 
                        onClick={() => setTradingMode('TEST')}
                        className={cn(
                          "py-4 rounded-[1.5rem] text-[10px] font-black uppercase transition-all",
                          tradingMode === 'TEST' ? "bg-white/10 text-white shadow-xl" : "text-white/20 hover:text-white/40"
                        )}
                      >
                        🔬 Simulado
                      </button>
                      <button 
                        onClick={() => setTradingMode('REAL')}
                        className={cn(
                          "py-4 rounded-[1.5rem] text-[10px] font-black uppercase transition-all",
                          tradingMode === 'REAL' ? "bg-destructive/20 text-destructive border border-destructive/20" : "text-white/20 hover:text-white/40"
                        )}
                      >
                        🏦 Real (Binance)
                      </button>
                    </div>
                  </div>

                  {/* Risco e Agressividade */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-4">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                        <Shield size={12} /> Risco por Trade (%)
                      </label>
                      <Input 
                        type="number" 
                        min="0.1" 
                        max="20" 
                        step="0.1"
                        value={riskPerTrade}
                        onChange={(e) => setRiskPerTrade(parseFloat(e.target.value))}
                        className="bg-black/40 border-white/10 h-12 rounded-xl text-xs font-mono text-primary"
                      />
                    </div>

                    <div className="space-y-4">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                        <Zap size={12} /> Agressividade (Min Score 50-98)
                      </label>
                      <Input 
                        type="number" 
                        min="50" 
                        max="98" 
                        step="1"
                        value={minScore}
                        onChange={(e) => setMinScore(parseInt(e.target.value))}
                        className="bg-black/40 border-white/10 h-12 rounded-xl text-xs font-mono text-yellow-500"
                      />
                    </div>
                  </div>

                  {/* Limites de Perda e Trades */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-4">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                        <TrendingUp size={12} /> Max Losses Seguidos
                      </label>
                      <Input 
                        type="number" 
                        min="1" 
                        max="20" 
                        step="1"
                        value={maxLosses}
                        onChange={(e) => setMaxLosses(parseInt(e.target.value))}
                        className="bg-black/40 border-white/10 h-12 rounded-xl text-xs font-mono text-destructive"
                      />
                    </div>

                    <div className="space-y-4">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                        <Activity size={12} /> Limite Trades/Dia
                      </label>
                      <Input 
                        type="number" 
                        min="1" 
                        max="100" 
                        step="1"
                        value={maxDailyTrades}
                        onChange={(e) => setMaxDailyTrades(parseInt(e.target.value))}
                        className="bg-black/40 border-white/10 h-12 rounded-xl text-xs font-mono text-blue-400"
                      />
                    </div>
                  </div>

                  {/* Alavancagem e Simultâneos */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-4">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                        <Zap size={12} /> Alavancagem (Leverage x)
                      </label>
                      <Input 
                        type="number" 
                        min="1" 
                        max="50" 
                        step="1"
                        value={leverage}
                        onChange={(e) => setLeverage(parseInt(e.target.value))}
                        className="bg-black/40 border-white/10 h-12 rounded-xl text-xs font-mono text-primary"
                      />
                    </div>

                    <div className="space-y-4">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                        <Bot size={12} /> Máx Trades Simultâneos
                      </label>
                      <Input 
                        type="number" 
                        min="1" 
                        max="10" 
                        step="1"
                        value={maxConcurrentTrades}
                        onChange={(e) => setMaxConcurrentTrades(parseInt(e.target.value))}
                        className="bg-black/40 border-white/10 h-12 rounded-xl text-xs font-mono text-purple-500"
                      />
                    </div>
                  </div>

                  {/* Limite de Margem */}
                  <div className="space-y-4 p-4 rounded-2xl bg-white/[0.02] border border-white/5">
                    <div className="flex justify-between items-center">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                        <Shield className="text-primary" size={12} />
                        Margem Máxima por Trade (% do Saldo)
                      </label>
                      <span className="text-xs font-black text-primary">{maxMarginPct}%</span>
                    </div>
                    <input 
                      type="range" 
                      min="1" 
                      max="50" 
                      step="1"
                      value={maxMarginPct} 
                      onChange={(e) => setMaxMarginPct(parseInt(e.target.value))}
                      className="w-full accent-primary h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer"
                    />
                    <p className="text-[9px] text-white/30 italic">
                      * Limita o depósito (margem) usado em cada operação a {maxMarginPct}% do seu saldo total disponível.
                    </p>
                  </div>

                  {/* Intervalo e Perda Diária */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-4">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                        <Clock size={12} /> Intervalo de Scan (minutos)
                      </label>
                      <Input 
                        type="number" 
                        min="1" 
                        max="240" 
                        step="1"
                        value={scanInterval}
                        onChange={(e) => setScanInterval(parseInt(e.target.value))}
                        className="bg-black/40 border-white/10 h-12 rounded-xl text-xs font-mono text-blue-500"
                      />
                    </div>

                    <div className="space-y-4">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                        <Shield size={12} /> Perda Diária Máx (%)
                      </label>
                      <Input 
                        type="number" 
                        min="0.1" 
                        max="50" 
                        step="0.1"
                        value={dailyLossLimit}
                        onChange={(e) => setDailyLossLimit(parseFloat(e.target.value))}
                        className="bg-black/40 border-white/10 h-12 rounded-xl text-xs font-mono text-orange-500"
                      />
                    </div>
                  </div>

                  {/* ⚠️ AVISOS DE RISCO DINÂMICOS */}
                  {(riskPerTrade > 5 || minScore < 75 || dailyLossLimit > 7) && (
                    <div className="p-4 rounded-2xl bg-orange-500/10 border border-orange-500/20 space-y-2 animate-in fade-in slide-in-from-top-2">
                       <div className="flex items-center gap-2 text-orange-500">
                          <Shield size={14} className="animate-pulse" />
                          <span className="text-[10px] font-black uppercase tracking-widest">Alerta de Alta Exposição</span>
                       </div>
                       <p className="text-[10px] text-white/60 leading-relaxed">
                          Você configurou parâmetros de <b>Agressividade Extrema</b>. Isso pode resultar em perdas rápidas de capital em mercados voláteis. Recomenda-se cautela.
                       </p>
                    </div>
                  )}

                  {/* API Keys */}
                  <div className="space-y-4">
                     <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                          <Key size={12} /> Binance API Key
                        </label>
                        <Input 
                          type="password" 
                          placeholder="Chave de acesso pública..."
                          value={apiKey}
                          onChange={(e) => setApiKey(e.target.value)}
                          className="bg-black/40 border-white/10 h-14 rounded-2xl text-xs font-mono focus:border-primary/50 transition-all"
                        />
                     </div>
                     <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                          <Lock size={12} /> API Secret
                        </label>
                        <Input 
                          type="password" 
                          placeholder="Segredo de acesso privado..."
                          value={apiSecret}
                          onChange={(e) => setApiSecret(e.target.value)}
                          className="bg-black/40 border-white/10 h-14 rounded-2xl text-xs font-mono focus:border-primary/50 transition-all"
                        />
                     </div>
                  </div>

                  {/* ⚖️ DISCLAIMER / ISENÇÃO DE RESPONSABILIDADE */}
                  <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 space-y-2">
                    <p className="text-[8px] font-black text-white/20 uppercase tracking-widest flex items-center gap-2">
                       ⚖️ Termos e Isenção de Responsabilidade
                    </p>
                    <p className="text-[9px] text-white/30 leading-tight">
                       O Alpha Spark Scan e o bot Bebel são ferramentas de auxílio à decisão baseadas em algoritmos técnicos. O mercado de criptoativos é de alto risco. Resultados passados não garantem lucros futuros. O usuário é o único responsável por suas chaves API, fundos e decisões de execução.
                    </p>
                  </div>

                  <Button 
                    onClick={saveConfig}
                    className="w-full h-16 rounded-[2rem] bg-primary text-black font-black uppercase tracking-widest shadow-lg shadow-primary/20 hover:scale-[1.01] active:scale-95 transition-all"
                  >
                    Eu aceito os riscos e desejo Aplicar
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

