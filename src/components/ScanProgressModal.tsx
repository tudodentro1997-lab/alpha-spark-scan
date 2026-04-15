import React, { useEffect, useRef } from "react";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription 
} from "@/components/ui/dialog";
import { Radar, Terminal, ShieldCheck, Activity, Search, BarChart3, ChevronRight } from "lucide-react";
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
}

export const ScanProgressModal = React.forwardRef<HTMLDivElement, ScanProgressModalProps>(
  ({ isOpen, onClose, logs, progress, currentSymbol, foundCount }, ref) => {
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    }, [logs]);

    return (
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        {/* Pass ref to DialogContent if that's what receives it, or wrap in a div */}
        <DialogContent className="max-w-xl bg-slate-950 border-slate-800 text-slate-100 shadow-2xl shadow-primary/20 p-0 overflow-hidden sm:rounded-2xl">
          <div ref={ref} className="relative w-full h-full">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary via-accent to-primary animate-pulse" />
            
            <div className="p-6 space-y-6">
              <DialogHeader className="space-y-1">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-primary/10 border border-primary/20">
                    <Radar className="w-5 h-5 text-primary animate-spin-slow" />
                  </div>
                  <div>
                    <DialogTitle className="text-xl font-bold tracking-tight text-white">
                      Análise Institucional Adaptativa
                    </DialogTitle>
                    <DialogDescription className="text-slate-400 text-xs">
                      A IA está realizando varredura profunda diretamente no Hub de Liquidez.
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="glass-card bg-slate-900/50 p-4 border-slate-800 rounded-xl space-y-2">
                    <p className="text-[10px] uppercase font-bold text-slate-500 flex items-center gap-1">
                      <Activity size={10} className="text-primary" /> Ativo Atual
                    </p>
                    <h4 className="text-2xl font-mono font-bold text-primary">
                      {currentSymbol || "Iniciando..."}
                    </h4>
                  </div>
                  <div className="glass-card bg-slate-900/50 p-4 border-slate-800 rounded-xl space-y-2">
                    <p className="text-[10px] uppercase font-bold text-slate-500 flex items-center gap-1">
                      <ShieldCheck size={10} className="text-success" /> Ativos Encontrados
                    </p>
                    <h4 className="text-2xl font-mono font-bold text-success text-glow">
                      {foundCount}
                    </h4>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-[11px] font-mono">
                    <span className="text-slate-400">PROGRESSO GLOBAL</span>
                    <span className="text-primary font-bold">{progress}%</span>
                  </div>
                  <Progress value={progress} className="h-1.5 bg-slate-800" />
                </div>

                <div className="rounded-xl border border-slate-800 bg-black/60 overflow-hidden">
                  <div className="bg-slate-900/80 px-3 py-1.5 border-b border-slate-800 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Terminal size={12} className="text-slate-500" />
                      <span className="text-[10px] font-mono text-slate-400">ENGINE_LOG_STREAM</span>
                    </div>
                    <div className="flex gap-1">
                      <div className="w-2 h-2 rounded-full bg-red-500/50" />
                      <div className="w-2 h-2 rounded-full bg-yellow-500/50" />
                      <div className="w-2 h-2 rounded-full bg-green-500/50" />
                    </div>
                  </div>
                  <ScrollArea className="h-48 w-full p-3 font-mono text-[11px]" ref={scrollRef}>
                    <div className="space-y-1.5">
                      {logs.map((log) => (
                        <div key={log.id} className="flex gap-2 items-start group">
                          <span className="text-slate-600 shrink-0 select-none">[{log.timestamp}]</span>
                          <span className={`px-1 rounded-[2px] h-4 flex items-center text-[9px] font-bold select-none ${
                            log.type === 'CONEXÃO' ? 'bg-blue-500/20 text-blue-400' :
                            log.type === 'INDICADORES' ? 'bg-purple-500/20 text-purple-400' :
                            'bg-slate-500/20 text-slate-400'
                          }`}>
                            {log.type}
                          </span>
                          <span className="text-slate-300 group-hover:text-white transition-colors">
                            {log.message}
                          </span>
                        </div>
                      ))}
                      {isOpen && (
                        <div className="flex gap-2 items-center">
                          <span className="w-1.5 h-3 bg-primary animate-blink" />
                          <span className="text-primary/50 text-[10px] italic">Aguardando telemetria...</span>
                        </div>
                      )}
                    </div>
                  </ScrollArea>
                </div>
              </div>

              <div className="flex justify-between items-center bg-slate-900/30 p-3 rounded-xl border border-slate-800/50">
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-1.5">
                    <Search size={12} className="text-muted-foreground" />
                    <span className="text-[10px] text-muted-foreground">SCAN_API: ACTIVE</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <BarChart3 size={12} className="text-muted-foreground" />
                    <span className="text-[10px] text-muted-foreground">ENGINE: L4_ADAPTIVE</span>
                  </div>
                </div>
                {progress === 100 && (
                  <button 
                    onClick={onClose}
                    className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1"
                  >
                    Concluído <ChevronRight size={12} />
                  </button>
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
