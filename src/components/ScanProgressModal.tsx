import React, { useEffect, useRef } from "react";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription 
} from "@/components/ui/dialog";
import { Radar, Terminal, ShieldCheck, Activity, Search, BarChart3, ChevronRight, XCircle } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";

interface LogEntry {
  id: string;
  type: string;
  message: string;
  timestamp: string;
}

interface ScanProgressModalProps {
  isOpen: boolean;
  onClose: () => void;
  logs: LogEntry[];
  progress: number;
  currentSymbol: string | null;
  foundCount: number;
  onCancel: () => void;
}

export const ScanProgressModal = React.forwardRef<HTMLDivElement, ScanProgressModalProps>(
  ({ isOpen, onClose, onCancel, logs, progress, currentSymbol, foundCount }, ref) => {
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    }, [logs]);

    return (
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="max-w-xl bg-slate-950 border-slate-800 text-slate-100 shadow-2xl shadow-primary/20 p-0 overflow-hidden sm:rounded-2xl">
          <div ref={ref} className="relative w-full h-full">
            {/* Premium Scanning Animation Overlay */}
            <div className="absolute inset-0 pointer-events-none opacity-20 overflow-hidden">
               <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px]"></div>
               <div className="absolute top-0 left-0 w-full h-20 bg-gradient-to-b from-primary/30 to-transparent animate-scan-down"></div>
            </div>

            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary via-accent to-primary animate-pulse" />
            
            <div className="p-6 space-y-6 relative z-10">
              <DialogHeader className="space-y-1">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-primary/10 border border-primary/20 relative">
                    <Radar className="w-5 h-5 text-primary animate-spin-slow" />
                    <div className="absolute inset-0 rounded-lg border border-primary/40 animate-ping opacity-20" />
                  </div>
                  <div>
                    <DialogTitle className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                      Análise Institucional Alpha
                      <span className="text-[10px] bg-primary/20 text-primary border border-primary/30 px-1.5 py-0.5 rounded uppercase tracking-widest animate-pulse">Live</span>
                    </DialogTitle>
                    <DialogDescription className="text-slate-400 text-xs">
                      O motor está varrendo a liquidez global em busca de janelas de oportunidade.
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              {localStorage.getItem('alpha_scan_mode') === 'aggressive' && (
                <div className="bg-destructive/10 border border-destructive/20 rounded-xl p-3 flex items-start gap-3 animate-pulse">
                  <div className="bg-destructive/20 p-1.5 rounded-lg mt-0.5">
                    <ShieldCheck size={14} className="text-destructive" />
                  </div>
                  <div className="space-y-1">
                    <h5 className="text-[10px] font-bold text-destructive uppercase tracking-widest">Aviso de Risco Crítico</h5>
                    <p className="text-[10px] text-destructive/80 leading-relaxed font-medium">
                      Modo Agressivo Ativo. Detectando alta volatilidade em ativos de menor liquidez ($1M - $5M). 
                      Risco de slippage e manipulação aumentado. Recomenda-se cautela máxima.
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-4">
                {/* Institutional Stats Dashboard */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="glass-card bg-slate-900/40 p-3 border-slate-800/60 rounded-xl space-y-1">
                    <p className="text-[9px] uppercase font-bold text-slate-500 overflow-hidden whitespace-nowrap">Analizados</p>
                    <h4 className="text-lg font-mono font-bold text-slate-200">
                       {logs.find(l => l.type === 'PROGRESSO')?.stats?.analyzed || 0}
                       <span className="text-slate-600 text-[10px] ml-1">/ {logs.find(l => l.type === 'PROGRESSO')?.stats?.total || "..."}</span>
                    </h4>
                  </div>
                  <div className="glass-card bg-slate-900/40 p-3 border-slate-800/60 rounded-xl space-y-1">
                    <p className="text-[9px] uppercase font-bold text-slate-500 overflow-hidden whitespace-nowrap">Sinais Alpha</p>
                    <h4 className="text-lg font-mono font-bold text-success text-glow">
                      {logs.find(l => l.type === 'PROGRESSO')?.stats?.signals || 0}
                    </h4>
                  </div>
                  <div className="glass-card bg-slate-900/40 p-3 border-slate-800/60 rounded-xl space-y-1 relative overflow-hidden group">
                    <p className="text-[9px] uppercase font-bold text-slate-500 overflow-hidden whitespace-nowrap">Qualidade Alpha</p>
                    {(() => {
                      const rawQual = parseFloat(String(logs.find(l => l.type === 'PROGRESSO')?.stats?.avgQuality || 0));
                      // Se for entre 0 e 1, converte para 100%. Se já for > 1, assume que é escala 100.
                      const qual = rawQual <= 1 && rawQual > 0 ? rawQual * 100 : rawQual;
                      let color = "text-slate-400";
                      let label = "Fraca";
                      if (qual >= 70) { color = "text-emerald-400"; label = "Elite"; }
                      else if (qual >= 40) { color = "text-primary"; label = "Média"; }
                      
                      return (
                        <>
                          <h4 className={`text-lg font-mono font-bold ${color} text-glow transition-all duration-500`}>
                            {qual.toFixed(1)}%
                          </h4>
                          <span className={`absolute top-1 right-2 text-[7px] font-black uppercase px-1 rounded-sm border ${color.replace('text-', 'border-').replace('text-', 'bg-')}/20 opacity-0 group-hover:opacity-100 transition-opacity`}>
                            {label}
                          </span>
                        </>
                      );
                    })()}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-[11px] font-mono">
                    <span className="text-slate-400 flex items-center gap-1.5">
                       <Activity size={10} className="text-primary animate-pulse" />
                       {currentSymbol ? `VARRENDO: ${currentSymbol}` : 'INICIALIZANDO MOTOR...'}
                    </span>
                    <span className="text-primary font-bold">{progress}%</span>
                  </div>
                  <Progress value={progress} className="h-1.5 bg-slate-800" />
                </div>

                <div className="rounded-xl border border-slate-800 bg-black/60 overflow-hidden">
                  <div className="bg-slate-900/80 px-3 py-1.5 border-b border-slate-800 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Terminal size={12} className="text-slate-500" />
                      <span className="text-[10px] text-slate-500 font-mono tracking-tighter">ELITE_SCANNER_CORE_V2</span>
                    </div>
                    <div className="flex gap-1.5">
                      <div className="w-1.5 h-1.5 rounded-full bg-slate-700" />
                      <div className="w-1.5 h-1.5 rounded-full bg-slate-700" />
                    </div>
                  </div>
                  <ScrollArea className="h-44 w-full p-3 font-mono text-[10px]" ref={scrollRef}>
                    <div className="space-y-1.5">
                      {logs.map((log) => (
                        <div key={log.id} className="flex gap-2 items-start group">
                          <span className="text-slate-600 shrink-0 select-none">[{log.timestamp}]</span>
                          <span className={`px-1.5 rounded-[2px] h-3.5 flex items-center text-[8px] font-bold select-none ${
                            log.type === 'CONEXÃO' ? 'bg-blue-500/20 text-blue-400' :
                            log.type === 'DADOS' ? 'bg-amber-500/20 text-amber-400' :
                            log.type === 'INDICADORES' ? 'bg-purple-500/20 text-purple-400' :
                            log.type === 'ALPHA' ? 'bg-emerald-500/30 text-emerald-400 border border-emerald-500/30' :
                            log.type === 'PROGRESSO' ? 'hidden' :
                            'bg-slate-500/20 text-slate-400'
                          }`}>
                            {log.type === 'ALPHA' ? 'OPORTUNIDADE' : log.type}
                          </span>
                          {log.type !== 'PROGRESSO' && (
                            <span className="text-slate-400 group-hover:text-slate-200 transition-colors">
                              {log.message}
                            </span>
                          )}
                        </div>
                      ))}
                      {isOpen && progress < 100 && (
                        <div className="flex gap-2 items-center opacity-40">
                          <div className="w-1 h-3 bg-primary animate-pulse" />
                          <span className="text-[9px] italic">Processando pacotes de dados...</span>
                        </div>
                      )}
                    </div>
                  </ScrollArea>
                </div>

                {/* No Signals Found - Creative Message */}
                {progress === 100 && foundCount === 0 && (
                  <div className="bg-amber-500/5 border border-amber-500/20 rounded-xl p-4 space-y-3 animate-in fade-in slide-in-from-bottom-2 duration-500">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-amber-500/10">
                        <BarChart3 size={18} className="text-amber-500" />
                      </div>
                      <h4 className="text-sm font-bold text-amber-500">Varredura Concluída: Mercado em Calmaria</h4>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed italic">
                      "O motor Alpha varreu todo o repertório de liquidez, mas os filtros institucionais barraram todas as moedas por falta de confluência ou baixa movimentação. No trading profissional, **não operar também é operar.** Aguarde a volatilidade retornar."
                    </p>
                  </div>
                )}
              </div>

              <div className="flex justify-end items-center">
                {progress === 100 ? (
                  <button 
                    onClick={onClose}
                    className="bg-primary/10 hover:bg-primary/20 text-primary border border-primary/30 px-6 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2"
                  >
                    Ver Sinais Alpha <ChevronRight size={14} />
                  </button>
                ) : (
                  <div className="w-full flex items-center justify-between">
                    <button
                      onClick={onCancel}
                      className="text-[10px] text-red-500 hover:text-red-400 font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors"
                    >
                      <XCircle size={14} />
                      Interromper Varredura
                    </button>
                    <div className="text-[10px] text-slate-500 italic flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-primary animate-ping" />
                      Modo {localStorage.getItem('alpha_scan_mode') === 'aggressive' ? 'Agressivo Detalhado' : 'Seguro Institucional'}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }
);

ScanProgressModal.displayName = "ScanProgressModal";
