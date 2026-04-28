import React, { useState, useEffect } from 'react';
import { 
  Bot, Settings, Shield, Zap, AlertTriangle, 
  CheckCircle2, XCircle, Power, Play, Pause,
  Lock, Key, Sliders, Activity, Info
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

export const TradingBotSettings = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [isBotActive, setIsBotActive] = useState(false);
  const [tradingMode, setTradingMode] = useState<'TEST' | 'REAL'>('TEST');
  const [riskPerTrade, setRiskPerTrade] = useState(2);
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [status, setStatus] = useState<'DISCONNECTED' | 'CONNECTED' | 'ERROR'>('DISCONNECTED');
  const [botLogs, setBotLogs] = useState<any[]>([]);
  const [simBalance, setSimBalance] = useState(100.00);
  const [simProfit, setSimProfit] = useState(0.00);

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

    // Função para buscar logs reais do servidor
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
    const interval = setInterval(fetchLogs, 10000); // Atualiza a cada 10s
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
            description: `A Bebel agora está vigiando o mercado em modo ${tradingMode}.`,
          });
        } else {
          toast.info('🤖 Automação desativada.', {
            description: 'A Bebel não executará novos trades.',
          });
        }
      }
    } catch (e) {
      toast.error("Erro ao alterar status do bot no servidor.");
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
      toast.error("Erro ao sincronizar com o servidor.");
    }
  };

  return (
    <>
      {/* Botão Flutuante / Header */}
      <button 
        onClick={() => setIsOpen(true)}
        className={cn(
          "relative p-2.5 rounded-xl border transition-all flex items-center gap-2 group",
          isBotActive 
            ? "bg-primary/10 border-primary/40 text-primary shadow-[0_0_15px_rgba(0,255,156,0.2)]" 
            : "bg-white/5 border-white/10 text-white/40 hover:text-white"
        )}
      >
        <Bot size={18} className={isBotActive ? "animate-pulse" : ""} />
        {isBotActive && <span className="text-[10px] font-black uppercase tracking-widest hidden md:inline">Bebel ON</span>}
        {isBotActive && <div className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-primary rounded-full border-2 border-[#0B0F14]" />}
      </button>

      {/* Modal de Configuração */}
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/95 backdrop-blur-sm">
          <div className="bg-[#0B0F14] border border-white/10 w-full max-w-md rounded-[32px] shadow-[0_20px_50px_rgba(0,0,0,1)] overflow-hidden animate-in fade-in zoom-in duration-200">
            {/* Header */}
            <div className="p-6 border-b border-white/10 flex items-center justify-between bg-white/5">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/20 text-primary">
                  <Bot size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-black uppercase tracking-widest">Painel da BEBEL</h2>
                  <p className="text-[10px] text-white/40 font-bold uppercase tracking-tight">Cérebro Automático v2.1</p>
                </div>
              </div>
              <button onClick={() => setIsOpen(false)} className="p-2 hover:bg-white/5 rounded-lg transition-all">
                <XCircle size={20} className="text-white/20 hover:text-white" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 space-y-6">
              {/* Status & Power */}
              <div className="flex items-center justify-between p-4 rounded-2xl bg-black/80 border border-white/5">
                <div className="flex items-center gap-3">
                  <div className={cn(
                    "w-3 h-3 rounded-full animate-pulse",
                    status === 'CONNECTED' ? "bg-primary" : "bg-white/20"
                  )} />
                  <div>
                    <p className="text-[10px] font-black text-white/40 uppercase">Status do Sistema</p>
                    <p className="text-xs font-bold text-white">
                      {status === 'CONNECTED' ? 'PRONTO PARA OPERAR' : 'AGUARDANDO CONFIGURAÇÃO'}
                    </p>
                  </div>
                </div>
                <button 
                  onClick={handleToggleBot}
                  className={cn(
                    "p-3 rounded-xl transition-all active:scale-95",
                    isBotActive 
                      ? "bg-primary text-black shadow-lg shadow-primary/20" 
                      : "bg-white/10 text-white/40 hover:bg-white/20"
                  )}
                >
                  {isBotActive ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
                </button>
              </div>

              {/* Modo de Trading */}
              <div className="space-y-3">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                  <Activity size={12} /> Modo de Execução
                </label>
                <div className="flex gap-2 p-1 bg-black/80 rounded-xl border border-white/5">
                  <button 
                    onClick={() => setTradingMode('TEST')}
                    className={cn(
                      "flex-1 py-2 text-[10px] font-black rounded-lg transition-all",
                      tradingMode === 'TEST' ? "bg-white/10 text-white shadow-lg" : "text-white/20 hover:text-white/40"
                    )}
                  >
                    📝 SIMULADO
                  </button>
                  <button 
                    onClick={() => setTradingMode('REAL')}
                    className={cn(
                      "flex-1 py-2 text-[10px] font-black rounded-lg transition-all",
                      tradingMode === 'REAL' ? "bg-destructive/20 text-destructive border border-destructive/30" : "text-white/20 hover:text-white/40"
                    )}
                  >
                    💰 DINHEIRO REAL
                  </button>
                </div>
                {tradingMode === 'REAL' && (
                  <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 flex items-start gap-2">
                    <AlertTriangle size={14} className="text-destructive shrink-0 mt-0.5" />
                    <p className="text-[10px] text-destructive leading-relaxed">
                      <b>ATENÇÃO:</b> No modo REAL, a Bebel executará ordens reais na sua conta Binance. Certifique-se de que sua gestão de risco está correta.
                    </p>
                  </div>
                )}
              </div>

              {/* Risco e API */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                    <Shield size={12} /> Risco p/ Trade
                  </label>
                  <div className="relative">
                    <Input 
                      type="number" 
                      value={riskPerTrade} 
                      onChange={(e) => setRiskPerTrade(parseInt(e.target.value))}
                      className="bg-black/80 border-white/10 h-10 text-xs font-bold pl-3 pr-8"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-white/20">%</span>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                    <Zap size={12} /> Saldo Simulado
                  </label>
                  <div className="h-10 flex items-center px-4 rounded-lg bg-primary/10 border border-primary/20 text-xs font-black text-primary">
                    R$ {simBalance.toFixed(2)} (+{simProfit.toFixed(1)}%)
                  </div>
                </div>
              </div>

              {/* Monitor de Atividade (Simulado) */}
              <div className="space-y-3">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                  <Activity size={12} /> Atividade Recente (Tempo Real)
                </label>
                <div className="space-y-2 max-h-32 overflow-y-auto pr-2 custom-scrollbar">
                   {botLogs.length > 0 ? botLogs.map((log) => (
                     <div key={log.id} className={cn(
                       "p-2 rounded-lg border flex items-center justify-between",
                       log.type === 'BUY' ? "bg-success/5 border-success/20" : 
                       log.type === 'SELL' ? "bg-accent/5 border-accent/20" : 
                       "bg-white/5 border-white/10 opacity-60"
                     )}>
                        <div className="flex items-center gap-2 overflow-hidden">
                          <div className={cn(
                            "w-1.5 h-1.5 rounded-full shrink-0",
                            log.type === 'BUY' ? "bg-success" : 
                            log.type === 'SELL' ? "bg-accent" : 
                            "bg-white/40"
                          )} />
                          <span className="text-[10px] font-bold text-white truncate">{log.message}</span>
                        </div>
                        <span className="text-[8px] font-mono text-white/40 ml-2">{log.timestamp}</span>
                     </div>
                   )) : (
                     <div className="p-4 text-center border border-dashed border-white/10 rounded-xl">
                        <p className="text-[10px] text-white/20 font-black uppercase tracking-widest">Aguardando atividade...</p>
                     </div>
                   )}
                </div>
              </div>

              {/* API Keys */}
              <div className="space-y-3 pt-2">
                 <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                      <Key size={12} /> Binance API Key
                    </label>
                    <Input 
                      type="password" 
                      placeholder="Coloque sua Key aqui..."
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      className="bg-black/80 border-white/10 h-10 text-xs font-mono"
                    />
                 </div>
                 <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                      <Lock size={12} /> API Secret
                    </label>
                    <Input 
                      type="password" 
                      placeholder="Coloque seu Secret aqui..."
                      value={apiSecret}
                      onChange={(e) => setApiSecret(e.target.value)}
                      className="bg-black/80 border-white/10 h-10 text-xs font-mono"
                    />
                 </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-6 bg-white/5 border-t border-white/10 flex gap-3">
              <Button onClick={() => setIsOpen(false)} variant="outline" className="flex-1 h-12 rounded-xl border-white/10 text-xs font-black uppercase tracking-widest">
                Cancelar
              </Button>
              <Button onClick={saveConfig} className="flex-1 h-12 rounded-xl bg-primary text-black font-black uppercase tracking-widest shadow-lg shadow-primary/20">
                Salvar Setup
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
