import React, { useState, useEffect } from 'react';
import { 
  Bot, Settings, Shield, Zap, AlertTriangle, 
  CheckCircle2, XCircle, Power, Play, Pause,
  Lock, Key, Sliders, Activity, Info, 
  Database, Cpu, Globe, RefreshCw, TrendingUp
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

export const TradingBotSettings = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'monitor' | 'config'>('monitor');
  const [isBotActive, setIsBotActive] = useState(false);
  const [tradingMode, setTradingMode] = useState<'TEST' | 'REAL'>('TEST');
  const [riskPerTrade, setRiskPerTrade] = useState(2);
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [status, setStatus] = useState<'DISCONNECTED' | 'CONNECTED' | 'ERROR'>('DISCONNECTED');
  const [botLogs, setBotLogs] = useState<any[]>([]);
  const [simBalance, setSimBalance] = useState(100.00);
  const [simProfit, setSimProfit] = useState(0.00);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Carregar configurações salvas e buscar logs reais
  useEffect(() => {
    const fetchInitialStatus = async () => {
      try {
        const res = await fetch(`${window.location.origin}/api/bot/status`);
        const data = await res.json();
        if (data.success) setIsBotActive(data.active);
      } catch (e) { console.error("Erro ao carregar status do bot", e); }
    };

    fetchInitialStatus();
    
    const savedMode = localStorage.getItem('alpha_bot_mode') as 'TEST' | 'REAL' || 'TEST';
    const savedRisk = parseInt(localStorage.getItem('alpha_bot_risk') || '2');
    
    setTradingMode(savedMode);
    setRiskPerTrade(savedRisk);

    const fetchLogs = async () => {
      try {
        const response = await fetch(`${window.location.origin}/api/bot/logs`);
        const data = await response.json();
        if (data.logs) setBotLogs(data.logs);
        if (data.balance) setSimBalance(data.balance);
        if (data.profit) setSimProfit(data.profit);
        setStatus('CONNECTED');
      } catch (err) {
        console.error("Erro ao buscar logs do robô:", err);
      }
    };

    fetchLogs();
    const interval = setInterval(fetchLogs, 10000); 
    return () => clearInterval(interval);
  }, []);

  const handleToggleBot = async () => {
    const newState = !isBotActive;
    try {
      const res = await fetch(`${window.location.origin}/api/bot/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: newState })
      });
      const data = await res.json();
      if (data.success) {
        setIsBotActive(newState);
        if (newState) {
          toast.success('🤖 Automação BEBEL ATIVADA!', {
            description: `Vigiando o mercado em modo ${tradingMode}.`,
          });
        } else {
          toast.info('🤖 Automação desativada.', {
            description: 'A Bebel não executará novos trades.',
          });
        }
      }
    } catch (e) {
      toast.error("Erro ao alterar status do bot.");
    }
  };

  const saveConfig = async () => {
    try {
      const response = await fetch(`${window.location.origin}/api/bot/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: tradingMode, risk: riskPerTrade })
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
    <>
      {/* Botão de Status no Header (Mais visível) */}
      <div className="flex items-center gap-2">
        <button 
          onClick={() => setIsOpen(true)}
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
          <span className="text-[10px] font-black uppercase tracking-widest hidden md:inline">
            {isBotActive ? 'Bebel ON' : 'Bebel OFF'}
          </span>
          
          {/* Efeito de brilho se ativo */}
          {isBotActive && (
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent -translate-x-full group-hover:animate-shimmer" />
          )}
        </button>
      </div>

      {/* Modal Institutional */}
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md animate-in fade-in duration-300">
          <div className="bg-[#0D1117] border border-white/10 w-full max-w-2xl rounded-[40px] shadow-[0_0_100px_rgba(0,0,0,0.8)] overflow-hidden flex flex-col md:flex-row h-[600px] max-h-[90vh]">
            
            {/* Sidebar do Modal */}
            <div className="w-full md:w-64 bg-black/40 border-r border-white/5 p-8 flex flex-col justify-between">
              <div className="space-y-8">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-primary/20 flex items-center justify-center text-primary">
                    <Bot size={24} />
                  </div>
                  <div>
                    <h2 className="text-sm font-black uppercase tracking-widest leading-none">Bebel Bot</h2>
                    <span className="text-[8px] font-bold text-white/30 uppercase tracking-tighter">Institutional v2.5</span>
                  </div>
                </div>

                <nav className="space-y-2">
                  <button 
                    onClick={() => setActiveTab('monitor')}
                    className={cn(
                      "w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all",
                      activeTab === 'monitor' ? "bg-primary text-black" : "text-white/40 hover:bg-white/5"
                    )}
                  >
                    <Activity size={16} /> Monitor
                  </button>
                  <button 
                    onClick={() => setActiveTab('config')}
                    className={cn(
                      "w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all",
                      activeTab === 'config' ? "bg-primary text-black" : "text-white/40 hover:bg-white/5"
                    )}
                  >
                    <Settings size={16} /> Config
                  </button>
                </nav>
              </div>

              <div className="space-y-4">
                <div className="p-4 rounded-3xl bg-white/5 border border-white/5 space-y-2">
                  <p className="text-[8px] font-black text-white/30 uppercase">Uptime</p>
                  <p className="text-xs font-mono font-bold text-primary">99.9% Estável</p>
                </div>
                <button 
                  onClick={() => setIsOpen(false)}
                  className="w-full py-4 rounded-3xl bg-white/5 text-[10px] font-black uppercase tracking-widest hover:bg-white/10 transition-all border border-white/5"
                >
                  Fechar
                </button>
              </div>
            </div>

            {/* Conteúdo Principal */}
            <div className="flex-1 flex flex-col overflow-hidden bg-gradient-to-b from-white/[0.02] to-transparent">
              
              {/* Header de Ação */}
              <div className="p-8 border-b border-white/5 flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-black uppercase tracking-tight">
                    {activeTab === 'monitor' ? 'Painel de Operações' : 'Parâmetros de Sistema'}
                  </h3>
                  <p className="text-[10px] text-white/40 font-medium italic">
                    {activeTab === 'monitor' ? 'Acompanhando execução e performance em tempo real.' : 'Ajuste a agressividade e conectividade da Bebel.'}
                  </p>
                </div>

                {/* Power Switch Magnético */}
                <button 
                  onClick={handleToggleBot}
                  className={cn(
                    "relative w-20 h-10 rounded-full transition-all flex items-center p-1",
                    isBotActive ? "bg-primary shadow-[0_0_30px_rgba(0,255,156,0.3)]" : "bg-white/10"
                  )}
                >
                  <div className={cn(
                    "w-8 h-8 rounded-full bg-white flex items-center justify-center shadow-xl transition-transform duration-300",
                    isBotActive ? "translate-x-10" : "translate-x-0"
                  )}>
                    <Power size={14} className={isBotActive ? "text-primary" : "text-black"} />
                  </div>
                </button>
              </div>

              {/* Corpo Variável */}
              <div className="flex-1 overflow-y-auto p-8 custom-scrollbar">
                {activeTab === 'monitor' ? (
                  <div className="space-y-8">
                    {/* Stats Grid */}
                    <div className="grid grid-cols-2 gap-4">
                      <div className="p-6 rounded-[32px] bg-black/40 border border-white/5 space-y-1">
                        <div className="flex items-center justify-between mb-2">
                          <TrendingUp size={14} className="text-primary" />
                          <span className="text-[8px] font-black text-white/30 uppercase">Lucro</span>
                        </div>
                        <p className="text-2xl font-black number-mono text-primary">+{simProfit.toFixed(1)}%</p>
                        <p className="text-[10px] font-bold text-white/20 uppercase tracking-tighter">Banca Simulação</p>
                      </div>
                      <div className="p-6 rounded-[32px] bg-black/40 border border-white/5 space-y-1">
                        <div className="flex items-center justify-between mb-2">
                          <Database size={14} className="text-accent" />
                          <span className="text-[8px] font-black text-white/30 uppercase">Saldo</span>
                        </div>
                        <p className="text-2xl font-black number-mono">R$ {simBalance.toFixed(2)}</p>
                        <p className="text-[10px] font-bold text-white/20 uppercase tracking-tighter">Disponível</p>
                      </div>
                    </div>

                    {/* Console Log */}
                    <div className="space-y-4">
                      <div className="flex items-center justify-between px-2">
                        <h4 className="text-[10px] font-black uppercase tracking-widest text-white/40 flex items-center gap-2">
                          <Cpu size={12} /> Console de Atividade
                        </h4>
                        <RefreshCw size={12} className={cn("text-white/20 cursor-pointer hover:text-white transition-all", isRefreshing ? "animate-spin" : "")} />
                      </div>
                      <div className="bg-black/60 rounded-[32px] border border-white/5 p-4 h-64 overflow-y-auto font-mono text-[10px] space-y-2 custom-scrollbar">
                        {botLogs.length > 0 ? botLogs.map((log, i) => (
                          <div key={i} className="flex gap-3 animate-in slide-in-from-left-2 duration-300">
                            <span className="text-white/20 whitespace-nowrap">[{log.timestamp}]</span>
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
                          <div className="h-full flex items-center justify-center opacity-20">
                            Aguardando fluxo de dados...
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-8 animate-in slide-in-from-right-4 duration-300">
                    {/* Modo de Execução */}
                    <div className="space-y-4">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                        <Globe size={12} /> Ambiente de Execução
                      </label>
                      <div className="grid grid-cols-2 gap-3 p-1 bg-black/40 rounded-3xl border border-white/5">
                        <button 
                          onClick={() => setTradingMode('TEST')}
                          className={cn(
                            "py-4 rounded-2xl text-[10px] font-black uppercase transition-all",
                            tradingMode === 'TEST' ? "bg-white/10 text-white shadow-xl" : "text-white/20 hover:text-white/40"
                          )}
                        >
                          🔬 Simulado
                        </button>
                        <button 
                          onClick={() => setTradingMode('REAL')}
                          className={cn(
                            "py-4 rounded-2xl text-[10px] font-black uppercase transition-all",
                            tradingMode === 'REAL' ? "bg-destructive/20 text-destructive border border-destructive/20" : "text-white/20 hover:text-white/40"
                          )}
                        >
                          🏦 Real (Binance)
                        </button>
                      </div>
                    </div>

                    {/* Risco */}
                    <div className="space-y-4">
                      <div className="flex justify-between items-center px-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                          <Shield size={12} /> Gestão de Risco por Trade
                        </label>
                        <span className="text-xs font-black text-primary">{riskPerTrade}%</span>
                      </div>
                      <div className="px-2">
                        <input 
                          type="range" 
                          min="0.5" 
                          max="10" 
                          step="0.5"
                          value={riskPerTrade}
                          onChange={(e) => setRiskPerTrade(parseFloat(e.target.value))}
                          className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none cursor-pointer"
                        />
                      </div>
                    </div>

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

                    <Button 
                      onClick={saveConfig}
                      className="w-full h-16 rounded-[32px] bg-primary text-black font-black uppercase tracking-widest shadow-lg shadow-primary/20 hover:scale-[1.02] active:scale-95 transition-all"
                    >
                      Aplicar Configurações
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

