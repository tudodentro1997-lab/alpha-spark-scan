import React, { useState, useEffect } from 'react';
import { 
  Bot, Shield, Zap, Globe, Key, Lock, 
  TrendingUp, Activity, Clock, X, AlertTriangle,
  Brain, RefreshCw, Undo2, Award, Cpu, CheckCircle2, Play, Send
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { authFetch } from '@/lib/exchange-hub-api';
import { getUserFacingErrorMessage } from '@/lib/public-messages';
import { TelegramDestinationsSettings } from '@/components/TelegramDestinationsSettings';

interface BrainStatus {
  enabled?: boolean;
  familyMultipliers?: Record<string, number>;
  familyCaps?: Record<string, number>;
  metrics?: {
    sandboxWinRate?: number;
    sandboxProfitFactor?: number;
    sandboxTotalTrades?: number;
    lastOptimizationAt?: number | string;
  };
}

export const TradingBotSettings = ({ onStatusChange }: { onStatusChange?: (active: boolean) => void }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isBotActive, setIsBotActive] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [tradingMode, setTradingMode] = useState<'TEST' | 'REAL'>('TEST');
  const [riskPerTrade, setRiskPerTrade] = useState(2);
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [activeExchanges, setActiveExchanges] = useState<string[]>(['binance', 'bybit', 'okx']);

  // Novas Configurações de Risco
  const [maxLosses, setMaxLosses] = useState(3);
  const [maxDailyTrades, setMaxDailyTrades] = useState(5);
  const [minScore, setMinScore] = useState(85);
  const [dailyLossLimit, setDailyLossLimit] = useState(3);
  const [leverage, setLeverage] = useState(3);
  const [maxConcurrentTrades, setMaxConcurrentTrades] = useState(2);
  const [maxMarginPct, setMaxMarginPct] = useState(10);
  const [scanInterval, setScanInterval] = useState(15);
  const [marginType, setMarginType] = useState<'ISOLATED' | 'CROSSED'>('ISOLATED');
  const [weeklyLossLimit, setWeeklyLossLimit] = useState(8);
  const [isKillSwitchPending, setIsKillSwitchPending] = useState(false);

  // Diretrizes de Risco & Perfis Elite (Fase 4.2)
  const [tradingProfile, setTradingProfile] = useState<'CONSERVATIVE' | 'MODERATE' | 'AGGRESSIVE' | 'SNIPER'>('MODERATE');
  const [modifySlTpAuto, setModifySlTpAuto] = useState<boolean>(true);

  // Cérebro Adaptativo (IA - Fase 5)
  const [activeTab, setActiveTab] = useState<'settings' | 'brain' | 'telegram'>('settings');
  const [brainStatus, setBrainStatus] = useState<BrainStatus | null>(null);
  const [isBrainLoading, setIsBrainLoading] = useState(false);
  const [isTriggeringBrain, setIsTriggeringBrain] = useState(false);
  const [isResettingBrain, setIsResettingBrain] = useState(false);
  const [isTogglingBrain, setIsTogglingBrain] = useState(false);


  // Modo de Varredura
  const [scanMode, setScanMode] = useState<'GLOBAL' | 'FOCUS'>('GLOBAL');
  const [focusedAssets, setFocusedAssets] = useState<string>('');
  useEffect(() => {
    const fetchInitialStatus = async () => {
      try {
        const [statusRes, schedRes, riskRes] = await Promise.all([
          authFetch('/api/bot/status'),
          authFetch('/api/bot/scheduler'),
          authFetch('/api/bot/risk')
        ]);
        const statusData = await statusRes.json();
        const schedData = await schedRes.json();
        const riskData = await riskRes.json();
        
        if (statusData.success) {
          setIsBotActive(statusData.active);
          if (statusData.hasApiKey) {
            setApiKey('****************');
          }
          if (statusData.hasApiSecret) setApiSecret('****************');
          
          if (statusData.scanConfig) {
            setScanMode(statusData.scanConfig.mode || 'GLOBAL');
            setFocusedAssets((statusData.scanConfig.focusedAssets || []).join(', '));
          }

          if (statusData.activeExchanges) {
            const val = statusData.activeExchanges;
            if (val === 'all' || val === 'todas' || val === 'todos') {
              setActiveExchanges(['binance', 'bybit', 'okx']);
            } else if (Array.isArray(val)) {
              setActiveExchanges(val.map((v: unknown) => String(v).toLowerCase().trim()));
            } else if (typeof val === 'string') {
              if (val.includes(',')) {
                setActiveExchanges(val.split(',').map((v) => v.toLowerCase().trim()).filter(Boolean));
              } else {
                setActiveExchanges([val.toLowerCase().trim()]);
              }
            }
          }

          if (statusData.tradingProfile) {
            setTradingProfile(statusData.tradingProfile.toUpperCase() as typeof tradingProfile);
          }
          if (statusData.modifySlTpAuto !== undefined) {
            setModifySlTpAuto(statusData.modifySlTpAuto === true || statusData.modifySlTpAuto === 'true');
          }
        }
        if (schedData.success) {
          setScanInterval(schedData.interval);
        }
        if (riskData.success && riskData.limits) {
          setMaxLosses(riskData.limits.maxConsecutiveLosses);
          setMaxDailyTrades(riskData.limits.maxTradesPerDay);
          setDailyLossLimit(riskData.limits.dailyLossLimitPct);
          setMinScore(riskData.limits.MIN_SCORE_ENTRY || 85);
          setLeverage(riskData.limits.leverage || 3);
          setMaxConcurrentTrades(riskData.limits.maxConcurrentTrades || 2);
          setMaxMarginPct(riskData.limits.maxMarginPctPerTrade || 10);
          setMarginType(riskData.limits.marginType || 'ISOLATED');
          if (riskData.limits.weeklyLossLimitPct) setWeeklyLossLimit(riskData.limits.weeklyLossLimitPct);
        }
      } catch (e) { 
        console.error("Erro ao carregar status de configuração do Nexus", e); 
      }
    };

    fetchInitialStatus();

    const savedMode = localStorage.getItem('alpha_bot_mode') as 'TEST' | 'REAL' || 'TEST';
    const savedRisk = parseInt(localStorage.getItem('alpha_bot_risk') || '2');
    setTradingMode(savedMode);
    setRiskPerTrade(savedRisk);
  }, []);

  const fetchBrainStatus = async () => {
    setIsBrainLoading(true);
    try {
      const res = await authFetch('/api/bot/adaptive-brain');
      const data = await res.json();
      if (data.success && data.status) {
        setBrainStatus(data.status);
      }
    } catch (err) {
      console.error("Erro ao obter status do cérebro adaptativo", err);
    } finally {
      setIsBrainLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchBrainStatus();
    }
  }, [isOpen]);

  const handleToggleBrain = async (checked: boolean) => {
    setIsTogglingBrain(true);
    try {
      const res = await authFetch('/api/bot/adaptive-brain/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: checked })
      });
      const data = await res.json();
      if (data.success && data.status) {
        setBrainStatus(data.status);
        if (checked) {
          toast.success('🧠 Cérebro Adaptativo ativado!', {
            description: 'O Nexus calibrará os pesos com base em trades reais.'
          });
        } else {
          toast.info('🧠 Autoaprendizado da IA pausado.', {
            description: 'O Nexus passará a utilizar os multiplicadores padrão.'
          });
        }
      } else {
        toast.error('Erro ao alterar status do Cérebro Adaptativo');
      }
    } catch (e) {
      toast.error('Erro de conexão ao alterar status do Cérebro Adaptativo');
    } finally {
      setIsTogglingBrain(false);
    }
  };

  const handleTriggerOptimization = async () => {
    setIsTriggeringBrain(true);
    toast.info('🧠 Iniciando sintonização e replay de Sandbox...', {
      description: 'Isso recalculará os pesos e avaliará os últimos 15 dias.'
    });
    try {
      const res = await authFetch('/api/bot/adaptive-brain/trigger', {
        method: 'POST'
      });
      const data = await res.json();
      if (data.success && data.status) {
        setBrainStatus(data.status);
        toast.success('🧠 Calibragem adaptativa otimizada e aprovada!', {
          description: `Sandbox PF: ${(data.status.metrics?.sandboxProfitFactor || 0).toFixed(2)} | Win Rate: ${(data.status.metrics?.sandboxWinRate || 0).toFixed(1)}%`
        });
      } else {
        toast.error('❌ Calibragem adaptativa rejeitada', {
          description: data.message || 'Desempenho abaixo do limiar de segurança.'
        });
      }
    } catch (e) {
      toast.error('Erro ao disparar otimização do cérebro adaptativo');
    } finally {
      setIsTriggeringBrain(false);
    }
  };

  const handleResetBrain = async () => {
    if (!confirm('⚠️ RESTAURAR FÁBRICA: Isso apagará todas as otimizações acumuladas e retornará todos os pesos para 1.0.\n\nConfirmar restauração?')) return;
    setIsResettingBrain(true);
    try {
      const res = await authFetch('/api/bot/adaptive-brain/reset', {
        method: 'POST'
      });
      const data = await res.json();
      if (data.success && data.status) {
        setBrainStatus(data.status);
        toast.warning('🧠 Calibragem de fábrica restaurada!', {
          description: 'Todos os multiplicadores e caps foram redefinidos.'
        });
      } else {
        toast.error('Erro ao restaurar calibragem de fábrica');
      }
    } catch (e) {
      toast.error('Erro de conexão ao restaurar calibragem');
    } finally {
      setIsResettingBrain(false);
    }
  };

  const handleToggleBot = async (checked: boolean) => {
    setIsPending(true);
    const originalState = isBotActive;
    setIsBotActive(checked);

    try {
      const res = await authFetch('/api/bot/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: checked })
      });
      const data = await res.json();
      
      if (data.success) {
        onStatusChange?.(checked);
        if (checked) {
          toast.success('🤖 Automação NEXUS ATIVADA!', {
            description: `Vigiando o mercado em modo ${tradingMode}.`,
          });
        } else {
          toast.info('🤖 Automação desativada.', {
            description: 'O Nexus não executará novos trades.',
          });
        }
      } else {
        throw new Error(data.message || data.error || "Falha no servidor");
      }
    } catch (e) {
      setIsBotActive(originalState);
      toast.error(getUserFacingErrorMessage(e, "Não foi possível alterar o estado do bot. Confira a conexão e tente novamente."));
    } finally {
      setIsPending(false);
    }
  };

  const saveConfig = async () => {
    try {
      const response = await authFetch('/api/bot/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          mode: tradingMode, 
          risk: riskPerTrade,
          apiKey: apiKey,
          apiSecret: apiSecret,
          scanInterval: scanInterval,
          activeExchanges: activeExchanges,
          tradingProfile: tradingProfile,
          modifySlTpAuto: modifySlTpAuto,
          riskConfig: {
            MAX_CONSECUTIVE_LOSSES: maxLosses,
            MAX_TRADES_PER_DAY: maxDailyTrades,
            DAILY_LOSS_LIMIT_PCT: dailyLossLimit,
            WEEKLY_LOSS_LIMIT_PCT: weeklyLossLimit,
            MIN_SCORE_ENTRY: minScore,
            leverage: Math.min(leverage, 20),
            maxConcurrentTrades: maxConcurrentTrades,
            MAX_MARGIN_PCT_PER_TRADE: maxMarginPct,
            marginType: marginType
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
        if (data.syncQueued) {
          toast.info('Sincronizacao da exchange iniciada.', {
            description: 'Os parâmetros foram salvos. Verifique a conexão da exchange antes de ativar o bot.'
          });
        } else {
          toast.success(`Parâmetros aplicados com sucesso! Modo ${tradingMode} ativo.`);
        }
        setIsOpen(false);
      } else {
        toast.error(getUserFacingErrorMessage(data.error || data.message, "Não foi possível salvar as configurações. Confira os dados e tente novamente."));
      }
    } catch (err) {
      toast.error(getUserFacingErrorMessage(err, "Não foi possível sincronizar as configurações. Confira a conexão e tente novamente."));
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <button
          className={cn(
            "relative px-4 py-2.5 rounded-2xl border transition-all flex items-center gap-3 group overflow-hidden backdrop-blur-xl",
            isBotActive
              ? "bg-gradient-to-r from-primary/15 via-accent/10 to-primary/15 border-primary/40 text-primary shadow-[0_0_25px_rgba(0,255,156,0.25)]"
              : "bg-white/5 border-white/10 text-white/40 hover:bg-white/10 hover:text-white hover:border-white/20"
          )}
        >
          {/* Scan line on active */}
          {isBotActive && (
            <span className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-primary to-transparent animate-nexus-scan" />
          )}

          {/* Animated core */}
          <span className="relative h-5 w-5 shrink-0">
            {isBotActive && (
              <span className="absolute inset-0 rounded-full border border-primary/40 animate-nexus-spin-slow">
                <span className="absolute -top-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-primary shadow-[0_0_6px_hsl(var(--primary))]" />
              </span>
            )}
            <span
              className={cn(
                "absolute inset-1 rounded-full flex items-center justify-center",
                isBotActive
                  ? "bg-gradient-to-br from-primary to-accent shadow-[0_0_12px_hsl(var(--primary)/0.6)] animate-pulse-glow"
                  : "bg-white/10"
              )}
            >
              <Bot size={10} className={isBotActive ? "text-black" : "text-white/40"} />
            </span>
          </span>

          <span className="text-[10px] font-black uppercase tracking-widest hidden lg:inline">
            {isBotActive ? "Nexus ON" : "Nexus OFF"}
          </span>

          {isBotActive && (
            <span className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000" />
          )}
        </button>
      </DialogTrigger>

      <DialogContent className="p-0 border-none bg-transparent shadow-none max-w-5xl w-[95vw] h-auto overflow-visible focus:outline-none [&>button]:hidden">
        <div className="bg-[#0D1117] border border-white/10 rounded-[2.5rem] shadow-[0_0_100px_rgba(0,0,0,0.8)] overflow-hidden flex flex-col max-h-[90vh]">
          
          {/* Header Fixo com Switch Ligar/Desligar */}
          <div className="p-6 md:p-8 bg-black/40 border-b border-white/5 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-primary/20 flex items-center justify-center text-primary shadow-[0_0_20px_rgba(0,255,156,0.1)]">
                <Bot size={28} />
              </div>
              <div>
                <h3 className="text-base md:text-xl font-black uppercase tracking-tight flex items-center gap-2">
                  Parâmetros de Operação Nexus
                  {isBotActive && <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />}
                </h3>
                <p className="text-[9px] md:text-[10px] text-white/40 font-medium italic mt-0.5">
                  Ajuste a agressividade, gestão de capital e credenciais da automação.
                </p>
              </div>
            </div>

            {/* Power Switch e Botão Fechar Customizado */}
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 bg-white/5 px-3 py-1.5 rounded-xl border border-white/5">
                <span className={cn(
                  "text-[9px] font-black uppercase tracking-widest transition-all",
                  isBotActive ? "text-primary" : "text-white/30"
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

              <button
                onClick={() => setIsOpen(false)}
                className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 text-white/40 hover:text-white flex items-center justify-center transition-all border border-white/5"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Corpo Principal de Parâmetros */}
          <div className="flex-1 overflow-y-auto p-6 md:p-8 space-y-6 custom-scrollbar">
            
            {/* Abas de Navegação Premium */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1 bg-black/60 rounded-2xl border border-white/5 mb-2">
              <button 
                onClick={() => setActiveTab('settings')}
                className={cn(
                  "py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                  activeTab === 'settings' 
                    ? "bg-white/10 text-white shadow-xl border border-white/5" 
                    : "text-white/30 hover:text-white/50 hover:bg-white/[0.02]"
                )}
              >
                <Shield size={12} /> Parâmetros de Risco
              </button>
              <button
                onClick={() => setActiveTab('telegram')}
                className={cn(
                  "py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                  activeTab === 'telegram'
                    ? "bg-[var(--ads-gold)] text-black shadow-xl border border-[var(--ads-gold)]"
                    : "text-white/30 hover:text-white/50 hover:bg-white/[0.02]"
                )}
              >
                <Send size={12} /> Destinos Telegram
              </button>
              <button 
                onClick={() => setActiveTab('brain')}
                className={cn(
                  "py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2 relative overflow-hidden",
                  activeTab === 'brain' 
                    ? "bg-gradient-to-r from-primary/20 to-accent/20 text-primary shadow-xl border border-primary/20" 
                    : "text-white/30 hover:text-white/50 hover:bg-white/[0.02]"
                )}
              >
                <Brain size={12} className={activeTab === 'brain' ? "text-primary animate-pulse" : ""} /> 
                Cérebro Adaptativo (IA)
                {brainStatus?.enabled && (
                  <span className="absolute top-1.5 right-1.5 flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
                  </span>
                )}
              </button>
            </div>

            {activeTab === 'telegram' ? (
              <TelegramDestinationsSettings />
            ) : activeTab === 'settings' ? (
              <div className="space-y-6">
                {/* Estratégia de Varredura */}
                <div className="space-y-4 p-5 rounded-[2rem] bg-primary/5 border border-primary/20">
                  <div className="flex items-center justify-between">
                    <div className="space-y-1">
                      <label className="text-[11px] font-black text-primary uppercase tracking-widest flex items-center gap-2">
                        <Zap size={14} /> Modo Sniper Focado
                      </label>
                      <p className="text-[9px] text-white/40 italic">Foque em moedas específicas para análises exclusivas e mais rápidas.</p>
                    </div>
                    <Switch 
                      checked={scanMode === 'FOCUS'}
                      onCheckedChange={(checked) => setScanMode(checked ? 'FOCUS' : 'GLOBAL')}
                      className="data-[state=checked]:bg-primary"
                    />
                  </div>

                  {scanMode === 'FOCUS' && (
                    <div className="space-y-3 pt-2">
                      <label className="text-[9px] font-black text-white/30 uppercase tracking-widest">
                        Ativos para Monitorar (separados por vírgula)
                      </label>
                      <Input 
                        placeholder="Ex: BTC, ETH, SOL, PEPE, WIF"
                        value={focusedAssets}
                        onChange={(e) => setFocusedAssets(e.target.value)}
                        className="bg-black/60 border-primary/20 h-12 rounded-xl text-xs font-mono focus:border-primary transition-all text-white"
                      />
                      <div className="flex gap-1.5 flex-wrap">
                        {focusedAssets.split(',').map(s => s.trim().toUpperCase()).filter(s => s !== '').map((asset, i) => (
                          <span key={i} className="px-2 py-0.5 bg-primary/20 text-primary text-[9px] font-black rounded-md border border-primary/30">
                            {asset}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Ambiente de Execução */}
                <div className="space-y-3">
                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                    <Globe size={12} /> Ambiente de Execução
                  </label>
                  <div className="grid grid-cols-2 gap-3 p-1.5 bg-black/40 rounded-[2rem] border border-white/5">
                    <button 
                      onClick={() => setTradingMode('TEST')}
                      className={cn(
                        "py-3.5 rounded-[1.5rem] text-[10px] font-black uppercase transition-all",
                        tradingMode === 'TEST' ? "bg-white/10 text-white shadow-xl" : "text-white/20 hover:text-white/40"
                      )}
                    >
                      🔬 Conta de Simulação
                    </button>
                    <button 
                      onClick={() => setTradingMode('REAL')}
                      className={cn(
                        "py-3.5 rounded-[1.5rem] text-[10px] font-black uppercase transition-all",
                        tradingMode === 'REAL' ? "bg-destructive/20 text-destructive border border-destructive/20" : "text-white/20 hover:text-white/40"
                      )}
                    >
                      🏦 Conta Real (Binance)
                    </button>
                  </div>
                </div>

                {/* Corretoras Ativas (Exchanges) */}
                <div className="space-y-3">
                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                    <Globe size={12} /> Corretoras Ativas (Exchanges)
                  </label>
                  <div className="grid grid-cols-4 gap-2 p-1.5 bg-black/40 rounded-[2rem] border border-white/5">
                    <button 
                      onClick={() => setActiveExchanges(['binance', 'bybit', 'okx'])}
                      className={cn(
                        "py-2.5 rounded-[1.5rem] text-[9px] font-black uppercase transition-all",
                        activeExchanges.length === 3 ? "bg-white/10 text-white shadow-xl" : "text-white/20 hover:text-white/40"
                      )}
                    >
                      🌐 Todas
                    </button>
                    <button 
                      onClick={() => {
                        if (activeExchanges.includes('binance')) {
                          if (activeExchanges.length > 1) {
                            setActiveExchanges(activeExchanges.filter(e => e !== 'binance'));
                          }
                        } else {
                          setActiveExchanges([...activeExchanges, 'binance']);
                        }
                      }}
                      className={cn(
                        "py-2.5 rounded-[1.5rem] text-[9px] font-black uppercase transition-all",
                        activeExchanges.includes('binance') ? "bg-yellow-500/20 text-yellow-500 border border-yellow-500/20" : "text-white/20 hover:text-white/40"
                      )}
                    >
                      🏦 Binance
                    </button>
                    <button 
                      onClick={() => {
                        if (activeExchanges.includes('bybit')) {
                          if (activeExchanges.length > 1) {
                            setActiveExchanges(activeExchanges.filter(e => e !== 'bybit'));
                          }
                        } else {
                          setActiveExchanges([...activeExchanges, 'bybit']);
                        }
                      }}
                      className={cn(
                        "py-2.5 rounded-[1.5rem] text-[9px] font-black uppercase transition-all",
                        activeExchanges.includes('bybit') ? "bg-orange-500/20 text-orange-400 border border-orange-500/25" : "text-white/20 hover:text-white/40"
                      )}
                    >
                      📈 Bybit
                    </button>
                    <button 
                      onClick={() => {
                        if (activeExchanges.includes('okx')) {
                          if (activeExchanges.length > 1) {
                            setActiveExchanges(activeExchanges.filter(e => e !== 'okx'));
                          }
                        } else {
                          setActiveExchanges([...activeExchanges, 'okx']);
                        }
                      }}
                      className={cn(
                        "py-2.5 rounded-[1.5rem] text-[9px] font-black uppercase transition-all",
                        activeExchanges.includes('okx') ? "bg-blue-500/20 text-blue-400 border border-blue-500/25" : "text-white/20 hover:text-white/40"
                      )}
                    >
                      💱 OKX
                    </button>
                  </div>
                  <p className="text-[8px] text-white/25 italic">
                    * Selecione quais corretoras o Nexus deve monitorar e operar fisicamente em tempo real.
                  </p>
                </div>

                {/* 🛡️ DIRETRIZES DE RISCO & PERSONALIDADE DO BOT (Fase 4.2) */}
                <div className="space-y-4 pt-2 border-t border-white/5">
                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                    <Shield size={12} className="text-primary" /> Perfil de Risco (Personalidade do Nexus)
                  </label>
                  
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    {/* CONSERVATIVE */}
                    <button 
                      onClick={() => setTradingProfile('CONSERVATIVE')}
                      className={cn(
                        "p-3 rounded-2xl border text-left flex flex-col justify-between transition-all duration-300 relative overflow-hidden h-[95px]",
                        tradingProfile === 'CONSERVATIVE' 
                          ? "bg-success/15 border-success/40 shadow-[0_0_15px_rgba(34,197,94,0.15)]" 
                          : "bg-black/45 border-white/5 hover:border-white/10"
                      )}
                    >
                      <div>
                        <p className={cn("text-[10px] font-black uppercase tracking-wider", tradingProfile === 'CONSERVATIVE' ? "text-success" : "text-white/60")}>Conservador 🛡️</p>
                        <p className="text-[8px] text-white/35 leading-tight mt-1">Alavancagem 5x máx, risco 0.5x, SL BE curto.</p>
                      </div>
                      <span className="text-[9px] font-black number-mono text-white/30">Min: 80%</span>
                    </button>

                    {/* MODERATE */}
                    <button 
                      onClick={() => setTradingProfile('MODERATE')}
                      className={cn(
                        "p-3 rounded-2xl border text-left flex flex-col justify-between transition-all duration-300 relative overflow-hidden h-[95px]",
                        tradingProfile === 'MODERATE' 
                          ? "bg-primary/15 border-primary/40 shadow-[0_0_15px_rgba(0,176,255,0.15)]" 
                          : "bg-black/45 border-white/5 hover:border-white/10"
                      )}
                    >
                      <div>
                        <p className={cn("text-[10px] font-black uppercase tracking-wider", tradingProfile === 'MODERATE' ? "text-primary" : "text-white/60")}>Moderado ⚖️</p>
                        <p className="text-[8px] text-white/35 leading-tight mt-1">Equilíbrio perfeito de sizing, BE e parciais.</p>
                      </div>
                      <span className="text-[9px] font-black number-mono text-white/30">Min: 75%</span>
                    </button>

                    {/* AGGRESSIVE */}
                    <button 
                      onClick={() => setTradingProfile('AGGRESSIVE')}
                      className={cn(
                        "p-3 rounded-2xl border text-left flex flex-col justify-between transition-all duration-300 relative overflow-hidden h-[95px]",
                        tradingProfile === 'AGGRESSIVE' 
                          ? "bg-orange-500/15 border-orange-500/40 shadow-[0_0_15px_rgba(249,115,22,0.15)]" 
                          : "bg-black/45 border-white/5 hover:border-white/10"
                      )}
                    >
                      <div>
                        <p className={cn("text-[10px] font-black uppercase tracking-wider", tradingProfile === 'AGGRESSIVE' ? "text-orange-400" : "text-white/60")}>Agressivo 🔥</p>
                        <p className="text-[8px] text-white/35 leading-tight mt-1">Alavancagem 20x máx, risco 1.5x, alvos estendidos.</p>
                      </div>
                      <span className="text-[9px] font-black number-mono text-white/30">Min: 70%</span>
                    </button>

                    {/* SNIPER */}
                    <button 
                      onClick={() => setTradingProfile('SNIPER')}
                      className={cn(
                        "p-3 rounded-2xl border text-left flex flex-col justify-between transition-all duration-300 relative overflow-hidden h-[95px]",
                        tradingProfile === 'SNIPER' 
                          ? "bg-accent/15 border-accent/40 shadow-[0_0_15px_rgba(168,85,247,0.15)]" 
                          : "bg-black/45 border-white/5 hover:border-white/10"
                      )}
                    >
                      <div>
                        <p className={cn("text-[10px] font-black uppercase tracking-wider", tradingProfile === 'SNIPER' ? "text-accent" : "text-white/60")}>Sniper 🎯</p>
                        <p className="text-[8px] text-white/35 leading-tight mt-1">Rigor extremo, máx 1 trade ativo, score mínimo 88.</p>
                      </div>
                      <span className="text-[9px] font-black number-mono text-white/30">Min: 88%</span>
                    </button>
                  </div>
                </div>

                {/* 🛡️ SWITCH TRAVA FÍSICA VS VIRTUAL */}
                <div className="space-y-4 pt-2">
                  <div className="p-4 rounded-[2rem] bg-black/40 border border-white/5 flex items-center justify-between">
                    <div className="space-y-1 pr-4">
                      <label className="text-[11px] font-black text-white uppercase tracking-widest flex items-center gap-2">
                        <Activity size={14} className="text-[#00FF9C]" /> Trava Virtual (Shadow Protection)
                      </label>
                      <p className="text-[9px] text-white/40 leading-normal">
                        {modifySlTpAuto 
                          ? "🛡️ Shadow Protection Ativa: O bot gerenciará stops na memória síncrona, sem expor os níveis no livro físico da corretora (protegido contra stop-hunting)." 
                          : "🏦 Trava Física Ativa: As ordens de SL e TPs serão enviadas de forma real para a exchange."}
                      </p>
                    </div>
                    <Switch 
                      checked={modifySlTpAuto}
                      onCheckedChange={(checked) => setModifySlTpAuto(checked)}
                      className="data-[state=checked]:bg-[#00FF9C]"
                    />
                  </div>
                </div>

                {/* Risco e Agressividade */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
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

                  <div className="space-y-2">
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
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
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

                  <div className="space-y-2">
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
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                      <Zap size={12} /> Alavancagem (Leverage x)
                    </label>
                    <Input 
                      type="number" 
                      min="1" 
                      max="20" 
                      step="1"
                      value={leverage}
                      onChange={(e) => setLeverage(Math.min(parseInt(e.target.value) || 1, 20))}
                      className="bg-black/40 border-white/10 h-12 rounded-xl text-xs font-mono text-primary"
                    />
                    <p className="text-[8px] text-white/25 italic">Máximo: 20x</p>
                  </div>

                  <div className="space-y-2">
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
                <div className="space-y-3 p-4 rounded-2xl bg-white/[0.02] border border-white/5">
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
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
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

                  <div className="space-y-2">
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

                {/* Perda Semanal + Tipo de Margem */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                      <Shield size={12} /> Perda Semanal Máx (%)
                    </label>
                    <Input 
                      type="number" 
                      min="1" 
                      max="50" 
                      step="0.5"
                      value={weeklyLossLimit}
                      onChange={(e) => setWeeklyLossLimit(parseFloat(e.target.value))}
                      className="bg-black/40 border-white/10 h-12 rounded-xl text-xs font-mono text-red-400"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                      <Shield size={12} /> Tipo de Margem
                    </label>
                    <div className="grid grid-cols-2 gap-2 p-1 bg-black/40 rounded-xl border border-white/5">
                      <button 
                        onClick={() => setMarginType('ISOLATED')}
                        className={cn(
                          "py-2.5 rounded-lg text-[9px] font-black uppercase transition-all",
                          marginType === 'ISOLATED' ? "bg-primary/20 text-primary border border-primary/30" : "text-white/20 hover:text-white/40"
                        )}
                      >
                        🔒 Isolada
                      </button>
                      <button 
                        onClick={() => setMarginType('CROSSED')}
                        className={cn(
                          "py-2.5 rounded-lg text-[9px] font-black uppercase transition-all",
                          marginType === 'CROSSED' ? "bg-orange-500/20 text-orange-400 border border-orange-500/30" : "text-white/20 hover:text-white/40"
                        )}
                      >
                        ⚡ Cruzada
                      </button>
                    </div>
                    <p className="text-[8px] text-white/25 italic">
                      {marginType === 'ISOLATED' ? 'Cada posição usa margem separada (mais seguro).' : '⚠️ Margem compartilhada — liquidação pode afetar todas posições.'}
                    </p>
                  </div>
                </div>

                {/* API Keys */}
                <div className="space-y-4 pt-2 border-t border-white/5">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                      <Key size={12} /> Binance API Key
                    </label>
                    <Input 
                      type="password" 
                      placeholder="Chave de acesso pública..."
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      className="bg-black/40 border-white/10 h-12 rounded-xl text-xs font-mono focus:border-primary/50 transition-all text-white"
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
                      className="bg-black/40 border-white/10 h-12 rounded-xl text-xs font-mono focus:border-primary/50 transition-all text-white"
                    />
                  </div>
                </div>

                <Button 
                  onClick={saveConfig}
                  className="w-full h-14 rounded-2xl bg-primary text-black font-black uppercase tracking-widest shadow-lg shadow-primary/20 hover:scale-[1.01] active:scale-95 transition-all mt-4"
                >
                  Aplicar Parâmetros
                </Button>

                {/* 🚨 KILL SWITCH */}
                <div className="pt-4 border-t border-white/5">
                  <Button 
                    onClick={async () => {
                      if (!confirm('Pausar o bot e solicitar o fechamento das posições REAL de futuros globais rastreadas pelo Nexus? Posições não rastreadas e contas pessoais não estão incluídas.')) return;
                      setIsKillSwitchPending(true);
                      try {
                        const res = await authFetch('/api/bot/emergency-close-all', { method: 'POST' });
                        const data = await res.json();
                        if (data.botPaused === true) {
                          setIsBotActive(false);
                          onStatusChange?.(false);
                        }
                        if (data.scope === 'TRACKED_GLOBAL_FUTURES_ONLY') {
                          toast.error(data.success ? 'Fechamento coordenado concluído' : 'Fechamento não confirmado para todas as posições rastreadas', {
                            description: `${data.positionsClosed} zeradas, ${data.unresolved} pendentes. Posições não rastreadas não foram verificadas.`,
                            duration: 10000,
                          });
                        } else {
                          toast.error(`Erro: ${data.error}`);
                        }
                      } catch (e) {
                        toast.error('Falha ao acionar kill switch.');
                      } finally {
                        setIsKillSwitchPending(false);
                      }
                    }}
                    disabled={isKillSwitchPending}
                    variant="destructive"
                    className="w-full h-12 rounded-2xl bg-red-600/20 border border-red-500/40 text-red-400 font-black uppercase tracking-widest hover:bg-red-600/40 hover:text-red-300 transition-all flex items-center justify-center gap-2"
                  >
                    <AlertTriangle size={16} />
                    {isKillSwitchPending ? 'Verificando posições...' : 'Fechamento de emergência'}
                  </Button>
                  <p className="text-[8px] text-red-400/40 text-center mt-1 italic">
                    Somente futuros globais rastreados pelo Nexus.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {isBrainLoading && !brainStatus ? (
                  <div className="flex flex-col items-center justify-center py-20 gap-4">
                    <Brain className="text-primary animate-pulse w-12 h-12" />
                    <p className="text-xs text-white/40 tracking-widest uppercase font-black animate-pulse">Sincronizando Rede Neural...</p>
                  </div>
                ) : (
                  <>
                    {/* Painel Córtex AI Status */}
                    <div className="p-6 rounded-[2rem] bg-black/40 border border-white/5 space-y-4 relative overflow-hidden">
                      <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full blur-3xl pointer-events-none" />
                      
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Cpu size={16} className="text-primary" />
                            <h4 className="text-sm font-black text-white uppercase tracking-wider">NEXUS CÓRTEX AI</h4>
                          </div>
                          <p className="text-[10px] text-white/40 italic max-w-md">
                            Otimizador Dinâmico Estocástico. Recalcula multiplicadores e limites com base em trades e sinais passados.
                          </p>
                        </div>
                        
                        <div className="flex items-center gap-3 bg-white/5 px-4 py-2 rounded-2xl border border-white/5 shrink-0 self-start md:self-auto">
                          <span className={cn(
                            "text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-1.5",
                            brainStatus?.enabled ? "text-primary" : "text-white/30"
                          )}>
                            {brainStatus?.enabled ? (
                              <>
                                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                                Modo Ativo
                              </>
                            ) : (
                              <>
                                <span className="w-1.5 h-1.5 rounded-full bg-white/20" />
                                Modo Estático
                              </>
                            )}
                          </span>
                          <Switch 
                            checked={brainStatus?.enabled || false}
                            onCheckedChange={handleToggleBrain}
                            disabled={isTogglingBrain}
                            className="data-[state=checked]:bg-primary"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Multiplicadores e Desvios de IA */}
                    <div className="space-y-3">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                        <Award size={12} className="text-primary" /> Multiplicadores de Peso e Sensibilidade
                      </label>
                      
                      <div className="space-y-3.5">
                        {[
                          {
                            key: 'structure',
                            label: 'Estrutura de Mercado',
                            desc: 'Mapeamento SMC, Swing Points, BOS e CHoCH',
                            factoryCap: 30
                          },
                          {
                            key: 'location',
                            label: 'Zonas de Localização',
                            desc: 'Order Blocks, FVG e Zonas de Oferta/Demanda',
                            factoryCap: 16
                          },
                          {
                            key: 'flow',
                            label: 'Pressão de Fluxo',
                            desc: 'Mapeamento de Volume, Delta e Agressão de Mercado',
                            factoryCap: 14
                          },
                          {
                            key: 'momentum',
                            label: 'Aceleração de Momento',
                            desc: 'Indicadores rápidos, exaustões e divergências (RSI/MACD)',
                            factoryCap: 18
                          },
                          {
                            key: 'htf',
                            label: 'Timeframes Maiores (HTF)',
                            desc: 'Confluência de tendência em tempos macro (H4/D1)',
                            factoryCap: 18
                          }
                        ].map((family) => {
                          const multiplier = brainStatus?.familyMultipliers?.[family.key] ?? 1.0;
                          const cap = brainStatus?.familyCaps?.[family.key] ?? family.factoryCap;
                          
                          return (
                            <div key={family.key} className="p-4 rounded-2xl bg-black/40 border border-white/5 space-y-3 relative overflow-hidden group">
                              <div className="flex justify-between items-start">
                                <div className="space-y-0.5">
                                  <h5 className="text-[11px] font-black text-white uppercase tracking-wide flex items-center gap-1.5">
                                    {family.label}
                                    <span className="text-[9px] text-white/30 font-medium font-mono uppercase">
                                      (Base Cap: {family.factoryCap})
                                    </span>
                                  </h5>
                                  <p className="text-[9px] text-white/40 italic">{family.desc}</p>
                                </div>
                                <div className="text-right shrink-0">
                                  <span className={cn(
                                    "text-xs font-black font-mono tracking-tight",
                                    multiplier > 1.0 ? "text-primary" : multiplier < 1.0 ? "text-cyan-400" : "text-white/60"
                                  )}>
                                    {multiplier.toFixed(3)}x
                                  </span>
                                  <div className="text-[9px] font-bold text-white/30 font-mono">
                                    Sintonizado: {cap} pts
                                  </div>
                                </div>
                              </div>

                              {/* Barra de desvio horizontal premium */}
                              <div className="relative w-full h-2 bg-black/60 rounded-full overflow-hidden flex border border-white/5">
                                {/* Centro marcador */}
                                <div className="absolute left-1/2 top-0 bottom-0 w-[2px] bg-white/20 z-10 -translate-x-1/2" />
                                
                                {/* Lado esquerdo (menor peso, abaixo de 1.0) */}
                                {multiplier < 1.0 ? (
                                  <div 
                                    className="h-full bg-gradient-to-l from-cyan-400 to-blue-500 absolute right-1/2"
                                    style={{ width: `${Math.min(50, ((1.0 - multiplier) / 0.3) * 50)}%` }}
                                  />
                                ) : null}

                                {/* Lado direito (maior peso, acima de 1.0) */}
                                {multiplier > 1.0 ? (
                                  <div 
                                    className="h-full bg-gradient-to-r from-emerald-400 to-primary absolute left-1/2"
                                    style={{ width: `${Math.min(50, ((multiplier - 1.0) / 0.3) * 50)}%` }}
                                  />
                                ) : null}
                              </div>
                              
                              <div className="flex justify-between text-[8px] font-black uppercase text-white/25">
                                <span>Menos Peso (-30%)</span>
                                <span>Equilíbrio</span>
                                <span>Mais Peso (+30%)</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Métricas Sandbox */}
                    <div className="space-y-3 pt-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                        <Activity size={12} className="text-primary" /> Relatório da Sandbox de Sanidade Silenciosa
                      </label>
                      
                      <div className="grid grid-cols-3 gap-3">
                        <div className="p-4 rounded-2xl bg-black/40 border border-white/5 text-center space-y-1 relative overflow-hidden">
                          <span className="text-[8px] font-black uppercase tracking-wider text-white/40 block">Taxa de Acerto</span>
                          <span className="text-base font-black text-primary font-mono block">
                            {(brainStatus?.metrics?.sandboxWinRate || 0).toFixed(1)}%
                          </span>
                          <span className="text-[8px] text-white/30 block italic">Replay 15d</span>
                        </div>
                        
                        <div className="p-4 rounded-2xl bg-black/40 border border-white/5 text-center space-y-1 relative overflow-hidden">
                          <span className="text-[8px] font-black uppercase tracking-wider text-white/40 block">Fator de Lucro</span>
                          <span className={cn(
                            "text-base font-black font-mono block",
                            (brainStatus?.metrics?.sandboxProfitFactor || 0) >= 1.5 ? "text-primary" : 
                            (brainStatus?.metrics?.sandboxProfitFactor || 0) >= 1.2 ? "text-yellow-500" : "text-red-500"
                          )}>
                            {(brainStatus?.metrics?.sandboxProfitFactor || 0).toFixed(2)}
                          </span>
                          <span className="text-[8px] text-white/30 block italic">Simulado</span>
                        </div>

                        <div className="p-4 rounded-2xl bg-black/40 border border-white/5 text-center space-y-1 relative overflow-hidden">
                          <span className="text-[8px] font-black uppercase tracking-wider text-white/40 block">Amostra Replay</span>
                          <span className="text-base font-black text-blue-400 font-mono block">
                            {brainStatus?.metrics?.sandboxTotalTrades || 0}
                          </span>
                          <span className="text-[8px] text-white/30 block italic">Sinais</span>
                        </div>
                      </div>

                      <div className="text-center py-1">
                        <span className="text-[8px] text-white/30 font-bold uppercase tracking-widest">
                          {brainStatus?.metrics?.lastOptimizationAt ? (
                            `Última calibragem IA: ${new Date(brainStatus.metrics.lastOptimizationAt).toLocaleString('pt-BR')}`
                          ) : (
                            'IA aguardando primeiro ciclo automático (Executado a cada 24h)'
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Ações / Forçar Calibragem / Reset */}
                    <div className="pt-4 border-t border-white/5 space-y-3">
                      <Button
                        onClick={handleTriggerOptimization}
                        disabled={isTriggeringBrain || brainStatus?.enabled === false}
                        className={cn(
                          "w-full h-14 rounded-2xl font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2 shadow-lg",
                          brainStatus?.enabled === false
                            ? "bg-white/5 border border-white/10 text-white/20 cursor-not-allowed shadow-none"
                            : "bg-gradient-to-r from-primary to-accent text-black hover:scale-[1.01] active:scale-95 shadow-primary/10"
                        )}
                      >
                        {isTriggeringBrain ? (
                          <>
                            <RefreshCw size={16} className="animate-spin" />
                            Rodando Simulação & Replay...
                          </>
                        ) : (
                          <>
                            <RefreshCw size={16} />
                            Forçar Otimização e Sintonizar IA
                          </>
                        )}
                      </Button>
                      {brainStatus?.enabled === false && (
                        <p className="text-[8px] text-yellow-500/60 text-center italic">
                          * Ative o Cérebro Adaptativo no interruptor acima para liberar sintonizações manuais.
                        </p>
                      )}

                      <div className="grid grid-cols-2 gap-3 pt-2">
                        <Button
                          onClick={fetchBrainStatus}
                          disabled={isBrainLoading}
                          className="h-12 rounded-xl bg-white/5 border border-white/10 text-white/60 font-black uppercase tracking-widest text-[9px] hover:bg-white/10 hover:text-white transition-all flex items-center justify-center gap-2"
                        >
                          <RefreshCw size={12} className={isBrainLoading ? "animate-spin" : ""} />
                          Atualizar Painel
                        </Button>
                        <Button
                          onClick={handleResetBrain}
                          disabled={isResettingBrain}
                          variant="outline"
                          className="h-12 rounded-xl bg-red-600/10 border border-red-500/30 text-red-400 font-black uppercase tracking-widest text-[9px] hover:bg-red-600/20 hover:text-red-300 transition-all flex items-center justify-center gap-2"
                        >
                          <Undo2 size={12} />
                          Restaurar Fábrica (Reset)
                        </Button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
export default TradingBotSettings;

