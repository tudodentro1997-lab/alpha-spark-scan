// @ts-nocheck
import { useState, useEffect } from "react";
import { type CryptoAsset, formatCurrency, getSignalColor } from "@/lib/crypto-data";
import { MarketIntelligencePanel } from "./MarketIntelligencePanel";
import { fetchMarketIntelligence } from "@/lib/exchange-hub-api";
import { SignalBadge } from "./SignalBadge";
import { RiskIndicator } from "./RiskIndicator";
import {
  ChevronDown, ChevronUp, Target, Shield, BarChart3, Activity, Info,
  Crosshair, MessageSquareText, TrendingUp, AlertTriangle, CheckCircle2,
  XCircle, Clock, ListChecks, Zap, Eye, Layers, Compass, BookOpen,
  Play, ArrowLeft, Box, Lock, Map, LayoutDashboard, Database, Scale,
  Plus, Minus
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { TradingChart } from "./TradingChart";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useI18n } from "@/lib/i18n";
import { useToast } from "@/hooks/use-toast";
import { executeManualTrade } from "@/lib/exchange-hub-api";

interface CoinDetailViewProps {
  asset: CryptoAsset;
  onBack: () => void;
  onSimulate?: () => void;
}

const safeArray = (value: any) => Array.isArray(value) ? value : [];

export function CoinDetailView({ asset: rawAsset, onBack, onSimulate }: CoinDetailViewProps) {
  const isMobile = useIsMobile();
  const { t } = useI18n();
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(["regime", "indicators", "patterns", "setup"]));
  const [isQuickTrade, setIsQuickTrade] = useState(false);
  const [showLayeredWinrate, setShowLayeredWinrate] = useState(false);
  const [isBottomSheetCollapsed, setIsBottomSheetCollapsed] = useState(true);
  const [intelligenceOpen, setIntelligenceOpen] = useState(false);
  const [intelligenceData, setIntelligenceData] = useState(null);
  const { user } = useAuth();
  const isFree = !user || user?.plano?.toLowerCase() === 'free' || user?.plan?.toLowerCase() === 'free';
  const isAdmin = user?.email === (import.meta.env.VITE_ADMIN_EMAIL || "admin@alphaspark.com") || user?.role === "admin";
  const canUseLiveExecution = isAdmin && ['spot', 'futures'].includes(rawAsset.marketType);
  const marketLabel = ({
    spot: 'Spot',
    futures: 'Futuros',
    forex: 'Forex',
    stock: 'Acoes',
    commodity: 'Commodities'
  } as const)[rawAsset.marketType] || String(rawAsset.marketType);

  // Detecta o tipo de mercado compatível com o Market Intelligence Engine
  const miMarketType = (['forex', 'stock', 'commodity'].includes(rawAsset.marketType)
    ? rawAsset.marketType
    : 'crypto'
  );

  // Carrega Market Intelligence em background ao montar o componente (sem bloquear)
  useEffect(() => {
    if (isFree) return;
    let cancelled = false;
    fetchMarketIntelligence(rawAsset.symbol.trim().toUpperCase(), miMarketType)
      .then((data) => { if (!cancelled) setIntelligenceData(data); })
      .catch(() => { /* falha silenciosa — o painel mostra erro interno */ });
    return () => { cancelled = true; };
  }, [rawAsset.symbol, miMarketType, isFree]);


  const PremiumGate = ({ children, title }: { children: React.ReactNode, title: string }) => {
    if (!isFree) return <>{children}</>;
    return (
      <div className="relative overflow-hidden rounded-xl">
        <div className="blur-xl opacity-20 pointer-events-none select-none grayscale">
          {children}
        </div>
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#0a0a1a]/80 p-6 text-center backdrop-blur-sm">
          <div className="w-14 h-14 rounded-full bg-[#00D1FF]/10 flex items-center justify-center mb-4 border border-[#00D1FF]/20 shadow-[0_0_30px_rgba(0,209,255,0.2)]">
             <Lock className="text-[#00D1FF]" size={28} />
          </div>
          <h3 className="text-white font-black text-sm uppercase tracking-widest mb-2">{title} Bloqueado</h3>
          <p className="text-[11px] text-[#9CA3D4] mb-6 max-w-[280px] leading-relaxed">Assine os planos Plus, Pro ou Ultra para desbloquear acesso a gráficos, painéis institucionais e inteligência de preços.</p>
          <button 
             onClick={() => {
                const btn = document.querySelector('button[title="Upgrade"]');
                if (btn) (btn as any).click();
                else window.dispatchEvent(new CustomEvent('open-pricing-modal'));
             }} 
             className="px-6 py-3 bg-gradient-to-r from-[#00D1FF] to-[#4F46E5] text-white rounded-xl font-black text-xs uppercase tracking-widest hover:scale-105 transition-transform shadow-[0_4px_20px_rgba(0,209,255,0.3)]">
            Fazer Upgrade Agora
          </button>
        </div>
      </div>
    );
  };

  const [activeTF, setActiveTF] = useState<string>("1h");

  const { toast } = useToast();
  const [isExecuting, setIsExecuting] = useState(false);

  const handleExecuteManual = async () => {
    if (!canUseLiveExecution) {
      toast({
        title: "Execução automática em breve",
        description: "No app público, o Nexus mostra sinal, entrada, stop e alvos. Ordens reais por API ainda não estão liberadas.",
      });
      return;
    }

    if (!asset.cockpit?.tradePlan) {
      toast({
        variant: "destructive",
        title: "Erro no plano de trade",
        description: "Não foi possível encontrar as informações do trade plan."
      });
      return;
    }

    setIsExecuting(true);
    try {
      // Normalizar direção a partir da recomendação
      const actionText = String(asset.cockpit.tradePlan.action || '').toUpperCase();
      const direction = (actionText.includes("LONG") || actionText.includes("COMPRAR") || actionText.includes("BUY"))
        ? "LONG"
        : "SHORT";

      // Saneamento de preços
      const cleanPrice = (val: any) => {
        if (!val) return 0;
        if (typeof val === 'number') return val;
        const str = String(val).replace(/[^0-9.-]/g, '');
        const parsed = parseFloat(str);
        return isNaN(parsed) ? 0 : parsed;
      };

      const payload = {
        symbol: asset.symbol,
        direction: direction,
        entryPrice: cleanPrice(asset.cockpit.tradePlan.idealEntry),
        stopLoss: cleanPrice(asset.cockpit.tradePlan.sl),
        takeProfit: cleanPrice(asset.cockpit.tradePlan.tp),
        confidenceScore: asset.cockpit.finalScore || asset.confidenceScore || 90,
        reason: `Ordem manual via Cockpit - ${asset.symbol}`
      };

      toast({
        title: "Enviando ordem...",
        description: `Disparando trade manual de ${direction} para ${asset.symbol}...`,
      });

      const response = await executeManualTrade(payload);
      
      toast({
        title: "Sucesso!",
        description: response?.message || `Ordem manual enviada para ${asset.symbol} com sucesso!`,
        variant: "default",
      });
    } catch (err: any) {
      console.error(err);
      toast({
        variant: "destructive",
        title: "Erro ao abrir trade",
        description: err.message || "Não foi possível enviar a ordem para a exchange."
      });
    } finally {
      setIsExecuting(false);
    }
  };


  const getTfSignalStyles = (signal?: string) => {
    const s = (signal || '').toUpperCase();
    if (s === 'LONG' || s === 'BUY') {
      return {
        text: 'text-[#00FF9C]',
        bg: 'bg-[#00FF9C]/10',
        border: 'border-[#00FF9C]/30',
        label: 'LONG 🟢'
      };
    }
    if (s === 'SHORT' || s === 'SELL') {
      return {
        text: 'text-[#FF4D4F]',
        bg: 'bg-[#FF4D4F]/10',
        border: 'border-[#FF4D4F]/30',
        label: 'SHORT 🔴'
      };
    }
    return {
      text: 'text-amber-400',
      bg: 'bg-amber-400/10',
      border: 'border-amber-400/30',
      label: 'AGUARDAR ⏳'
    };
  };

  const asset = rawAsset.isMultiTimeframe
    ? (rawAsset.analyses?.[activeTF] || rawAsset.analyses?.["1h"] || Object.values(rawAsset.analyses || {})[0] || rawAsset)
    : rawAsset;

  // Derive the trading symbol (clean RAW format for charts ex: BTCUSDT)
  const baseRaw = asset?.symbol ? asset.symbol.split(':')[0].replace('/', '').toUpperCase() : "BTC";
  const chartSymbol = baseRaw.endsWith("USDT") ? baseRaw : `${baseRaw}USDT`;
  
  // 🔍 NOVO: PAINEL DE AUDITORIA INSTITUCIONAL (v2.1)
  const instFlow = asset.institutionalFlow || {
    long: { confluences: [], cvdBullish: false, volumeMomentumBullish: false, shortSqueeze: false },
    short: { confluences: [], cvdBearish: false, volumeMomentumBearish: false, longSqueeze: false },
    adx: { value: 0, prevValue: 0 }
  };
  const mtfComposite = asset.multiTimeframeComposite || asset.manualMultiTimeframe || asset.multiTFConfluence?.composite || null;
  const timeframeRows = mtfComposite?.timeframes?.length
    ? mtfComposite.timeframes.map((tf: any) => ({
        label: tf.timeframe?.toUpperCase?.() || tf.timeframe,
        value: tf.signal || "Aguardar",
        confidence: tf.confidence || 0,
        selected: tf.isExecutionTimeframe,
      }))
    : [
        { label: "5M", value: asset.timeframeConsensus?.m5 || "Aguardar", confidence: 0, selected: asset.executionTF === "5m" },
        { label: "15M", value: asset.timeframeConsensus?.m15 || "Aguardar", confidence: 0, selected: asset.executionTF === "15m" },
        { label: "1H", value: asset.timeframeConsensus?.h1 || "Aguardar", confidence: 0, selected: asset.executionTF === "1h" },
        { label: "4H", value: asset.timeframeConsensus?.h4 || "Aguardar", confidence: 0, selected: asset.executionTF === "4h" },
        { label: "1D", value: asset.timeframeConsensus?.daily || "Aguardar", confidence: 0, selected: asset.executionTF === "1d" },
      ];
  const marketRegime = asset.marketRegime;
  const scannerEquivalence = asset.scannerEquivalence;
  const hybridTrigger = asset.hybridTrigger;
  const chartPatterns = safeArray(asset.detectedPatterns || asset.patterns);
  const candlestickPatterns = safeArray(asset.detectedCandlesticks || asset.candlestickPatterns);
  const cockpitAlerts = safeArray(asset.cockpit?.alerts);
  const cockpitScoreBreakdown = safeArray(asset.cockpit?.scoreBreakdown);
  const signalJustificationIndicators = safeArray(asset.signalJustification?.indicators);
  const signalJustificationFilteredReasons = safeArray(asset.signalJustification?.filteredReasons);
  const decisionFilterReasons = safeArray(asset.decisionFilter?.reasons);
  const detailedIndicatorExplanations = safeArray(asset.detailedAnalysis?.indicatorExplanations);
  const trapItems = safeArray(asset.traps);
  const confirmedMovementDetails = safeArray(asset.confirmedMovement?.detalhes);
  const preMovementDetails = safeArray(asset.preMovimento?.detalhes);
  const indicatorItems = safeArray(asset.indicators);
  const supportItems = safeArray(asset.supports);
  const resistanceItems = safeArray(asset.resistances);
  const stepByStepItems = safeArray(asset.stepByStep);
  const smartMoneyOrderBlocks = safeArray(asset.smartMoneyData?.orderBlocks);
  const smartMoneyFvgs = safeArray(asset.smartMoneyData?.fvgs);
  const smartMoneyLiquidityZones = safeArray(asset.smartMoneyData?.liquidityZones);
  const technicalPatterns = [
    ...chartPatterns.map((pattern: any) => ({ ...pattern, patternFamily: pattern.family || "chart" })),
    ...candlestickPatterns.map((pattern: any) => ({ ...pattern, patternFamily: "candlestick" })),
  ];
  const regimeModules = marketRegime?.modules
    ? Object.values(marketRegime.modules).sort((a: any, b: any) => (b.score || 0) - (a.score || 0))
    : [];
  const regimeSignal = (direction?: string) => (
    direction === "LONG" ? "Long" : direction === "SHORT" ? "Short" : "Aguardar"
  );
  const regimeTone = marketRegime?.dominantRegime === "RANGE"
    ? "border-destructive/30 bg-destructive/10 text-destructive"
    : marketRegime?.dominantRegime === "SQUEEZE"
      ? "border-warning/30 bg-warning/10 text-warning"
      : marketRegime?.dominantRegime === "BREAKOUT"
        ? "border-primary/30 bg-primary/10 text-primary"
        : "border-success/30 bg-success/10 text-success";
  const patternTypeLabel = (pattern: any) => (
    pattern.patternFamily === "candlestick"
      ? "Candle"
      : pattern.type === "reversal"
        ? "Reversão"
        : pattern.type === "indecision"
          ? "Indecisão"
          : "Continuação"
  );

  const patternLifecycleLabel = (pattern: any) => {
    const state = pattern.lifecycle?.state;
    if (pattern.patternFamily === "candlestick") return null;
    if (pattern.tradable) return "Operavel";
    if (state === "FORMING") return "Formando";
    if (state === "BREAK_CONFIRMED") return "Rompido sem reteste";
    if (state === "RETEST_CONFIRMED") return "Reteste confirmado";
    if (state === "DIRECT_ACCEPTANCE") return "Aceitacao direta";
    if (state === "INVALIDATED") return "Invalidado";
    return pattern.visualOnly ? "Visual" : null;
  };
  const patternLifecycleTone = (pattern: any) => {
    const state = pattern.lifecycle?.state;
    if (pattern.tradable) return "bg-success/20 text-success border border-success/30";
    if (state === "INVALIDATED") return "bg-destructive/20 text-destructive border border-destructive/30";
    if (state === "BREAK_CONFIRMED") return "bg-warning/20 text-warning border border-warning/30";
    return "bg-muted/50 text-muted-foreground border border-white/10";
  };

  const toggle = (s: string) => {
    setExpandedSections(prev => {
      const next = new Set(prev);
      next.has(s) ? next.delete(s) : next.add(s);
      return next;
    });
  };

  const signalEmoji = asset?.signal === "Long" ? "🟢" : asset?.signal === "Short" ? "🔴" : "🟡";
  const actionEmoji = asset?.decisionFilter?.action === "Entrar" ? "✅" : asset?.decisionFilter?.action === "Esperar" ? "⏳" : "🚫";
  const actionColor = asset?.decisionFilter?.action === "Entrar" ? "text-success" : asset?.decisionFilter?.action === "Esperar" ? "text-warning" : "text-destructive";

  const renderPrice = (val: number | null | undefined) => (val !== null && val !== undefined && val !== 0) ? formatCurrency(val) : "N/D";

  const parsePrice = (value: unknown): number | undefined => {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
    const parsed = Number(String(value ?? "").replace(/[^0-9.-]/g, ""));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  };
  const cockpitPlan = asset.cockpit?.tradePlan;
  const plannedEntry = parsePrice(asset.entryPrice) || parsePrice(cockpitPlan?.idealEntry);
  const plannedStop = parsePrice(asset.stopLoss) || parsePrice(asset.tradeStrategy?.stopLoss) || parsePrice(cockpitPlan?.sl);
  const plannedTargets = [
    parsePrice(asset.takeProfit1) || parsePrice(asset.tradeStrategy?.takeProfit) || parsePrice(cockpitPlan?.tp),
    parsePrice(asset.takeProfit2),
    parsePrice(asset.takeProfit3)
  ].filter((value, index, list): value is number => Boolean(value) && list.indexOf(value) === index);
  const tradeAction = String(cockpitPlan?.action || asset.decisionFilter?.action || asset.signal || "Aguardar");
  const actionUpper = tradeAction.toUpperCase();
  const isLongPlan = actionUpper.includes("LONG") || actionUpper.includes("COMPRA") || asset.signal === "Long";
  const isShortPlan = actionUpper.includes("SHORT") || actionUpper.includes("VENDA") || asset.signal === "Short";
  const canEnterNow = asset.decisionFilter?.action === "Entrar" || asset.isExecutable === true || asset.signalStage === "EXECUTABLE";
  const operationLabel = canEnterNow
    ? "Entrada liberada"
    : asset.decisionFilter?.action === "Evitar"
      ? "Nao operar agora"
      : "Aguardar confirmacao";
  const operationTone = canEnterNow
    ? "border-[#00FF9C]/35 bg-[#00FF9C]/10 text-[#00FF9C]"
    : asset.decisionFilter?.action === "Evitar"
      ? "border-[#FF4D4F]/35 bg-[#FF4D4F]/10 text-[#FF7476]"
      : "border-amber-400/35 bg-amber-400/10 text-amber-300";
  const directionLabel = isLongPlan ? "Compra / LONG" : isShortPlan ? "Venda / SHORT" : "Sem direcao liberada";
  const directionTone = isLongPlan
    ? "text-[#00FF9C]"
    : isShortPlan
      ? "text-[#FF6B6D]"
      : "text-amber-300";
  const requiredConfirmation = cockpitPlan?.confirmation
    || asset.detailedAnalysis?.operationalPlan?.requiredConfirmation
    || asset.entryConditions?.whenToEnter
    || "Aguardar um gatilho confirmado antes de considerar entrada.";
  const validationPlan = asset.validationPlan || null;
  const validationLongLabel = validationPlan?.longScenario?.label || "Cenário LONG válido se";
  const validationShortLabel = validationPlan?.shortScenario?.label || (asset.marketType === "spot" ? "Risco de queda / proteção se" : "Cenário SHORT válido se");
  const pendingLevelLabel = "Pendente";
  const invalidationReason = asset.detailedAnalysis?.operationalPlan?.invalidation
    || asset.entryConditions?.whenNotToEnter
    || asset.tradeStrategy?.stopLossReason
    || "A operação perde validade ao romper a proteção indicada.";
  const chartAnalysisContext = {
    ...(asset.detailedAnalysis || {}),
    cockpit: asset.cockpit,
    smartMoneyData: asset.smartMoneyData,
    volumeProfile: asset.volumeProfile
  };
  const patternNameLabel = (name: string) => ({
    "Double Top": "Topo Duplo",
    "Double Bottom": "Fundo Duplo",
    "Head & Shoulders (OCO)": "Ombro-Cabeca-Ombro",
    "Inverse Head & Shoulders (OCOI)": "OCO Invertido",
    "Rising Wedge (Cunha Ascendente)": "Cunha Ascendente",
    "Falling Wedge (Cunha Descendente)": "Cunha Descendente",
    "Bull Flag": "Bandeira de Alta",
    "Bear Flag": "Bandeira de Baixa",
    "Rectangle Breakout Up": "Retangulo com Rompimento de Alta",
    "Rectangle Breakout Down": "Retangulo com Rompimento de Baixa",
    "Rounded Bottom": "Fundo Arredondado",
    "Rounded Top (Topo Arredondado)": "Topo Arredondado",
    "Diamond Top": "Diamante de Topo",
    "Diamond Bottom": "Diamante de Fundo",
    "Cup and Handle (Xicara e Alca)": "Xicara e Alca"
  }[name] || name);
  
  const tpSourceBadge = asset?.tradeStrategy?.tpSource === 'trend_fallback' ? (
    <span className="text-[8px] px-1 py-0.5 rounded bg-warning/20 text-warning border border-warning/30 ml-1" title="Projeção por Tendência">
      {t('trend')}
    </span>
  ) : (
    <span className="text-[8px] px-1 py-0.5 rounded bg-primary/20 text-primary border border-primary/30 ml-1" title="Nível Estrutural">
      {t('structural')}
    </span>
  );

  if (isMobile) {
    return (
      <div className="w-full h-full bg-[#05060f] flex flex-col overflow-hidden relative">
        {/* Ambient backdrop */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-32 -left-24 w-72 h-72 bg-[#4F46E5]/20 rounded-full blur-[100px]" />
          <div className="absolute -top-24 -right-24 w-72 h-72 bg-[#00D1FF]/15 rounded-full blur-[100px]" />
          <div
            className="absolute inset-0 opacity-[0.05]"
            style={{
              backgroundImage:
                "linear-gradient(rgba(79,70,229,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(79,70,229,0.5) 1px, transparent 1px)",
              backgroundSize: "32px 32px",
              maskImage: "radial-gradient(ellipse at top, black 30%, transparent 75%)",
            }}
          />
        </div>

        {/* Futuristic Header */}
        <header className="relative z-10 px-4 pt-safe pt-4 pb-3 border-b border-[#4F46E5]/15 bg-gradient-to-b from-[#0a0a1a]/95 to-[#05060f]/70 backdrop-blur-xl">
          <div className="absolute bottom-0 left-4 right-4 h-px bg-gradient-to-r from-transparent via-[#00D1FF]/60 to-transparent" />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={onBack}
                className="w-9 h-9 rounded-xl flex items-center justify-center bg-white/[0.03] border border-white/10 text-white/60 hover:text-white hover:border-[#00D1FF]/40 hover:bg-[#4F46E5]/10 transition-all"
                aria-label="Voltar"
              >
                <ArrowLeft size={16} />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-black text-white tracking-wide truncate">{asset.symbol}</h2>
                  <button
                    onClick={() => setIsQuickTrade(!isQuickTrade)}
                    className={cn(
                      "text-[8px] font-black px-1.5 py-0.5 rounded-md border tracking-widest uppercase transition-all",
                      isQuickTrade
                        ? "bg-[#00D1FF] text-[#05060f] border-[#00D1FF] shadow-[0_0_10px_rgba(0,209,255,0.5)]"
                        : "text-[#9CA3D4] border-white/10 hover:border-[#4F46E5]/50"
                    )}
                  >
                    {t('quick_trade')}
                  </button>
                </div>
                <p className="text-[10px] font-mono text-[#9CA3D4]/70 leading-none mt-1 tracking-wider uppercase truncate">{asset.name}</p>
              </div>
            </div>
            <div className="text-right pl-2">
              <p className="text-base font-black number-mono text-white leading-none tabular-nums">{formatCurrency(asset.price)}</p>
              <p className={cn(
                "text-[10px] font-bold number-mono tabular-nums mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border",
                (asset.change24h || 0) >= 0
                  ? "text-[#00FF9C] border-[#00FF9C]/30 bg-[#00FF9C]/10"
                  : "text-destructive border-destructive/30 bg-destructive/10"
              )}>
                {(asset.change24h || 0) >= 0 ? "▲" : "▼"} {(asset.change24h || 0).toFixed(2)}%
              </p>
            </div>
          </div>
        </header>

        {rawAsset.isMultiTimeframe && (
          <div className="relative z-10 px-4 py-2 border-b border-[#4F46E5]/15 bg-[#0a0a1a]/60 backdrop-blur-md">
            <div className="flex gap-2 overflow-x-auto no-scrollbar py-1">
              {["5m", "15m", "1h", "4h", "1d"].map((tf) => {
                const signal = rawAsset.analyses?.[tf]?.signal || rawAsset.summary?.[tf] || "NO_TRADE";
                const styles = getTfSignalStyles(signal);
                const isActive = activeTF === tf;
                return (
                  <button
                    key={tf}
                    onClick={() => setActiveTF(tf)}
                    className={cn(
                      "flex-1 min-w-[65px] py-1.5 px-2 rounded-xl border backdrop-blur-xl transition-all duration-300 flex flex-col items-center justify-center gap-0.5",
                      isActive
                        ? "bg-[#141432]/90 border-[#4F46E5] shadow-[0_0_15px_rgba(79,70,229,0.35)] scale-[1.02]"
                        : "bg-white/[0.02] border-white/5 hover:border-white/10"
                    )}
                  >
                    <span className="text-[9px] font-black tracking-widest text-[#9CA3D4] uppercase">
                      {tf}
                    </span>
                    <span className={cn("text-[8px] font-black uppercase tracking-wider", styles.text)}>
                      {styles.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* HUD strip */}
        <div className="relative z-10 px-4 py-2.5 flex items-center justify-between gap-2 border-b border-white/5 bg-[#0a0a1a]/40 backdrop-blur-md">
          <div className="flex items-center gap-2 min-w-0 overflow-hidden">
            <SignalBadge signal={asset.signal} size="sm" />
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-gradient-to-br from-[#4F46E5]/15 to-[#00D1FF]/5 border border-[#4F46E5]/30 shadow-[0_0_12px_rgba(79,70,229,0.15)]">
              <Zap size={11} className="text-[#00D1FF]" />
              <span className="text-[10px] font-black tabular-nums text-white tracking-wider">{asset.confidenceScore || 0}%</span>
              <span className="text-[8px] font-mono text-[#9CA3D4] uppercase tracking-widest">conf</span>
            </div>
            {asset.sessionInfo && (
              <div className="flex items-center gap-1 px-1.5 py-1 rounded-lg bg-white/[0.03] border border-white/10">
                <span className="text-[10px]">{asset.sessionInfo.emoji}</span>
                <span className="text-[9px] font-black text-white/70 uppercase tracking-wider">{asset.sessionInfo.name}</span>
              </div>
            )}
          </div>
          <RiskIndicator level={asset.riskLevel} />
        </div>

        <div className="relative z-10 border-b border-white/10 bg-[#080C14] px-4 py-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className={cn("rounded-lg border px-2.5 py-1 text-[9px] font-black uppercase tracking-wider", operationTone)}>
              {operationLabel}
            </span>
            <span className={cn("text-[10px] font-black uppercase tracking-wider", directionTone)}>
              {directionLabel}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg border border-sky-400/20 bg-sky-400/[0.07] p-2">
              <p className="text-[8px] font-black uppercase tracking-wider text-sky-300">Entrada</p>
              <p className="mt-1 truncate text-[11px] font-black number-mono text-white">{plannedEntry ? formatCurrency(plannedEntry) : pendingLevelLabel}</p>
            </div>
            <div className="rounded-lg border border-red-400/20 bg-red-400/[0.07] p-2">
              <p className="text-[8px] font-black uppercase tracking-wider text-red-300">Stop</p>
              <p className="mt-1 truncate text-[11px] font-black number-mono text-white">{plannedStop ? formatCurrency(plannedStop) : pendingLevelLabel}</p>
            </div>
            <div className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.07] p-2">
              <p className="text-[8px] font-black uppercase tracking-wider text-emerald-300">Alvo 1</p>
              <p className="mt-1 truncate text-[11px] font-black number-mono text-white">{plannedTargets[0] ? formatCurrency(plannedTargets[0]) : pendingLevelLabel}</p>
            </div>
          </div>
          {validationPlan && !canEnterNow && (
            <div className="mt-3 rounded-xl border border-amber-300/20 bg-amber-400/[0.07] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-[9px] font-black uppercase tracking-[0.18em] text-amber-200">Plano de validacao</p>
                <span className="rounded-md border border-white/10 bg-black/20 px-2 py-0.5 text-[8px] font-black uppercase text-white/45">
                  {validationPlan.nextCheckTimeframe || asset.executionTF || "15m"}
                </span>
              </div>
              <p className="text-[11px] font-semibold leading-relaxed text-white/70">{validationPlan.decisionNow}</p>
              <p className="mt-1 text-[10px] leading-relaxed text-white/40">{validationPlan.waitReason}</p>
              <div className="mt-3 grid gap-2">
                <div className="rounded-lg border border-[#00FF9C]/15 bg-[#00FF9C]/[0.05] p-2">
                  <p className="text-[8px] font-black uppercase tracking-wider text-[#00FF9C]">{validationLongLabel}</p>
                  <p className="mt-1 text-[10px] leading-relaxed text-white/65">{validationPlan.longScenario?.triggerText}</p>
                </div>
                <div className="rounded-lg border border-red-400/15 bg-red-500/[0.05] p-2">
                  <p className="text-[8px] font-black uppercase tracking-wider text-red-200">{validationShortLabel}</p>
                  <p className="mt-1 text-[10px] leading-relaxed text-white/65">{validationPlan.shortScenario?.triggerText}</p>
                </div>
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-white/35">{validationPlan.rangePlan?.text}</p>
            </div>
          )}
        </div>

        {/* Central Graphic Element - Focused in Quick Trade */}
        <div className="flex-1 min-h-0 relative w-full bg-black/40">
          <PremiumGate title="Gráfico Interativo">
            <TradingChart
              symbol={chartSymbol}
              market={asset.marketType}
              initialPrice={asset.price}
              entryPrice={plannedEntry}
              takeProfit={plannedTargets[0]}
              takeProfit2={plannedTargets[1]}
              takeProfit3={plannedTargets[2]}
              stopLoss={plannedStop}
              analysis={chartAnalysisContext}
            />
          </PremiumGate>
          
          <div className="absolute top-4 left-4 right-4 flex items-start justify-between pointer-events-none">
             <div className="glass-premium px-3 py-1.5 border border-white/5 flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-success animate-pulse" />
                <span className="text-[10px] font-black text-white/60 uppercase tracking-widest">Análise ao vivo</span>
             </div>
             
             {asset.sessionInfo && (
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/60 backdrop-blur-md border border-white/10">
                  <span className="text-xs">{asset.sessionInfo.emoji}</span>
                  <span className="text-[10px] font-black text-white/80 uppercase tracking-tight">{asset.sessionInfo.name}</span>
                </div>
             )}
          </div>

          {isQuickTrade && (
            <div className="absolute bottom-6 right-6 flex flex-col gap-2 pointer-events-none">
               <div className="glass-premium p-4 border-l-4 border-l-primary flex items-center gap-4 animate-in fade-in slide-in-from-right-4">
                  <div className="w-12 h-12 rounded-full bg-primary/20 flex items-center justify-center">
                    <Zap size={24} className="text-primary" />
                  </div>
                  <div>
                    <h4 className="text-[10px] font-black text-white/40 uppercase tracking-widest mb-0.5">{t('entry_signal')}</h4>
                    <p className="text-base font-black text-white">{(asset.signal || t('wait')).toUpperCase()}</p>
                  </div>
               </div>
            </div>
          )}
        </div>

        {/* Action area - Large in Quick Trade */}
        {isQuickTrade ? (
          <div className="p-6 bg-[#0B0F14] border-t border-white/5 flex flex-col gap-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-[10px] font-black text-white/40 uppercase tracking-widest">{t('confidence')}</h4>
                  <p className="text-lg font-black text-primary">{asset.confidenceScore}%</p>
                </div>
                <div className="text-right">
                  <h4 className="text-[10px] font-black text-white/40 uppercase tracking-widest">{t('action')}</h4>
                  <p className={cn("text-lg font-black uppercase", actionColor)}>{asset.decisionFilter.action}</p>
                </div>
              </div>
              <Button 
                onClick={onSimulate}
                size="lg" 
                className="w-full h-16 rounded-2xl bg-white text-black font-black text-base shadow-[0_10px_30px_rgba(255,255,255,0.1)] hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center justify-center gap-3"
              >
                <Play size={20} fill="currentColor" />
                SIMULAR OPERAÇÃO
              </Button>
              <button onClick={() => setIsQuickTrade(false)} className="text-[10px] font-black text-white/20 uppercase tracking-widest mt-2">
                {t('back_to_analysis')}
              </button>
          </div>
        ) : (
          /* Scrollable Modular Cards (Bottom Sheet Style) */
          <div className={cn(
            "relative bg-gradient-to-b from-[#0a0a1a] to-[#05060f] border-t border-[#4F46E5]/25 rounded-t-[32px] shadow-[0_-20px_60px_rgba(79,70,229,0.15)] z-10 overflow-hidden flex flex-col shrink-0 transition-all duration-300 ease-in-out",
            isBottomSheetCollapsed ? "h-[75px]" : "h-[55%]"
          )}>
            <div 
              onClick={() => setIsBottomSheetCollapsed(!isBottomSheetCollapsed)}
              className="w-full pt-3 pb-2 cursor-pointer flex flex-col items-center justify-center shrink-0 hover:bg-white/[0.02] active:bg-white/[0.04] transition-colors select-none"
            >
              <div className="w-12 h-1 bg-gradient-to-r from-[#4F46E5] to-[#00D1FF] rounded-full shadow-[0_0_8px_rgba(0,209,255,0.6)] mb-2" />
              <div className="absolute top-0 left-8 right-8 h-px bg-gradient-to-r from-transparent via-[#00D1FF]/60 to-transparent" />
              
              {/* Header content showing simple summary when collapsed */}
              <div className="flex items-center justify-between w-full px-6">
                <div className="flex items-center gap-2">
                  <Zap size={14} className="text-primary animate-pulse" />
                  <span className="text-[10px] font-black text-white/50 uppercase tracking-[0.15em]">
                    Painel de Decisão Nexus
                  </span>
                  {isBottomSheetCollapsed && (
                    <span className={cn(
                      "ml-2 px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-wider border",
                      (asset.cockpit?.tradePlan?.action || asset.decisionFilter?.action || "").toUpperCase().includes("COMPRA") || (asset.cockpit?.tradePlan?.action || asset.decisionFilter?.action || "").toUpperCase().includes("LONG")
                        ? "bg-success/20 text-success border-success/30"
                        : (asset.cockpit?.tradePlan?.action || asset.decisionFilter?.action || "").toUpperCase().includes("VENDA") || (asset.cockpit?.tradePlan?.action || asset.decisionFilter?.action || "").toUpperCase().includes("SHORT")
                          ? "bg-destructive/20 text-destructive border-destructive/30"
                          : "bg-white/10 text-white/40 border-white/20"
                    )}>
                      {asset.cockpit?.tradePlan?.action || asset.decisionFilter?.action || "Aguardar"}
                    </span>
                  )}
                </div>
                
                <div className="flex items-center gap-2">
                  {isBottomSheetCollapsed && asset.cockpit && (
                    <span className="text-xs font-black text-white number-mono bg-white/[0.03] border border-white/10 px-2 py-0.5 rounded-lg">
                      Score: {asset.cockpit.finalScore}/10
                    </span>
                  )}
                  {isBottomSheetCollapsed ? (
                    <ChevronUp size={16} className="text-white/40 animate-bounce" />
                  ) : (
                    <ChevronDown size={16} className="text-white/40" />
                  )}
                </div>
              </div>
            </div>
            
            <div className={cn(
              "flex-1 overflow-y-auto px-4 pb-safe pb-24 space-y-4 transition-opacity duration-300",
              isBottomSheetCollapsed ? "opacity-0 pointer-events-none" : "opacity-100"
            )}>
              {asset.cockpit ? (
                <>
                  {/* COCKPIT MOBILE v3.0 */}
                  {/* Removido o título duplicado daqui, pois já é exibido no cabeçalho do Bottom Sheet */}

                  <Accordion type="single" collapsible className="w-full space-y-3">
                    {/* PASSO 1: CONTEXTO */}
                    <AccordionItem value="context" className="border-none bg-white/5 rounded-2xl overflow-hidden px-4">
                      <AccordionTrigger className="hover:no-underline py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center text-primary font-black text-xs">01</div>
                          <span className="text-sm font-black text-white uppercase tracking-wider">Contexto do Preço</span>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent className="pb-4">
                         <div className="space-y-3 pt-2">
                            <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                               <p className="text-[9px] font-black text-white/30 uppercase mb-1">Estrutura</p>
                               <p className="text-xs font-bold text-white">{asset.cockpit.context.structure}</p>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                               <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                                  <p className="text-[9px] font-black text-white/30 uppercase mb-1">EMA 50</p>
                                  <p className="text-[11px] font-bold text-white">{asset.cockpit.context.ema50Status}</p>
                               </div>
                               <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                                  <p className="text-[9px] font-black text-white/30 uppercase mb-1">Distancia da media</p>
                                  <p className="text-[11px] font-bold text-warning">{asset.cockpit.context.atrStretch}</p>
                               </div>
                            </div>
                         </div>
                      </AccordionContent>
                    </AccordionItem>

                    {/* PASSO 2: ZONAS */}
                    <AccordionItem value="zones" className="border-none bg-white/5 rounded-2xl overflow-hidden px-4">
                      <AccordionTrigger className="hover:no-underline py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-accent/20 flex items-center justify-center text-accent font-black text-xs">02</div>
                          <span className="text-sm font-black text-white uppercase tracking-wider">Zonas da operação</span>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent className="pb-4">
                         <div className="grid grid-cols-1 gap-3 pt-2">
                            <div className="p-4 rounded-xl bg-success/5 border border-success/20">
                               <p className="text-[9px] font-black text-success/50 uppercase mb-1">Zona de Compra</p>
                               <p className="text-xs font-black text-white">{asset.cockpit.zones.buyZone.range}</p>
                               <p className="text-[10px] text-white/40 mt-1 italic">{asset.cockpit.zones.buyZone.reason}</p>
                            </div>
                            <div className="p-4 rounded-xl bg-destructive/5 border border-destructive/20">
                               <p className="text-[9px] font-black text-destructive/50 uppercase mb-1">Zona de Venda</p>
                               <p className="text-xs font-black text-white">{asset.cockpit.zones.sellZone.range}</p>
                               <p className="text-[10px] text-white/40 mt-1 italic">{asset.cockpit.zones.sellZone.reason}</p>
                            </div>
                         </div>
                      </AccordionContent>
                    </AccordionItem>

                    {/* PASSO 3: FLUXO */}
                    <AccordionItem value="flow" className="border-none bg-white/5 rounded-2xl overflow-hidden px-4">
                      <AccordionTrigger className="hover:no-underline py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center text-primary font-black text-xs">03</div>
                          <span className="text-sm font-black text-white uppercase tracking-wider">Fluxo Institucional</span>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent className="pb-4">
                        <div className="space-y-2 pt-2">
                          <div className="flex justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                            <span className="text-[10px] font-bold text-white/40 uppercase">Forca do volume</span>
                            <span className="text-[10px] font-black text-white uppercase">{asset.cockpit.indicators.volume.status}</span>
                          </div>
                          <div className="flex justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                            <span className="text-[10px] font-bold text-white/40 uppercase">Liquidez Acima</span>
                            <span className="text-[10px] font-black text-destructive">{asset.cockpit.institutional.liquidityAbove}</span>
                          </div>
                          <div className="flex justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                            <span className="text-[10px] font-bold text-white/40 uppercase">Liquidez Abaixo</span>
                            <span className="text-[10px] font-black text-success">{asset.cockpit.institutional.liquidityBelow}</span>
                          </div>
                        </div>
                      </AccordionContent>
                    </AccordionItem>

                    {/* PASSO 4: ALERTAS */}
                    <AccordionItem value="alerts" className="border-none bg-white/5 rounded-2xl overflow-hidden px-4">
                      <AccordionTrigger className="hover:no-underline py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-warning/20 flex items-center justify-center text-warning font-black text-xs">04</div>
                          <span className="text-sm font-black text-white uppercase tracking-wider">Alertas de Risco</span>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent className="pb-4">
                        <div className="space-y-2 pt-2">
                          {cockpitAlerts.map((alert, idx) => (
                            <div key={idx} className={cn(
                              "p-3 rounded-xl border text-[11px] font-bold leading-tight",
                              alert.type === 'danger' ? "bg-destructive/10 border-destructive/20 text-destructive" :
                              alert.type === 'warning' ? "bg-warning/10 border-warning/20 text-warning" : "bg-primary/10 border-primary/20 text-primary"
                            )}>
                              {alert.message}
                            </div>
                          ))}
                        </div>
                      </AccordionContent>
                    </AccordionItem>

                    {/* PASSO 6: ESTRATÉGIA */}
                    <AccordionItem value="strategy" className="border-none bg-white/5 rounded-2xl overflow-hidden px-4">
                      <AccordionTrigger className="hover:no-underline py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-success/20 flex items-center justify-center text-success font-black text-xs">06</div>
                          <span className="text-sm font-black text-white uppercase tracking-wider">Plano da operação</span>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent className="pb-4">
                        <div className="space-y-4 pt-2">
                           <div className="grid grid-cols-2 gap-3">
                              <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                                 <p className="text-[9px] font-black text-white/30 uppercase mb-1">Entrada</p>
                                 <p className="text-sm font-black text-white">{asset.cockpit.tradePlan.idealEntry}</p>
                              </div>
                              <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                                 <p className="text-[9px] font-black text-white/30 uppercase mb-1">Confirmação</p>
                                 <p className="text-[10px] font-bold text-success leading-tight">{asset.cockpit.tradePlan.confirmation}</p>
                              </div>
                           </div>
                           <div className="p-3 rounded-xl bg-black/40 border border-white/5 text-center">
                             <p className="text-[9px] font-black text-white/30 uppercase mb-1">Score</p>
                             <p className="text-lg font-black text-white">{asset.cockpit.finalScore}/10</p>
                           </div>
                           <h3 className="text-2xl font-black text-white uppercase italic mb-1">{asset.cockpit.tradePlan.action}</h3>
                           <p className="text-[11px] font-bold text-white/80 leading-relaxed mb-6">
                             {!canUseLiveExecution
                               ? "Sinal de estudo. Use entrada, stop e alvos como referencia; ordem automatica publica ainda fica em breve."
                               : canEnterNow
                                 ? "Entrada liberada. Execute apenas com o tamanho de risco definido e respeite o stop."
                                 : "Ainda nao ha entrada liberada. Aguarde o gatilho indicado antes de executar."}
                           </p>
                           {canUseLiveExecution ? (
                             <Button
                               onClick={handleExecuteManual}
                               disabled={isExecuting || !canEnterNow}
                               size="lg"
                               className="w-full h-14 rounded-2xl bg-white text-primary font-black text-sm shadow-xl flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                             >
                               {isExecuting ? (
                                 <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin mr-1" />
                               ) : (
                                 <Zap size={16} fill="currentColor" />
                               )}
                               {isExecuting ? "EXECUTANDO..." : canEnterNow ? "EXECUTAR AGORA" : "AGUARDAR CONFIRMAÇÃO"}
                             </Button>
                           ) : (
                             <div className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-4 text-center text-[10px] font-black uppercase tracking-widest text-white/55">
                               Execução por API em breve
                             </div>
                           )}
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  </Accordion>
                </>
              ) : (
                <>
                  <div className={cn("p-5 rounded-[24px] border-2", asset.decisionFilter.action === "Entrar" ? "bg-success/5 border-success/30" : "bg-warning/5 border-warning/30")}>
                    <p className="text-xl font-black text-white uppercase">{asset.decisionFilter.action}</p>
                  </div>
                  <div className="p-5 rounded-[24px] bg-white/5 border border-white/10">
                    <p className="text-xs text-white/60">{asset.signalReason}</p>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }



  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between border-b border-border pb-4">
        <button onClick={onBack} className="text-sm text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1.5 font-semibold">
          ← {t('back')}
        </button>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-muted-foreground uppercase tracking-widest font-mono">Status da Análise</span>
          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
        </div>
      </div>
            {rawAsset.isMultiTimeframe && (
        <div className="relative z-10 p-[1px] rounded-2xl bg-border shadow-sm mb-4">
          <div className="bg-card rounded-2xl p-2.5 flex items-center gap-3">
            <div className="px-4 py-2 border-r border-border shrink-0">
              <span className="text-[10px] font-black text-muted-foreground uppercase tracking-[0.2em] block mb-0.5">Timeframe</span>
              <span className="text-xs font-black text-foreground uppercase tracking-wider">Multi-Painel SMC</span>
            </div>
            <div className="flex-1 flex gap-3 overflow-x-auto no-scrollbar">
              {["5m", "15m", "1h", "4h", "1d"].map((tf) => {
                const signal = rawAsset.analyses?.[tf]?.signal || rawAsset.summary?.[tf] || "NO_TRADE";
                const styles = getTfSignalStyles(signal);
                const isActive = activeTF === tf;
                return (
                  <button
                    key={tf}
                    onClick={() => setActiveTF(tf)}
                    className={cn(
                      "flex-1 py-3 px-4 rounded-xl border transition-all duration-300 flex items-center justify-between gap-3 group relative overflow-hidden",
                      isActive
                        ? "bg-secondary border-border shadow-md scale-[1.01]"
                        : "bg-white/[0.02] border-white/5 hover:border-white/10 hover:bg-white/[0.04]"
                    )}
                  >
                    <div className="flex flex-col items-start gap-0.5">
                      <span className="text-xs font-black tracking-widest text-muted-foreground uppercase">
                        {tf.toUpperCase()}
                      </span>
                      <span className="text-[9px] font-mono text-muted-foreground/50 leading-none">
                        Estrutura SMC
                      </span>
                    </div>
                    <div className={cn("px-2.5 py-1 rounded-lg border font-black text-[10px] tracking-wider uppercase transition-all shadow-inner", styles.bg, styles.border, styles.text)}>
                      {styles.label}
                    </div>
                    {isActive && (
                      <div className="absolute bottom-0 inset-x-0 h-[2px] bg-primary" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* AVISO DE NORMALIZAÇÃO DE ATIVO */}
      {asset.normalizationNote && (
        <div className="bg-sky-500/10 border-l-4 border-sky-500 p-4 rounded-r-lg flex items-start gap-3">
          <Info size={20} className="text-sky-400 shrink-0 mt-0.5" />
          <p className="text-sm text-sky-100/90 leading-relaxed font-medium">
            {asset.normalizationNote}
          </p>
        </div>
      )}

      {/* ─── GRID: Coluna Esquerda 2/3 + Coluna Direita 1/3 ─── */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">

        {/* ── COLUNA DIREITA: card rápido (aparece 2º no desktop via xl:order-2) ── */}
        <div className="space-y-6 xl:order-2">
      {/* Resumo operacional: leitura rapida antes dos detalhes tecnicos */}
      <section className="glass-card overflow-hidden border border-white/10 p-0">
        <div className="flex flex-col gap-4 border-b border-white/10 px-5 py-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-foreground">{asset.symbol}</h2>
                <span className="rounded border border-white/10 px-2 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                  {marketLabel} - {asset.exchangeSource || (['forex', 'stock', 'commodity'].includes(asset.marketType) ? 'Yahoo Finance' : 'Binance')}
                </span>
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-bold number-mono text-foreground">{formatCurrency(asset.price)}</span>
                <span className={cn("text-xs font-bold number-mono", (asset.change24h || 0) >= 0 ? "text-success" : "text-destructive")}>
                  {(asset.change24h || 0) >= 0 ? "+" : ""}{(asset.change24h || 0).toFixed(2)}%
                </span>
              </div>
            </div>
            <div className="hidden h-10 w-px bg-white/10 md:block" />
            <p className="max-w-lg text-sm text-muted-foreground">{asset.signalReason}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className={cn("rounded-md border px-2.5 py-1.5 text-[10px] font-bold uppercase", operationTone)}>{operationLabel}</span>
            <span className={cn("rounded-md border border-white/10 px-2.5 py-1.5 text-[10px] font-bold uppercase", directionTone)}>{directionLabel}</span>
            <span className="rounded-md border border-white/10 px-2.5 py-1.5 text-[10px] font-bold text-muted-foreground">
              Confianca <span className="text-foreground">{asset.confidenceScore || 0}/100</span>
            </span>
          </div>
        </div>
        <div className="grid gap-px bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Entrada", value: plannedEntry, tone: "text-sky-300" },
            { label: "Stop loss", value: plannedStop, tone: "text-red-300" },
            { label: "Alvo 1", value: plannedTargets[0], tone: "text-emerald-300" },
            { label: "Alvo 2", value: plannedTargets[1], tone: "text-emerald-300" },
          ].map((level) => (
            <div key={level.label} className="bg-background/70 px-5 py-3">
              <p className={cn("text-[10px] font-bold uppercase", level.tone)}>{level.label}</p>
              <p className="mt-1 text-base font-bold number-mono text-foreground">{level.value ? formatCurrency(level.value) : pendingLevelLabel}</p>
            </div>
          ))}
        </div>
        {validationPlan && !canEnterNow && (
          <div className="border-t border-amber-300/15 bg-amber-400/[0.04] px-5 py-4">
            <div className="mb-3 flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.22em] text-amber-200">Plano de validacao</p>
                <p className="mt-1 text-sm font-semibold text-white/75">{validationPlan.decisionNow}</p>
              </div>
              <span className="w-fit rounded-md border border-white/10 bg-black/20 px-2 py-1 text-[10px] font-black uppercase text-white/45">
                Reavaliar no {validationPlan.nextCheckTimeframe || asset.executionTF || "15m"}
              </span>
            </div>
            <p className="mb-3 text-xs text-white/40">{validationPlan.waitReason}</p>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border border-[#00FF9C]/15 bg-[#00FF9C]/[0.05] p-3">
                <p className="text-[10px] font-black uppercase tracking-wider text-[#00FF9C]">{validationLongLabel}</p>
                <p className="mt-1 text-xs leading-relaxed text-white/65">{validationPlan.longScenario?.triggerText}</p>
                <p className="mt-2 text-[11px] text-white/35">{validationPlan.longScenario?.invalidationText}</p>
              </div>
              <div className="rounded-lg border border-red-400/15 bg-red-500/[0.05] p-3">
                <p className="text-[10px] font-black uppercase tracking-wider text-red-200">{validationShortLabel}</p>
                <p className="mt-1 text-xs leading-relaxed text-white/65">{validationPlan.shortScenario?.triggerText}</p>
                <p className="mt-2 text-[11px] text-white/35">{validationPlan.shortScenario?.invalidationText}</p>
              </div>
            </div>
            <p className="mt-3 text-xs text-white/35">{validationPlan.rangePlan?.text}</p>
          </div>
        )}
        <div className="grid gap-3 border-t border-white/10 px-5 py-3 text-xs md:grid-cols-2">
          <p className="text-muted-foreground"><span className="mr-2 font-bold text-foreground">Para entrar:</span>{requiredConfirmation}</p>
          <p className="text-muted-foreground"><span className="mr-2 font-bold text-destructive">Cancela a ideia:</span>{invalidationReason}</p>
        </div>
      </section>

      {/* 1️⃣1️⃣ FILTRO DE DECISÃO - O MAIS IMPORTANTE */}
      <div className={`glass-card p-6 border-2 ${asset.decisionFilter.action === "Entrar" ? "border-success/30" : asset.decisionFilter.action === "Esperar" ? "border-warning/30" : "border-destructive/30"}`}>
        <div className="flex items-center gap-3 mb-4">
          <span className="text-3xl">{actionEmoji}</span>
          <div>
            <h3 className={`text-xl font-bold ${actionColor}`}>
              {asset.decisionFilter.action === "Entrar" ? t('enter') : asset.decisionFilter.action === "Esperar" ? t('wait') : t('avoid')}
            </h3>
            <p className="text-xs text-muted-foreground">{t('decision_filter')}</p>
          </div>
        </div>
        <ul className="space-y-2">
          {decisionFilterReasons.map((r, i) => (
            <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
              {asset.decisionFilter.action === "Entrar" ? <CheckCircle2 size={16} className="text-success shrink-0 mt-0.5" /> :
               asset.decisionFilter.action === "Esperar" ? <Clock size={16} className="text-warning shrink-0 mt-0.5" /> :
               <XCircle size={16} className="text-destructive shrink-0 mt-0.5" />}
              {r}
            </li>
          ))}
        </ul>
      </div>

      {/* Consenso Timeframes */}
      <CollapsibleSection title="Consenso por Timeframe" icon={<BarChart3 size={18} className="text-primary" />} isOpen={expandedSections.has("tf")} onToggle={() => toggle("tf")}>
        <div className="space-y-3">
          {mtfComposite && (
            <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-primary/5 border border-primary/20">
              <span className="text-xs text-muted-foreground">Resultado MTF</span>
              <SignalBadge signal={mtfComposite.signal || asset.timeframeConsensus?.composite || "Aguardar"} size="sm" />
              <span className="text-xs number-mono text-primary">{mtfComposite.confidence || 0}/100</span>
              <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
                Gatilho {String(asset.executionTF || mtfComposite.executionTimeframe || "1h").toUpperCase()}
              </span>
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            {timeframeRows.map(tf => (
              <div key={tf.label} className={cn(
                "flex items-center gap-2 p-2 rounded-lg bg-secondary/30 border",
                tf.selected ? "border-primary/40" : "border-transparent"
              )}>
                <span className="text-xs text-muted-foreground">{tf.label}</span>
                <SignalBadge signal={tf.value} size="sm" />
                {tf.confidence > 0 && <span className="text-[10px] number-mono text-muted-foreground">{tf.confidence}%</span>}
              </div>
            ))}
          </div>
        </div>
      </CollapsibleSection>

      {/* 1️⃣2️⃣ PASSO A PASSO */}
      <div className="glass-card p-5">
        <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
          <ListChecks size={18} className="text-primary" />
          Passo a Passo para o Usuário
        </h3>
        <div className="space-y-2">
          {stepByStepItems.map((step, i) => (
            <div key={i} className="flex items-start gap-2 p-2 rounded-lg bg-secondary/20">
              <BookOpen size={14} className="text-primary shrink-0 mt-0.5" />
              <p className="text-sm text-muted-foreground">{step}</p>
            </div>
          ))}
        </div>
      </div>
        </div>

        {/* ── COLUNA ESQUERDA: gráficos e análise técnica (xl:col-span-2 xl:order-1) ── */}
        <div className="xl:col-span-2 xl:order-1 space-y-6">
      <section className="glass-card overflow-hidden border border-white/10 p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-3">
          <div className="flex items-center gap-2">
            <BarChart3 size={16} className="text-primary" />
            <span className="text-xs font-semibold text-foreground">Gráfico e níveis da operação</span>
          </div>
          <div className="flex items-center gap-4 text-[10px] font-medium">
            <span className="text-sky-300">Entrada</span>
            <span className="text-emerald-300">Alvos</span>
            <span className="text-red-300">Stop</span>
          </div>
        </div>
        <PremiumGate title="Gráfico de Operação">
          <TradingChart
            symbol={chartSymbol}
            market={asset.marketType}
            initialPrice={asset.price}
            entryPrice={plannedEntry}
            takeProfit={plannedTargets[0]}
            takeProfit2={plannedTargets[1]}
            takeProfit3={plannedTargets[2]}
            stopLoss={plannedStop}
            analysis={chartAnalysisContext}
          />
        </PremiumGate>
      </section>


      <div className="hidden">
        <div className="hidden">
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-2">
              <h2 className="text-3xl font-bold text-foreground">{asset.symbol}</h2>
              <span className="text-lg text-muted-foreground">{asset.name}</span>
              <span className={`text-xs font-bold uppercase px-2 py-1 rounded ${
                asset.marketType === "futures" 
                  ? "bg-amber-500/20 text-amber-400 border border-amber-500/30" 
                  : "bg-sky-500/20 text-sky-400 border border-sky-500/30"
              }`}>
                {asset.exchangeSource ? (asset.marketType === "futures" ? "⚡ " + asset.exchangeSource : "💱 " + asset.exchangeSource) : (asset.marketType === "futures" ? "⚡ Binance Futuros" : "💱 Binance Spot")}
              </span>
            </div>
            <p className="text-4xl font-bold number-mono text-foreground mb-1">{formatCurrency(asset.price)}</p>
            
            {/* BADGE DE FALLBACK (Resiliência) */}
            {asset.fallbackActive && (
              <div className="flex items-center gap-1.5 text-warning mb-3">
                <AlertTriangle size={12} className="animate-pulse" />
                <span className="text-[10px] font-bold uppercase tracking-wider">
                  {t('data_fallback', { source: asset.exchangeSource || 'Bybit' })}
                </span>
              </div>
            )}
            
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-secondary/50">
                <span className="text-2xl">{signalEmoji}</span>
                <span className="text-xl font-bold text-foreground">{(asset?.signal || t('wait')).toUpperCase()}</span>
              </div>
              <div className="flex items-center gap-3">
                   <div className="px-3 py-1.5 rounded-xl bg-primary/10 border border-primary/20 flex items-center gap-2">
                      <Zap size={14} className="text-primary" />
                      <span className="text-[11px] font-black text-white uppercase tracking-widest">{t('confidence_score')}: {asset?.confidenceScore || 0}/100</span>
                   </div>
                   {asset.sessionInfo && (
                     <Tooltip>
                        <TooltipTrigger asChild>
                          <div className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 flex items-center gap-2 cursor-help hover:bg-white/10 transition-colors">
                            <Clock size={14} className="text-white/60" />
                            <span className="text-[11px] font-bold text-white/80">{asset.sessionInfo.emoji} {asset.sessionInfo.name}</span>
                          </div>
                        </TooltipTrigger>
                        <TooltipContent className="bg-black/90 border-white/10 text-[10px] font-bold">
                          <p>Qualidade da Sessão: {asset.sessionInfo.quality.toUpperCase()}</p>
                          <p>Ajuste no Score: {asset.sessionInfo.scoreAdj > 0 ? '+' : ''}{asset.sessionInfo.scoreAdj} pts</p>
                        </TooltipContent>
                     </Tooltip>
                   )}
                   <RiskIndicator level={asset.riskLevel} />
              </div>
              
              {/* ALERTA DE BAIXA CONFLUÊNCIA (GATEKEEPER) */}
              {asset.gatekeeperRejected && (
                <div className="bg-amber-500/10 border border-amber-500/30 px-3 py-2 rounded-lg flex items-center gap-2 animate-pulse">
                  <AlertTriangle size={14} className="text-amber-400" />
                  <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
                    {t('insufficient_confluence')}
                  </span>
                </div>
              )}
            </div>

            <div className={`flex items-center gap-2 text-sm ${(asset?.change24h || 0) >= 0 ? "text-success" : "text-destructive"}`}>
              <span className="number-mono">{(asset?.change24h || 0) >= 0 ? "+" : ""}{(asset?.change24h || 0).toFixed(2)}%</span>
              <span className="text-muted-foreground">{t('24h')}</span>
              <span className="text-muted-foreground">•</span>
              <span className="gradient-text-primary font-semibold number-mono">↑{asset.potentialMove}% {t('potential')}</span>
            </div>
          </div>
          <div className="md:text-right text-sm space-y-1">
            <div className="flex justify-between md:justify-end gap-4"><span className="text-muted-foreground">{t('volume_24h')}</span><span className="number-mono text-foreground">{formatCurrency(asset.volume24h)}</span></div>
          </div>
        </div>

        <div className="mt-4 p-4 rounded-lg bg-secondary/50">
          <p className="text-sm font-medium text-foreground mb-1">📊 {t('analysis_summary')}</p>
          <p className="text-sm text-muted-foreground leading-relaxed">{asset.signalReason}</p>
        </div>
      </div>

      {/* 🧠 JUSTIFICATIVA INTELIGENTE DO SINAL */}
      {asset.signalJustification && (
        <div className={`glass-card p-5 border-2 ${
          asset.signalJustification.confidenceLevel === "Alta" ? "border-success/50 bg-success/5" :
          asset.signalJustification.confidenceLevel === "Média" ? "border-warning/40 bg-warning/5" :
          asset.signalJustification.confidenceLevel === "Ignorado" ? "border-muted/30 bg-muted/5" :
          "border-destructive/30 bg-destructive/5"
        }`}>
          <div className="flex items-start gap-3 mb-4">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider ${
                  asset.signalJustification.confidenceLevel === "Alta" ? "bg-success/20 text-success border border-success/30" :
                  asset.signalJustification.confidenceLevel === "Média" ? "bg-warning/20 text-warning border border-warning/30" :
                  asset.signalJustification.confidenceLevel === "Ignorado" ? "bg-muted/20 text-muted-foreground border border-muted/30" :
                  "bg-destructive/20 text-destructive border border-destructive/30"
                }`}>
                  {asset.signalJustification.confidenceLevel === "Alta" ? t('high_confidence') :
                   asset.signalJustification.confidenceLevel === "Média" ? t('medium_confidence') :
                   asset.signalJustification.confidenceLevel === "Ignorado" ? t('signal_ignored') :
                   t('low_confidence')}
                </span>
                {asset.signalJustification.probability > 0 && (
                  <span className="text-xs font-semibold text-muted-foreground">
                    {t('estimated_probability')}: <span className={`font-bold ${
                      asset.signalJustification.probability >= 80 ? "text-success" :
                      asset.signalJustification.probability >= 60 ? "text-warning" : "text-muted-foreground"
                    }`}>{asset.signalJustification.probability}%</span>
                  </span>
                )}
              </div>
              <p className="text-sm font-semibold text-foreground leading-relaxed">
                {asset.signalJustification.headline}
              </p>
            </div>
          </div>

          {/* Indicadores Confirmados */}
          {signalJustificationIndicators.length > 0 && (
            <div className="mb-3">
              <p className="text-[10px] uppercase font-semibold text-muted-foreground mb-2 tracking-wider">{t('confirmed_indicators')}</p>
              <div className="space-y-1.5">
                {signalJustificationIndicators.map((ind, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <CheckCircle2 size={13} className="text-success shrink-0 mt-0.5" />
                    <p className="text-xs text-foreground/80">{ind}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Razões de Filtro (se houver) */}
          {signalJustificationFilteredReasons.length > 0 && (
            <div className="mb-3 p-3 rounded-lg bg-destructive/10 border border-destructive/20">
              <p className="text-[10px] uppercase font-semibold text-destructive mb-1.5 tracking-wider">⚠️ {t('applied_filters')}</p>
              <div className="space-y-1">
                {signalJustificationFilteredReasons.map((r, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <XCircle size={12} className="text-destructive shrink-0 mt-0.5" />
                    <p className="text-xs text-muted-foreground">{r}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Nota de Risco */}
          <div className="p-3 rounded-lg bg-background/50 border border-border/30 mb-2">
            <p className="text-xs text-foreground/90 leading-relaxed">{asset.signalJustification.riskNote}</p>
          </div>

          {/* Nota do ATR */}
          <div className="flex items-start gap-1.5">
            <Activity size={12} className="text-primary shrink-0 mt-0.5" />
            <p className="text-[11px] text-muted-foreground leading-relaxed italic">{asset.signalJustification.atrNote}</p>
          </div>
        </div>
      )}



      {/* 🎨 REPLAY VISUAL PREMIUM DO SETUP */}
      {asset.visualReplayDataUri && (
        <div className="mb-8 overflow-hidden rounded-2xl border border-white/10 bg-[#080C14] shadow-[0_12px_36px_rgba(0,0,0,0.22)]">
          <div className="flex flex-col gap-3 border-b border-white/10 bg-[#0C1220] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Layers size={18} className="text-[#54B5FF]" />
              <div>
                <h3 className="font-black text-sm uppercase tracking-wider text-white">Gráfico do Plano Operacional</h3>
                <p className="mt-0.5 text-[9px] font-black uppercase tracking-widest leading-none text-[#00ff88]">Entrada, proteção e alvos sobre os candles analisados</p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-[10px] font-bold uppercase tracking-wider">
              <span className="text-sky-300">Entrada</span>
              <span className="text-emerald-300">Alvos</span>
              <span className="text-red-300">Stop</span>
            </div>
          </div>
          
          <PremiumGate title="Gráfico do Plano Operacional">
            <div className="flex items-center justify-center bg-[#05080F] p-4">
              {/* Imagem do SVG com brilho neon */}
              <img 
                src={asset.visualReplayDataUri} 
                alt={`Plano operacional visual para ${asset.symbol}`}
                className="h-auto w-full max-w-[1080px] rounded-xl border border-white/10"
              />
            </div>
          </PremiumGate>
        </div>
      )}

      {/* 🧬 DNA DO ATIVO & BLINDAGEM DE ENTRADA */}
      {(asset.assetDna || asset.lateEntryBlocker) && (
        <div className="glass-card p-6 border border-white/10 bg-secondary/5 mb-8 relative overflow-hidden group">
          {/* Efeito sutil de scan line de fundo */}
          <div className="absolute inset-0 bg-gradient-to-b from-white/[0.01] to-transparent pointer-events-none" />
          
          <div className="flex items-center justify-between mb-6 pb-4 border-b border-white/5">
            <div className="flex items-center gap-3">
              <Database size={22} className="text-primary animate-pulse" />
              <div>
                <h3 className="text-lg font-black text-white uppercase tracking-wider">DNA do Ativo & Blindagem de Risco</h3>
                <p className="text-[10px] text-primary font-black uppercase tracking-widest leading-none mt-0.5">Proteção Estatística e Anti-Slippage</p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-right">
              <span className="text-[9px] font-black uppercase px-2.5 py-1 rounded bg-[#00FF9C]/10 text-[#00FF9C] border border-[#00FF9C]/20">
                Rigor do Sinal: Ativo
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
            {/* 🚀 CARD LATE ENTRY BLOCKER */}
            <div className="lg:col-span-2 space-y-4">
              <p className="text-[10px] font-black text-white/30 uppercase tracking-widest flex items-center gap-1.5">
                <Shield size={12} className="text-primary" /> Blindagem de Entrada (Late Entry Blocker)
              </p>
              
              {asset.lateEntryBlocker?.blocked ? (
                <div className="p-4 rounded-2xl bg-destructive/10 border border-destructive/20 shadow-[0_0_15px_rgba(239,68,68,0.1)] flex items-start gap-4">
                  <XCircle size={22} className="text-[#FF4D4F] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-xs font-black text-white uppercase tracking-wider">Entrada Física Bloqueada (Late Entry)</p>
                    <p className="text-xs text-white/70">
                      O preço atual se distanciou excessivamente da entrada ideal ({asset.entryPrice ? formatCurrency(asset.entryPrice) : 'ideal'}), deteriorando a relação Risco:Recompensa. Ordem barrada preventivamente para impedir compra de topo.
                    </p>
                    <div className="pt-2 flex flex-wrap gap-2 text-[10px] font-bold">
                      <span className="bg-destructive/20 border border-destructive/30 px-2 py-0.5 rounded text-destructive">
                        Slippage Real: {asset.lateEntryBlocker.slippagePct?.toFixed(3)}%
                      </span>
                      <span className="bg-black/35 px-2 py-0.5 rounded text-white/50">
                        Motivo: {asset.lateEntryBlocker.reason}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-success/10 border border-success/20 shadow-[0_0_15px_rgba(34,197,94,0.1)] flex items-start gap-4">
                  <CheckCircle2 size={22} className="text-[#00FF9C] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-xs font-black text-white uppercase tracking-wider">Janela de Preço Validada</p>
                    <p className="text-xs text-white/70">
                      O preço atual real do mercado está dentro do desvio seguro aceito. A entrada física é elegível e saudável caso o score técnico seja atingido.
                    </p>
                    {asset.lateEntryBlocker && (
                      <div className="pt-2 flex flex-wrap gap-2 text-[10px] font-bold">
                        <span className="bg-[#00FF9C]/20 border border-[#00FF9C]/30 px-2 py-0.5 rounded text-[#00FF9C]">
                          Slippage Atual: {asset.lateEntryBlocker.slippagePct?.toFixed(3)}%
                        </span>
                        <span className="bg-black/35 px-2 py-0.5 rounded text-white/50">
                          Status: Sinal tecnico validado
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 🧬 AJUSTE DINÂMICO DE SARRAFO TÉCNICO */}
            <div className="space-y-4">
              <p className="text-[10px] font-black text-white/30 uppercase tracking-widest flex items-center gap-1.5">
                <Scale size={12} className="text-[#00b0ff]" /> Calibragem de Dificuldade
              </p>
              
              <div className="p-4 rounded-2xl bg-black/40 border border-white/5 flex flex-col justify-between h-[115px]">
                <div>
                  <p className="text-[9px] font-bold text-white/40 uppercase mb-1">Score Mínimo Exigido</p>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-black text-white number-mono">
                      {asset.assetDna?.requiredMinScoreAdjusted || 85}
                    </span>
                    <span className="text-xs text-white/35 font-bold">/100</span>
                  </div>
                </div>
                
                <div className="text-[10px] text-white/60 leading-none">
                  {asset.assetDna?.dnaAdjustedReason ? (
                    <p className="text-warning leading-tight flex items-start gap-1">
                      <AlertTriangle size={10} className="shrink-0 mt-0.5" />
                      <span>Score inflado devido a: {asset.assetDna.dnaAdjustedReason}</span>
                    </p>
                  ) : (
                    <p className="text-[#00FF9C] leading-tight flex items-start gap-1">
                      <CheckCircle2 size={10} className="shrink-0 mt-0.5 animate-pulse" />
                      <span>Operando sob o sarrafo padrão do RiskGuard</span>
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 📊 DNA QUANTITATIVO (ESTATÍSTICAS DO ATIVO) */}
          {asset.assetDna && (
            <div className="space-y-4">
              <p className="text-[10px] font-black text-white/30 uppercase tracking-widest flex items-center gap-1.5">
                <Database size={12} className="text-primary" /> Métricas Históricas no Bot ({asset.symbol})
              </p>
              
              {asset.assetDna.totalTrades > 0 ? (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {/* Winrate */}
                  <div className={cn(
                    "p-4 rounded-xl bg-black/40 border border-white/5 relative overflow-hidden group/card hover:border-[#00FF9C]/20 transition-all duration-300",
                    showLayeredWinrate ? "border-[#00FF9C]/30 bg-black/60 shadow-lg shadow-[#00FF9C]/5" : ""
                  )}>
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="text-[9px] font-bold text-white/40 uppercase mb-1">Winrate Histórico</p>
                        <p className={cn(
                          "text-lg font-black number-mono",
                          asset.assetDna.winrate >= 50 ? "text-[#00FF9C]" : asset.assetDna.winrate >= 40 ? "text-amber-400" : "text-[#FF4D4F]"
                        )}>
                          {asset.assetDna.winrate.toFixed(1)}%
                        </p>
                      </div>
                      <button
                        onClick={() => setShowLayeredWinrate(!showLayeredWinrate)}
                        className={cn(
                          "w-5 h-5 rounded-md border border-white/10 bg-white/5 hover:bg-white/10 hover:border-[#00FF9C]/30 text-white/40 hover:text-[#00FF9C] transition-all flex items-center justify-center",
                          showLayeredWinrate ? "bg-[#00FF9C]/10 border-[#00FF9C]/20 text-[#00FF9C] hover:bg-[#00FF9C]/20" : ""
                        )}
                        title="Ver Winrate por Camadas (Nexus)"
                      >
                        {showLayeredWinrate ? <Minus size={10} /> : <Plus size={10} />}
                      </button>
                    </div>

                    <div className="w-full bg-white/5 h-1 rounded-full overflow-hidden mt-2">
                      <div 
                        className={cn("h-full transition-all duration-500", asset.assetDna.winrate >= 50 ? "bg-[#00FF9C]" : "bg-amber-400")} 
                        style={{ width: `${asset.assetDna.winrate}%` }}
                      />
                    </div>

                    {showLayeredWinrate && (
                      <div className="mt-4 pt-3 border-t border-white/5 space-y-3 animate-in fade-in slide-in-from-top-2 duration-300">
                        <div className="flex items-center gap-1.5 mb-1">
                          <Layers size={10} className="text-[#00FF9C]" />
                          <span className="text-[9px] font-black text-white/60 uppercase tracking-wider">Nexus por Camada</span>
                        </div>
                        
                        {/* Camada Reversão */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-[8px] font-bold">
                            <span className="text-white/50">🔄 Reversão</span>
                            <span className={cn(
                              "number-mono",
                              (asset.assetDna.reversalWinrate || 0) >= 50 ? "text-[#00FF9C]" : (asset.assetDna.reversalWinrate || 0) >= 40 ? "text-amber-400" : "text-[#FF4D4F]"
                            )}>
                              {(asset.assetDna.reversalWinrate || 0).toFixed(0)}% <span className="text-white/35 font-normal">({asset.assetDna.reversalWins || 0}/{asset.assetDna.reversalTrades || 0})</span>
                            </span>
                          </div>
                          <div className="w-full bg-white/5 h-1 rounded-full overflow-hidden">
                            <div 
                              className={cn("h-full transition-all duration-500", (asset.assetDna.reversalWinrate || 0) >= 50 ? "bg-[#00FF9C]" : "bg-amber-400")}
                              style={{ width: `${asset.assetDna.reversalWinrate || 0}%` }}
                            />
                          </div>
                        </div>

                        {/* Camada Continuidade */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-[8px] font-bold">
                            <span className="text-white/50">🚀 Tendência</span>
                            <span className={cn(
                              "number-mono",
                              (asset.assetDna.continuationWinrate || 0) >= 50 ? "text-[#00FF9C]" : (asset.assetDna.continuationWinrate || 0) >= 40 ? "text-amber-400" : "text-[#FF4D4F]"
                            )}>
                              {(asset.assetDna.continuationWinrate || 0).toFixed(0)}% <span className="text-white/35 font-normal">({asset.assetDna.continuationWins || 0}/{asset.assetDna.continuationTrades || 0})</span>
                            </span>
                          </div>
                          <div className="w-full bg-white/5 h-1 rounded-full overflow-hidden">
                            <div 
                              className={cn("h-full transition-all duration-500", (asset.assetDna.continuationWinrate || 0) >= 50 ? "bg-[#00FF9C]" : "bg-amber-400")}
                              style={{ width: `${asset.assetDna.continuationWinrate || 0}%` }}
                            />
                          </div>
                        </div>
                        
                        <p className="text-[7.5px] text-white/30 leading-normal italic mt-1 bg-white/[0.01] p-1 rounded border border-white/5">
                          💡 Calibra peso com base em qual setup o Nexus decifra melhor.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Fakeout Ratio */}
                  <div className="p-4 rounded-xl bg-black/40 border border-white/5 relative overflow-hidden group/card hover:border-warning/20 transition-colors">
                    <p className="text-[9px] font-bold text-white/40 uppercase mb-1">Proporção de Fakeouts</p>
                    <p className={cn(
                      "text-lg font-black number-mono",
                      asset.assetDna.fakeoutRatio > 0.35 ? "text-destructive" : "text-[#00b0ff]"
                    )}>
                      {(asset.assetDna.fakeoutRatio * 100).toFixed(0)}%
                    </p>
                    <div className="w-full bg-white/5 h-1 rounded-full overflow-hidden mt-2">
                      <div 
                        className="h-full bg-[#00b0ff]" 
                        style={{ width: `${Math.min(100, asset.assetDna.fakeoutRatio * 100)}%` }}
                      />
                    </div>
                  </div>

                  {/* Total Trades */}
                  <div className="p-4 rounded-xl bg-black/40 border border-white/5 hover:border-white/10 transition-colors">
                    <p className="text-[9px] font-bold text-white/40 uppercase mb-1">Trades no Banco</p>
                    <p className="text-lg font-black text-white number-mono">
                      {asset.assetDna.totalTrades}
                    </p>
                    <p className="text-[9px] text-white/35 font-bold uppercase mt-2">Closed Positions</p>
                  </div>

                  {/* Average Win/Loss */}
                  <div className="p-4 rounded-xl bg-black/40 border border-white/5 hover:border-white/10 transition-colors">
                    <p className="text-[9px] font-bold text-white/40 uppercase mb-1">Média P&L (W / L)</p>
                    <p className="text-xs font-black number-mono flex items-baseline gap-1 mt-1 truncate">
                      <span className="text-success">+{asset.assetDna.averageWin.toFixed(2)}%</span>
                      <span className="text-white/20 px-0.5">/</span>
                      <span className="text-destructive">{asset.assetDna.averageLoss.toFixed(2)}%</span>
                    </p>
                    <p className="text-[9px] text-white/35 font-bold uppercase mt-2">Fator R:R Realizado</p>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-black/25 border border-white/5 text-center">
                  <p className="text-xs text-white/40 italic">
                    🧪 Perfil Estatístico em Calibração: Rodando leituras intradiárias e aguardando histórico de trades para consolidar DNA comportamental.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 1️⃣2️⃣ DETECÇÃO DE MANIPULAÇÃO (SMART MONEY) */}
      {asset.manipulationDetection?.manipulationDetected && (
        <div className="glass-card p-6 border-l-4 border-l-destructive bg-destructive/10 animate-pulse-glow">
          <div className="flex items-center gap-3 mb-3">
            <AlertTriangle className="text-destructive w-8 h-8" />
            <div>
              <h3 className="font-bold text-destructive text-lg uppercase tracking-wider">{t('manipulation_alert')}</h3>
              <p className="text-xs font-semibold text-destructive/80">{t('identified')}: {asset.manipulationDetection.type}</p>
            </div>
            <div className="ml-auto text-right">
              <span className="text-2xl font-black text-destructive">{asset.manipulationDetection.probability}%</span>
              <p className="text-[10px] uppercase text-destructive/70">{t('probability')}</p>
            </div>
          </div>
          <p className="text-sm text-foreground/90 mt-2 p-3 bg-background/50 rounded-lg">
            {asset.manipulationDetection.justification}
          </p>
        </div>
      )}

          {/* 🧠 JUSTIFICATIVA INTELIGENTE DO SINAL */}
          {asset.detailedAnalysis && (
            <div className="space-y-6">
              <div className="glass-premium p-0 overflow-hidden border-2 border-primary/20 relative">
                <div className="bg-primary/10 px-8 py-4 border-b border-primary/20 flex items-center justify-between gap-4">
                   <div className="flex items-center gap-3">
                     <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center">
                        <BarChart3 size={22} className="text-primary" />
                     </div>
                     <div>
                        <h3 className="font-black text-base uppercase tracking-widest text-white">Análise Estratégica Alpha</h3>
                        <p className="text-[10px] text-primary font-black uppercase tracking-tighter">Motor de Inteligência Institucional</p>
                     </div>
                   </div>
                   <div className="flex items-center gap-3">
                     {asset.detailedAnalysis.tradeContextLabel && !isFree && (
                       <span className={cn(
                         "text-[10px] font-black px-3 py-1 rounded-full border",
                         asset.detailedAnalysis.tradeContextLabel.includes("TENDÊNCIA") && !asset.detailedAnalysis.tradeContextLabel.includes("CONTRA")
                          ? "bg-success/20 text-success border-success/30"
                          : "bg-amber-500/20 text-amber-400 border-amber-500/30 animate-pulse"
                       )}>
                         {asset.detailedAnalysis.tradeContextLabel}
                       </span>
                     )}
                     {isFree && <Lock size={16} className="text-amber-500" />}
                   </div>
                </div>
                {isFree ? (
                  <div className="p-16 flex flex-col items-center justify-center text-center bg-black/60 backdrop-blur-sm">
                    <Lock size={64} className="text-amber-500 mb-6 opacity-80" />
                    <p className="text-lg font-black text-amber-500 uppercase tracking-widest mb-2">Relatório de Elite Bloqueado</p>
                    <p className="text-sm text-white/50 max-w-lg mx-auto mb-8 leading-relaxed">A análise institucional de alta densidade, mapeamento de alvos estruturais e cenários de probabilidade são exclusivos para membros Premium.</p>
                    <button onClick={() => {}} className="px-10 py-4 bg-gradient-to-r from-amber-500 to-orange-500 text-white font-black text-sm uppercase tracking-widest rounded-2xl hover:scale-105 transition-transform shadow-xl shadow-amber-500/20">
                      Fazer Upgrade Agora
                    </button>
                  </div>
                ) : (
                  <>
                    {asset.detailedAnalysis.tradeContextWarning && !asset.cockpit && (
                      <div className="px-8 py-3 bg-amber-500/5 border-b border-amber-500/10 flex items-center gap-3">
                        <AlertTriangle size={16} className="text-amber-400 shrink-0" />
                        <p className="text-xs font-bold text-amber-400/90 uppercase tracking-tight">
                          {asset.detailedAnalysis.tradeContextWarning}
                        </p>
                      </div>
                    )}

                    {/* 🚀 NOVO COCKPIT DE DECISÃO (v3.0) */}
                    {asset.cockpit ? (
                      <div className="p-8 space-y-8">
                        {/* 📊 INDICADORES & ⚠️ ALERTAS */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                          <div className="glass-premium p-6 border-l-4 border-l-primary/40">
                            <div className="flex items-center gap-3 mb-6">
                              <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                                <Activity size={20} />
                              </div>
                              <h3 className="font-black text-sm uppercase tracking-widest text-white">📊 Leitura Técnica</h3>
                            </div>
                            <div className="grid grid-cols-3 gap-3">
                              <div className="p-3 rounded-2xl bg-white/5 border border-white/5 text-center group hover:bg-white/10 transition-all">
                                <p className="text-[9px] font-black text-white/20 uppercase mb-2">RSI ({asset.cockpit.indicators.rsi.value})</p>
                                <p className="text-[10px] font-black text-white leading-tight uppercase">{asset.cockpit.indicators.rsi.interpretation}</p>
                              </div>
                              <div className="p-3 rounded-2xl bg-white/5 border border-white/5 text-center group hover:bg-white/10 transition-all">
                                <p className="text-[9px] font-black text-white/20 uppercase mb-2">MACD</p>
                                <p className="text-[10px] font-black text-white leading-tight uppercase">{asset.cockpit.indicators.macd.momentum}</p>
                              </div>
                              <div className="p-3 rounded-2xl bg-white/5 border border-white/5 text-center group hover:bg-white/10 transition-all">
                                <p className="text-[9px] font-black text-white/20 uppercase mb-2">Volume</p>
                                <p className="text-[10px] font-black text-white leading-tight uppercase">{asset.cockpit.indicators.volume.continuity}</p>
                              </div>
                            </div>
                          </div>

                          <div className="glass-premium p-6 border-l-4 border-l-amber-500">
                            <div className="flex items-center gap-3 mb-6">
                              <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-500">
                                <AlertTriangle size={20} />
                              </div>
                              <h3 className="font-black text-sm uppercase tracking-widest text-white">⚠️ Alertas de Risco</h3>
                            </div>
                            <div className="space-y-2.5">
                              {cockpitAlerts.map((alert, i) => (
                                <div key={i} className={cn(
                                  "flex items-center gap-3 p-3 rounded-2xl border transition-all",
                                  alert.type === 'RISK' ? 'bg-destructive/10 border-destructive/20 text-destructive' :
                                  alert.type === 'WARNING' ? 'bg-amber-500/10 border-amber-500/20 text-amber-500' :
                                  'bg-success/10 border-success/20 text-success'
                                )}>
                                  <div className="shrink-0 p-1.5 rounded-lg bg-black/20">
                                    {alert.type === 'RISK' ? <Zap size={14} /> : alert.type === 'WARNING' ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
                                  </div>
                                  <p className="text-[10px] font-black uppercase tracking-tight">{alert.message}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* 📌 PLANO DE TRADE */}
                        <div className="grid grid-cols-1 gap-8">
                          <div className="glass-premium p-6 border-l-4 border-l-success bg-success/5 border-2 border-success/20">
                            <div className="flex items-center gap-3 mb-6">
                              <div className="p-2.5 rounded-xl bg-success/20 text-success">
                                <Target size={20} />
                              </div>
                              <h3 className="font-black text-sm uppercase tracking-widest text-white">📌 Sugestão de Trade</h3>
                            </div>
                            <div className="space-y-5">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-black text-white/20 uppercase tracking-widest">Veredito</span>
                                <span className={cn(
                                  "px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest border shadow-lg",
                                  asset.cockpit.tradePlan.action.includes('COMPRA') ? 'bg-success text-white border-success/40 shadow-success/20' :
                                  asset.cockpit.tradePlan.action.includes('VENDA') ? 'bg-destructive text-white border-destructive/40 shadow-destructive/20' :
                                  'bg-white/10 text-white/40 border-white/20'
                                )}>
                                  {asset.cockpit.tradePlan.action}
                                </span>
                              </div>
                              <div className="grid grid-cols-3 gap-3">
                                <div className="p-3 rounded-2xl bg-black/60 border border-white/5 text-center">
                                  <p className="text-[9px] font-black text-white/20 uppercase mb-1">Entrada</p>
                                  <p className="text-xs font-black text-primary number-mono">{asset.cockpit.tradePlan.idealEntry}</p>
                                </div>
                                <div className="p-3 rounded-2xl bg-black/60 border border-white/5 text-center">
                                  <p className="text-[9px] font-black text-white/20 uppercase mb-1">Alvo (TP)</p>
                                  <p className="text-xs font-black text-success number-mono">{asset.cockpit.tradePlan.tp}</p>
                                </div>
                                <div className="p-3 rounded-2xl bg-black/60 border border-white/5 text-center">
                                  <p className="text-[9px] font-black text-white/20 uppercase mb-1">Stop (SL)</p>
                                  <p className="text-xs font-black text-destructive number-mono">{asset.cockpit.tradePlan.sl}</p>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* 🧮 SCORE EXPLICADO */}
                        <div className="glass-premium p-8 border-l-4 border-l-primary bg-primary/5 border-2 border-primary/20 shadow-2xl shadow-primary/5">
                          <div className="flex items-center justify-between mb-8">
                            <div className="flex items-center gap-4">
                              <div className="p-3 rounded-2xl bg-primary/20 text-primary">
                                <Scale size={24} />
                              </div>
                              <div>
                                <h3 className="font-black text-base uppercase tracking-widest text-white">🧮 Score Alpha Explicado</h3>
                                <p className="text-[10px] text-white/30 font-bold uppercase tracking-tighter">Transparência Total na Pontuação</p>
                              </div>
                            </div>
                            <div className="text-right">
                              <p className="text-[10px] font-black text-white/20 uppercase tracking-widest mb-1">Confiança Final</p>
                              <p className="text-4xl font-black text-white tracking-tighter">
                                {asset.cockpit.finalScore}
                                <span className="text-lg text-white/20 ml-1">/10</span>
                              </p>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                            {cockpitScoreBreakdown.map((item, i) => (
                              <div key={i} className="p-4 rounded-2xl bg-black/60 border border-white/5 flex flex-col items-center gap-2 group hover:border-primary/40 transition-all">
                                <span className="text-[10px] font-black text-white/20 uppercase tracking-tight text-center">{item.label}</span>
                                <span className={cn(
                                  "text-lg font-black",
                                  item.value.startsWith('+') ? 'text-success' : item.value.startsWith('-') ? 'text-destructive' : 'text-white/40'
                                )}>
                                  {item.value}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        {asset.detailedAnalysis.tradeContextWarning && (
                          <div className="px-8 py-3 bg-amber-500/5 border-b border-amber-500/10 flex items-center gap-3">
                            <AlertTriangle size={16} className="text-amber-400 shrink-0" />
                            <p className="text-xs font-bold text-amber-400/90 uppercase tracking-tight">
                              {asset.detailedAnalysis.tradeContextWarning}
                            </p>
                          </div>
                        )}
                        <div className="p-8 grid grid-cols-1 lg:grid-cols-2 gap-12">
                          <div className="space-y-8">
                            <div className="space-y-3">
                              <h4 className="text-[11px] font-black text-primary uppercase tracking-widest flex items-center gap-2">
                                 <div className="w-1 h-3 bg-primary rounded-full" /> {t('why_moving')}
                              </h4>
                              <p className="text-base text-white/80 leading-relaxed font-medium">{asset.detailedAnalysis.movementReasoning}</p>
                            </div>
                            <div className="space-y-3">
                              <h4 className="text-[11px] font-black text-primary uppercase tracking-widest flex items-center gap-2">
                                 <div className="w-1 h-3 bg-primary rounded-full" /> {t('target_explanation')}
                              </h4>
                              <p className="text-sm text-white/70 leading-relaxed">{asset.detailedAnalysis.targetExplanation}</p>
                            </div>
                          </div>
                          
                          <div className="space-y-6">
                            <div className="p-6 rounded-2xl bg-success/5 border border-success/10 space-y-3 relative overflow-hidden group">
                              <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
                                 <ChevronUp size={48} className="text-success" />
                              </div>
                              <h4 className="text-[11px] font-black text-success uppercase tracking-widest">{t('bullish_scenario')}</h4>
                              <p className="text-sm text-white/80 leading-relaxed relative z-10">{asset.detailedAnalysis.bullishConditions}</p>
                            </div>
                            <div className="p-6 rounded-2xl bg-destructive/5 border border-destructive/10 space-y-3 relative overflow-hidden group">
                              <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
                                 <ChevronDown size={48} className="text-destructive" />
                              </div>
                              <h4 className="text-[11px] font-black text-destructive uppercase tracking-widest">{t('bearish_scenario')}</h4>
                              <p className="text-sm text-white/80 leading-relaxed relative z-10">{asset.detailedAnalysis.bearishConditions}</p>
                            </div>
                            
                            <div className="pt-6 border-t border-white/5 grid grid-cols-2 gap-6">
                               <div className="space-y-2">
                                  <h5 className="text-[10px] font-black text-success uppercase flex items-center gap-2">
                                     <CheckCircle2 size={12} /> Quando Entrar
                                  </h5>
                                  <p className="text-xs text-white/40">{asset.detailedAnalysis.operationalPlan?.whyEnter || 'Confirmacao de volume acima da media e estrutura mantendo a direcao.'}</p>
                               </div>
                               <div className="space-y-2">
                                  <h5 className="text-[10px] font-black text-destructive uppercase flex items-center gap-2">
                                     <XCircle size={12} /> Quando Não Entrar
                                  </h5>
                                  <p className="text-xs text-white/40">{asset.detailedAnalysis.operationalPlan?.whyNotEnter || 'Se o preco romper a invalidacao antes da ativacao.'}</p>
                               </div>
                            </div>
                            {asset.detailedAnalysis.operationalPlan && (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4">
                                <div className="p-4 rounded-xl bg-white/5 border border-white/10">
                                  <h5 className="text-[10px] font-black text-white/50 uppercase mb-2">Invalidacao</h5>
                                  <p className="text-xs text-white/55">{asset.detailedAnalysis.operationalPlan.invalidation}</p>
                                </div>
                                <div className="p-4 rounded-xl bg-white/5 border border-white/10">
                                  <h5 className="text-[10px] font-black text-white/50 uppercase mb-2">Confirmacao Necessaria</h5>
                                  <p className="text-xs text-white/55">{asset.detailedAnalysis.operationalPlan.requiredConfirmation}</p>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* 📊 DETALHAMENTO TÉCNICO (INDICADORES) */}
                        {detailedIndicatorExplanations.length > 0 && (
                          <div className="px-8 pb-8">
                            <div className="p-6 rounded-2xl bg-white/5 border border-white/10">
                              <h4 className="text-[11px] font-black text-white/60 uppercase tracking-widest mb-4 flex items-center gap-2">
                                 <Compass size={14} className="text-primary" /> Detalhamento Técnico dos Indicadores
                              </h4>
                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            {detailedIndicatorExplanations.map((exp, i) => (
                                  <div key={i} className="flex gap-3">
                                    <div className="w-1.5 h-1.5 rounded-full bg-primary shrink-0 mt-1.5" />
                                    <p className="text-[11px] font-bold text-white/50 leading-relaxed italic">{exp}</p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}
              </div>

      {/* 🚀 NOVO: COCKPIT DE DECISÃO ALPHA (v3.0) */}
      {asset.cockpit && (
        <div className="space-y-8 mb-10">
          <div className="flex items-center gap-4 mb-6">
            <div className="h-px flex-1 bg-gradient-to-r from-transparent via-primary/50 to-transparent"></div>
            <div className="flex items-center gap-2 px-6 py-2 rounded-full bg-primary/10 border border-primary/30 backdrop-blur-md">
              <Zap size={18} className="text-primary animate-pulse" />
              <h2 className="text-sm font-black text-white uppercase tracking-[0.2em]">Nexus Decision Cockpit</h2>
            </div>
            <div className="h-px flex-1 bg-gradient-to-r from-transparent via-primary/50 to-transparent"></div>
          </div>

          <div className="grid grid-cols-1 gap-6">
            {/* PASSO 1: ALERTAS E SENTIMENTO */}
            <div className="grid grid-cols-1 gap-6">
              <div className="glass-premium p-6 border-l-4 border-l-warning relative">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-10 h-10 rounded-xl bg-warning/20 flex items-center justify-center">
                    <span className="text-sm font-black text-warning">01</span>
                  </div>
                  <h3 className="font-black text-white uppercase tracking-widest">Alertas & Filtros</h3>
                </div>
                <div className="space-y-3">
                  {cockpitAlerts.map((alert, idx) => (
                    <div key={idx} className={cn(
                      "p-3 rounded-xl border flex items-start gap-3",
                      alert.type === 'danger' ? "bg-destructive/10 border-destructive/20 text-destructive" :
                      alert.type === 'warning' ? "bg-warning/10 border-warning/20 text-warning" : "bg-primary/10 border-primary/20 text-primary"
                    )}>
                      <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                      <p className="text-[11px] font-bold leading-tight">{alert.message}</p>
                    </div>
                  ))}
                  {cockpitAlerts.length === 0 && (
                    <div className="p-8 text-center bg-white/5 rounded-2xl border border-dashed border-white/10">
                      <Shield size={24} className="mx-auto mb-2 text-success opacity-50" />
                      <p className="text-xs text-white/40 font-bold uppercase">Nenhum Impedimento Detectado</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* PASSO 2: CHECKLIST E SNIPER */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
               {/* CHECKLIST */}
               <div className="glass-premium p-6 border-l-4 border-l-white/20">
                  <div className="flex items-center gap-3 mb-6">
                    <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center">
                      <span className="text-sm font-black text-white">02</span>
                    </div>
                    <h3 className="font-black text-white uppercase tracking-widest">Confirmações Chave</h3>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {cockpitScoreBreakdown.map((item, idx) => (
                      <div key={idx} className="p-3 rounded-xl bg-black/40 border border-white/5 flex items-center justify-between">
                        <span className="text-[10px] text-white/40 font-bold uppercase">{item.label}</span>
                        <span className={cn(
                          "text-[10px] font-black uppercase px-2 py-0.5 rounded",
                          item.value === "OK" ? "bg-success/20 text-success" : "bg-warning/20 text-warning"
                        )}>{item.value}</span>
                      </div>
                    ))}
                  </div>
               </div>

               {/* ESTRATÉGIA SNIPER */}
               <div className="glass-premium p-6 border-l-4 border-l-success">
                  <div className="flex items-center gap-3 mb-6">
                    <div className="w-10 h-10 rounded-xl bg-success/20 flex items-center justify-center">
                      <span className="text-sm font-black text-success">03</span>
                    </div>
                    <h3 className="font-black text-white uppercase tracking-widest">Estratégia Sniper</h3>
                  </div>
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <p className="text-[9px] font-black text-white/30 uppercase">Entrada Sugerida</p>
                        <p className="text-lg font-black text-white number-mono">{asset.cockpit.tradePlan.idealEntry}</p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-[9px] font-black text-white/30 uppercase">Confirmação</p>
                        <p className="text-xs font-bold text-success italic leading-tight">{asset.cockpit.tradePlan.confirmation}</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4 pt-4 border-t border-white/5">
                      <div className="space-y-1">
                        <p className="text-[9px] font-black text-success/50 uppercase">Alvo (TP)</p>
                        <p className="text-sm font-black text-success number-mono">{asset.cockpit.tradePlan.tp}</p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-[9px] font-black text-destructive/50 uppercase">Proteção (SL)</p>
                        <p className="text-sm font-black text-destructive number-mono">{asset.cockpit.tradePlan.sl}</p>
                      </div>
                    </div>
                  </div>
               </div>
            </div>

            {/* PASSO 4: VEREDITO ALPHA */}
            <div className="relative">
              <div className="absolute inset-0 bg-primary/20 blur-[100px] rounded-full"></div>
              <div className="relative glass-premium p-8 border-2 border-primary/50 shadow-[0_0_50px_rgba(31,111,235,0.2)]">
                <div className="flex flex-col md:flex-row items-center gap-8">
                  <div className="w-24 h-24 rounded-full border-4 border-primary/30 flex items-center justify-center relative bg-black/60">
                    <div className="absolute inset-0 border-t-4 border-primary rounded-full animate-spin"></div>
                    <span className="text-3xl font-black text-white">{asset.cockpit.finalScore}</span>
                  </div>
                  <div className="flex-1 text-center md:text-left">
                    <div className="flex items-center justify-center md:justify-start gap-3 mb-2">
                      <div className="w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center">
                        <span className="text-sm font-black text-primary">04</span>
                      </div>
                      <h3 className="text-2xl font-black text-white uppercase tracking-tighter italic">Veredito Nexus</h3>
                    </div>
                    <p className="text-lg font-bold text-primary mb-2">Ação Recomendada: <span className="uppercase italic">{asset.cockpit.tradePlan.action}</span></p>
                    <p className="text-xs text-white/50 leading-relaxed max-w-2xl">
                      A análise institucional confirmou a estrutura de preço atual. O risco/retorno está validado pelos filtros de exaustão e fluxo de ordens. Use o gatilho técnico como referência antes de qualquer decisão manual.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 shrink-0">
                    {canUseLiveExecution ? (
                      <button
                        onClick={handleExecuteManual}
                        disabled={isExecuting}
                        className="px-8 py-3 rounded-xl bg-primary text-white font-black uppercase tracking-widest hover:bg-primary/80 transition-all shadow-[0_0_20px_rgba(31,111,235,0.4)] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                      >
                        {isExecuting && <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-1" />}
                        {isExecuting ? "EXECUTANDO..." : "Executar Agora"}
                      </button>
                    ) : (
                      <div className="px-8 py-3 rounded-xl border border-white/10 bg-white/[0.03] text-white/45 font-black uppercase tracking-widest text-center">
                        Execução em breve
                      </div>
                    )}
                    <button className="px-8 py-3 rounded-xl bg-white/5 border border-white/10 text-white/60 font-black uppercase tracking-widest hover:bg-white/10 transition-all">
                      Avisar no Telegram
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 🔍 PAINÉIS LEGADOS (Ocultos se o Cockpit estiver ativo) */}
      {!asset.cockpit && (

        <>
          {/* 🔍 NOVO: PAINEL DE AUDITORIA INSTITUCIONAL (v2.1) */}
          <div className="glass-premium p-0 overflow-hidden border border-primary/20 bg-primary/5 mb-8">
            <div className="bg-primary/10 px-6 py-4 border-b border-primary/20 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Shield size={20} className="text-primary" />
                <h3 className="font-black text-base uppercase tracking-widest text-white">Auditoria Institucional (Adaptive v2.1)</h3>
              </div>
              {instFlow.adx?.value !== undefined && (
                <div className="flex items-center gap-3">
                  <span className={cn(
                    "text-[10px] font-black px-3 py-1 rounded-full border transition-all",
                    (instFlow.adx?.value || 0) > 25 ? "bg-success/20 text-success border-success/30 shadow-[0_0_10px_rgba(34,197,94,0.2)]" : "bg-white/10 text-white/40 border-white/10"
                  )}>
                    ADX: {(instFlow.adx?.value || 0).toFixed(1)} {(instFlow.adx?.prevValue || 0) < (instFlow.adx?.value || 0) ? "↑" : "↓"}
                  </span>
                </div>
              )}
            </div>
            <div className="p-8 grid grid-cols-2 lg:grid-cols-4 gap-8">
              {/* Momentum Check */}
              <div className="space-y-2">
                <p className="text-[10px] font-black text-white/30 uppercase tracking-widest">Momentum Trend</p>
                <div className="flex items-center gap-3">
                   {instFlow.adx?.value > 25 ? (
                     <div className="flex items-center gap-2 text-success">
                        <CheckCircle2 size={18} />
                        <span className="text-sm font-black uppercase">ADX Confirmado</span>
                     </div>
                   ) : (
                     <div className="flex items-center gap-2 text-white/20">
                        <Activity size={18} />
                        <span className="text-sm font-black uppercase">Trend Neutra</span>
                     </div>
                   )}
                </div>
              </div>

              {/* Volume Momentum Bias */}
              <div className="space-y-2">
                <p className="text-[10px] font-black text-white/30 uppercase tracking-widest">Pressão de volume</p>
                <div className="flex items-center gap-3">
                   <div className={cn(
                     "w-3 h-3 rounded-full",
                     (instFlow.long?.volumeMomentumBullish || instFlow.short?.volumeMomentumBearish) ? "bg-primary animate-pulse shadow-[0_0_12px_rgba(31,111,235,0.6)]" : "bg-white/10"
                   )} />
                   <span className="text-sm font-black text-white uppercase">
                     {instFlow.long?.volumeMomentumBullish ? "Volume Bullish" : instFlow.short?.volumeMomentumBearish ? "Volume Bearish" : "Volume Neutro"}
                   </span>
                </div>
              </div>

              {/* Squeeze Alert */}
              <div className="space-y-2">
                <p className="text-[10px] font-black text-white/30 uppercase tracking-widest">Squeeze Risk</p>
                <div className="flex items-center gap-3">
                   {instFlow.long?.shortSqueeze || instFlow.short?.longSqueeze ? (
                     <div className="flex items-center gap-2 text-accent">
                        <Zap size={18} className="animate-bounce" />
                        <span className="text-sm font-black uppercase">Risco de Squeeze!</span>
                     </div>
                   ) : (
                     <div className="flex items-center gap-2 text-white/20">
                        <Activity size={18} />
                        <span className="text-sm font-black uppercase">Risco Normal</span>
                     </div>
                   )}
                </div>
              </div>

              {/* Entry Type */}
              <div className="space-y-2">
                <p className="text-[10px] font-black text-white/30 uppercase tracking-widest">Modo do Sinal</p>
                <div className="flex items-center gap-3 text-white/60">
                   <Target size={18} className="text-primary" />
                   <span className="text-sm font-black uppercase tracking-tighter">Pullback ATR (0.5x)</span>
                </div>
              </div>
            </div>
            
            {/* Detailed Confluences Banner */}
            <div className="px-8 pb-8">
               <div className="p-4 bg-black/60 rounded-2xl border border-white/5 flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2 text-[10px] font-black text-white/20 uppercase mr-2 border-r border-white/10 pr-4">
                     <Activity size={14} /> Confluências
                  </div>
                  {instFlow.long?.confluences?.map((c: any, i: number) => (
                    <span key={`l-${i}`} className="text-[11px] font-black text-success bg-success/10 px-3 py-1 rounded-xl border border-success/20 flex items-center gap-1.5 animate-in fade-in zoom-in duration-300">
                       <CheckCircle2 size={12} /> {c}
                    </span>
                  ))}
                  {instFlow.short?.confluences?.map((c: any, i: number) => (
                    <span key={`s-${i}`} className="text-[11px] font-black text-destructive bg-destructive/10 px-3 py-1 rounded-xl border border-destructive/20 flex items-center gap-1.5 animate-in fade-in zoom-in duration-300">
                       <CheckCircle2 size={12} /> {c}
                    </span>
                  ))}
                  {(!instFlow.long?.confluences?.length && !instFlow.short?.confluences?.length) && (
                    <span className="text-[11px] font-bold text-white/20 italic">Aguardando gatilhos de agressão institucional em tempo real...</span>
                  )}
               </div>
            </div>
          </div>

          {/* 🔍 PAINEL TÉCNICO SMART MONEY (SMC) — Compact */}
          <div className="glass-card p-0 overflow-hidden border border-white/10 bg-black/40 mb-8">
            <div className="bg-white/5 px-4 py-2.5 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers size={15} className="text-primary" />
                <h3 className="font-black text-[11px] uppercase tracking-widest text-white">{t('technical_data_smc')}</h3>
              </div>
              <div className="flex items-center gap-2">
                {asset.smartMoneyData?.bosDetected && (
                  <span className="bg-success/20 text-success text-[9px] font-black px-2 py-0.5 rounded-full border border-success/30">BOS ✓</span>
                )}
                {asset.smartMoneyData?.chochDetected && (
                  <span className="bg-accent/20 text-accent text-[9px] font-black px-2 py-0.5 rounded-full border border-accent/30">CHoCH ✓</span>
                )}
              </div>
            </div>

            <div className="p-4 grid grid-cols-3 gap-4">
              {/* ── Order Blocks ── */}
              <div className="space-y-2">
                <p className="text-[9px] font-black text-white/30 uppercase tracking-widest flex items-center gap-1">
                  <Box size={10} className="text-primary" /> OBs
                </p>
                {smartMoneyOrderBlocks.length > 0 ? (
                  smartMoneyOrderBlocks.slice(0, 3).map((ob: any, i: number) => (
                    <div key={i} className={cn(
                      "flex items-center justify-between px-2 py-1.5 rounded-lg border",
                      ob.type === 'bullish'
                        ? "bg-success/5 border-success/20"
                        : "bg-destructive/5 border-destructive/20"
                    )}>
                      <span className={cn("text-[9px] font-black uppercase", ob.type === 'bullish' ? 'text-success' : 'text-destructive')}>
                        {ob.type === 'bullish' ? '▲' : '▼'} {ob.strength === 'Forte' ? '●●' : '●○'}
                      </span>
                      <span className="text-[10px] font-bold text-white number-mono">{ob.price}</span>
                    </div>
                  ))
                ) : (
                  <p className="text-[9px] text-white/20 italic pt-1">{t('no_relevant_ob')}</p>
                )}
              </div>

              {/* ── Fair Value Gaps ── */}
              <div className="space-y-2">
                <p className="text-[9px] font-black text-white/30 uppercase tracking-widest flex items-center gap-1">
                  <Activity size={10} className="text-accent" /> FVGs
                </p>
                {smartMoneyFvgs.length > 0 ? (
                  smartMoneyFvgs.slice(0, 4).map((fvg: any, i: number) => (
                    <div key={i} className={cn(
                      "px-2 py-1.5 rounded-lg border",
                      fvg.type === 'bullish'
                        ? "bg-success/5 border-success/20"
                        : "bg-destructive/5 border-destructive/20"
                    )}>
                      <div className="flex items-center justify-between">
                        <span className={cn("text-[9px] font-black", fvg.type === 'bullish' ? 'text-success' : 'text-destructive')}>
                          {fvg.type === 'bullish' ? '▲' : '▼'}
                        </span>
                        <span className="text-[9px] font-bold text-white/70 number-mono">{fvg.gap}</span>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-[9px] text-white/20 italic pt-1">{t('no_liquidity_gaps')}</p>
                )}
                {smartMoneyFvgs.length > 4 && (
                  <p className="text-[9px] text-white/20 text-center">+{smartMoneyFvgs.length - 4} mais</p>
                )}
              </div>

              {/* ── Liquidity Zones ── */}
              <div className="space-y-2">
                <p className="text-[9px] font-black text-white/30 uppercase tracking-widest flex items-center gap-1">
                  <Zap size={10} className="text-yellow-400" /> Liquidez
                </p>
                {smartMoneyLiquidityZones.length > 0 ? (
                  <div className="space-y-1.5">
                    {smartMoneyLiquidityZones
                      .filter((z: any) => parseFloat(z.price) > asset.price)
                      .sort((a: any, b: any) => parseFloat(a.price) - parseFloat(b.price))
                      .slice(0, 3)
                      .map((liq: any, i: number) => (
                        <div key={`a${i}`} className="flex items-center justify-between px-2 py-1 rounded bg-destructive/5 border border-destructive/10">
                          <span className="text-[9px] text-red-400 font-black">↑ R</span>
                          <span className="text-[9px] font-bold text-white/70 number-mono">{liq.price}</span>
                        </div>
                      ))}
                    <div className="border-t border-white/10 my-1" />
                    {smartMoneyLiquidityZones
                      .filter((z: any) => parseFloat(z.price) < asset.price)
                      .sort((a: any, b: any) => parseFloat(b.price) - parseFloat(a.price))
                      .slice(0, 3)
                      .map((liq: any, i: number) => (
                        <div key={`b${i}`} className="flex items-center justify-between px-2 py-1 rounded bg-success/5 border border-success/10">
                          <span className="text-[9px] text-green-400 font-black">↓ S</span>
                          <span className="text-[9px] font-bold text-white/70 number-mono">{liq.price}</span>
                        </div>
                      ))}
                  </div>
                ) : (
                  <p className="text-[9px] text-white/20 italic pt-1">{t('liquidity_captured')}</p>
                )}
              </div>
            </div>
          </div>

          {/* 3️⃣ CENÁRIO DO MERCADO */}
          <div className="glass-card p-5 mb-8">
            <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
              <Eye size={18} className="text-primary" />
              {t('market_scenario')}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-secondary/30">
                <p className="text-xs text-muted-foreground mb-1">{t('main_trend')}</p>
                <p className="text-sm font-semibold text-foreground">{asset.marketScenario.trend === "Alta" ? "📈" : asset.marketScenario.trend === "Baixa" ? "📉" : "↔️"} {asset.marketScenario.trend}</p>
              </div>
              <div className="p-3 rounded-lg bg-secondary/30">
                <p className="text-xs text-muted-foreground mb-1">{t('current_situation')}</p>
                <p className="text-sm font-semibold text-foreground">{asset.marketScenario.situation}</p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground mt-3">{asset.marketScenario.description}</p>
          </div>

          {/* 8️⃣ CONDIÇÕES DE ENTRADA */}
          <div className="glass-card p-5 mb-8">
            <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
              <Crosshair size={18} className="text-accent" />
              {t('entry_conditions')}
            </h3>
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-success/5 border border-success/20">
                <p className="text-xs font-medium text-success mb-1">📍 {t('when_to_enter')}:</p>
                <p className="text-sm text-muted-foreground">{asset.entryConditions.whenToEnter}</p>
              </div>
              <div className="p-3 rounded-lg bg-destructive/5 border border-destructive/20">
                <p className="text-xs font-medium text-destructive mb-1">📍 {t('when_not_to_enter')}:</p>
                <p className="text-sm text-muted-foreground">{asset.entryConditions.whenNotToEnter}</p>
              </div>
            </div>
          </div>

          {/* 9️⃣ ESTRATÉGIA DE TRADE */}
          <div className="glass-card p-5 mb-8">
            <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
              <Target size={18} className="text-primary" />
              {t('trade_strategy')}
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
              <div className="p-3 rounded-lg bg-primary/10 text-center">
                <p className="text-xs text-muted-foreground mb-1">{t('entry')}</p>
                <p className="text-sm font-bold number-mono text-primary">{asset.entryPrice && asset.entryPrice > 0 ? formatCurrency(asset.entryPrice) : "Aguardar"}</p>
              </div>
              <div className="p-3 rounded-lg bg-success/10 text-center">
                <p className="text-xs text-muted-foreground mb-1 flex items-center justify-center gap-1">{t('take_profit')} {tpSourceBadge}</p>
                <p className="text-sm font-bold number-mono text-success">{renderPrice(asset.tradeStrategy.takeProfit)}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">{asset.tradeStrategy.takeProfitReason}</p>
              </div>
              <div className="p-3 rounded-lg bg-destructive/10 text-center">
                <p className="text-xs text-muted-foreground mb-1 flex items-center justify-center gap-1">{t('stop_loss')} {tpSourceBadge}</p>
                <p className="text-sm font-bold number-mono text-destructive">{renderPrice(asset.tradeStrategy.stopLoss)}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">{asset.tradeStrategy.stopLossReason}</p>
              </div>
              <div className="p-3 rounded-lg bg-secondary/50 text-center">
                <p className="text-xs text-muted-foreground mb-1">{t('risk_reward')}</p>
                <p className="text-sm font-bold number-mono text-foreground">{asset.tradeStrategy.riskReward}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">{t('risk')}: {asset.tradeStrategy.riskLevel}</p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground italic">{asset.tradeStrategy.entry}</p>
          </div>

          {/* 🚀 NOVO: GESTÃO SNIPER (Vindo do Motor Oficial) */}
          {asset.management && (
            <div className="glass-card p-5 border-2 border-primary/30 bg-primary/5 mb-8">
              <div className="flex items-center gap-3 mb-4">
                <Shield size={22} className="text-primary" />
                <div>
                  <h3 className="text-base font-bold text-white uppercase tracking-widest">{t('sniper_risk_management') || 'Gestão de Risco Alpha'}</h3>
                  <p className="text-[10px] text-primary font-black uppercase tracking-tighter">Proteção de Capital Ativada</p>
                </div>
              </div>
              
              <div className="grid grid-cols-3 gap-3 mb-4">
                <div className="p-3 rounded-xl bg-black/40 border border-white/5 text-center">
                  <p className="text-[9px] font-bold text-white/40 uppercase mb-1">TP1 Parcial</p>
                  <p className="text-sm font-black text-white">{(asset.management.tp1_weight * 100)}%</p>
                </div>
                <div className="p-3 rounded-xl bg-black/40 border border-white/5 text-center">
                  <p className="text-[9px] font-bold text-white/40 uppercase mb-1">TP2 Parcial</p>
                  <p className="text-sm font-black text-white">{(asset.management.tp2_weight * 100)}%</p>
                </div>
                <div className="p-3 rounded-xl bg-black/40 border border-white/5 text-center">
                  <p className="text-[9px] font-bold text-white/40 uppercase mb-1">TP3 Final</p>
                  <p className="text-sm font-black text-white">{(asset.management.tp3_weight * 100)}%</p>
                </div>
              </div>
              
              <div className="p-3 rounded-xl bg-success/10 border border-success/20 flex items-start gap-3">
                <CheckCircle2 size={16} className="text-success shrink-0 mt-0.5" />
                <p className="text-xs font-bold text-white/90 leading-tight">
                  {asset.management.description}
                </p>
              </div>
            </div>
          )}
        </>
      )}

    </div>
      )}

      {/* 🔟 DETECÇÃO DE ARMADILHAS */}
      {asset.traps.length > 0 && (
        <div className="glass-card p-5 border border-warning/30">
          <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
            <AlertTriangle size={18} className="text-warning" />
            {t('trap_detection')}
          </h3>
          <div className="space-y-2">
            {trapItems.map((trap, i) => (
              <div key={i} className="flex items-start gap-2 p-3 rounded-lg bg-warning/5">
                <AlertTriangle size={14} className="text-warning shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-foreground">{trap.type}</p>
                  <p className="text-xs text-muted-foreground">{trap.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 💎 NOVO: PERFIL DO PROJETO & FUNDAMENTOS (DESKTOP) */}
      {asset.fundamentals && (
        <div className="glass-card p-0 overflow-hidden border border-white/5 bg-secondary/5">
          <div className="bg-white/5 px-6 py-4 border-b border-white/5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Compass size={22} className="text-accent" />
              <div>
                <h3 className="font-black text-base uppercase tracking-widest text-white">{t('fundamental_profile')}</h3>
                <p className="text-[10px] text-white/40 font-bold uppercase">{asset.fundamentals.setor[0] || 'Blockchain Asset'}</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="text-[9px] font-bold text-white/40 uppercase tracking-tighter">{t('blockchain')}</p>
                <p className="text-xs font-black text-white uppercase">{asset.fundamentals.blockchain}</p>
              </div>
              <a href={asset.fundamentals.website} target="_blank" rel="noreferrer" className="p-2 rounded-lg bg-white/5 hover:bg-white/10 transition-colors">
                <Zap size={18} className="text-primary" />
              </a>
            </div>
          </div>
          
          <div className="p-6 grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-4">
              <h4 className="text-[11px] font-black text-white/40 uppercase tracking-widest">{t('about_project')}</h4>
              <p className="text-sm text-white/70 leading-relaxed">
                {asset.fundamentals.descricao}
              </p>
            </div>
            
            <div className="space-y-6">
              <div className="space-y-3">
                <h4 className="text-[11px] font-black text-white/40 uppercase tracking-widest">{t('tokenomics')}</h4>
                <div className="space-y-2">
                  <div className="flex justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                    <span className="text-xs text-white/40">{t('market_cap')}</span>
                    <span className="text-xs font-black text-white number-mono">
                      ${asset.fundamentals.tokenomics.marketCap ? (asset.fundamentals.tokenomics.marketCap > 1_000_000_000 
                        ? (asset.fundamentals.tokenomics.marketCap / 1_000_000_000).toFixed(2) + 'B' 
                        : (asset.fundamentals.tokenomics.marketCap / 1_000_000).toFixed(2) + 'M') : 'N/A'}
                    </span>
                  </div>
                  <div className="flex justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                    <span className="text-xs text-white/40">{t('circulating_supply')}</span>
                    <span className="text-xs font-black text-white number-mono">
                      {asset.fundamentals.tokenomics.circulatingSupply ? (asset.fundamentals.tokenomics.circulatingSupply / 1_000_000).toFixed(1) + 'M' : 'N/A'}
                    </span>
                  </div>
                  <div className="flex justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                    <span className="text-xs text-white/40">{t('max_supply')}</span>
                    <span className="text-xs font-black text-white number-mono">
                      {asset.fundamentals.tokenomics.maxSupply ? (asset.fundamentals.tokenomics.maxSupply / 1_000_000).toFixed(1) + 'M' : '∞'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-primary/20 bg-primary/5">
                <div className="flex items-center gap-2 mb-2">
                  <Activity size={14} className="text-primary" />
                  <span className="text-[10px] font-black text-white uppercase">{t('ai_sentiment')}</span>
                </div>
                <p className="text-xs font-bold text-primary">{asset.fundamentals.marketSentiment.label} ({asset.fundamentals.marketSentiment.score} pts)</p>
                <p className="text-[10px] text-white/40 mt-1">{t('sentiment_basis')}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 🚀 MOVIMENTO CONFIRMADO */}
      {asset.confirmedMovement.ativo && (
        <div className="glass-card p-5 border-2 border-success/40">
          <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
            <TrendingUp size={18} className="text-success" />
            <span className="text-success">🚀 {t('confirmed_movement')}</span>
          </h3>
          <div className="grid grid-cols-3 gap-3 mb-3">
            <div className="p-3 rounded-lg bg-success/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">{t('strength')}</p>
              <p className={`text-sm font-bold ${asset.confirmedMovement.forca === "FORTE" ? "text-success" : asset.confirmedMovement.forca === "MÉDIO" ? "text-warning" : "text-muted-foreground"}`}>
                {asset.confirmedMovement.forca}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">{t('score')}: {asset.confirmedMovement.score}/100</p>
            </div>
            <div className="p-3 rounded-lg bg-success/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">{t('direction')}</p>
              <p className={`text-sm font-bold ${asset.confirmedMovement.direcao === "LONG" ? "text-success" : "text-destructive"}`}>
                {asset.confirmedMovement.direcao === "LONG" ? "🟢" : "🔴"} {asset.confirmedMovement.direcao}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-success/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">{t('status')}</p>
              <p className="text-xs font-medium text-foreground">{t('in_progress')}</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground mb-2">{asset.confirmedMovement.status}</p>
          <div className="space-y-1">
            {confirmedMovementDetails.map((d, i) => (
              <div key={i} className="flex items-start gap-2">
                <TrendingUp size={12} className="text-success shrink-0 mt-0.5" />
                <p className="text-xs text-muted-foreground">{d}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ⚡ PRÉ-MOVIMENTO */}
      {asset.preMovimento.ativo && !asset.confirmedMovement.ativo && (
        <div className="glass-card p-5 border-2 border-primary/40 glow-primary">
          <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
            <Zap size={18} className="text-primary" />
            <span className="gradient-text-primary">⚡ {t('pre_movement_detected')}</span>
          </h3>
          <div className="grid grid-cols-3 gap-3 mb-3">
            <div className="p-3 rounded-lg bg-primary/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">{t('probability')}</p>
              <p className={`text-sm font-bold ${asset.preMovimento.intensidade === "ALTA" ? "text-success" : asset.preMovimento.intensidade === "MÉDIO" ? "text-warning" : "text-muted-foreground"}`}>
                {asset.preMovimento.intensidade}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">{t('score')}: {asset.preMovimento.score}/100</p>
            </div>
            <div className="p-3 rounded-lg bg-primary/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">{t('likely_direction')}</p>
              <p className={`text-sm font-bold ${asset.preMovimento.direcaoProvavel === "LONG" ? "text-success" : "text-destructive"}`}>
                {asset.preMovimento.direcaoProvavel === "LONG" ? "🟢" : "🔴"} {asset.preMovimento.direcaoProvavel}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-primary/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">{t('status')}</p>
              <p className="text-xs font-medium text-foreground">{t('waiting_breakout')}</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground mb-2">{asset.preMovimento.status}</p>
          <div className="space-y-1">
            {preMovementDetails.map((d, i) => (
              <div key={i} className="flex items-start gap-2">
                <Zap size={12} className="text-primary shrink-0 mt-0.5" />
                <p className="text-xs text-muted-foreground">{d}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 p-2 rounded bg-warning/10 border border-warning/20">
            <p className="text-[10px] text-warning">⚠️ {t('warning_complementary')}</p>
          </div>
        </div>
      )}

      {/* Leitura do Gráfico */}
      {asset.chartAnalysis && (
        <div className="glass-card p-5">
          <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
            <MessageSquareText size={18} className="text-primary" />
            {t('chart_reading')}
          </h3>
          <p className="text-sm text-muted-foreground leading-relaxed">{asset.chartAnalysis}</p>
        </div>
      )}

      {/* 7️⃣ SETUP IDENTIFICADO */}
      <CollapsibleSection title={t('setup_identified')} icon={<Zap size={18} className="text-accent" />} isOpen={expandedSections.has("setup")} onToggle={() => toggle("setup")}>
        <div className="p-4 rounded-lg bg-secondary/30">
          <div className="flex items-center justify-between mb-2">
            <span className="font-medium text-foreground">{asset.setup.name}</span>
            <span className={`text-xs px-2 py-0.5 rounded-full ${asset.setup.status === "Confirmado" ? "bg-success/20 text-success" : asset.setup.status === "Aguardando" ? "bg-warning/20 text-warning" : "bg-destructive/20 text-destructive"}`}>
              {asset.setup.status}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">{asset.setup.description}</p>
        </div>
      </CollapsibleSection>

      {/* 5️⃣ ESTRUTURA DE MERCADO */}
      <CollapsibleSection title="Estrutura de Mercado (Price Action)" icon={<Layers size={18} className="text-primary" />} isOpen={expandedSections.has("structure")} onToggle={() => toggle("structure")}>
        <div className="space-y-2">
          {[
            { label: "Topos e Fundos", value: asset.marketStructure.topsBottoms },
            { label: "BOS (Break of Structure)", value: asset.marketStructure.bos },
            { label: "CHOCH (Change of Character)", value: asset.marketStructure.choch },
          ].map(item => (
            <div key={item.label} className="p-3 rounded-lg bg-secondary/30">
              <p className="text-xs text-muted-foreground mb-0.5">{item.label}</p>
              <p className="text-sm text-foreground">{item.value}</p>
            </div>
          ))}
        </div>
      </CollapsibleSection>

      {/* 4️⃣ INDICADORES */}
      <CollapsibleSection title="Indicadores Técnicos" icon={<Activity size={18} className="text-primary" />} isOpen={expandedSections.has("indicators")} onToggle={() => toggle("indicators")}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {indicatorItems.map((ind) => (
            <div key={ind.name} className="p-3 rounded-lg bg-secondary/30 hover:bg-secondary/50 transition-colors border border-transparent hover:border-primary/20 group">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-black text-foreground uppercase tracking-tight">{ind.name}</span>
                  <Tooltip>
                    <TooltipTrigger><Info size={13} className="text-muted-foreground group-hover:text-primary transition-colors" /></TooltipTrigger>
                    <TooltipContent className="max-w-xs p-3 bg-popover/95 backdrop-blur-md border-primary/20">
                      <p className="text-[10px] font-black uppercase text-primary mb-1">{ind.name} - Detalhes</p>
                      <p className="text-xs leading-relaxed">{ind.description}</p>
                    </TooltipContent>
                  </Tooltip>
                </div>
                <SignalBadge signal={ind.signal} size="sm" />
              </div>
              <div className="flex items-baseline gap-2 mb-1">
                <p className="text-xs font-black number-mono text-white">{ind.value}</p>
                <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-tighter">Valor Atual</span>
              </div>
              <div className="flex items-center gap-1.5 p-1.5 rounded bg-black/20 mt-1">
                <div className={cn("w-1.5 h-1.5 rounded-full", ind.signal === "Long" ? "bg-success" : ind.signal === "Short" ? "bg-destructive" : "bg-warning")} />
                <p className="text-[10px] font-black text-primary/80 italic uppercase tracking-wider">{ind.interpretation}</p>
              </div>
            </div>
          ))}
        </div>
      </CollapsibleSection>

      {/* Padrões Técnicos */}
      <CollapsibleSection title="Padrões Técnicos" icon={<Target size={18} className="text-accent" />} isOpen={expandedSections.has("patterns")} onToggle={() => toggle("patterns")}>
        <PremiumGate title="Padrões Gráficos">
          <div className="grid gap-5">
            {technicalPatterns.map((p: any) => (
              <article key={`${p.patternFamily || "chart"}-${p.name}`} className="overflow-hidden rounded-2xl border border-white/10 bg-[#090E17]">
                {/* Header do padrão */}
              <div className="flex flex-col gap-3 border-b border-white/10 bg-white/[0.025] px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-1 text-base font-black text-white">{patternNameLabel(p.name)}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-bold uppercase">
                    {patternTypeLabel(p)}
                  </span>
                  {p.patternFamily === "candlestick" && p.requiresConfirmation && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-warning/20 text-warning font-bold uppercase">
                      exige confirmacao
                    </span>
                  )}
                  {p.timeframe && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/20 text-primary font-black">
                      {p.timeframe}
                    </span>
                  )}
                  {patternLifecycleLabel(p) && (
                    <span className={cn(
                      "text-[10px] px-2 py-0.5 rounded-full font-black uppercase",
                      patternLifecycleTone(p)
                    )}>
                      {patternLifecycleLabel(p)}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {p.confirmed !== undefined && (
                    <span className={cn(
                      "text-[9px] px-2 py-0.5 rounded-full font-black uppercase",
                      p.confirmed ? "bg-success/20 text-success border border-success/30" : "bg-warning/20 text-warning border border-warning/30"
                    )}>
                      {p.confirmed ? "Confirmado" : "Formando"}
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground font-bold">{p.confidence ? `${(p.confidence * 10).toFixed(0)}%` : ''}</span>
                  <SignalBadge signal={p.direction === 'LONG' ? 'Long' : p.direction === 'SHORT' ? 'Short' : p.direction} size="sm" />
                </div>
              </div>
              
              {/* Gráfico real com padrão desenhado */}
              {p.chartSvg && (
                <figure className="bg-[#05080F] p-3">
                  <img 
                    src={p.chartSvg} 
                    alt={`Gráfico com o padrão ${patternNameLabel(p.name)}`}
                    className="h-auto w-full rounded-xl border border-white/10"
                  />
                  <figcaption className="mt-2 text-[10px] font-medium text-white/45">Desenho automático do motor sobre os candles analisados.</figcaption>
                </figure>
              )}

              {/* Imagem de referência (fallback se não tiver chartSvg) */}
              {!p.chartSvg && p.imageUrl && (
                <figure className="bg-[#05080F] p-3">
                  <img 
                    src={p.imageUrl} 
                    alt={`Referencia visual de ${patternNameLabel(p.name)}`}
                    className="h-auto w-full rounded-xl border border-white/10 opacity-80"
                  />
                  <figcaption className="mt-2 text-[10px] font-medium text-white/45">Referencia visual; confirme com os candles atuais.</figcaption>
                </figure>
              )}

              <div className={cn(
                "mx-4 mt-4 rounded-xl border p-3",
                p.tradable ? "border-emerald-400/25 bg-emerald-400/[0.08]" : "border-amber-400/20 bg-amber-400/[0.07]"
              )}>
                <p className="text-[9px] font-black uppercase tracking-[0.16em] text-white/45">O que fazer agora</p>
                <p className="mt-1 text-xs font-bold leading-relaxed text-white">
                  {p.tradable
                    ? "Padrao confirmado e operavel dentro do plano de risco."
                    : p.lifecycle?.requiresBreak
                      ? "Padrao formando. Aguarde rompimento confirmado antes de entrar."
                      : p.lifecycle?.requiresRetestOrAcceptance
                        ? "Rompimento visto. Aguarde reteste ou aceitacao do preco."
                        : "Use como contexto; este sinal sozinho nao autoriza entrada."}
                </p>
              </div>

              {/* Descrição */}
              {p.description && (
                <div className="px-4 pb-4 pt-3">
                  <p className="text-xs text-muted-foreground">{p.description}</p>
                  {p.patternFamily === "candlestick" && (p.trigger || p.invalidation) && (
                    <div className="mt-2 flex flex-wrap gap-2 text-[10px] font-bold text-muted-foreground">
                      {p.trigger && <span>Gatilho: {formatCurrency(p.trigger)}</span>}
                      {p.invalidation && <span>Invalida abaixo/acima de: {formatCurrency(p.invalidation)}</span>}
                    </div>
                  )}
                  {p.patternFamily !== "candlestick" && p.lifecycle && (
                    <div className="mt-2 flex flex-wrap gap-2 text-[10px] font-bold text-muted-foreground">
                      {p.lifecycle.breakLevel && <span>Nivel: {formatCurrency(p.lifecycle.breakLevel)}</span>}
                      {p.lifecycle.requiresBreak && <span>Aguardando rompimento</span>}
                      {p.lifecycle.requiresRetestOrAcceptance && <span>Aguardando reteste ou aceitacao direta</span>}
                      {p.lifecycle.visualOnlyReason && <span>{p.lifecycle.visualOnlyReason}</span>}
                    </div>
                  )}
                </div>
              )}
            </article>
          ))}
          {technicalPatterns.length === 0 && (
            <div className="p-4 text-center">
              <p className="text-xs text-muted-foreground italic">Nenhum padrão técnico detectado no timeframe atual</p>
            </div>
          )}
        </div>
        </PremiumGate>
      </CollapsibleSection>

      {/* 6️⃣ SUPORTES & RESISTÊNCIAS */}
      <CollapsibleSection title="Suportes & Resistências" icon={<Shield size={18} className="text-warning" />} isOpen={expandedSections.has("sr")} onToggle={() => toggle("sr")}>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <h4 className="text-xs font-medium text-success mb-2">Suportes</h4>
            {supportItems.map((s, i) => (
              <div key={i} className="flex items-center justify-between p-2 rounded bg-success/10 mb-1">
                <span className="text-xs text-muted-foreground">S{i + 1}</span>
                <span className="text-sm font-medium number-mono text-success">{formatCurrency(s)}</span>
              </div>
            ))}
          </div>
          <div>
            <h4 className="text-xs font-medium text-destructive mb-2">Resistências</h4>
            {resistanceItems.map((r, i) => (
              <div key={i} className="flex items-center justify-between p-2 rounded bg-destructive/10 mb-1">
                <span className="text-xs text-muted-foreground">R{i + 1}</span>
                <span className="text-sm font-medium number-mono text-destructive">{formatCurrency(r)}</span>
              </div>
            ))}
          </div>
        </div>
      </CollapsibleSection>

      {/* Regime de Mercado */}
      {marketRegime?.available && (
        <CollapsibleSection title="Regime de Mercado" icon={<Compass size={18} className="text-primary" />} isOpen={expandedSections.has("regime")} onToggle={() => toggle("regime")}>
          <div className="space-y-4">
            <div className={cn("p-3 rounded-lg border", regimeTone)}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] uppercase tracking-widest opacity-70">Regime dominante</p>
                  <p className="text-sm font-black uppercase">{marketRegime.dominantRegime}</p>
                </div>
                <div className="flex items-center gap-2">
                  <SignalBadge signal={regimeSignal(marketRegime.direction)} size="sm" />
                  <span className="text-xs number-mono font-black">{marketRegime.confidence || 0}/100</span>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                <div className="p-2 rounded bg-black/20 border border-white/5">
                  <p className="text-[10px] uppercase tracking-widest opacity-60">Acao de regime</p>
                  <p className="font-bold text-foreground">{marketRegime.action}</p>
                </div>
                <div className="p-2 rounded bg-black/20 border border-white/5">
                  <p className="text-[10px] uppercase tracking-widest opacity-60">Score operacional</p>
                  <p className="font-bold text-foreground number-mono">{marketRegime.executionScore ?? marketRegime.executionPolicy?.executionScore ?? 0}/100</p>
                </div>
                <div className="p-2 rounded bg-black/20 border border-white/5">
                  <p className="text-[10px] uppercase tracking-widest opacity-60">Proximo gatilho</p>
                  <p className="text-muted-foreground">{marketRegime.nextTrigger || "Aguardar confirmacao"}</p>
                </div>
              </div>
              {marketRegime.executionPolicy && (
                <div className="mt-3 space-y-2 text-[10px] text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <Eye size={12} />
                    <span>Regime guard: pode bloquear sinal, mas nao cria trade sozinho.</span>
                  </div>
                  {(marketRegime.executionPolicy.blockers || []).length > 0 && (
                    <p className="text-warning">
                      Bloqueios: {(marketRegime.executionPolicy.blockers || []).slice(0, 3).join(", ")}
                    </p>
                  )}
                </div>
              )}
              {hybridTrigger && (
                <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                  <div className="p-2 rounded bg-black/20 border border-white/5">
                    <p className="text-[10px] uppercase tracking-widest opacity-60">Micro trigger</p>
                    <p className={cn("font-bold", hybridTrigger.allowed ? "text-success" : "text-warning")}>
                      {hybridTrigger.allowed ? "CONFIRMADO" : "AGUARDANDO"}
                    </p>
                  </div>
                  <div className="p-2 rounded bg-black/20 border border-white/5">
                    <p className="text-[10px] uppercase tracking-widest opacity-60">Trigger score</p>
                    <p className="font-bold number-mono">{hybridTrigger.triggerScore ?? 0}/100</p>
                  </div>
                  <div className="p-2 rounded bg-black/20 border border-white/5">
                    <p className="text-[10px] uppercase tracking-widest opacity-60">Motivo</p>
                    <p className="text-muted-foreground">{hybridTrigger.reason || "Aguardando gatilho"}</p>
                  </div>
                </div>
              )}
              {scannerEquivalence && (
                <div className="mt-3 p-2 rounded bg-black/20 border border-white/5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[10px] uppercase tracking-widest opacity-60">Equivalencia com scanner</p>
                    <span className={cn(
                      "text-[9px] px-1.5 py-0.5 rounded font-black uppercase",
                      scannerEquivalence.scannerPolicy?.scannerWouldAnalyze ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive"
                    )}>
                      {scannerEquivalence.scannerPolicy?.scannerWouldAnalyze ? "scanner analisa" : "scanner bloquearia"}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-2">
                    <div>
                      <p className="text-[10px] text-muted-foreground">Manual {scannerEquivalence.manual?.requestedTimeframe?.toUpperCase?.()}</p>
                      <p className="font-bold">{scannerEquivalence.manual?.rawSignal} / {scannerEquivalence.manual?.dominantRegime}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground">Scanner multi para 1H</p>
                      <p className="font-bold">
                        {scannerEquivalence.scannerLike
                          ? `${scannerEquivalence.scannerLike.rawSignal} / ${scannerEquivalence.scannerLike.dominantRegime}`
                          : scannerEquivalence.scannerPolicy?.structurePrefilter?.reason || "Bloqueado no prefilter"}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
              {regimeModules.map((module: any) => (
                <div key={module.key} className="p-3 rounded-lg bg-secondary/30 border border-white/5">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">{module.key}</span>
                    <span className={cn(
                      "text-[9px] px-1.5 py-0.5 rounded font-black uppercase",
                      module.status === "VALID" ? "bg-success/15 text-success" : module.status === "WATCH" ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground"
                    )}>
                      {module.status}
                    </span>
                  </div>
                  <p className="text-lg font-black number-mono text-foreground">{module.score?.toFixed?.(1) || module.score}/10</p>
                  <div className="h-1.5 rounded-full bg-black/30 overflow-hidden mt-2">
                    <div
                      className="h-full bg-primary"
                      style={{ width: `${Math.max(0, Math.min(100, (module.score || 0) * 10))}%` }}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <SignalBadge signal={regimeSignal(module.direction)} size="sm" />
                    <span className="text-[9px] text-muted-foreground uppercase truncate">{module.action}</span>
                  </div>
                </div>
              ))}
            </div>

            {(marketRegime.conflicts || []).length > 0 && (
              <div className="space-y-2">
                {(marketRegime.conflicts || []).map((conflict: any) => (
                  <div key={conflict.type} className="flex items-start gap-2 p-2 rounded-lg bg-warning/10 border border-warning/20">
                    <AlertTriangle size={14} className="text-warning shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-black text-warning uppercase">{conflict.type}</p>
                      <p className="text-xs text-muted-foreground">{conflict.message}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CollapsibleSection>
      )}

      {/* 🧠 MARKET INTELLIGENCE — Desktop */}
      <div className="relative rounded-2xl border border-[#4F46E5]/15 bg-[#0a0a1a]/60 backdrop-blur-md overflow-hidden">
        {/* Glow de fundo */}
        <div className="absolute -inset-px rounded-2xl bg-gradient-to-br from-[#4F46E5]/10 via-transparent to-[#00D1FF]/10 pointer-events-none" />
        <button
          id="market-intelligence-toggle"
          onClick={() => setIntelligenceOpen(v => !v)}
          className="relative w-full flex items-center justify-between px-5 py-4 hover:bg-[#4F46E5]/5 transition-colors"
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-[#4F46E5]/15 border border-[#4F46E5]/30 flex items-center justify-center">
              <Zap size={15} className="text-[#00D1FF]" />
            </div>
            <div className="text-left">
              <span className="text-xs font-black text-white uppercase tracking-wider block">🧠 Market Intelligence</span>
              <span className="text-[9px] text-[#9CA3D4]/60 font-medium">Análise fundamentalista, macro e de risco para {rawAsset.symbol}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!isFree && intelligenceData && (
              <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded border ${
                intelligenceData.confidenceLevel === 'high' ? 'text-[#00FF9C] border-[#00FF9C]/30 bg-[#00FF9C]/10' :
                intelligenceData.confidenceLevel === 'medium' ? 'text-amber-400 border-amber-400/30 bg-amber-400/10' :
                'text-red-400 border-red-400/30 bg-red-400/10'
              }`}>{intelligenceData.confidenceLevel}</span>
            )}
            {intelligenceOpen
              ? <ChevronUp size={15} className="text-[#9CA3D4]" />
              : <ChevronDown size={15} className="text-[#9CA3D4]" />
            }
          </div>
        </button>
        {intelligenceOpen && (
          <div className="relative border-t border-[#4F46E5]/10 px-5 py-5">
            {isFree ? (
              <PremiumGate title="Market Intelligence">
                <div className="h-48 rounded-xl bg-[#141432]/30" />
              </PremiumGate>
            ) : (
              <MarketIntelligencePanel
                symbol={rawAsset.symbol}
                marketType={miMarketType}
                initialData={intelligenceData}
                compact
              />
            )}
          </div>
        )}
      </div>
        </div>

      </div>{/* /grid */}

      {/* ISENÇÃO DE RESPONSABILIDADE */}
      <div className="mt-6 p-4 rounded-lg bg-secondary/20 border border-border/40 text-center">
        <p className="text-[10px] text-muted-foreground max-w-3xl mx-auto leading-relaxed">
          <strong className="block mb-1 text-foreground/70">Aviso de Isenção de Responsabilidade (Disclaimer):</strong>
          As análises, classificações e pontuações fornecidas por este sistema baseiam-se em algoritmos técnicos automatizados e não constituem aconselhamento financeiro, recomendação de investimento ou indicação de compra ou venda. O mercado de criptomoedas é altamente volátil e envolve riscos significativos de perda de capital. Sempre faça sua própria pesquisa (DYOR) e consulte um profissional financeiro certificado antes de tomar qualquer decisão de investimento. O Nexus não se responsabiliza por perdas financeiras resultantes do uso desta ferramenta.
        </p>
        <div className="mt-10 pt-10 border-t border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-4">
             <button 
              onClick={onSimulate}
              className="px-8 py-4 rounded-2xl bg-primary text-white font-black uppercase tracking-widest text-xs hover:shadow-[0_0_30px_rgba(31,111,235,0.4)] transition-all active:scale-95 flex items-center gap-3"
             >
               <Play size={18} fill="currentColor" />
               Simular Operação Institucional
             </button>
             <button className="px-8 py-4 rounded-2xl bg-white/5 border border-white/10 text-white font-black uppercase tracking-widest text-xs hover:bg-white/10 transition-all active:scale-95">
               Adicionar Alerta
             </button>
          </div>
          
          <div className="text-right">
            <p className="text-[10px] text-white/40 uppercase font-black mb-1">ID da Análise</p>
            <p className="text-xs text-white/60 font-mono">#{Math.random().toString(36).substring(7).toUpperCase()}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function CollapsibleSection({ title, icon, isOpen, onToggle, children }: {
  title: string; icon: React.ReactNode; isOpen: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  return (
    <div className="glass-card overflow-hidden">
      <button onClick={onToggle} className="w-full flex items-center justify-between p-4 hover:bg-secondary/30 transition-colors">
        <div className="flex items-center gap-2">
          {icon}
          <span className="font-semibold text-foreground text-sm">{title}</span>
        </div>
        {isOpen ? <ChevronUp size={16} className="text-muted-foreground" /> : <ChevronDown size={16} className="text-muted-foreground" />}
      </button>
      {isOpen && <div className="px-4 pb-4">{children}</div>}
    </div>
  );
}