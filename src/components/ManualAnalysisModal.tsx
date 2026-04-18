import React, { useState, useEffect } from "react";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle 
} from "@/components/ui/dialog";
import { Search, ShieldAlert, Cpu, Database, Binary, ChevronRight, BarChart3, Fingerprint } from "lucide-react";
import { Progress } from "@/components/ui/progress";

interface ManualAnalysisModalProps {
  isOpen: boolean;
  symbol: string;
  onComplete: () => void;
}

const ANALYSIS_STEPS = [
  { id: 1, text: "Iniciando conexão com Exchange Hub...", icon: Database },
  { id: 2, text: "Coletando OHLCV (1D, 4H, 1H, 5M)...", icon: BarChart3 },
  { id: 3, text: "Calculando indicadores Alpha (RSI, MACD, ADX)...", icon: Binary },
  { id: 4, text: "Mapeando suportes e resistências institucionais...", icon: Search },
  { id: 5, text: "Varrendo motor de manipulação Alpha Spark...", icon: Fingerprint },
  { id: 6, text: "Finalizando score institucional...", icon: ShieldAlert },
];

export const ManualAnalysisModal: React.FC<ManualAnalysisModalProps> = ({ isOpen, symbol, onComplete }) => {
  const [currentStep, setCurrentStep] = useState(0);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setCurrentStep(0);
      setProgress(0);
      
      const stepDuration = 800; // Total ~5 seconds
      const totalSteps = ANALYSIS_STEPS.length;
      
      const interval = setInterval(() => {
        setCurrentStep(prev => {
          if (prev >= totalSteps - 1) {
            clearInterval(interval);
            setTimeout(() => onComplete(), 500);
            return prev;
          }
          return prev + 1;
        });
      }, stepDuration);

      const progressInterval = setInterval(() => {
        setProgress(prev => {
          if (prev >= 100) {
            clearInterval(progressInterval);
            return 100;
          }
          return prev + 2;
        });
      }, stepDuration / 50);

      return () => {
        clearInterval(interval);
        clearInterval(progressInterval);
      };
    }
  }, [isOpen, onComplete]);

  return (
    <Dialog open={isOpen}>
      <DialogContent className="max-w-md bg-slate-950 border-slate-800 text-slate-100 shadow-2xl shadow-primary/20 p-0 overflow-hidden rounded-2xl">
        <div className="relative p-6 space-y-6 overflow-hidden">
          {/* Background Ambient Effect */}
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-primary to-transparent animate-scan-line opacity-50" />
            <div className="absolute -top-20 -left-20 w-40 h-40 bg-primary/10 rounded-full blur-3xl animate-pulse" />
          </div>

          <DialogHeader className="relative z-10">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/20 relative animate-pulse">
                <Cpu className="w-5 h-5 text-primary" />
                <div className="absolute inset-0 rounded-xl border border-primary/40 animate-ping opacity-20" />
              </div>
              <div>
                <DialogTitle className="text-lg font-bold tracking-tight text-white flex items-center gap-2">
                  Análise Profunda: <span className="text-primary">{symbol.toUpperCase()}</span>
                </DialogTitle>
                <p className="text-slate-500 text-[10px] uppercase tracking-widest font-mono">
                  Advanced Data Extraction in progress
                </p>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-5 relative z-10">
            {/* Step List */}
            <div className="space-y-3">
              {ANALYSIS_STEPS.map((step, index) => {
                const Icon = step.icon;
                const isActive = index === currentStep;
                const isCompleted = index < currentStep;

                return (
                  <div 
                    key={step.id} 
                    className={`flex items-center gap-3 transition-all duration-300 ${
                      isActive ? 'opacity-100 translate-x-2' : isCompleted ? 'opacity-40' : 'opacity-20'
                    }`}
                  >
                    <div className={`p-1.5 rounded-lg border ${
                      isActive ? 'bg-primary/20 border-primary/50' : 'bg-slate-900 border-slate-800'
                    }`}>
                      <Icon size={14} className={isActive ? 'text-primary' : 'text-slate-400'} />
                    </div>
                    <span className={`text-[11px] font-medium font-mono ${isActive ? 'text-white' : 'text-slate-400'}`}>
                      {step.text}
                    </span>
                    {isActive && (
                      <div className="flex gap-1 ml-auto">
                        <div className="w-1 h-1 rounded-full bg-primary animate-bounce [animation-delay:-0.3s]" />
                        <div className="w-1 h-1 rounded-full bg-primary animate-bounce [animation-delay:-0.15s]" />
                        <div className="w-1 h-1 rounded-full bg-primary animate-bounce" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="space-y-2 pt-2">
              <div className="flex justify-between text-[10px] font-mono mb-1">
                <span className="text-slate-500 italic">SYSTEM_STATUS: COMPUTING_ALPHAS</span>
                <span className="text-primary font-bold">{progress}%</span>
              </div>
              <Progress value={progress} className="h-1 bg-slate-900 overflow-hidden" />
            </div>
            
            <div className="bg-slate-900/50 rounded-lg p-3 border border-slate-800/50">
              <p className="text-[9px] text-slate-500 font-mono leading-relaxed">
                <span className="text-primary mr-1">{">"}</span> 
                {currentStep === ANALYSIS_STEPS.length - 1 
                  ? "ANALYSIS_COMPLETE: Matriz de dados estabilizada. Sincronizando com interface..."
                  : `ANALYZING_${symbol.toUpperCase()}: Aplicando filtros institucionais de alta fidelidade para garantir score real.`
                }
              </p>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
