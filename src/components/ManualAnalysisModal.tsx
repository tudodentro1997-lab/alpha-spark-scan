import React, { useState, useEffect } from "react";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle,
  DialogDescription
} from "@/components/ui/dialog";
import { 
  CheckCircle2, Loader2, CircleDashed, Activity, 
  Wifi, Terminal, Cpu, Database, Zap, 
  Crosshair, TrendingUp, BarChart, AlertTriangle, 
  ShieldCheck
} from "lucide-react";

interface ManualAnalysisModalProps {
  isOpen: boolean;
  symbol: string;
  onComplete: () => void;
  isDataLoaded?: boolean;
}

const PIPELINE_STEPS = [
  { id: 1, title: "Conectando à exchange", icon: Wifi, module: "Network" },
  { id: 2, title: "Coletando dados OHLCV", icon: Database, module: "Market Data" },
  { id: 3, title: "Calculando indicadores", icon: Activity, module: "Math Engine" },
  { id: 4, title: "Mapeando liquidez", icon: Crosshair, module: "Liquidity" },
  { id: 5, title: "Detectando estrutura", icon: TrendingUp, module: "Structure" },
  { id: 6, title: "Identificando OBs/FVGs", icon: ShieldCheck, module: "Smart Money" },
  { id: 7, title: "Analisando fluxo", icon: BarChart, module: "Order Flow" },
  { id: 8, title: "Detectando exaustão", icon: AlertTriangle, module: "Reversal" },
  { id: 9, title: "Calculando score final", icon: Cpu, module: "Scoring" },
  { id: 10, title: "Gerando setup", icon: Zap, module: "Execution" },
];

export const ManualAnalysisModal: React.FC<ManualAnalysisModalProps> = ({ isOpen, symbol, onComplete, isDataLoaded = true }) => {
  const [currentStep, setCurrentStep] = useState(0);
  const [stepProgress, setStepProgress] = useState(0);
  const [completedStepsTime, setCompletedStepsTime] = useState<Record<number, number>>({});
  const [confidence, setConfidence] = useState(45.0);
  const [elapsedTime, setElapsedTime] = useState(0);
  
  // Use a ref for onComplete to avoid restarting the animation if it changes
  const onCompleteRef = React.useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  // Ref to track if data is loaded to use inside the pipeline
  const isDataLoadedRef = React.useRef(isDataLoaded);
  useEffect(() => {
    isDataLoadedRef.current = isDataLoaded;
  }, [isDataLoaded]);

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isOpen) {
      interval = setInterval(() => setElapsedTime(prev => prev + 1), 1000);
    } else {
      setElapsedTime(0);
    }
    return () => clearInterval(interval);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setCurrentStep(0);
      setCompletedStepsTime({});
      setConfidence(45.0);
      setStepProgress(0);
      return;
    }

    let isCancelled = false;
    
    const runPipeline = async () => {
      // Run through all steps except the last one normally
      for (let i = 0; i < PIPELINE_STEPS.length; i++) {
        if (isCancelled) break;
        setCurrentStep(i);
        setStepProgress(0);
        
        const stepDuration = 500 + Math.random() * 500; // Faster animation (500-1000ms)
        const startTime = Date.now();
        
        const progressInterval = setInterval(() => {
          if (isCancelled) return;
          const elapsed = Date.now() - startTime;
          const p = Math.min(100, (elapsed / stepDuration) * 100);
          setStepProgress(p);
        }, 50);

        await new Promise(resolve => setTimeout(resolve, stepDuration));
        clearInterval(progressInterval);
        
        if (isCancelled) break;
        
        setCompletedStepsTime(prev => ({ ...prev, [i]: (stepDuration / 1000) }));
        setConfidence(prev => Math.min(99.9, prev + (Math.random() * 4.5)));

        // If we are at the last step, wait for data if it's not loaded yet
        if (i === PIPELINE_STEPS.length - 1) {
          while (!isDataLoadedRef.current && !isCancelled) {
            // We are "Execution" phase, waiting for the final result
            await new Promise(resolve => setTimeout(resolve, 500));
          }
        }
      }
      
      if (!isCancelled) {
         setTimeout(() => onCompleteRef.current(), 600);
      }
    };
    
    runPipeline();
    
    return () => { isCancelled = true; };
  }, [isOpen]); // Only restart if isOpen changes

  const totalProgress = Math.min(100, Math.floor(((currentStep + (stepProgress/100)) / PIPELINE_STEPS.length) * 100));

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const MetricCard = ({ label, value, highlight = false }: { label: string, value: string, highlight?: boolean }) => (
    <div className={`p-2 rounded-lg border bg-[#070b12] flex flex-col items-center justify-center transition-all ${highlight ? 'border-[#00ff9c]/40 shadow-[0_0_15px_rgba(0,255,156,0.15)]' : 'border-slate-800'}`}>
      <span className="text-[9px] text-slate-500 font-mono mb-1">{label}</span>
      <span className={`text-sm font-bold font-mono ${highlight ? 'text-[#00ff9c]' : 'text-slate-200'}`}>{value}</span>
    </div>
  );

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onComplete()}>
      <DialogContent className="max-w-md bg-[#04070a] border-slate-800 text-slate-100 shadow-2xl shadow-[#00ff9c]/10 p-0 overflow-hidden rounded-xl" aria-describedby="manual-analysis-description">
        <DialogTitle className="sr-only">Análise Profunda Institucional</DialogTitle>
        <DialogDescription id="manual-analysis-description" className="sr-only">
          O motor Bebel está realizando uma varredura institucional no ativo.
        </DialogDescription>
        <div className="relative p-5 space-y-5 overflow-hidden">
          {/* Background Ambient Effect */}
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-[#00ff9c] to-transparent animate-scan-line opacity-50" />
            <div className="absolute -top-32 -left-32 w-64 h-64 bg-[#00ff9c]/5 rounded-full blur-[80px]" />
            <div className="absolute top-0 right-0 w-full h-full bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-[#00ff9c]/5 via-transparent to-transparent" />
          </div>

          {/* HEADER */}
          <DialogHeader className="relative z-10 border-b border-[#00ff9c]/20 pb-4">
            <div className="flex justify-between items-start">
              <div>
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <Terminal className="text-[#00ff9c] w-5 h-5" />
                  ANÁLISE PROFUNDA
                </h2>
                <p className="text-[11px] text-[#00ff9c]/70 font-mono mt-1.5 flex items-center gap-2">
                  <span className="animate-pulse">_</span>
                  {currentStep < PIPELINE_STEPS.length 
                    ? `Extraindo dados do bloco ${currentStep + 1}...` 
                    : "Finalizando leitura institucional..."}
                </p>
              </div>
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#00ff9c]/10 border border-[#00ff9c]/30">
                <div className="w-1.5 h-1.5 rounded-full bg-[#00ff9c] animate-ping absolute" />
                <div className="w-1.5 h-1.5 rounded-full bg-[#00ff9c] relative" />
                <span className="text-[9px] font-bold text-[#00ff9c] tracking-widest">AO VIVO</span>
              </div>
            </div>
          </DialogHeader>

          {/* STATUS BLOCK */}
          <div className="grid grid-cols-4 gap-2 relative z-10">
            <MetricCard label="PROGRESSO" value={`${totalProgress}%`} />
            <MetricCard label="TEMPO" value={formatTime(elapsedTime)} />
            <MetricCard label="ETAPAS" value={`${Math.min(currentStep, 10)}/10`} />
            <MetricCard label="QUALIDADE" value={`${confidence.toFixed(1)}%`} highlight />
          </div>

          {/* PIPELINE */}
          <div className="space-y-1.5 max-h-[280px] overflow-y-auto pr-1 relative z-10 scrollbar-thin scrollbar-thumb-slate-800">
            {PIPELINE_STEPS.map((step, idx) => {
              const isCompleted = idx < currentStep;
              const isActive = idx === currentStep;
              const Icon = step.icon;
              
              return (
                <div key={step.id} className={`flex items-center gap-3 p-2.5 rounded-lg border transition-all duration-300 ${
                  isActive ? 'bg-[#00ff9c]/10 border-[#00ff9c]/40 shadow-[0_0_15px_rgba(0,255,156,0.1)]' :
                  isCompleted ? 'bg-slate-900/40 border-slate-800' : 'bg-slate-950/30 border-slate-900/50 opacity-40'
                }`}>
                  <div className="w-5 h-5 flex items-center justify-center shrink-0">
                    {isCompleted ? <CheckCircle2 className="w-4 h-4 text-[#00ff9c]" /> :
                     isActive ? <Loader2 className="w-4 h-4 text-[#00ff9c] animate-spin" /> :
                     <CircleDashed className="w-4 h-4 text-slate-600" />}
                  </div>
                  
                  <div className="flex-1 flex flex-col">
                    <span className={`text-[11px] font-medium font-mono tracking-wide ${isActive ? 'text-[#00ff9c]' : isCompleted ? 'text-slate-300' : 'text-slate-500'}`}>
                      {step.title}
                    </span>
                    {isActive && (
                      <div className="w-full h-1 bg-slate-950 rounded-full mt-2 overflow-hidden border border-[#00ff9c]/20">
                        <div className="h-full bg-[#00ff9c] transition-all duration-75 relative" style={{ width: `${stepProgress}%` }}>
                          <div className="absolute inset-0 bg-white/30 animate-pulse" />
                        </div>
                      </div>
                    )}
                  </div>
                  
                  <div className="text-[10px] font-mono text-slate-500 w-8 text-right">
                    {isCompleted ? `${completedStepsTime[idx]?.toFixed(1)}s` : isActive ? '...' : ''}
                  </div>
                </div>
              );
            })}
          </div>

          {/* ACTIVE BLOCK */}
          <div className="mt-2 p-3 rounded-xl bg-[#070b12] border border-[#00ff9c]/20 relative overflow-hidden z-10 group">
            <div className="absolute top-0 left-0 w-1 h-full bg-[#00ff9c] shadow-[0_0_10px_#00ff9c]" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#00ff9c]/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
            <div className="flex justify-between items-center pl-3">
              <div>
                <span className="text-[9px] text-slate-500 font-mono tracking-widest uppercase">Foco do Motor:</span>
                <p className="text-[13px] font-bold text-white mt-1 tracking-wide">
                  {currentStep < PIPELINE_STEPS.length ? PIPELINE_STEPS[currentStep].module : "Análise Concluída"}
                </p>
              </div>
              <div className="p-2 rounded-lg bg-[#00ff9c]/10 border border-[#00ff9c]/20">
                {currentStep < PIPELINE_STEPS.length ? (
                   <Activity className="text-[#00ff9c] w-4 h-4 animate-pulse" />
                ) : (
                   <CheckCircle2 className="text-[#00ff9c] w-4 h-4" />
                )}
              </div>
            </div>
          </div>

          {/* FOOTER */}
          <div className="pt-3 border-t border-slate-800 flex justify-between items-center text-[9px] font-mono text-slate-500 relative z-10">
            <div className="flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-[#00ff9c] animate-pulse" />
              API ONLINE
            </div>
            <div className="flex items-center gap-1">
              <Zap className="w-3 h-3 text-slate-400" />
              {((currentStep / Math.max(1, elapsedTime)) * 10).toFixed(1)} op/s
            </div>
            <div className="text-slate-300 font-bold bg-slate-800 px-2 py-0.5 rounded">
              {symbol.toUpperCase()}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
