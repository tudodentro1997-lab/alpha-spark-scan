import React, { useState, useEffect } from 'react';
import { 
  Bot, Shield, Zap, Globe, Key, Lock, 
  TrendingUp, Activity, Clock, X, AlertTriangle 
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

export const TradingBotSettings = ({ onStatusChange }: { onStatusChange?: (active: boolean) => void }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isBotActive, setIsBotActive] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [tradingMode, setTradingMode] = useState<'TEST' | 'REAL'>('TEST');
  const [riskPerTrade, setRiskPerTrade] = useState(2);
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');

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
          }
          if (statusData.hasApiSecret) setApiSecret('****************');
          
          if (statusData.scanConfig) {
            setScanMode(statusData.scanConfig.mode || 'GLOBAL');
            setFocusedAssets((statusData.scanConfig.focusedAssets || []).join(', '));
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

  const handleToggleBot = async (checked: boolean) => {
    setIsPending(true);
    const originalState = isBotActive;
    setIsBotActive(checked);

    try {
      const res = await fetch('/api/bot/status', {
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
        toast.success(`Parâmetros aplicados com sucesso! Modo ${tradingMode} ativo.`);
        setIsOpen(false);
      } else {
        toast.error(data.error || "Erro ao salvar configurações.");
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

      <DialogContent className="p-0 border-none bg-transparent shadow-none max-w-3xl w-[95vw] h-auto overflow-visible focus:outline-none [&>button]:hidden">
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
                  if (!confirm('⚠️ ATENÇÃO: Isso vai FECHAR todas as posições abertas, CANCELAR todas as ordens e DESLIGAR o bot.\n\nTem certeza?')) return;
                  setIsKillSwitchPending(true);
                  try {
                    const res = await fetch('/api/bot/emergency-close-all', { method: 'POST' });
                    const data = await res.json();
                    if (data.success) {
                      setIsBotActive(false);
                      onStatusChange?.(false);
                      toast.error(`🚨 KILL SWITCH ATIVADO`, {
                        description: `${data.positionsClosed} posições fechadas, ${data.ordersCancelled} símbolos limpos, ${data.tradesMarked} trades marcados.`,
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
                {isKillSwitchPending ? 'Fechando posições...' : 'Fechar Todos os Trades (Kill Switch)'}
              </Button>
              <p className="text-[8px] text-red-400/40 text-center mt-1 italic">
                Fecha todas as posições na exchange, cancela ordens e desliga o bot.
              </p>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
export default TradingBotSettings;
