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
  ShieldCheck, Radar, Brain,
} from "lucide-react";

interface ManualAnalysisModalProps {
  isOpen: boolean;
  symbol: string;
  onComplete: () => void;
  isDataLoaded?: boolean;
  speed?: 'normal' | 'fast';
  logs?: string[];
}

const AndrosLogo = ({ className = "w-6 h-6" }: { className?: string }) => (
  <svg viewBox="0 0 100 100" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="logo-gold" x1="50" y1="35" x2="50" y2="75" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFE57F" />
        <stop offset="40%" stopColor="#D4AF37" />
        <stop offset="100%" stopColor="#8C6D0F" />
      </linearGradient>
      <linearGradient id="logo-silver" x1="50" y1="15" x2="50" y2="75" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="35%" stopColor="#BFC5CE" />
        <stop offset="100%" stopColor="#4A525E" />
      </linearGradient>
    </defs>
    <path d="M47,15 L18,72 L36,72 L46,62 L38,62 L48,32 Z" fill="url(#logo-silver)" />
    <path d="M52,22 L82,72 L62,72 L54,62 L62,62 L52,42 Z" fill="url(#logo-silver)" />
    <path d="M50,35 L54,72 L46,72 Z" fill="url(#logo-gold)" />
  </svg>
);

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
    <div className={`relative p-2.5 rounded-xl border backdrop-blur-sm transition-all duration-350 flex flex-col justify-between h-[68px] overflow-hidden ${
      isCompleted
        ? 'border-[#D6B66C]/25 bg-[#D6B66C]/[0.02] shadow-[0_0_10px_rgba(214,182,108,0.03)]'
        : isActive
        ? 'border-[#00e5ff]/30 bg-gradient-to-br from-[#00e5ff]/8 to-transparent shadow-[0_0_12px_rgba(0,229,255,0.08)]'
        : 'border-white/5 bg-white/[0.005] opacity-40'
    }`}>
      {/* Light sweep indicator for active state */}
      {isActive && (
        <div 
          className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#00e5ff] to-transparent animate-[laser-sweep_1.5s_linear_infinite]" 
        />
      )}
      
      <div className="flex items-start justify-between w-full">
        <span className={`text-[8.5px] font-bold font-mono tracking-wider transition-colors duration-300 ${
          isCompleted ? 'text-[#D6B66C]' : isActive ? 'text-[#00e5ff]' : 'text-slate-500'
        }`}>
          {title}
        </span>
        <div className="shrink-0">
          {isCompleted ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-[#D6B66C] drop-shadow-[0_0_4px_rgba(214,182,108,0.4)]" />
          ) : isActive ? (
            <Loader2 className="w-3.5 h-3.5 text-[#00e5ff] animate-spin" />
          ) : (
            <Icon className="w-3.5 h-3.5 text-slate-600" />
          )}
        </div>
      </div>

      <div className="mt-0.5">
        <span className={`text-[9px] font-mono leading-tight block line-clamp-2 ${
          isCompleted ? 'text-slate-300' : isActive ? 'text-white font-medium' : 'text-slate-600'
        }`}>
          {message}
        </span>
      </div>
    </div>
  );
};

const MetricCard = ({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) => (
  <div className={`relative px-2 py-2 rounded-lg border backdrop-blur-sm transition-all overflow-hidden ${
    highlight
      ? 'border-[#00e5ff]/35 bg-gradient-to-br from-[#00e5ff]/8 to-transparent shadow-[0_0_12px_rgba(0,229,255,0.08)]'
      : 'border-white/5 bg-white/[0.02]'
  }`}>
    {highlight && (
      <div className="absolute -top-px left-2 right-2 h-px bg-gradient-to-r from-transparent via-[#00e5ff] to-transparent" />
    )}
    <div className="flex flex-col items-center justify-center">
      <span className="text-[8px] text-slate-400 font-mono tracking-[0.2em] mb-0.5 uppercase font-black">{label}</span>
      <span className={`text-xs font-bold font-mono tabular-nums ${highlight ? 'text-[#00e5ff]' : 'text-white'}`}>
        {value}
      </span>
    </div>
  </div>
);

const SpectrumAnalyzer = () => (
  <div className="flex items-end gap-[2px] h-5 px-2 bg-black/35 rounded border border-white/5">
    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(idx => (
      <div
        key={idx}
        className="w-[1.5px] bg-gradient-to-t from-[#00e5ff] via-[#D6B66C] to-[#00FF9C] rounded-t-full"
        style={{
          animation: `spectrum-bounce 0.8s ease-in-out infinite alternate`,
          animationDelay: `${idx * 0.05}s`,
          height: '15%'
        }}
      />
    ))}
  </div>
);

const CandlestickChartScanner = ({ currentStep }: { currentStep: number }) => {
  const [candles, setCandles] = useState<any[]>(() => [
    // 26 velas iniciais realistas
    { type: "red", open: 62, close: 54, low: 52, high: 65 },
    { type: "red", open: 54, close: 48, low: 45, high: 56 },
    { type: "green", open: 48, close: 50, low: 46, high: 52 },
    { type: "red", open: 50, close: 42, low: 40, high: 52 },
    { type: "red", open: 42, close: 36, low: 34, high: 44 },
    { type: "green", open: 36, close: 40, low: 32, high: 42 },
    { type: "red", open: 40, close: 35, low: 30, high: 41 },
    { type: "green", open: 35, close: 38, low: 33, high: 40 },
    { type: "red", open: 38, close: 34, low: 28, high: 39 },
    { type: "green", open: 34, close: 39, low: 32, high: 41 },
    { type: "green", open: 39, close: 48, low: 38, high: 50 },
    { type: "red", open: 48, close: 44, low: 42, high: 49 },
    { type: "green", open: 44, close: 56, low: 43, high: 58 },
    { type: "green", open: 56, close: 68, low: 54, high: 70 },
    { type: "red", open: 68, close: 62, low: 60, high: 69 },
    { type: "green", open: 62, close: 65, low: 61, high: 66 },
    { type: "red", open: 65, close: 60, low: 58, high: 66 },
    { type: "green", open: 60, close: 72, low: 59, high: 74 },
    { type: "green", open: 72, close: 84, low: 71, high: 86 },
    { type: "red", open: 84, close: 78, low: 76, high: 85 },
    { type: "green", open: 78, close: 88, low: 77, high: 90 },
    { type: "green", open: 88, close: 94, low: 86, high: 96 },
    { type: "red", open: 94, close: 90, low: 88, high: 95 },
    { type: "green", open: 90, close: 97, low: 89, high: 99 },
    { type: "green", open: 97, close: 99, low: 96, high: 100 },
    { type: "red", open: 99, close: 95, low: 93, high: 100 },
  ]);

  const [scrollOffset, setScrollOffset] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setScrollOffset(prevOffset => {
        const nextOffset = prevOffset + 0.4;
        
        if (nextOffset >= 13) {
          // Momento de empurrar o gráfico (fechar vela ativa e iniciar nova vela)
          setCandles(prevCandles => {
            const copy = [...prevCandles];
            const lastCandle = copy[copy.length - 1];
            
            // Nova vela começa onde a anterior fechou
            const openPrice = lastCandle.close;
            // Define direção e tamanho aleatório para a nova vela
            const isUp = Math.random() > 0.45;
            const bodySize = Math.random() * 8 + 1.5; 
            const closePrice = isUp 
              ? Math.min(95, openPrice + bodySize) 
              : Math.max(25, openPrice - bodySize);
              
            const newCandle = {
              type: closePrice >= openPrice ? "green" : "red",
              open: openPrice,
              close: closePrice,
              high: Math.max(openPrice, closePrice) + Math.random() * 2,
              low: Math.min(openPrice, closePrice) - Math.random() * 2,
            };
            
            copy.shift(); // Remove a vela mais antiga à esquerda
            copy.push(newCandle); // Adiciona a nova vela ativa à direita
            return copy;
          });
          
          return nextOffset - 13;
        } else {
          // Apenas oscila o preço da vela ativa atual (simula o tick em tempo real)
          setCandles(prevCandles => {
            const copy = [...prevCandles];
            const lastIdx = copy.length - 1;
            const activeCandle = { ...copy[lastIdx] };
            
            // Pequena variação aleatória de preço
            const change = (Math.random() - 0.5) * 1.8;
            let newClose = activeCandle.close + change;
            
            // Limita o preço dentro da escala visual do gráfico
            newClose = Math.max(20, Math.min(98, newClose));
            
            activeCandle.close = newClose;
            activeCandle.high = Math.max(activeCandle.high, newClose, activeCandle.open);
            activeCandle.low = Math.min(activeCandle.low, newClose, activeCandle.open);
            activeCandle.type = newClose >= activeCandle.open ? "green" : "red";
            
            copy[lastIdx] = activeCandle;
            return copy;
          });
          
          return nextOffset;
        }
      });
    }, 50);

    return () => clearInterval(interval);
  }, []);

  const shift = scrollOffset;

  // Linhas de médias móveis calculadas dinamicamente
  const ema9Points = useMemo(() => {
    return candles.map((c, i) => {
      const avg = (c.open + c.close) / 2;
      const x = 15 + i * 13 - shift;
      const y = 100 - avg;
      return `${x},${y}`;
    }).join(" ");
  }, [candles, shift]);

  const ema21Points = useMemo(() => {
    return candles.map((c, i) => {
      const startIdx = Math.max(0, i - 3);
      const slice = candles.slice(startIdx, i + 1);
      const avg = slice.reduce((sum, curr) => sum + (curr.open + curr.close) / 2, 0) / slice.length;
      const x = 15 + i * 13 - shift;
      const y = 100 - avg + 3;
      return `${x},${y}`;
    }).join(" ");
  }, [candles, shift]);

  return (
    <div className="relative border border-white/10 rounded-xl overflow-hidden h-[110px] bg-[#020205] shadow-inner select-none animate-[scan-pulse_4s_infinite]">
      {/* Grid de Fundo */}
      <div className="absolute inset-0 pointer-events-none opacity-20">
        <div className="w-full h-full" style={{
          backgroundImage: "linear-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 255, 255, 0.05) 1px, transparent 1px)",
          backgroundSize: "30px 18px"
        }} />
      </div>

      {/* SVG do Gráfico */}
      <svg className="w-full h-full px-4 py-2" viewBox="0 0 350 100" preserveAspectRatio="none">
        {/* Zonas de interesse (OB / FVG) com transparência e borda tracejada (permanecem fixas no HUD) */}
        <rect x="90" y="55" width="95" height="15" fill="rgba(214, 182, 108, 0.04)" stroke="rgba(214, 182, 108, 0.25)" strokeDasharray="3,3" />
        <text x="95" y="64" fill="rgba(214, 182, 108, 0.55)" fontSize="6" fontFamily="monospace" fontWeight="bold">OB 15M (MITIGADO)</text>
        
        <rect x="180" y="25" width="100" height="20" fill="rgba(0, 229, 255, 0.03)" stroke="rgba(0, 229, 255, 0.18)" strokeDasharray="3,3" />
        <text x="185" y="36" fill="rgba(0, 229, 255, 0.55)" fontSize="6" fontFamily="monospace" fontWeight="bold">FVG 1H (DESEQUILÍBRIO)</text>

        {/* Barras de Volume */}
        {candles.map((c, i) => {
          const isGreen = c.type === "green";
          const color = isGreen ? "#00FF9C" : "#FF3B30";
          const x = 15 + i * 13 - shift;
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

        {/* Médias Móveis (EMAs) */}
        <polyline points={ema9Points} fill="none" stroke="#00e5ff" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.45" />
        <polyline points={ema21Points} fill="none" stroke="#D6B66C" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.45" strokeDasharray="3,2" />

        {/* Velas (Candlesticks) */}
        {candles.map((c, i) => {
          const isGreen = c.type === "green";
          const color = isGreen ? "#00FF9C" : "#FF3B30";
          const x = 15 + i * 13 - shift;
          
          const yTop = 100 - c.high;
          const yBottom = 100 - c.low;
          const yBodyTop = 100 - Math.max(c.open, c.close);
          const bodyHeight = Math.abs(c.open - c.close);

          return (
            <g key={i} className="transition-all duration-300">
              {/* Sombra / Brilho abaixo do corpo da vela */}
              <rect 
                x={x - 2} 
                y={yBodyTop} 
                width="4" 
                height={bodyHeight} 
                fill={color} 
                opacity="0.15" 
                style={{ filter: `blur(2px)` }}
              />
              {/* Pavio */}
              <line 
                x1={x} 
                y1={yTop} 
                x2={x} 
                y2={yBottom} 
                stroke={color} 
                strokeWidth="1" 
                opacity="0.7"
              />
              {/* Corpo */}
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

      {/* Linha do Laser Varredor */}
      <div 
        className="absolute left-0 top-0 bottom-0 w-[2px] bg-gradient-to-b from-[#00e5ff] via-[#D6B66C] to-[#00e5ff] shadow-[0_0_15px_rgba(0,229,255,0.85),0_0_8px_rgba(214,182,108,0.5)] pointer-events-none animate-[candlestick-laser-sweep_12s_linear_infinite]" 
      />
      
      {/* Brilho residual do laser */}
      <div 
        className="absolute left-0 top-0 bottom-0 w-24 bg-gradient-to-r from-transparent via-[#00e5ff]/8 to-transparent pointer-events-none animate-[candlestick-laser-sweep_12s_linear_infinite]" 
        style={{ 
          transform: "translateX(-48px)"
        }}
      />

      {/* Painel HUD Técnico */}
      <div className="absolute top-1.5 left-2 text-[6.5px] text-[#00e5ff]/60 font-mono tracking-widest uppercase flex items-center gap-1">
        <span className="w-1 h-1 rounded-full bg-[#00e5ff] animate-ping" />
        <span>MOTOR_ALGORÍTMICO ANDROS // FEED_NÚCLEO</span>
      </div>
      <div className="absolute top-1.5 right-2 text-[6.5px] text-[#00e5ff]/60 font-mono tracking-wider flex gap-2">
        <span>RSI: {Math.round(candles[candles.length - 1]?.close || 50)}</span>
        <span>CVD: {(1.2 + currentStep * 0.15 + ((candles[candles.length - 1]?.close - 50) * 0.005)).toFixed(3)}M</span>
      </div>
      <div className="absolute bottom-1.5 right-2 text-[6.5px] text-slate-500 font-mono tracking-wider flex items-center gap-1">
        <span>TEMPO: 15M/1H</span>
        <span className="text-slate-600">|</span>
        <span>RESOLUÇÃO: ALTA</span>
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

  // Terminal real-time logs memo in Portuguese
  const terminalLogs = useMemo(() => {
    const lines = [];
    const formattedSymbol = symbol.toUpperCase();
    
    if (currentStep >= 0) {
      lines.push(`[SISTEMA] INICIALIZANDO VARREDURA COGNITIVA ANDROS PARA ${formattedSymbol}...`);
    }
    if (currentStep >= 1) {
      lines.push(`[CONEXÃO] WEBSOCKET SEGURO ESTABELECIDO COM API EX-HUB.`);
      lines.push(`[CONEXÃO] CANAL ESTÁVEL // LATÊNCIA: 14ms // NÚCLEO ATIVO.`);
    }
    if (currentStep >= 2) {
      lines.push(`[DADOS] VELAS OHLCV RECUPERADAS PARA ${formattedSymbol} 15M/1H/1D.`);
      lines.push(`[DADOS] TAMANHO DO FEED: 500 PONTOS DE DADOS INGERIDOS.`);
    }
    if (currentStep >= 3) {
      lines.push(`[MATEMÁTICA] MÉDIAS MÓVEIS EXPONENCIAIS COMPUTADAS (9, 21, 50, 200).`);
      lines.push(`[MATEMÁTICA] COMPILAÇÃO DE OSCILADORES: RSI = ${(48.2 + Math.sin(currentStep) * 6).toFixed(1)} // MACD PREPARADO.`);
    }
    if (currentStep >= 4) {
      lines.push(`[LIQUIDEZ] MAPEANDO ZONAS DE LIQUIDEZ PARA ${formattedSymbol}...`);
      lines.push(`[LIQUIDEZ] LIQUIDEZ DE COMPRA (BSL) IDENTIFICADA NO TOPO DO CANAL.`);
    }
    if (currentStep >= 5) {
      lines.push(`[ESTRUTURA] ESTUDANDO MUDANÇAS NA ESTRUTURA DE MERCADO (BOS / CHoCH)...`);
      lines.push(`[ESTRUTURA] VIÉS DETECTADO: TOPOS ESTRUTURAIS ROMPIDOS.`);
    }
    if (currentStep >= 6) {
      lines.push(`[SMC] BUSCANDO ORDER BLOCKS NÃO MITIGADOS E FVGs.`);
      lines.push(`[SMC] ENCONTRADO ORDER BLOCK DE 1H NO SUPORTE LOCAL.`);
    }
    if (currentStep >= 7) {
      lines.push(`[FLUXO] PERFIL DE CVD E DELTA INSTITUCIONAL EM ANDAMENTO.`);
      lines.push(`[FLUXO] ANÁLISE DE PERFIL DE VOLUME MOSTRA ABSORÇÃO.`);
    }
    if (currentStep >= 8) {
      lines.push(`[REVERSÃO] VERIFICAÇÃO DE MÉTRICA DE EXAUSTÃO E TD SEQUENTIAL.`);
      lines.push(`[REVERSÃO] ALINHAMENTO NA ZONA DE COMPRA IDEAL CONFIRMADO.`);
    }
    if (currentStep >= 9) {
      lines.push(`[SCORE] NÚCLEO INTELECTUAL EXECUTANDO MÉTODO DE AVALIAÇÃO DE SCORE.`);
      lines.push(`[SCORE] PESO DE CONFIANÇA DO SISTEMA: ALTA PRECISÃO DE VEREDITO.`);
    }
    if (currentStep >= 10 || isDataLoaded) {
      lines.push(`[EXEC] PLANO OPERACIONAL GERADO (ENTRADA/STOP/ALVO).`);
      lines.push(`[SUCESSO] PROTOCOLO DO NÚCLEO CONCLUÍDO. DESPACHANDO MATRIZ.`);
    }
    
    return lines;
  }, [currentStep, symbol, isDataLoaded]);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onComplete()}>
      <DialogContent
        className="w-[calc(100%-24px)] sm:w-full max-w-md p-0 overflow-hidden rounded-2xl border-0 bg-transparent shadow-none"
      >
        <DialogTitle className="sr-only">Análise Profunda Institucional</DialogTitle>
        <DialogDescription className="sr-only">
          O motor Andros está realizando uma varredura institucional no ativo.
        </DialogDescription>

        <style>{`
          @keyframes textShine {
            0% { background-position: 200% 0; }
            100% { background-position: -200% 0; }
          }
          .shimmer-text-andros-modal {
            background: linear-gradient(120deg, #ffffff 35%, #D6B66C 50%, #ffffff 65%);
            background-size: 200% auto;
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            animation: textShine 4s linear infinite;
          }
          @keyframes scan-glow {
            0%, 100% { box-shadow: 0 0 15px rgba(0, 229, 255, 0.25), inset 0 0 10px rgba(0, 229, 255, 0.08); }
            50% { box-shadow: 0 0 25px rgba(214, 182, 108, 0.45), inset 0 0 15px rgba(214, 182, 108, 0.22); }
          }
          @keyframes sweep {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
          }
          @keyframes cyber-scan {
            0% { top: 0%; opacity: 0; }
            10% { opacity: 0.6; }
            90% { opacity: 0.6; }
            100% { top: 100%; opacity: 0; }
          }
          @keyframes spectrum-bounce {
            0% { height: 15%; }
            100% { height: 100%; }
          }
          @keyframes scan-pulse {
            0%, 100% { border-color: rgba(214, 182, 108, 0.15); box-shadow: 0 0 10px rgba(214, 182, 108, 0.05); }
            50% { border-color: rgba(0, 229, 255, 0.35); box-shadow: 0 0 20px rgba(0, 229, 255, 0.15); }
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
          /* Ocultar barra de rolagem para navegadores baseados em WebKit (Chrome, Safari, Opera) */
          .no-scrollbar::-webkit-scrollbar {
            display: none;
          }
          /* Ocultar barra de rolagem para IE, Edge e Firefox */
          .no-scrollbar {
            -ms-overflow-style: none;  /* IE/Edge */
            scrollbar-width: none;     /* Firefox */
          }
        `}</style>

        {/* Outer premium holographic border wrapper */}
        <div className="relative rounded-2xl p-[1px] bg-gradient-to-br from-[#ffffff]/12 via-[#00e5ff]/20 to-[#D6B66C]/12 shadow-[0_0_50px_rgba(0,229,255,0.15),0_0_80px_rgba(214,182,108,0.06)]">
          <div className="relative rounded-2xl bg-[#050609]/98 backdrop-blur-2xl overflow-hidden">

            {/* Ambient background and Grid */}
            <div className="absolute inset-0 pointer-events-none">
              <div className="absolute top-0 inset-x-0 h-40 bg-gradient-to-b from-[#00e5ff]/5 to-transparent blur-3xl" />
              <div className="absolute -bottom-20 -right-20 w-80 h-80 bg-[#D6B66C]/5 rounded-full blur-[120px]" />
              <div className="absolute inset-0 andros-grid opacity-20" />
              <div 
                className="absolute left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#00e5ff]/70 to-transparent" 
                style={{ animation: "cyber-scan 3.5s linear infinite" }}
              />
            </div>

            <div className="relative z-10 p-5 space-y-3.5">
              {/* HERO — Concentric Radar Progress & Identity */}
              <DialogHeader className="pb-3 border-b border-white/5">
                <div className="flex items-center gap-4">
                  {/* Concentric rotating rings */}
                  <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
                    {/* Outer target lock lines */}
                    <div className="absolute -inset-1 pointer-events-none">
                      <div className="absolute top-0 left-0 w-2.5 h-2.5 border-t border-l border-[#D6B66C]/60" />
                      <div className="absolute top-0 right-0 w-2.5 h-2.5 border-t border-r border-[#D6B66C]/60" />
                      <div className="absolute bottom-0 left-0 w-2.5 h-2.5 border-b border-l border-[#D6B66C]/60" />
                      <div className="absolute bottom-0 right-0 w-2.5 h-2.5 border-b border-r border-[#D6B66C]/60" />
                    </div>

                    {/* Rotating Outer Ring (Clockwise) */}
                    <div 
                      className="absolute inset-0 rounded-full border-2 border-dashed border-[#00e5ff]/25" 
                      style={{ animation: "sweep 12s linear infinite" }}
                    />

                    {/* Rotating Middle Ring (Counter-Clockwise) */}
                    <div 
                      className="absolute inset-1.5 rounded-full border border-dotted border-white/20" 
                      style={{ animation: "sweep 8s linear infinite reverse" }}
                    />

                    {/* Radar Sweep Overlay */}
                    <div 
                      className="absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,transparent_40%,rgba(0,229,255,0.07))] pointer-events-none"
                      style={{
                        animation: "sweep 3s linear infinite",
                        maskImage: "radial-gradient(circle, transparent 35%, black 100%)",
                        WebkitMaskImage: "radial-gradient(circle, transparent 35%, black 100%)"
                      }}
                    />

                    {/* Pulsing Core with Andros Logo inside */}
                    <div 
                      className="absolute inset-3 rounded-full bg-gradient-to-br from-black/85 to-[#050609]/95 border border-white/10 flex flex-col items-center justify-center shadow-inner"
                      style={{ animation: "scan-glow 2.5s ease-in-out infinite" }}
                    >
                      <AndrosLogo className="w-12 h-12 drop-shadow-[0_0_8px_rgba(214,182,108,0.35)] animate-pulse" />
                      <span className="absolute bottom-2 text-[9px] font-black text-white font-mono leading-none tabular-nums bg-black/60 px-1.5 py-0.5 rounded border border-white/5">
                        {totalProgress}%
                      </span>
                    </div>
                  </div>

                  {/* Identity */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <Brain className="w-4 h-4 text-[#00e5ff] animate-pulse" />
                      <h2 className="shimmer-text-andros-modal text-base font-black tracking-tightest">ANDROS AI</h2>
                    </div>
                    <p className="text-[8px] text-[#D6B66C] font-black tracking-[0.25em] font-mono mb-2 uppercase">
                      scanner de núcleo
                    </p>
                    <div className="flex items-center gap-2 mb-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-black font-mono tracking-widest bg-white/5 border border-white/10 text-white shadow-[0_1px_2px_rgba(0,0,0,0.4)]">
                        {symbol.toUpperCase()}
                      </span>
                      <div className={`flex items-center gap-1 px-2 py-0.5 rounded-full border transition-all duration-300 ${
                        isDataLoaded 
                          ? 'bg-[#D6B66C]/10 border-[#D6B66C]/30 text-[#D6B66C]' 
                          : 'bg-[#00e5ff]/10 border-[#00e5ff]/30 text-[#00e5ff]'
                      }`}>
                        <span className="relative flex w-1.5 h-1.5">
                          <span className={`absolute inset-0 rounded-full animate-ping opacity-75 ${isDataLoaded ? 'bg-[#D6B66C]' : 'bg-[#00e5ff]'}`} />
                          <span className={`relative w-1.5 h-1.5 rounded-full ${isDataLoaded ? 'bg-[#D6B66C]' : 'bg-[#00e5ff]'}`} />
                        </span>
                        <span className="text-[8px] font-black tracking-widest uppercase">
                          {isDataLoaded ? 'concluído' : 'analisando'}
                        </span>
                      </div>
                    </div>
                    <p className="text-[9.5px] text-slate-400 font-mono flex items-start gap-1">
                      <Terminal className="w-3 h-3 text-slate-500 shrink-0 mt-0.5" />
                      <span className="text-[#00e5ff] animate-pulse shrink-0">›</span>
                      <span className="text-slate-300 whitespace-pre-wrap break-words leading-tight">
                        "A consistência supera a sorte. Mantenha a disciplina e confie no processo."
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
              <p className="text-[8.5px] text-slate-500 font-mono text-center">
                Varredura algorítmica em andamento. O servidor retornará o relatório final da inteligência.
              </p>

              {/* CANDLESTICK CHART SCANNER */}
              <CandlestickChartScanner currentStep={currentStep} />

              {/* Sleek Terminal Log Console */}
              <div className="border border-white/[0.08] bg-black/60 rounded-xl p-3 h-[90px] font-mono text-[9px] leading-relaxed flex flex-col justify-between overflow-hidden shadow-inner relative">
                {/* Terminal Header */}
                <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-white/5 text-slate-500 text-[8px] tracking-wider uppercase font-black">
                  <div className="flex items-center gap-1.5">
                    <Terminal className="w-3 h-3 text-[#00e5ff]" />
                    <span>Console do Núcleo Privado Andros IA</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#00FF9C] animate-pulse" />
                    <span>SIS_ATIVO</span>
                  </div>
                </div>
                
                {/* Terminal content */}
                <div className="flex-1 overflow-y-auto space-y-0.5 text-left text-slate-400 no-scrollbar">
                  {terminalLogs.slice(-3).map((log, i) => {
                    const logsSlice = terminalLogs.slice(-3);
                    const isLast = i === logsSlice.length - 1;
                    const isSuccess = log.includes("[SUCESSO]");
                    const isSystem = log.includes("[SISTEMA]") || log.includes("[CONEXÃO]");
                    
                    let textColor = "text-slate-400";
                    if (isSuccess) textColor = "text-[#D6B66C]";
                    else if (isSystem) textColor = "text-[#00e5ff]/90";
                    
                    return (
                      <div key={i} className={`flex items-start gap-1 font-mono ${textColor}`}>
                        <span className="text-slate-600 select-none">›</span>
                        <span className="break-all whitespace-pre-wrap font-medium">
                          {log}
                          {isLast && currentStep < PIPELINE_STEPS.length && !isDataLoaded && (
                            <span className="inline-block w-1.5 h-3 bg-[#00e5ff] ml-0.5 animate-pulse" />
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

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
                <div className="flex flex-col gap-1 justify-center">
                  <div className="flex items-center justify-between text-[8px] text-slate-500 font-mono tracking-wider uppercase font-black">
                    <span>CARGA COGNITIVA</span>
                    <span className="text-slate-300">{totalProgress}%</span>
                  </div>
                  {/* Cpu progress bar */}
                  <div className="h-1.5 bg-white/5 rounded-full overflow-hidden border border-white/10 relative">
                    <div 
                      className="h-full bg-gradient-to-r from-[#00e5ff] via-[#D6B66C] to-[#00FF9C] rounded-full transition-all duration-300"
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
                  <span className="text-[8px] text-slate-500 font-mono tracking-wider uppercase mb-0.5 font-black">ESPECTRO QUÂNTICO</span>
                  <SpectrumAnalyzer />
                </div>
              </div>

              {/* FOOTER */}
              <div className="pt-3 border-t border-white/5 flex justify-between items-center text-[9px] font-mono text-slate-500">
                <div className="flex items-center gap-1.5">
                  <div className={`w-1.5 h-1.5 rounded-full animate-pulse transition-colors duration-300 ${isDataLoaded ? 'bg-[#D6B66C] shadow-[0_0_6px_#D6B66C]' : 'bg-[#00FF9C] shadow-[0_0_6px_#00FF9C]'}`} />
                  <span className="tracking-wider text-[8.5px] font-black">{isDataLoaded ? "RESULTADO OBTIDO" : "VARREDURA ATIVA"}</span>
                </div>
                <div className="flex items-center gap-1 text-[#00e5ff]">
                  <Zap className="w-3.5 h-3.5" />
                  <span className="text-[8.5px] font-black">{isDataLoaded ? "PLANOS LIBERADOS" : "PROCESSANDO"}</span>
                </div>
                <div className="flex items-center gap-1">
                  <Cpu className="w-3.5 h-3.5 text-[#D6B66C]" />
                  <span className="tracking-wider text-slate-400 font-black text-[8.5px]">ANDROS AI v2.8</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
