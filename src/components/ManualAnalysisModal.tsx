import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  CheckCircle2, Loader2, CircleDashed, Activity,
  Wifi, Terminal, Cpu, Database, Zap,
  Crosshair, TrendingUp, BarChart, AlertTriangle,
  ShieldCheck, Radar,
} from "lucide-react";

interface ManualAnalysisModalProps {
  isOpen: boolean;
  symbol: string;
  onComplete: () => void;
  isDataLoaded?: boolean;
  speed?: 'normal' | 'fast';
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

export const ManualAnalysisModal: React.FC<ManualAnalysisModalProps> = ({ isOpen, symbol, onComplete, isDataLoaded = true, speed = 'normal' }) => {
  const [currentStep, setCurrentStep] = useState(0);
  const [stepProgress, setStepProgress] = useState(0);
  const [completedStepsTime, setCompletedStepsTime] = useState<Record<number, number>>({});
  const [confidence, setConfidence] = useState(45.0);
  const [elapsedTime, setElapsedTime] = useState(0);

  const onCompleteRef = React.useRef(onComplete);
  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);

  const isDataLoadedRef = React.useRef(isDataLoaded);
  useEffect(() => { isDataLoadedRef.current = isDataLoaded; }, [isDataLoaded]);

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
      for (let i = 0; i < PIPELINE_STEPS.length; i++) {
        if (isCancelled) break;
        setCurrentStep(i);
        setStepProgress(0);

        const stepDuration = speed === 'fast'
          ? 90 + Math.random() * 80
          : 500 + Math.random() * 500;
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

        if (i === PIPELINE_STEPS.length - 1) {
          while (!isDataLoadedRef.current && !isCancelled) {
            await new Promise(resolve => setTimeout(resolve, 500));
          }
        }
      }

      if (!isCancelled) {
        setTimeout(() => onCompleteRef.current(), speed === 'fast' ? 150 : 600);
      }
    };

    runPipeline();
    return () => { isCancelled = true; };
  }, [isOpen, speed]);

  const totalProgress = Math.min(100, Math.floor(((currentStep + (stepProgress / 100)) / PIPELINE_STEPS.length) * 100));

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  // Circular progress geometry
  const R = 42;
  const C = 2 * Math.PI * R;
  const dash = (totalProgress / 100) * C;

  const MetricCard = ({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) => (
    <div className={`relative px-2 py-2 rounded-lg border backdrop-blur-sm transition-all overflow-hidden ${
      highlight
        ? 'border-[#4F46E5]/50 bg-gradient-to-br from-[#4F46E5]/15 to-[#00D1FF]/5 shadow-[0_0_20px_rgba(79,70,229,0.25)]'
        : 'border-white/5 bg-white/[0.02]'
    }`}>
      {highlight && (
        <div className="absolute -top-px left-2 right-2 h-px bg-gradient-to-r from-transparent via-[#00D1FF] to-transparent" />
      )}
      <div className="flex flex-col items-center justify-center">
        <span className="text-[8px] text-slate-500 font-mono tracking-[0.2em] mb-1 uppercase">{label}</span>
        <span className={`text-sm font-bold font-mono tabular-nums ${highlight ? 'text-[#00D1FF]' : 'text-white'}`}>
          {value}
        </span>
      </div>
    </div>
  );

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onComplete()}>
      <DialogContent
        className="max-w-md p-0 overflow-hidden rounded-2xl border-0 bg-transparent shadow-none"
        aria-describedby="manual-analysis-description"
      >
        <DialogTitle className="sr-only">Análise Profunda Institucional</DialogTitle>
        <DialogDescription id="manual-analysis-description" className="sr-only">
          O motor Nexus está realizando uma varredura institucional no ativo.
        </DialogDescription>

        {/* Outer holographic frame (static gradient border) */}
        <div className="relative rounded-2xl p-[1px] bg-gradient-to-br from-[#4F46E5]/60 via-[#00D1FF]/40 to-[#7C3AED]/60 shadow-[0_0_40px_rgba(79,70,229,0.25)]">
          <div className="relative rounded-2xl bg-[#05060f]/95 backdrop-blur-xl overflow-hidden">

            {/* Ambient background */}
            <div className="absolute inset-0 pointer-events-none">
              <div className="absolute -top-24 -left-24 w-72 h-72 bg-[#4F46E5]/20 rounded-full blur-[100px]" />
              <div className="absolute -bottom-24 -right-24 w-72 h-72 bg-[#00D1FF]/15 rounded-full blur-[100px]" />
              <div
                className="absolute inset-0 opacity-[0.07]"
                style={{
                  backgroundImage:
                    "linear-gradient(rgba(79,70,229,0.4) 1px, transparent 1px), linear-gradient(90deg, rgba(79,70,229,0.4) 1px, transparent 1px)",
                  backgroundSize: "28px 28px",
                  maskImage: "radial-gradient(ellipse at center, black 40%, transparent 80%)",
                }}
              />
              <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00D1FF] to-transparent animate-scan-line" />
            </div>

            <div className="relative z-10 p-5 space-y-4">
              {/* HERO — Circular Progress + Identity */}
              <DialogHeader className="pb-3 border-b border-white/5">
                <div className="flex items-center gap-4">
                  {/* Circular progress */}
                  <div className="relative w-[96px] h-[96px] shrink-0">
                    <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                      <defs>
                        <linearGradient id="progGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#00D1FF" />
                          <stop offset="100%" stopColor="#4F46E5" />
                        </linearGradient>
                      </defs>
                      <circle cx="50" cy="50" r={R} stroke="rgba(255,255,255,0.06)" strokeWidth="4" fill="none" />
                      <circle
                        cx="50" cy="50" r={R}
                        stroke="url(#progGrad)"
                        strokeWidth="4"
                        strokeLinecap="round"
                        fill="none"
                        strokeDasharray={`${dash} ${C}`}
                        style={{ filter: "drop-shadow(0 0 6px rgba(0,209,255,0.6))", transition: "stroke-dasharray 200ms ease" }}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-xl font-bold text-white font-mono tabular-nums">{totalProgress}<span className="text-xs text-slate-400">%</span></span>
                      <span className="text-[8px] text-[#00D1FF] font-mono tracking-[0.2em] uppercase">scan</span>
                    </div>
                    {/* orbital dot */}
                    <div className="absolute inset-0 animate-[spin_3s_linear_infinite]">
                      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[#00D1FF] shadow-[0_0_8px_#00D1FF]" />
                    </div>
                  </div>

                  {/* Identity */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <Radar className="w-4 h-4 text-[#00D1FF] animate-pulse" />
                      <h2 className="text-base font-bold text-white tracking-wide">ANÁLISE PROFUNDA</h2>
                    </div>
                    <div className="flex items-center gap-2 mb-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold font-mono tracking-wider bg-white/5 border border-white/10 text-white">
                        {symbol.toUpperCase()}
                      </span>
                      <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#00FF9C]/10 border border-[#00FF9C]/30">
                        <span className="relative flex w-1.5 h-1.5">
                          <span className="absolute inset-0 rounded-full bg-[#00FF9C] animate-ping opacity-75" />
                          <span className="relative w-1.5 h-1.5 rounded-full bg-[#00FF9C]" />
                        </span>
                        <span className="text-[9px] font-bold text-[#00FF9C] tracking-widest">LIVE</span>
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-400 font-mono flex items-center gap-1 truncate">
                      <Terminal className="w-3 h-3 text-[#4F46E5] shrink-0" />
                      <span className="text-[#00D1FF] animate-pulse">›</span>
                      <span className="truncate">
                        {currentStep < PIPELINE_STEPS.length
                          ? `executando ${PIPELINE_STEPS[currentStep].module.toLowerCase()}...`
                          : "análise finalizada"}
                      </span>
                    </p>
                  </div>
                </div>
              </DialogHeader>

              {/* METRICS */}
              <div className="grid grid-cols-3 gap-2">
                <MetricCard label="Tempo" value={formatTime(elapsedTime)} />
                <MetricCard label="Etapas" value={`${Math.min(currentStep, 10)}/10`} />
                <MetricCard label="Confiança" value={`${confidence.toFixed(1)}%`} highlight />
              </div>

              {/* PIPELINE */}
              <div className="relative">
                <div className="flex items-center justify-between mb-2 px-0.5">
                  <span className="text-[9px] text-slate-500 font-mono tracking-[0.2em] uppercase">Pipeline Neural</span>
                  <span className="text-[9px] text-[#4F46E5] font-mono tracking-wider">10 módulos</span>
                </div>

                <div className="relative space-y-1 max-h-[260px] overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-[#4F46E5]/30">
                  {/* Vertical timeline line */}
                  <div className="absolute left-[14px] top-2 bottom-2 w-px bg-gradient-to-b from-[#4F46E5]/0 via-[#4F46E5]/40 to-[#4F46E5]/0" />

                  {PIPELINE_STEPS.map((step, idx) => {
                    const isCompleted = idx < currentStep;
                    const isActive = idx === currentStep;
                    const Icon = step.icon;

                    return (
                      <div
                        key={step.id}
                        className={`relative flex items-center gap-3 p-2 rounded-lg border transition-all duration-300 ${
                          isActive
                            ? 'bg-gradient-to-r from-[#4F46E5]/15 via-[#00D1FF]/10 to-transparent border-[#00D1FF]/40 shadow-[0_0_20px_rgba(0,209,255,0.15)]'
                            : isCompleted
                            ? 'bg-white/[0.02] border-white/5'
                            : 'bg-transparent border-transparent opacity-40'
                        }`}
                      >
                        {/* Node */}
                        <div className={`relative w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border ${
                          isActive
                            ? 'bg-[#0a0a1a] border-[#00D1FF] shadow-[0_0_12px_rgba(0,209,255,0.6)]'
                            : isCompleted
                            ? 'bg-[#4F46E5]/10 border-[#4F46E5]/40'
                            : 'bg-[#0a0a1a] border-white/10'
                        }`}>
                          {isCompleted ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#00FF9C]" />
                          ) : isActive ? (
                            <Loader2 className="w-3.5 h-3.5 text-[#00D1FF] animate-spin" />
                          ) : (
                            <Icon className="w-3.5 h-3.5 text-slate-600" />
                          )}
                        </div>

                        {/* Title + progress */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className={`text-[11px] font-medium truncate ${
                              isActive ? 'text-white' : isCompleted ? 'text-slate-300' : 'text-slate-500'
                            }`}>
                              {step.title}
                            </span>
                            <span className={`text-[9px] font-mono tabular-nums shrink-0 ${
                              isActive ? 'text-[#00D1FF]' : isCompleted ? 'text-slate-500' : 'text-slate-700'
                            }`}>
                              {isCompleted ? `${completedStepsTime[idx]?.toFixed(1)}s` : isActive ? `${Math.floor(stepProgress)}%` : '—'}
                            </span>
                          </div>
                          {isActive && (
                            <div className="w-full h-[3px] bg-white/5 rounded-full mt-1.5 overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-[#4F46E5] via-[#00D1FF] to-[#00FF9C] rounded-full relative transition-all duration-75"
                                style={{ width: `${stepProgress}%` }}
                              >
                                <div className="absolute inset-0 bg-white/40 animate-pulse" />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* FOOTER */}
              <div className="pt-3 border-t border-white/5 flex justify-between items-center text-[9px] font-mono text-slate-500">
                <div className="flex items-center gap-1.5">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#00FF9C] animate-pulse shadow-[0_0_6px_#00FF9C]" />
                  <span className="tracking-wider">API ONLINE</span>
                </div>
                <div className="flex items-center gap-1 text-[#00D1FF]">
                  <Zap className="w-3 h-3" />
                  <span className="tabular-nums">{((currentStep / Math.max(1, elapsedTime)) * 10).toFixed(1)} op/s</span>
                </div>
                <div className="flex items-center gap-1">
                  <Cpu className="w-3 h-3 text-[#4F46E5]" />
                  <span className="tracking-wider text-slate-400">NEXUS v2</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
