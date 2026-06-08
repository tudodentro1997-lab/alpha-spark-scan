// @ts-nocheck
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
import { humanizeDecisionReason } from "@/lib/decision-reasons";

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

    const stats = [...logs].reverse().find(l => l.stats)?.stats || {
      analyzed: 0,
      total: 0,
      signals: foundCount,
      avgQuality: 0
    };

    return (
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="max-w-4xl h-[85vh] max-h-[85vh] flex flex-col bg-[#020617] border-slate-800 text-slate-100 shadow-[0_0_50px_rgba(0,255,156,0.15)] p-0 overflow-hidden sm:rounded-3xl border-opacity-50">
          <div ref={ref} className="relative w-full flex-1 flex flex-col min-h-0">
            
            {/* Geometric Grid Background */}
            <div className="absolute inset-0 pointer-events-none opacity-[0.03]">
               <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff_1px,transparent_1px),linear-gradient(to_bottom,#ffffff_1px,transparent_1px)] bg-[size:40px_40px]"></div>
               <div className="absolute inset-0 bg-gradient-to-tr from-primary/10 via-transparent to-accent/10"></div>
            </div>

            {/* Scan Line Animation */}
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-primary to-transparent animate-scan-down opacity-50 z-20" />

            {/* Content Container */}
            <div className="p-6 gap-4 relative z-10 flex-1 flex flex-col min-h-0 overflow-hidden">
              
              {/* Header */}
              <div className="flex flex-col space-y-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="relative">
                      <div className="p-2 rounded-xl bg-primary/10 border border-primary/20">
                        <Radar className="w-5 h-5 text-primary animate-spin-slow" />
                      </div>
                      <div className="absolute -top-1 -right-1 w-3 h-3 bg-primary rounded-full animate-ping opacity-20" />
                    </div>
                    <DialogTitle className="text-xl font-black tracking-tight text-white uppercase font-heading">
                      Análise Institucional <span className="text-primary italic">Alpha</span>
                    </DialogTitle>
                  </div>
                  <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20">
                    <div className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse shadow-[0_0_8px_rgba(0,255,156,0.8)]" />
                    <span className="text-[10px] font-black text-primary uppercase tracking-[0.2em]">Ao vivo</span>
                  </div>
                </div>
                <p className="text-slate-400 text-[10px] font-medium pl-1">
                  O motor está varrendo a liquidez global em busca de janelas de oportunidade.
                </p>
              </div>

              {/* Stats Cards */}
              <div className="grid grid-cols-3 gap-3">
                <div className="group bg-slate-900/40 hover:bg-slate-900/60 p-3 border border-slate-800/60 rounded-2xl transition-all duration-300">
                  <p className="text-[9px] uppercase font-black text-slate-500 tracking-widest mb-1 flex items-center gap-2">
                    <Search size={10} /> Analisados
                  </p>
                  <div className="flex items-baseline gap-1">
                    <span className="text-xl font-mono font-black text-white">{stats.analyzed}</span>
                    <span className="text-slate-600 font-mono text-[10px]">/ {stats.total || "..."}</span>
                  </div>
                  {(stats.candidates || stats.finalists) && (
                    <p className="mt-1 text-[8px] uppercase tracking-wider text-slate-500">
                      {stats.candidates || 0} candidatas · {stats.finalists || 0} finalistas
                    </p>
                  )}
                </div>

                <div className={`group p-3 border rounded-2xl transition-all duration-500 ${foundCount > 0 ? 'bg-primary/5 border-primary/30 shadow-[0_0_20px_rgba(0,255,156,0.05)]' : 'bg-slate-900/40 border-slate-800/60'}`}>
                  <p className="text-[9px] uppercase font-black text-slate-500 tracking-widest mb-1 flex items-center gap-2">
                    <TrendingUp size={10} className={foundCount > 0 ? 'text-primary' : ''} /> Resultados
                  </p>
                  <span className={`text-xl font-mono font-black transition-colors ${foundCount > 0 ? 'text-primary text-glow' : 'text-white'}`}>
                    {foundCount}
                  </span>
                </div>

                <div className="group bg-slate-900/40 hover:bg-slate-900/60 p-3 border border-slate-800/60 rounded-2xl transition-all duration-300 relative overflow-hidden">
                  <p className="text-[9px] uppercase font-black text-slate-500 tracking-widest mb-1 flex items-center gap-2">
                    <Zap size={10} /> Qualidade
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
                        <span className={`text-xl font-mono font-black ${color} text-glow`}>
                          {qual.toFixed(1)}%
                        </span>
                        <span className={`text-[7px] font-black px-1.5 py-0.5 rounded-sm border ${color.replace('text-', 'border-').replace('text-', 'bg-')}/20`}>
                          {label}
                        </span>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Progress Section */}
              <div className="space-y-2">
                <div className="flex justify-between items-end">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-[9px] font-black text-slate-400 uppercase tracking-widest">
                      <Cpu size={10} className="text-primary animate-pulse" />
                      {currentSymbol ? `Analisando: ${currentSymbol}` : 'Motor ativo'}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-lg font-mono font-black text-primary text-glow">{progress}%</span>
                  </div>
                </div>
                <div className="relative h-1.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
                  <div 
                    className="absolute top-0 left-0 h-full bg-gradient-to-r from-primary/50 via-primary to-accent transition-all duration-500 shadow-[0_0_15px_rgba(0,255,156,0.5)]" 
                    style={{ width: `${progress}%` }} 
                  />
                </div>
              </div>

              {/* Main Panels Grid */}
              <div className="grid grid-cols-5 gap-4 flex-1 min-h-0">
                {/* Terminal Panel */}
                <div className="col-span-3 flex flex-col rounded-2xl border border-slate-800 bg-black/80 overflow-hidden shadow-2xl min-h-0 h-full">
                  <div className="bg-slate-900/80 px-4 py-2 border-b border-slate-800 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Terminal size={12} className="text-primary" />
                      <span className="text-[10px] text-white font-black uppercase tracking-widest">Terminal Alpha</span>
                    </div>
                  </div>
                  <ScrollArea className="flex-1 p-3 font-mono text-[10px] overflow-hidden" ref={scrollRef}>
                    <div className="space-y-1.5">
                      {logs.map((log) => (
                        <div key={log.id} className="flex gap-2 items-start animate-in fade-in duration-200">
                          <span className="text-slate-600 shrink-0 select-none">[{log.timestamp}]</span>
                          <span className={cn(
                            "text-slate-300 break-words",
                            log.type === 'ALPHA' || log.message.includes('OPORTUNIDADE') ? 'text-primary font-bold' : '',
                            log.message.includes('Rejeitado') || log.message.includes('ERRO') ? 'text-destructive' : '',
                            log.message.includes('validado') || log.message.includes('detectada') ? 'text-accent' : ''
                          )}>
                            {log.message}
                          </span>
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                </div>

                {/* Best Setup Panel */}
                <div className="col-span-2 flex flex-col min-h-0">
                  <div className="flex-1 bg-gradient-to-br from-slate-900/60 to-black/80 border border-slate-800 rounded-2xl p-4 flex flex-col relative overflow-hidden group min-h-0">
                    <h3 className="text-[9px] font-black text-primary uppercase tracking-[0.2em] mb-4 flex items-center gap-2 shrink-0">
                      🔥 Melhor Setup
                    </h3>

                    {bestSetup ? (
                      <div className="space-y-4 overflow-y-auto no-scrollbar flex-1 pr-1">
                        <div>
                          <p className="text-[8px] text-slate-500 uppercase font-black tracking-widest mb-0.5">Par / Direção</p>
                          <div className="flex items-center gap-2">
                            <span className="text-xl font-black text-white">{bestSetup.symbol}</span>
                            <span className={cn(
                              "px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-widest",
                              bestSetup.signal === 'LONG' ? 'bg-primary/20 text-primary' : 'bg-destructive/20 text-destructive'
                            )}>
                              {bestSetup.signal}
                            </span>
                          </div>
                        </div>

                        <div>
                          <p className="text-[8px] text-slate-500 uppercase font-black tracking-widest mb-0.5">Confiança</p>
                          <div className="flex items-center gap-1">
                            <div className="text-2xl font-mono font-black text-white">{(bestSetup.confidenceScore / 10).toFixed(1)}</div>
                            <div className="text-slate-600 font-black text-[10px]">/ 10</div>
                          </div>
                        </div>

                        <div>
                          <p className="text-[8px] text-slate-500 uppercase font-black tracking-widest mb-1">Motivo</p>
                          <p className="text-[10px] text-slate-300 leading-snug font-medium italic">
                            {humanizeDecisionReason(bestSetup.reason) || "Setup institucional validado."}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex-1 flex flex-col items-center justify-center text-center space-y-2 opacity-20">
                        <Activity size={24} />
                        <p className="text-[8px] font-black uppercase tracking-widest">Aguardando sinal...</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-800/50 shrink-0">
                <div className="flex items-center gap-3">
                  {progress < 100 && (
                    <button
                      onClick={onCancel}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl bg-destructive/10 hover:bg-destructive/20 border border-destructive/20 text-destructive transition-all"
                    >
                      <XCircle size={14} />
                      <span className="text-[9px] font-black uppercase tracking-widest">Interromper</span>
                    </button>
                  )}
                  {progress === 100 && (
                    <button 
                      onClick={onClose}
                      className="flex items-center gap-2 px-6 py-2 rounded-xl bg-primary text-black font-black uppercase tracking-widest shadow-lg hover:scale-105 transition-all text-[10px]"
                    >
                      Ver Sinais <ChevronRight size={14} />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/50 border border-slate-800">
                  <ShieldCheck size={12} className="text-primary" />
                  <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest">
                    Alpha Secure Mode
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
