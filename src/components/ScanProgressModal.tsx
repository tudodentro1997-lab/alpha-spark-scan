import React, { useEffect, useRef, useMemo } from "react";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription 
} from "@/components/ui/dialog";
import { Radar, Terminal, ShieldCheck, Activity, BarChart3, ChevronRight, XCircle, Zap, TrendingUp, Cpu, Search } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useI18n } from "@/lib/i18n";
import { type CryptoAsset } from "@/lib/crypto-data";
import { cn } from "@/lib/utils";

interface LogEntry {
  id: string;
  type: string;
  message: string;
  timestamp: string;
  stats?: {
    analyzed: number;
    total: number;
    signals: number;
    avgQuality: number;
  };
}

interface ScanProgressModalProps {
  isOpen: boolean;
  onClose: () => void;
  logs: LogEntry[];
  progress: number;
  currentSymbol: string | null;
  foundCount: number;
  results: CryptoAsset[];
  onCancel: () => void;
}

export const ScanProgressModal = React.forwardRef<HTMLDivElement, ScanProgressModalProps>(
  ({ isOpen, onClose, onCancel, logs, progress, currentSymbol, foundCount, results }, ref) => {
    const scrollRef = useRef<HTMLDivElement>(null);
    const { t } = useI18n();

    // Auto-scroll terminal
    useEffect(() => {
      if (scrollRef.current) {
        const scrollContainer = scrollRef.current.querySelector('[data-radix-scroll-area-viewport]');
        if (scrollContainer) {
          scrollContainer.scrollTop = scrollContainer.scrollHeight;
        }
      }
    }, [logs]);

    // Encontrar melhor setup atual
    const bestSetup = useMemo(() => {
      if (!results || results.length === 0) return null;
      return [...results].sort((a, b) => (b.confidenceScore || 0) - (a.confidenceScore || 0))[0];
    }, [results]);

    const stats = logs.find(l => l.type === 'PROGRESSO')?.stats || {
      analyzed: 0,
      total: 0,
      signals: foundCount,
      avgQuality: 0
    };

    return (
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="max-w-2xl bg-[#020617] border-slate-800 text-slate-100 shadow-[0_0_50px_rgba(0,255,156,0.15)] p-0 overflow-hidden sm:rounded-3xl border-opacity-50">
          <div ref={ref} className="relative w-full h-full min-h-[600px] flex flex-col">
            
            {/* Geometric Grid Background */}
            <div className="absolute inset-0 pointer-events-none opacity-[0.03]">
               <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff_1px,transparent_1px),linear-gradient(to_bottom,#ffffff_1px,transparent_1px)] bg-[size:40px_40px]"></div>
               <div className="absolute inset-0 bg-gradient-to-tr from-primary/10 via-transparent to-accent/10"></div>
            </div>

            {/* Scan Line Animation */}
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-primary to-transparent animate-scan-down opacity-50 z-20" />

            {/* Content Container */}
            <div className="p-8 space-y-8 relative z-10 flex-1 flex flex-col">
              
              {/* Header */}
              <div className="flex flex-col space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="relative">
                      <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/20">
                        <Radar className="w-5 h-5 text-primary animate-spin-slow" />
                      </div>
                      <div className="absolute -top-1 -right-1 w-3 h-3 bg-primary rounded-full animate-ping opacity-20" />
                    </div>
                    <DialogTitle className="text-2xl font-black tracking-tight text-white uppercase font-heading">
                      Análise Institucional <span className="text-primary italic">Alpha</span>
                    </DialogTitle>
                  </div>
                  <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20">
                    <div className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse shadow-[0_0_8px_rgba(0,255,156,0.8)]" />
                    <span className="text-[10px] font-black text-primary uppercase tracking-[0.2em]">Live</span>
                  </div>
                </div>
                <p className="text-slate-400 text-xs font-medium pl-1">
                  O motor está varrendo a liquidez global em busca de janelas de oportunidade.
                </p>
              </div>

              {/* Stats Cards */}
              <div className="grid grid-cols-3 gap-4">
                <div className="group bg-slate-900/40 hover:bg-slate-900/60 p-4 border border-slate-800/60 rounded-2xl transition-all duration-300">
                  <p className="text-[10px] uppercase font-black text-slate-500 tracking-widest mb-2 flex items-center gap-2">
                    <Search size={12} /> Analisados
                  </p>
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-mono font-black text-white">{stats.analyzed}</span>
                    <span className="text-slate-600 font-mono text-xs">/ {stats.total || "..."}</span>
                  </div>
                </div>

                <div className={`group p-4 border rounded-2xl transition-all duration-500 ${foundCount > 0 ? 'bg-primary/5 border-primary/30 shadow-[0_0_20px_rgba(0,255,156,0.05)]' : 'bg-slate-900/40 border-slate-800/60'}`}>
                  <p className="text-[10px] uppercase font-black text-slate-500 tracking-widest mb-2 flex items-center gap-2">
                    <TrendingUp size={12} className={foundCount > 0 ? 'text-primary' : ''} /> Sinais Encontrados
                  </p>
                  <span className={`text-2xl font-mono font-black transition-colors ${foundCount > 0 ? 'text-primary text-glow' : 'text-white'}`}>
                    {foundCount}
                  </span>
                </div>

                <div className="group bg-slate-900/40 hover:bg-slate-900/60 p-4 border border-slate-800/60 rounded-2xl transition-all duration-300 relative overflow-hidden">
                  <p className="text-[10px] uppercase font-black text-slate-500 tracking-widest mb-2 flex items-center gap-2">
                    <Zap size={12} /> Qualidade Alpha
                  </p>
                  {(() => {
                    const qual = parseFloat(String(stats.avgQuality || 0));
                    let color = "text-slate-400";
                    let label = "BAIXA";
                    if (qual >= 80) { color = "text-primary"; label = "ELITE"; }
                    else if (qual >= 60) { color = "text-accent"; label = "ALTA"; }
                    else if (qual >= 40) { color = "text-white"; label = "MODERADA"; }
                    
                    return (
                      <div className="flex items-center justify-between">
                        <span className={`text-2xl font-mono font-black ${color} text-glow`}>
                          {qual.toFixed(1)}%
                        </span>
                        <span className={`text-[8px] font-black px-2 py-0.5 rounded-sm border ${color.replace('text-', 'border-').replace('text-', 'bg-')}/20`}>
                          {label}
                        </span>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Progress Section */}
              <div className="space-y-3">
                <div className="flex justify-between items-end">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-[10px] font-black text-slate-400 uppercase tracking-widest">
                      <Cpu size={12} className="text-primary animate-pulse" />
                      {currentSymbol ? `Analisando: ${currentSymbol}` : 'Sincronizando Engine...'}
                    </div>
                    <div className="text-[9px] text-slate-600 font-mono">
                      Velocidade: {(stats.analyzed / (progress || 1) * 10).toFixed(1)} ativos/seg
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-xl font-mono font-black text-primary text-glow">{progress}%</span>
                  </div>
                </div>
                <div className="relative h-2 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
                  <div 
                    className="absolute top-0 left-0 h-full bg-gradient-to-r from-primary/50 via-primary to-accent transition-all duration-500 shadow-[0_0_15px_rgba(0,255,156,0.5)]" 
                    style={{ width: `${progress}%` }} 
                  />
                  <div className="absolute inset-0 bg-[linear-gradient(45deg,rgba(255,255,255,0.1)_25%,transparent_25%,transparent_50%,rgba(255,255,255,0.1)_50%,rgba(255,255,255,0.1)_75%,transparent_75%,transparent)] bg-[size:20px_20px] animate-[scan-line_2s_linear_infinite]" />
                </div>
              </div>

              {/* Main Panels Grid */}
              <div className="grid grid-cols-5 gap-6 flex-1 min-h-0">
                {/* Terminal Panel */}
                <div className="col-span-3 flex flex-col rounded-2xl border border-slate-800 bg-black/80 overflow-hidden shadow-2xl">
                  <div className="bg-slate-900/80 px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Terminal size={14} className="text-primary" />
                      <span className="text-[11px] text-white font-black uppercase tracking-widest">Alpha Engine Terminal</span>
                    </div>
                    <div className="flex gap-2">
                      <div className="w-2 h-2 rounded-full bg-slate-800" />
                      <div className="w-2 h-2 rounded-full bg-slate-800" />
                    </div>
                  </div>
                  <ScrollArea className="flex-1 p-4 font-mono text-[11px]" ref={scrollRef}>
                    <div className="space-y-2">
                      {logs.map((log) => (
                        <div key={log.id} className="flex gap-3 items-start animate-in fade-in slide-in-from-left-2 duration-300">
                          <span className="text-slate-600 shrink-0 select-none">[{log.timestamp}]</span>
                          <span className={cn(
                            "text-slate-300",
                            log.type === 'ALPHA' || log.message.includes('OPORTUNIDADE') ? 'text-primary font-bold' : '',
                            log.message.includes('Rejeitado') || log.message.includes('ERRO') ? 'text-destructive' : '',
                            log.message.includes('validado') || log.message.includes('detectada') ? 'text-accent' : ''
                          )}>
                            <span className="opacity-50 mr-2">»</span>
                            {log.message}
                          </span>
                        </div>
                      ))}
                      {isOpen && progress < 100 && (
                        <div className="flex gap-2 items-center text-primary/40 animate-pulse">
                          <span className="animate-bounce">_</span>
                          <span className="text-[10px] uppercase font-black tracking-widest">Aguardando dados institucionais...</span>
                        </div>
                      )}
                    </div>
                  </ScrollArea>
                </div>

                {/* Best Setup Panel */}
                <div className="col-span-2 flex flex-col space-y-4">
                  <div className="flex-1 bg-gradient-to-br from-slate-900/60 to-black/80 border border-slate-800 rounded-3xl p-6 flex flex-col justify-center relative overflow-hidden group">
                    <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                      <TrendingUp size={80} />
                    </div>
                    
                    <h3 className="text-[11px] font-black text-primary uppercase tracking-[0.3em] mb-6 flex items-center gap-2">
                      <span className="animate-pulse">🔥</span> Melhor Setup Atual
                    </h3>

                    {bestSetup ? (
                      <div className="space-y-6">
                        <div>
                          <p className="text-[10px] text-slate-500 uppercase font-black tracking-widest mb-1">Ativo / Direção</p>
                          <div className="flex items-center gap-3">
                            <span className="text-3xl font-black text-white">{bestSetup.symbol}</span>
                            <span className={cn(
                              "px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest",
                              bestSetup.signal === 'LONG' ? 'bg-primary/20 text-primary' : 'bg-destructive/20 text-destructive'
                            )}>
                              {bestSetup.signal}
                            </span>
                          </div>
                        </div>

                        <div>
                          <p className="text-[10px] text-slate-500 uppercase font-black tracking-widest mb-1">Score de Confluência</p>
                          <div className="flex items-center gap-2">
                            <div className="text-4xl font-mono font-black text-white">{(bestSetup.confidenceScore / 10).toFixed(1)}</div>
                            <div className="text-slate-600 font-black">/ 10</div>
                          </div>
                        </div>

                        <div>
                          <p className="text-[10px] text-slate-500 uppercase font-black tracking-widest mb-2">Motivo Institucional</p>
                          <p className="text-xs text-slate-300 leading-relaxed font-medium">
                            {bestSetup.reason || "Sweep de Liquidez + Order Block validado com volume crescente."}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex-1 flex flex-col items-center justify-center text-center space-y-3 opacity-30">
                        <Activity size={32} />
                        <p className="text-[10px] font-black uppercase tracking-widest">Aguardando sinal de alta probabilidade...</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between pt-4 border-t border-slate-800/50">
                <div className="flex items-center gap-4">
                  {progress < 100 && (
                    <button
                      onClick={onCancel}
                      className="group flex items-center gap-2 px-6 py-3 rounded-2xl bg-destructive/10 hover:bg-destructive/20 border border-destructive/20 text-destructive transition-all duration-300"
                    >
                      <XCircle size={18} className="group-hover:rotate-90 transition-transform duration-500" />
                      <span className="text-[11px] font-black uppercase tracking-widest">Interromper Varredura</span>
                    </button>
                  )}
                  {progress === 100 && (
                    <button 
                      onClick={onClose}
                      className="flex items-center gap-2 px-8 py-3 rounded-2xl bg-primary text-black font-black uppercase tracking-widest shadow-[0_10px_30px_rgba(0,255,156,0.3)] hover:scale-105 active:scale-95 transition-all"
                    >
                      Visualizar Sinais Alpha <ChevronRight size={18} />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3 px-5 py-2.5 rounded-2xl bg-slate-900/50 border border-slate-800">
                  <ShieldCheck size={16} className="text-primary" />
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                    {localStorage.getItem('alpha_scan_mode') === 'aggressive' ? "Modo de Alta Volatilidade" : "Modo Seguro Institucional"}
                  </span>
                </div>
              </div>

            </div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }
);

ScanProgressModal.displayName = "ScanProgressModal";
