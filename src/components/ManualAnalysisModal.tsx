import React, { useState, useEffect, useMemo } from "react";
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
  logs?: string[];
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
  { id: 10, title: "Gerando veredito e plano", icon: Zap, module: "Decision" },
];

interface DiagnosticCardProps {
  title: string;
  status: "idle" | "active" | "completed";
  icon: React.ComponentType<any>;
  message: string;
}

const DiagnosticCard: React.FC<DiagnosticCardProps> = ({ title, status, icon: Icon, message }) => {
  const isActive = status === "active";
  const isCompleted = status === "completed";

  return (
    <div className={`relative p-3 rounded-xl border backdrop-blur-sm transition-all duration-350 flex flex-col justify-between h-[85px] overflow-hidden ${
      isCompleted
        ? 'border-[#00FF9C]/25 bg-[#00FF9C]/[0.02] shadow-[0_0_12px_rgba(0,255,156,0.03)]'
        : isActive
        ? 'border-[#00D1FF]/40 bg-gradient-to-br from-[#4F46E5]/15 to-[#00D1FF]/5 shadow-[0_0_15px_rgba(0,209,255,0.12)]'
        : 'border-white/5 bg-white/[0.01] opacity-40'
    }`}>
      {/* Light sweep indicator for active state */}
      {isActive && (
        <div 
          className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00D1FF] to-transparent animate-[laser-sweep_1.5s_linear_infinite]" 
        />
      )}
      
      <div className="flex items-start justify-between w-full">
        <span className={`text-[10px] font-bold font-mono tracking-wider transition-colors duration-300 ${
          isCompleted ? 'text-[#00FF9C]' : isActive ? 'text-[#00D1FF]' : 'text-slate-500'
        }`}>
          {title}
        </span>
        <div className="shrink-0">
          {isCompleted ? (
            <CheckCircle2 className="w-4 h-4 text-[#00FF9C] drop-shadow-[0_0_4px_rgba(0,255,156,0.4)]" />
          ) : isActive ? (
            <Loader2 className="w-4 h-4 text-[#00D1FF] animate-spin" />
          ) : (
            <Icon className="w-4 h-4 text-slate-600" />
          )}
        </div>
      </div>

      <div className="mt-1">
        <span className={`text-[9.5px] font-mono leading-tight block line-clamp-2 ${
          isCompleted ? 'text-slate-300' : isActive ? 'text-white font-medium' : 'text-slate-600'
        }`}>
          {message}
        </span>
      </div>
    </div>
  );
};

export const ManualAnalysisModal: React.FC<ManualAnalysisModalProps> = ({ isOpen, symbol, onComplete, isDataLoaded = false, speed = 'normal', logs = [] }) => {
  const [currentStep, setCurrentStep] = useState(0);
  const [stepProgress, setStepProgress] = useState(0);
  const [elapsedTime, setElapsedTime] = useState(0);

  const onCompleteRef = React.useRef(onComplete);
  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);

  useEffect(() => {
    if (!isOpen || !isDataLoaded) return;
    setCurrentStep(PIPELINE_STEPS.length);
    setStepProgress(100);
    onCompleteRef.current();
  }, [isDataLoaded, isOpen]);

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
      setStepProgress(0);
      return;
    }

    let isCancelled = false;

    const runPipeline = async () => {
      for (let i = 0; i < PIPELINE_STEPS.length; i++) {
        if (isCancelled) break;
        setCurrentStep(i);
        setStepProgress(0);

        const stepDuration = speed === 'fast' ? 120 : 700;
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

        if (i === PIPELINE_STEPS.length - 1) {
          setStepProgress(95);
        }
      }
    };

    runPipeline();
    return () => { isCancelled = true; };
  }, [isOpen, speed]);

  const calculatedProgress = Math.floor(((currentStep + (stepProgress / 100)) / PIPELINE_STEPS.length) * 100);
  const totalProgress = isDataLoaded ? 100 : Math.min(95, calculatedProgress);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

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

  // Diagnostics states based on currentStep & isDataLoaded
  const diagnostics = useMemo(() => {
    const isFinished = isDataLoaded || currentStep >= PIPELINE_STEPS.length;

    // Card 1: Conexão & Mercado (Steps 0, 1)
    let card1Status: "idle" | "active" | "completed" = "idle";
    let card1Msg = "Aguardando canal...";
    if (isFinished) {
      card1Status = "completed";
      card1Msg = "Conectado. 500 candles.";
    } else if (currentStep === 0) {
      card1Status = "active";
      card1Msg = "Estabelecendo handshake...";
    } else if (currentStep === 1) {
      card1Status = "active";
      card1Msg = "Injetando candles (15m, 1D)...";
    } else if (currentStep > 1) {
      card1Status = "completed";
      card1Msg = "Exchange conectada & alimentada";
    }

    // Card 2: Métricas & Indicadores (Step 2)
    let card2Status: "idle" | "active" | "completed" = "idle";
    let card2Msg = "Aguardando feed...";
    if (isFinished) {
      card2Status = "completed";
      card2Msg = "EMAs, ATR & osciladores.";
    } else if (currentStep < 2) {
      card2Status = "idle";
      card2Msg = "Aguardando feed...";
    } else if (currentStep === 2) {
      card2Status = "active";
      card2Msg = "Computando EMAs & volatilidade...";
    } else if (currentStep > 2) {
      card2Status = "completed";
      card2Msg = "Indicadores matemáticos calculados";
    }

    // Card 3: Smart Money Zones (Steps 3, 4, 5, 6, 7)
    let card3Status: "idle" | "active" | "completed" = "idle";
    let card3Msg = "Aguardando matemática...";
    if (isFinished) {
      card3Status = "completed";
      card3Msg = "Estrutura & OBs/FVGs.";
    } else if (currentStep < 3) {
      card3Status = "idle";
      card3Msg = "Aguardando matemática...";
    } else if (currentStep >= 3 && currentStep <= 7) {
      card3Status = "active";
      if (currentStep === 3) card3Msg = "Mapeando liquidez BSL/SSL...";
      else if (currentStep === 4) card3Msg = "Confirmando BOS / CHoCH...";
      else if (currentStep === 5) card3Msg = "Localizando OBs & FVGs...";
      else if (currentStep === 6) card3Msg = "Analisando CVD & delta volume...";
      else if (currentStep === 7) card3Msg = "Verificando exaustão/reversão...";
    } else if (currentStep > 7) {
      card3Status = "completed";
      card3Msg = "Zonas de liquidez & estrutura mapeadas";
    }

    // Card 4: Decisão & Setup (Steps 8, 9)
    let card4Status: "idle" | "active" | "completed" = "idle";
    let card4Msg = "Aguardando mapeamento...";
    if (isFinished) {
      card4Status = "completed";
      card4Msg = "Setup gerado & disparado.";
    } else if (currentStep < 8) {
      card4Status = "idle";
      card4Msg = "Aguardando mapeamento...";
    } else if (currentStep === 8) {
      card4Status = "active";
      card4Msg = "Calculando score técnico...";
    } else if (currentStep === 9) {
      card4Status = "active";
      card4Msg = "Calculando Entrada/Stop/TP...";
    } else if (currentStep >= 10) {
      card4Status = "completed";
      card4Msg = "Plano operacional finalizado";
    }

    return {
      card1: { status: card1Status, message: card1Msg, icon: Database },
      card2: { status: card2Status, message: card2Msg, icon: Activity },
      card3: { status: card3Status, message: card3Msg, icon: Crosshair },
      card4: { status: card4Status, message: card4Msg, icon: Cpu },
    };
  }, [currentStep, isDataLoaded]);

  const SpectrumAnalyzer = () => (
    <div className="flex items-end gap-1 h-5 px-2 bg-black/35 rounded border border-white/5">
      {[0, 1, 2, 3, 4, 5, 6, 7].map(idx => (
        <div
          key={idx}
          className="w-0.5 bg-gradient-to-t from-[#4F46E5] to-[#00D1FF] rounded-t-full"
          style={{
            animation: `spectrum-bounce 0.8s ease-in-out infinite alternate`,
            animationDelay: `${idx * 0.1}s`,
            height: '15%'
          }}
        />
      ))}
    </div>
  );

  const CandlestickChartScanner = () => {
    // 26 candles representing a realistic double bottom accumulation followed by a strong breakout pump
    const candles = [
      // 1. Initial downtrend
      { type: "red", open: 62, close: 54, low: 52, high: 65 },
      { type: "red", open: 54, close: 48, low: 45, high: 56 },
      { type: "green", open: 48, close: 50, low: 46, high: 52 },
      { type: "red", open: 50, close: 42, low: 40, high: 52 },
      { type: "red", open: 42, close: 36, low: 34, high: 44 },
      // 2. Accumulation Range (Double Bottom)
      { type: "green", open: 36, close: 40, low: 32, high: 42 },
      { type: "red", open: 40, close: 35, low: 30, high: 41 }, // support test 1
      { type: "green", open: 35, close: 38, low: 33, high: 40 },
      { type: "red", open: 38, close: 34, low: 28, high: 39 },  // support test 2 (sweep low)
      { type: "green", open: 34, close: 39, low: 32, high: 41 },
      // 3. Breakout/MSS (Market Structure Shift)
      { type: "green", open: 39, close: 48, low: 38, high: 50 }, // strong candle
      { type: "red", open: 48, close: 44, low: 42, high: 49 },  // minor pullback / retest
      { type: "green", open: 44, close: 56, low: 43, high: 58 }, // continuation
      { type: "green", open: 56, close: 68, low: 54, high: 70 }, // breakout of high
      // 4. Consolidation before next leg
      { type: "red", open: 68, close: 62, low: 60, high: 69 },
      { type: "green", open: 62, close: 65, low: 61, high: 66 },
      { type: "red", open: 65, close: 60, low: 58, high: 66 },  // retest of previous resistance
      // 5. Continuation Pump (Bull run)
      { type: "green", open: 60, close: 72, low: 59, high: 74 },
      { type: "green", open: 72, close: 84, low: 71, high: 86 },
      { type: "red", open: 84, close: 78, low: 76, high: 85 },  // quick profit taking
      { type: "green", open: 78, close: 88, low: 77, high: 90 },
      { type: "green", open: 88, close: 94, low: 86, high: 96 },
      { type: "red", open: 94, close: 90, low: 88, high: 95 },
      { type: "green", open: 90, close: 97, low: 89, high: 99 },
      { type: "green", open: 97, close: 99, low: 96, high: 100 },
      { type: "red", open: 99, close: 95, low: 93, high: 100 },
    ];

    // Compute EMA 9 points dynamically from the candles
    const ema9Points = useMemo(() => {
      return candles.map((c, i) => {
        const avg = (c.open + c.close) / 2;
        const x = 15 + i * 13;
        const y = 100 - avg;
        return `${x},${y}`;
      }).join(" ");
    }, []);

    // Compute EMA 21 points dynamically with a simple running average
    const ema21Points = useMemo(() => {
      return candles.map((c, i) => {
        const startIdx = Math.max(0, i - 3);
        const slice = candles.slice(startIdx, i + 1);
        const avg = slice.reduce((sum, curr) => sum + (curr.open + curr.close) / 2, 0) / slice.length;
        const x = 15 + i * 13;
        const y = 100 - avg + 3; // Offset slightly downward for visual separation
        return `${x},${y}`;
      }).join(" ");
    }, []);

    return (
      <div className="relative border border-white/10 rounded-xl overflow-hidden h-[95px] bg-[#020205] shadow-inner select-none animate-[scan-pulse_4s_infinite]">
        {/* Background gridlines */}
        <div className="absolute inset-0 pointer-events-none opacity-20">
          <div className="w-full h-full" style={{
            backgroundImage: "linear-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 255, 255, 0.05) 1px, transparent 1px)",
            backgroundSize: "30px 18px"
          }} />
        </div>

        {/* Chart SVG */}
        <svg className="w-full h-full px-4 py-2" viewBox="0 0 350 100" preserveAspectRatio="none">
          {/* Zonas de interesse (OB / FVG) com transparência e borda tracejada */}
          <rect x="90" y="55" width="95" height="15" fill="rgba(79, 70, 229, 0.08)" stroke="rgba(79, 70, 229, 0.25)" strokeDasharray="3,3" />
          <text x="95" y="64" fill="rgba(0, 209, 255, 0.4)" fontSize="6" fontFamily="monospace">OB 15M (MITIGATED)</text>
          
          <rect x="180" y="25" width="100" height="20" fill="rgba(0, 255, 156, 0.05)" stroke="rgba(0, 255, 156, 0.15)" strokeDasharray="3,3" />
          <text x="185" y="36" fill="rgba(0, 255, 156, 0.4)" fontSize="6" fontFamily="monospace">FVG 1H (INBALANCE)</text>

          {/* Volume Bars at the base */}
          {candles.map((c, i) => {
            const isGreen = c.type === "green";
            const color = isGreen ? "#00FF9C" : "#FF3B30";
            const x = 15 + i * 13;
            const mockVolumeHeight = Math.abs(c.open - c.close) * 0.8 + (i % 2 === 0 ? 5 : 2);
            const height = Math.min(18, mockVolumeHeight);
            const y = 100 - height;

            return (
              <rect 
                key={`vol-${i}`}
                x={x - 1.5} 
                y={y} 
                width="3" 
                height={height} 
                fill={color} 
                opacity="0.15" 
              />
            );
          })}

          {/* EMA indicators */}
          <polyline points={ema9Points} fill="none" stroke="#00D1FF" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.45" />
          <polyline points={ema21Points} fill="none" stroke="#7C3AED" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.45" strokeDasharray="3,2" />

          {/* Candlesticks */}
          {candles.map((c, i) => {
            const isGreen = c.type === "green";
            const color = isGreen ? "#00FF9C" : "#FF3B30";
            const x = 15 + i * 13;
            
            // Invert Y coordinates since SVG 0 is at top, max is at bottom
            const yTop = 100 - c.high;
            const yBottom = 100 - c.low;
            const yBodyTop = 100 - Math.max(c.open, c.close);
            const bodyHeight = Math.abs(c.open - c.close);

            return (
              <g key={i} className="transition-all duration-300">
                {/* Shadow/Glow under candle body */}
                <rect 
                  x={x - 2} 
                  y={yBodyTop} 
                  width="4" 
                  height={bodyHeight} 
                  fill={color} 
                  opacity="0.15" 
                  style={{ filter: `blur(2px)` }}
                />
                {/* Wick */}
                <line 
                  x1={x} 
                  y1={yTop} 
                  x2={x} 
                  y2={yBottom} 
                  stroke={color} 
                  strokeWidth="1" 
                  opacity="0.7"
                />
                {/* Body */}
                <rect 
                  x={x - 2} 
                  y={yBodyTop} 
                  width="4" 
                  height={bodyHeight} 
                  fill={color} 
                  stroke={color}
                  strokeWidth="0.5"
                  rx="0.5"
                />
              </g>
            );
          })}
        </svg>

        {/* Holographic Laser Scanner Wave sweeping horizontally (slowed to 12s, anchored with left-0 and unique keyframes) */}
        <div 
          className="absolute left-0 top-0 bottom-0 w-[2px] bg-gradient-to-b from-[#00D1FF] via-[#4F46E5] to-[#00D1FF] shadow-[0_0_12px_rgba(0,209,255,0.7),0_0_24px_rgba(79,70,229,0.5)] pointer-events-none animate-[candlestick-laser-sweep_12s_linear_infinite]" 
        />
        
        {/* Scanning laser overlay glow (slowed to 12s, anchored with left-0 and unique keyframes) */}
        <div 
          className="absolute left-0 top-0 bottom-0 w-24 bg-gradient-to-r from-transparent via-[#00D1FF]/5 to-transparent pointer-events-none animate-[candlestick-laser-sweep_12s_linear_infinite]" 
          style={{ 
            transform: "translateX(-48px)" // Center on the line
          }}
        />

        {/* Technical HUD Overlay on the chart corners */}
        <div className="absolute top-1.5 left-2 text-[6.5px] text-[#00D1FF]/50 font-mono tracking-widest uppercase">
          ALPHA SCANNER V2 // REALTIME_FEED
        </div>
        <div className="absolute bottom-1.5 right-2 text-[6.5px] text-slate-500 font-mono tracking-wider">
          GRID: 30x18 TIMEOUT: 120s
        </div>
      </div>
    );
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onComplete()}>
      <DialogContent
        className="max-w-md p-0 overflow-hidden rounded-2xl border-0 bg-transparent shadow-none"
      >
        <DialogTitle className="sr-only">Análise Profunda Institucional</DialogTitle>
        <DialogDescription className="sr-only">
          O motor Nexus está realizando uma varredura institucional no ativo.
        </DialogDescription>

        <style>{`
          @keyframes scan-glow {
            0%, 100% { box-shadow: 0 0 15px rgba(0, 209, 255, 0.25), inset 0 0 15px rgba(0, 209, 255, 0.1); }
            50% { box-shadow: 0 0 25px rgba(0, 209, 255, 0.5), inset 0 0 25px rgba(0, 209, 255, 0.25); }
          }
          @keyframes sweep {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
          }
          @keyframes cyber-scan {
            0% { top: 0%; opacity: 0; }
            10% { opacity: 0.8; }
            90% { opacity: 0.8; }
            100% { top: 100%; opacity: 0; }
          }
          @keyframes spectrum-bounce {
            0% { height: 15%; }
            100% { height: 100%; }
          }
          @keyframes scan-pulse {
            0%, 100% { border-color: rgba(0, 209, 255, 0.2); box-shadow: 0 0 10px rgba(0, 209, 255, 0.05); }
            50% { border-color: rgba(0, 209, 255, 0.4); box-shadow: 0 0 18px rgba(0, 209, 255, 0.15); }
          }
          @keyframes laser-sweep {
            0% { left: 0%; }
            50% { left: 100%; }
            100% { left: 0%; }
          }
          @keyframes candlestick-laser-sweep {
            0% { left: 0%; }
            50% { left: 100%; }
            100% { left: 0%; }
          }
        `}</style>

        {/* Outer holographic frame (static gradient border) */}
        <div className="relative rounded-2xl p-[1px] bg-gradient-to-br from-[#4F46E5]/60 via-[#00D1FF]/40 to-[#7C3AED]/60 shadow-[0_0_40px_rgba(79,70,229,0.25)]">
          <div className="relative rounded-2xl bg-[#05060f]/95 backdrop-blur-xl overflow-hidden">

            {/* Ambient background */}
            <div className="absolute inset-0 pointer-events-none">
              <div className="absolute -top-24 -left-24 w-72 h-72 bg-[#4F46E5]/20 rounded-full blur-[100px]" />
              <div className="absolute -bottom-24 -right-24 w-72 h-72 bg-[#00D1FF]/15 rounded-full blur-[100px]" />
              <div
                className="absolute inset-0 opacity-[0.05]"
                style={{
                  backgroundImage:
                    "linear-gradient(rgba(0, 209, 255, 0.3) 1px, transparent 1px), linear-gradient(90deg, rgba(0, 209, 255, 0.3) 1px, transparent 1px)",
                  backgroundSize: "20px 20px",
                  maskImage: "radial-gradient(ellipse at center, black 60%, transparent 100%)",
                  WebkitMaskImage: "radial-gradient(ellipse at center, black 60%, transparent 100%)"
                }}
              />
              <div 
                className="absolute left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00D1FF] to-transparent" 
                style={{ animation: "cyber-scan 3s linear infinite" }}
              />
            </div>

            <div className="relative z-10 p-5 space-y-4">
              {/* HERO — Circular Progress + Identity */}
              <DialogHeader className="pb-3 border-b border-white/5">
                <div className="flex items-center gap-4">
                  {/* Concentric rotating rings */}
                  <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                    {/* Outer target lock lines */}
                    <div className="absolute -inset-1 pointer-events-none">
                      <div className="absolute top-0 left-0 w-2.5 h-2.5 border-t border-l border-[#00D1FF]/70" />
                      <div className="absolute top-0 right-0 w-2.5 h-2.5 border-t border-r border-[#00D1FF]/70" />
                      <div className="absolute bottom-0 left-0 w-2.5 h-2.5 border-b border-l border-[#00D1FF]/70" />
                      <div className="absolute bottom-0 right-0 w-2.5 h-2.5 border-b border-r border-[#00D1FF]/70" />
                    </div>

                    {/* Rotating Outer Ring (Clockwise) */}
                    <div 
                      className="absolute inset-0 rounded-full border-2 border-dashed border-[#00D1FF]/30" 
                      style={{ animation: "sweep 12s linear infinite" }}
                    />

                    {/* Rotating Middle Ring (Counter-Clockwise) */}
                    <div 
                      className="absolute inset-1.5 rounded-full border border-dotted border-[#4F46E5]/60" 
                      style={{ animation: "sweep 8s linear infinite reverse" }}
                    />

                    {/* Radar Sweep Overlay */}
                    <div 
                      className="absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,transparent_40%,rgba(0,209,255,0.1))] pointer-events-none"
                      style={{
                        animation: "sweep 3s linear infinite",
                        maskImage: "radial-gradient(circle, transparent 35%, black 100%)",
                        WebkitMaskImage: "radial-gradient(circle, transparent 35%, black 100%)"
                      }}
                    />

                    {/* Pulsing Core */}
                    <div 
                      className="absolute inset-3 rounded-full bg-gradient-to-br from-[#4F46E5]/15 to-[#00D1FF]/5 border border-[#00D1FF]/30 flex flex-col items-center justify-center"
                      style={{ animation: "scan-glow 2s ease-in-out infinite" }}
                    >
                      <span className="text-lg font-black text-white font-mono leading-none tabular-nums">
                        {totalProgress}
                        <span className="text-[10px] text-slate-400 font-bold">%</span>
                      </span>
                      <span className="text-[7px] text-[#00D1FF] font-mono tracking-widest mt-0.5 uppercase">core</span>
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
                        <span className="text-[9px] font-bold text-[#00FF9C] tracking-widest">SOLICITACAO</span>
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-400 font-mono flex items-center gap-1 truncate">
                      <Terminal className="w-3 h-3 text-[#4F46E5] shrink-0" />
                      <span className="text-[#00D1FF] animate-pulse">›</span>
                      <span className="truncate">
                        {currentStep < PIPELINE_STEPS.length
                          ? `fluxo previsto: ${PIPELINE_STEPS[currentStep].module.toLowerCase()}`
                          : "análise finalizada"}
                      </span>
                    </p>
                  </div>
                </div>
              </DialogHeader>

              {/* METRICS */}
              <div className="grid grid-cols-3 gap-2">
                <MetricCard label="Tempo" value={formatTime(elapsedTime)} />
                <MetricCard label="Fluxo visual" value={`${Math.min(currentStep, 10)}/10`} />
                <MetricCard label="Dados reais" value={isDataLoaded ? "PRONTOS" : "COLETANDO"} highlight />
              </div>
              <p className="text-[9px] text-slate-500 font-mono">
                Progresso ilustrativo. O servidor retorna apenas o resultado final da análise.
              </p>

              {/* CANDLESTICK CHART SCANNER */}
              <CandlestickChartScanner />

              {/* 2x2 DIAGNOSTICS GRID */}
              <div className="grid grid-cols-2 gap-2">
                <DiagnosticCard 
                  title="CONEXÃO & MERCADO"
                  status={diagnostics.card1.status}
                  icon={diagnostics.card1.icon}
                  message={diagnostics.card1.message}
                />
                <DiagnosticCard 
                  title="MÉTRICAS & EMAS"
                  status={diagnostics.card2.status}
                  icon={diagnostics.card2.icon}
                  message={diagnostics.card2.message}
                />
                <DiagnosticCard 
                  title="SMART MONEY ZONES"
                  status={diagnostics.card3.status}
                  icon={diagnostics.card3.icon}
                  message={diagnostics.card3.message}
                />
                <DiagnosticCard 
                  title="DECISÃO & SETUP"
                  status={diagnostics.card4.status}
                  icon={diagnostics.card4.icon}
                  message={diagnostics.card4.message}
                />
              </div>

              {/* SYSTEM STATUS GRID */}
              <div className="grid grid-cols-2 gap-2 border border-white/5 rounded-xl bg-white/[0.01] p-3">
                <div className="flex flex-col gap-1.5 justify-center">
                  <div className="flex items-center justify-between text-[8px] text-slate-500 font-mono tracking-wider uppercase">
                    <span>Cpu load</span>
                    <span className="text-slate-300">{totalProgress}%</span>
                  </div>
                  {/* Cpu progress bar */}
                  <div className="h-2 bg-white/5 rounded-full overflow-hidden border border-white/10 relative">
                    <div 
                      className="h-full bg-gradient-to-r from-[#4F46E5] to-[#00D1FF] rounded-full transition-all duration-300"
                      style={{ width: `${totalProgress}%` }}
                    />
                    <div 
                      className="absolute top-0 bottom-0 w-1 bg-white shadow-[0_0_8px_#ffffff]"
                      style={{ 
                        left: `${totalProgress}%`, 
                        transform: "translateX(-50%)",
                        transition: "left 300ms ease-out"
                      }}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1 justify-center items-end">
                  <span className="text-[8px] text-slate-500 font-mono tracking-wider uppercase mb-0.5">Quantum Spectrum</span>
                  <SpectrumAnalyzer />
                </div>
              </div>

              {/* FOOTER */}
              <div className="pt-3 border-t border-white/5 flex justify-between items-center text-[9px] font-mono text-slate-500">
                <div className="flex items-center gap-1.5">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#00FF9C] animate-pulse shadow-[0_0_6px_#00FF9C]" />
                  <span className="tracking-wider">{isDataLoaded ? "RESPOSTA RECEBIDA" : "REQUISICAO ATIVA"}</span>
                </div>
                <div className="flex items-center gap-1 text-[#00D1FF]">
                  <Zap className="w-3.5 h-3.5" />
                  <span>{isDataLoaded ? "RESULTADO RECEBIDO" : "SERVIDOR PROCESSANDO"}</span>
                </div>
                <div className="flex items-center gap-1">
                  <Cpu className="w-3.5 h-3.5 text-[#4F46E5]" />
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
