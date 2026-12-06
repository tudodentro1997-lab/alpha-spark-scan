import { useState, useEffect, useRef, useMemo } from "react";
import { ExperimentalPlanDiagnostic } from './ExperimentalPlanDiagnostic';
import { type CryptoAsset, formatCurrency, getSignalColor } from "@/lib/crypto-data";
import { MarketIntelligencePanel } from "./MarketIntelligencePanel";
import { fetchMarketIntelligence } from "@/lib/exchange-hub-api";
import { SignalBadge } from "./SignalBadge";
import { RiskIndicator } from "./RiskIndicator";
import {
  ChevronDown, ChevronUp, Target, Shield, BarChart3, Activity, Info,
  Crosshair, MessageSquareText, TrendingUp, AlertTriangle, CheckCircle2,
  XCircle, Clock, ListChecks, Zap, Eye, Layers, Compass, BookOpen,
  Play, ArrowLeft, Box, Lock, Map, LayoutDashboard, Database, Scale, Loader2,
  Plus, Minus, Bitcoin, BrainCircuit
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { TradingChart } from "./TradingChart";
import { ValidationMapCard, type AnalysisStatus } from "./ValidationMapCard";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useI18n } from "@/lib/i18n";
import { useToast } from "@/hooks/use-toast";
import { executeManualTrade } from "@/lib/exchange-hub-api";
import { RadarMemoryCard } from "./RadarMemoryCard";
import { getUserFacingDecisionReason, getUserFacingErrorMessage } from "@/lib/public-messages";
import { KronosScenarios, useKronosObserver } from './KronosScenarios';
import { chartSymbolForAsset, kronosUnavailableReason } from '@/lib/kronos-identity';
import { useCentralEntryEligibility } from '@/lib/central-entry-eligibility';

interface CoinDetailViewProps {
  asset: CryptoAsset;
  onBack: () => void;
  onSimulate?: () => void;
  onOpenRadar?: () => void;
  onOpenPricing?: () => void;
  onOpenAssistant?: () => void;
}

const safeArray = <T,>(value: T[] | null | undefined): T[] => Array.isArray(value) ? value : [];
const safeStringArray = (value: unknown): string[] => Array.isArray(value)
  ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
  : [];

type InstitutionalFlowConfluencesSource = {
  long?: { confluences?: unknown } | null;
  short?: { confluences?: unknown } | null;
};

type DisplayPattern = Partial<NonNullable<CryptoAsset['detectedPatterns']>[number]>
  & Partial<NonNullable<CryptoAsset['detectedCandlesticks']>[number]>
  & { patternFamily?: string; family?: string };

interface TimeframeSummary {
  timeframe: string;
  signal?: string | { direction?: string; entryStatus?: string; status?: string };
  confidence?: number;
  isExecutionTimeframe?: boolean;
}

export function CoinDetailView({ asset: rawAsset, onBack, onSimulate, onOpenRadar, onOpenPricing, onOpenAssistant }: CoinDetailViewProps) {
  const isMobile = useIsMobile();
  const { t } = useI18n();
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(["regime", "indicators", "patterns", "setup"]));
  const [legacyDetailsOpen, setLegacyDetailsOpen] = useState(false);
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});
  const handleImageError = (id: string) => {
    setImageErrors(prev => ({ ...prev, [id]: true }));
  };
  const [isQuickTrade, setIsQuickTrade] = useState(false);
  const [showLayeredWinrate, setShowLayeredWinrate] = useState(false);
  const [isBottomSheetCollapsed, setIsBottomSheetCollapsed] = useState(true);
  const [intelligenceOpen, setIntelligenceOpen] = useState(false);
  const [intelligenceData, setIntelligenceData] = useState(null);
  const { user } = useAuth();
  const legacyProfile = user as (typeof user & { plan?: string; role?: string });
  const isFree = !user || user?.plano?.toLowerCase() === 'free' || legacyProfile?.plan?.toLowerCase() === 'free';
  const isAdmin = user?.email === (import.meta.env.VITE_ADMIN_EMAIL || "admin@andros.app") || legacyProfile?.role === "admin";
  const canUseLiveExecution = isAdmin && ['spot', 'futures'].includes(rawAsset.marketType);
  // The analysis response does not provide account-bound execution authorization.
  const manualExecutionAuthorized = false;
  const marketLabel = ({
    spot: 'Spot',
    futures: 'Futuros',
    forex: 'Forex',
    stock: 'Acoes',
    commodity: 'Commodities'
  } as const)[rawAsset.marketType] || String(rawAsset.marketType);

  // Detecta o tipo de mercado compatível com o Market Intelligence Engine
  const miMarketType = (rawAsset.marketType === 'forex' || rawAsset.marketType === 'stock' || rawAsset.marketType === 'commodity'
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
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#07090d]/88 p-6 text-center backdrop-blur-sm">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-[#C7A85F]/25 bg-[#C7A85F]/10">
             <Lock className="text-[#C7A85F]" size={26} />
          </div>
          <h3 className="mb-2 text-sm font-semibold text-white">{title} bloqueado</h3>
          <p className="mb-6 max-w-[280px] text-[11px] leading-relaxed text-white/45">Assine um plano compatível para desbloquear gráficos, painéis institucionais e inteligência de preços.</p>
          <button 
             onClick={() => {
                const btn = document.querySelector<HTMLButtonElement>('button[title="Upgrade"]');
                if (btn) btn.click();
                else window.dispatchEvent(new CustomEvent('open-pricing-modal'));
             }} 
             className="rounded-lg bg-[#C7A85F] px-5 py-2.5 text-xs font-semibold text-[#050608] transition-transform hover:scale-[1.02]">
            Fazer upgrade
          </button>
        </div>
      </div>
    );
  };

  const [activeTF, setActiveTF] = useState<string>(() => String(rawAsset.executionTF || "1h").toLowerCase());

  const { toast } = useToast();
  const [isExecuting, setIsExecuting] = useState(false);

  const handleExecuteManual = async () => {
    if (!canUseLiveExecution || !manualExecutionAuthorized) {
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
      const direction = String(asset.rawSignal || '').toUpperCase();
      if (direction !== 'LONG' && direction !== 'SHORT') throw new Error('Direção oficial indisponível.');

      // Saneamento de preços
      const cleanPrice = (val: unknown) => {
        if (!val) return 0;
        if (typeof val === 'number') return val;
        const str = String(val).replace(/[^0-9.-]/g, '');
        const parsed = parseFloat(str);
        return isNaN(parsed) ? 0 : parsed;
      };

      const payload = {
        symbol: asset.symbol,
        marketType: asset.marketType,
        direction: direction,
        rawSignal: asset.rawSignal,
        finalExecutionDecision: asset.finalExecutionDecision,
        executionBlockers: asset.executionBlockers,
        blockedByGuard: asset.blockedByGuard,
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
    } catch (err: unknown) {
      toast({
        variant: "destructive",
        title: "Erro ao abrir trade",
        description: getUserFacingErrorMessage(err, "Não foi possível enviar a ordem agora. Confira o plano e tente novamente.")
      });
    } finally {
      setIsExecuting(false);
    }
  };


  const getTfSignalStyles = (signal?: TimeframeSummary['signal'] | null) => {
    const details = signal && typeof signal === "object" ? signal : null;
    const entryStatus = String(details?.entryStatus || details?.status || "").toUpperCase();
    const rawDirection = String(details?.direction || "").toUpperCase();
    const s = (details ? rawDirection : String(signal || '')).toUpperCase();
    const direction = (rawDirection === 'LONG' || rawDirection === 'SHORT'
      ? rawDirection
      : s === 'LONG' || s === 'BUY'
        ? 'LONG'
        : s === 'SHORT' || s === 'SELL'
          ? 'SHORT'
          : null) as 'LONG' | 'SHORT' | null;
    if (direction) {
      const directionalTone = direction === 'LONG'
        ? { text: 'text-[#00FF9C]', bg: 'bg-success/8', border: 'border-success/20' }
        : { text: 'text-[#FF4D4F]', bg: 'bg-destructive/8', border: 'border-destructive/20' };
      const stateLabel = entryStatus === 'WAIT_PULLBACK' || entryStatus === 'LATE_ENTRY_BLOCKED'
        ? ' · aguardar'
        : entryStatus === 'SCOUT_ONLY'
          ? ' · observação'
          : '';
      return { ...directionalTone, direction, label: `${direction}${stateLabel}` };
    }
    if (entryStatus === "WAIT_PULLBACK" || entryStatus === "LATE_ENTRY_BLOCKED") {
      return {
        text: 'text-amber-300',
        bg: 'bg-amber-400/8',
        border: 'border-amber-400/20',
        direction: null,
        label: 'Aguardar'
      };
    }
    if (entryStatus === "SCOUT_ONLY") {
      return {
        text: 'text-primary',
        bg: 'bg-primary/8',
        border: 'border-primary/20',
        direction: null,
        label: 'Observação'
      };
    }
    return {
      text: 'text-amber-400',
      bg: 'bg-amber-400/8',
      border: 'border-amber-400/20',
      direction: null,
      label: 'Aguardar'
    };
  };

  const getTimeframeSignal = (timeframe: string) => {
    const timeframeAnalysis = rawAsset.analyses?.[timeframe];
    const rawDirection = String(timeframeAnalysis?.rawSignal || '').toUpperCase();
    if (rawDirection === 'LONG' || rawDirection === 'SHORT') {
      return { direction: rawDirection, entryStatus: timeframeAnalysis?.manualEntryVerdict?.status || timeframeAnalysis?.signalStage };
    }
    if (rawDirection === 'NO_TRADE') return 'NO_TRADE';
    const verdict = timeframeAnalysis?.manualEntryVerdict;
    if (verdict?.direction === 'LONG' || verdict?.direction === 'SHORT') return verdict;
    return rawAsset.summary?.[timeframe] || verdict || timeframeAnalysis?.signal || 'NO_TRADE';
  };

  const asset: CryptoAsset = rawAsset.isMultiTimeframe
    ? (rawAsset.analyses?.[activeTF] || rawAsset.analyses?.["1h"] || Object.values(rawAsset.analyses || {})[0] || rawAsset)
    : rawAsset;
  // `radarContext` belongs to the request-level response. It intentionally
  // does not vary with the selected analysis timeframe.
  const radarContext = rawAsset.radarContext || asset.radarContext || null;
  const kronosExchange = String(rawAsset.exchangeSource || asset.exchangeSource || '').toLowerCase();
  const kronosTimeframe = rawAsset.isMultiTimeframe ? activeTF : String(asset.executionTF || activeTF);
  const analysisRevision = useRef({ value: rawAsset, revision: 0 });
  if (analysisRevision.current.value !== rawAsset) analysisRevision.current = { value: rawAsset, revision: analysisRevision.current.revision + 1 };
  const kronos = useKronosObserver({ symbol: String(asset.symbol || rawAsset.symbol).toUpperCase(), market: rawAsset.marketType,
    exchange: kronosExchange, timeframe: kronosTimeframe, userId: user?.id || '',
    analysisKey: JSON.stringify([analysisRevision.current.revision, asset.chartIndicatorSnapshot?.snapshotId, asset.rawSignal, asset.signal, asset.confidenceScore,
      asset.entryPrice, asset.tradeStrategy?.entry, asset.tradeStrategy?.stopLoss, asset.tradeStrategy?.takeProfit,
      asset.takeProfit2, asset.takeProfit3]) });
  const kronosReason = kronosUnavailableReason({ market: rawAsset.marketType, exchange: kronosExchange, timeframe: kronosTimeframe, allowed: user?.isAdmin === true });

  // Preserve the analyzed pair and settlement instead of assuming USDT.
  const chartSymbol = chartSymbolForAsset(String(asset.symbol || rawAsset.symbol || ''), rawAsset.marketType);
  
  // 🔍 NOVO: PAINEL DE AUDITORIA INSTITUCIONAL (v2.1)
  const instFlow = asset.institutionalFlow || {
    long: { confluences: [], cvdBullish: false, volumeMomentumBullish: false, shortSqueeze: false },
    short: { confluences: [], cvdBearish: false, volumeMomentumBearish: false, longSqueeze: false },
    adx: { value: 0, prevValue: 0 }
  };
  const flowConfluencesSource = asset.institutionalFlow as unknown as InstitutionalFlowConfluencesSource | null | undefined;
  const institutionalConfluences = [
    ...safeStringArray(flowConfluencesSource?.long?.confluences),
    ...safeStringArray(flowConfluencesSource?.short?.confluences),
  ];
  const mtfComposite = asset.multiTimeframeComposite || asset.manualMultiTimeframe || asset.multiTFConfluence?.composite || null;
  const timeframeRows = mtfComposite?.timeframes?.length
    ? mtfComposite.timeframes.map((tf: TimeframeSummary) => ({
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
  const chartPatterns = safeArray<DisplayPattern>(asset.detectedPatterns || asset.patterns);
  const candlestickPatterns = safeArray<DisplayPattern>(asset.detectedCandlesticks || asset.candlestickPatterns);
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
    ...chartPatterns.map((pattern) => ({ ...pattern, patternFamily: pattern.family || "chart" })),
    ...candlestickPatterns.map((pattern) => ({ ...pattern, patternFamily: "candlestick" })),
  ];
  const regimeModules = marketRegime?.modules
    ? Object.values(marketRegime.modules).sort((a, b) => (b.score || 0) - (a.score || 0))
    : [];
  const regimeSignal = (direction?: string) => (
    direction === "LONG" ? "Long" : direction === "SHORT" ? "Short" : "Aguardar"
  );
  const regimeLabel = (regime?: string) => ({
    RANGE: "Mercado lateral",
    SQUEEZE: "Compressão de preço",
    BREAKOUT: "Rompimento em avaliação",
    TRENDING_UP: "Tendência de alta",
    TRENDING_DOWN: "Tendência de baixa",
    TREND_UP: "Tendência de alta",
    TREND_DOWN: "Tendência de baixa",
    REVERSAL: "Possível reversão",
    UNKNOWN: "Sem classificação",
  } as Record<string, string>)[String(regime || "").toUpperCase()] || "Contexto em avaliação";
  const regimeTone = marketRegime?.dominantRegime === "RANGE"
    ? "border-destructive/30 bg-destructive/10 text-destructive"
    : marketRegime?.dominantRegime === "SQUEEZE"
      ? "border-warning/30 bg-warning/10 text-warning"
      : marketRegime?.dominantRegime === "BREAKOUT"
        ? "border-primary/30 bg-primary/10 text-primary"
        : "border-success/30 bg-success/10 text-success";
  const patternTypeLabel = (pattern: DisplayPattern) => (
    pattern.patternFamily === "candlestick"
      ? "Candle"
      : pattern.type === "reversal"
        ? "Reversão"
        : pattern.type === "indecision"
          ? "Indecisão"
          : "Continuação"
  );

  const patternLifecycleLabel = (pattern: DisplayPattern) => {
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
  const patternLifecycleTone = (pattern: DisplayPattern) => {
    const state = pattern.lifecycle?.state;
    if (pattern.tradable) return "bg-success/20 text-success border border-success/30";
    if (state === "INVALIDATED") return "bg-destructive/20 text-destructive border border-destructive/30";
    if (state === "BREAK_CONFIRMED") return "bg-warning/20 text-warning border border-warning/30";
    return "bg-muted/50 text-muted-foreground border border-white/10";
  };

  const toggle = (s: string) => {
    setExpandedSections(prev => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  };

  const manualVerdict = asset.manualEntryVerdict || null;
  const planDirection = (asset.rawSignal ? [asset.rawSignal] : [manualVerdict?.direction, asset.signal])
    .map(value => String(value || '').toUpperCase())
    .find(value => value === 'LONG' || value === 'SHORT');
  const signalEmoji = planDirection === "LONG" ? "🟢" : planDirection === "SHORT" ? "🔴" : "🟡";

  const renderPrice = (val: number | null | undefined) => (val !== null && val !== undefined && val !== 0) ? formatCurrency(val) : "Indisponível";

  const parsePrice = (value: unknown): number | undefined => {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
    const parsed = Number(String(value ?? "").replace(/[^0-9.-]/g, ""));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  };
  const cockpitPlan = asset.cockpit?.tradePlan;
  const contractTargets = Array.isArray(asset.tradePlan?.targets) ? asset.tradePlan.targets : [];
  const contractTarget = (level: number) => parsePrice(contractTargets.find(target => target.level === level)?.price)
    || parsePrice(contractTargets[level - 1]?.price);
  const plannedEntry = parsePrice(asset.tradePlan?.entry?.price) || parsePrice(asset.entryPrice) || parsePrice(cockpitPlan?.idealEntry);
  const plannedStop = parsePrice(asset.tradePlan?.stop?.price) || parsePrice(asset.stopLoss) || parsePrice(asset.tradeStrategy?.stopLoss) || parsePrice(cockpitPlan?.sl);
  const planTargetsByLevel = [
    contractTarget(1) || parsePrice(asset.takeProfit1) || parsePrice(asset.tradeStrategy?.takeProfit) || parsePrice(cockpitPlan?.tp),
    contractTarget(2) || parsePrice(asset.takeProfit2),
    contractTarget(3) || parsePrice(asset.takeProfit3)
  ];
  const plannedTargets = planTargetsByLevel.filter((value, index, list): value is number => Boolean(value) && list.indexOf(value) === index);
  const tradeAction = String(cockpitPlan?.action || asset.decisionFilter?.action || asset.signal || "Aguardar");
  const actionUpper = tradeAction.toUpperCase();
  const officialNoDirection = String(asset.rawSignal || '').toUpperCase() === 'NO_TRADE';
  const isLongPlan = !officialNoDirection && (planDirection === 'LONG' || actionUpper.includes("LONG") || actionUpper.includes("COMPRA") || asset.signal === "Long");
  const isShortPlan = !officialNoDirection && (planDirection === 'SHORT' || actionUpper.includes("SHORT") || actionUpper.includes("VENDA") || asset.signal === "Short");
  const canEnterNow = useCentralEntryEligibility(asset);
  const hasValidConditionalPlan = asset.tradePlan?.planExecutionApproved === true
    && (planDirection === 'LONG' || planDirection === 'SHORT')
    && Number.isFinite(plannedEntry) && Number.isFinite(plannedStop) && Number.isFinite(plannedTargets[0])
    && (planDirection === 'LONG'
      ? Number(plannedStop) < Number(plannedEntry) && Number(plannedTargets[0]) > Number(plannedEntry)
      : Number(plannedStop) > Number(plannedEntry) && Number(plannedTargets[0]) < Number(plannedEntry));
  const showPlanLevels = hasValidConditionalPlan;
  const hasDirectionalConditionalPlan = !canEnterNow && hasValidConditionalPlan && Boolean(planDirection);
  const directionLabel = isLongPlan ? "Compra / LONG" : isShortPlan ? "Venda / SHORT" : "Sem direcao liberada";
  const directionTone = isLongPlan
    ? "text-[#00FF9C]"
    : isShortPlan
      ? "text-[#FF6B6D]"
      : "text-amber-300";
  const requiredConfirmation = cockpitPlan?.confirmation
    || asset.detailedAnalysis?.operationalPlan?.requiredConfirmation
    || asset.entryConditions?.whenToEnter
    || manualVerdict?.nextAction
    || "Aguardar um gatilho confirmado antes de considerar entrada.";
  const androsNowAction = canEnterNow
    ? "Revise a zona, o stop e o risco. A autorização de execução ainda precisa ser verificada."
    : manualVerdict?.nextAction
      ? manualVerdict.nextAction
    : asset.decisionFilter?.action === "Evitar"
      ? "Ficar fora. A leitura atual nao entrega assimetria suficiente para uma entrada profissional."
      : "Aguardar confirmacao. A ideia existe, mas ainda precisa provar gatilho, timing e risco/retorno.";
  const decisionTitle = canEnterNow
    ? isLongPlan
      ? "Plano LONG para revisão"
      : isShortPlan
        ? "Plano SHORT para revisão"
        : "Plano técnico para revisão"
    : hasDirectionalConditionalPlan
      ? "Sinal encontrado"
    : manualVerdict?.status === "WAIT_PULLBACK"
      ? "Aguardar pullback"
      : manualVerdict?.status === "LATE_ENTRY_BLOCKED"
        ? "Aguardar melhor preço"
        : manualVerdict?.status === "SCOUT_ONLY"
          ? "Em observação"
          : asset.decisionFilter?.action === "Evitar"
            ? "Ficar de fora"
            : "Aguardar confirmação";
  const decisionSummary = canEnterNow
    ? androsNowAction
    : getUserFacingDecisionReason(manualVerdict?.reason || androsNowAction, androsNowAction);
  const publicSignalReason = getUserFacingDecisionReason(asset.signalReason, "A leitura ainda aguarda confirmação.");
  const publicJustificationHeadline = String(asset.signalJustification?.headline || "")
    .replace(/probabilidade\s+(?:de\s+)?(?:alta|queda)?\s*\d+(?:[.,]\d+)?%?/gi, "viés técnico sem probabilidade validada")
    .replace(/score\s+de\s+confian[cç]a\s+\d+(?:[.,]\d+)?\s*\/\s*100/gi, "pontuação técnica interna");
  const confluenceLabel = asset.signalJustification?.confidenceLevel === "Alta"
    ? "Mais fatores técnicos alinhados"
    : asset.signalJustification?.confidenceLevel === "Média"
      ? "Alinhamento técnico parcial"
      : asset.signalJustification?.confidenceLevel === "Ignorado"
        ? "Aguardar confirmação"
        : "Poucos fatores confirmados";
  const directionDisplayLabel = canEnterNow
    ? directionLabel
    : hasDirectionalConditionalPlan && planDirection
      ? `Direção provável: ${planDirection}`
    : planDirection === 'LONG'
      ? "Direção provável: LONG"
      : planDirection === 'SHORT'
        ? "Direção provável: SHORT"
    : isLongPlan
      ? "Viés LONG"
      : isShortPlan
        ? "Viés SHORT"
        : "Sem direção definida";
  const rawConfidenceValue = Number(asset.confidenceScore);
  const confidenceValue = Number.isFinite(rawConfidenceValue) ? rawConfidenceValue : null;
  const tradeGetsGoodIf = canEnterNow
    ? "Entrada respeitar a zona indicada, candle confirmar o gatilho e o risco/retorno continuar valido."
    : requiredConfirmation;
  const validationPlan = asset.validationPlan || null;
  const validationMap = asset.validationMap || asset.result?.validationMap || asset.detailedAnalysis?.validationMap || null;
  const validationMapStatus = (
    asset.validationMapStatus
    || asset.analysisStatus
    || (validationMap ? "SETUP_FORMING" : null)
  ) as AnalysisStatus | null;
  const shouldShowValidationMap = !canEnterNow && Boolean(validationMap || validationMapStatus === "NO_TRADE");
  const validationMapFallbackMessage = asset.validationMapMessage
    || asset.message
    || asset.reason
    || asset.signalReason
    || asset.detailedAnalysis?.summary
    || validationPlan?.waitReason;
  const validationLongLabel = validationPlan?.longScenario?.label || "Cenário LONG válido se";
  const validationShortLabel = validationPlan?.shortScenario?.label || (asset.marketType === "spot" ? "Risco de queda / proteção se" : "Cenário SHORT válido se");
  const pendingLevelLabel = "—";
  const invalidationReason = asset.detailedAnalysis?.operationalPlan?.invalidation
    || asset.entryConditions?.whenNotToEnter
    || asset.tradeStrategy?.stopLossReason
    || "A operação perde validade ao romper a proteção indicada.";
  const doNotOperateIf = asset.decisionFilter?.action === "Evitar"
    ? invalidationReason
    : `Nao operar se: ${invalidationReason}`;
  const cleanInvalidationReason = String(doNotOperateIf || "").replace(/^Nao operar se:\s*/i, "");
  const chartAnalysisContext = useMemo(() => ({
    auxiliaryOpinion: asset.auxiliaryOpinion,
    ...(asset.detailedAnalysis || {}),
    chartIndicatorSnapshot: asset.chartIndicatorSnapshot,
    validationMap,
    cockpit: asset.cockpit,
    smartMoneyData: asset.smartMoneyData,
    volumeProfile: asset.volumeProfile
  }), [asset.auxiliaryOpinion, asset.detailedAnalysis, asset.chartIndicatorSnapshot, validationMap, asset.cockpit, asset.smartMoneyData, asset.volumeProfile]);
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

  const pairSymbol = String(asset.symbol || rawAsset.symbol || "—");
  const baseAssetSymbol = pairSymbol.split(/[/:]/)[0].replace(/(USDT|USDC|USD|BTC|ETH|EUR|BRL)$/i, "") || pairSymbol;
  const observationLabel = canEnterNow ? "Plano técnico" : "Em observação";
  const displayPlanLevel = (value?: number) => showPlanLevels && value ? formatCurrency(value) : "Não definido";
  const riskLevelText = String(asset.riskLevel || "Médio");
  const riskTone = riskLevelText.toLowerCase() === "alto"
    ? "border-red-400/25 bg-red-400/[0.07] text-red-200"
    : riskLevelText.toLowerCase() === "baixo"
      ? "border-emerald-300/20 bg-emerald-300/[0.06] text-emerald-200"
      : "border-amber-300/25 bg-amber-300/[0.06] text-amber-100";
  const radarFirstDetection = radarContext?.visibility?.detailed
    ? radarContext.firstDetection
    : radarContext?.teaser?.firstDetection;
  const radarDirection = radarFirstDetection?.direction ? String(radarFirstDetection.direction).toUpperCase() : "Direção não registrada";
  const radarTimeframe = radarFirstDetection?.timeframe ? String(radarFirstDetection.timeframe).toUpperCase() : null;
  const radarStatusLabel = !radarContext?.available
    ? "Indisponível"
    : !radarContext.found
      ? "Sem registro"
      : radarContext.status?.isActive === true
        ? "Em observação"
        : "Histórico";
  const radarAuthority = String(radarFirstDetection?.directionAuthority || "HISTORICAL_UNKNOWN").toUpperCase();
  const radarAuthorityHint = radarAuthority === "RADAR_OBSERVATION"
    ? "Observação direcional do Radar; entrada não estava liberada."
    : radarAuthority === "OFFICIAL_ANALYSIS"
      ? "Direção registrada pelo motor oficial."
      : "Registro histórico; direção não comprova entrada liberada.";
  const validationStatusLabel = canEnterNow
    ? "Plano técnico em revisão"
    : validationMapStatus === "NO_TRADE" || (!validationMap && !validationPlan)
      ? "Sem estrutura suficiente"
      : "Em observação";
  const validationSummary = getUserFacingDecisionReason(
    String(validationMap?.currentDecision?.message || validationMap?.currentDecision?.mainReason || validationMapFallbackMessage || validationPlan?.waitReason || ""),
    "A leitura aguarda confirmação suficiente para validar uma operação."
  );

  const analysisOverview = (
    <div className="mx-auto w-full max-w-[1120px] space-y-1.5 sm:space-y-3">
      <header className="flex min-h-[50px] items-center gap-3 border-b border-white/[0.08] px-1 pb-2 pt-0">
        <button
          type="button"
          onClick={onBack}
          aria-label="Voltar para a busca de ativos"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D8BE78]"
        >
          <ArrowLeft size={21} />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-[18px] font-semibold leading-tight text-white">Análise do ativo</h1>
          <p className="mt-0.5 text-[10px] leading-[1.3] text-white/50">Leitura detalhada e plano de validação</p>
        </div>
        <span className={cn(
          "inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[10px] font-medium",
          canEnterNow ? "border-emerald-300/20 bg-emerald-300/[0.06] text-emerald-200" : "border-[#C7A85F]/30 bg-[#C7A85F]/[0.07] text-[#E8D59B]"
        )}>
          <span className={cn("h-1.5 w-1.5 rounded-full", canEnterNow ? "bg-emerald-300" : "bg-[#D8BE78]")} />
          {observationLabel}
        </span>
      </header>

      <section className="grid min-w-0 grid-cols-[42px_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-white/[0.09] bg-[#090b0f] px-3 py-2.5" aria-label="Informações do ativo">
        <div className={cn(
          "flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.09]",
          baseAssetSymbol.toUpperCase() === "BTC" ? "bg-[#f7931a] text-white" : "bg-[#C7A85F]/[0.12] text-[#E6CB7A]"
        )} aria-hidden="true">
          {baseAssetSymbol.toUpperCase() === "BTC" ? <Bitcoin size={27} strokeWidth={2.3} /> : <span className="text-sm font-bold">{baseAssetSymbol.slice(0, 2).toUpperCase()}</span>}
        </div>
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <h2 className="max-w-full truncate text-[19px] font-semibold leading-tight text-white">{baseAssetSymbol}</h2>
            <span className="text-[12px] text-white/70">{marketLabel}</span>
          </div>
          <p className="mt-1 truncate text-[10px] leading-4 text-white/45">
            {asset.exchangeSource || (['forex', 'stock', 'commodity'].includes(asset.marketType) ? 'Yahoo Finance' : 'Binance')} <span aria-hidden="true">•</span> {pairSymbol}
          </p>
          {asset.fallbackActive && <p className="mt-0.5 truncate text-[10px] text-amber-200/75">Fonte alternativa em uso</p>}
        </div>
        <div className="min-w-0 text-right">
          <p className="number-mono whitespace-nowrap text-[18px] font-semibold leading-tight tabular-nums text-white">{formatCurrency(asset.price)}</p>
          <p className={cn("mt-1 text-[11px] font-medium number-mono tabular-nums", (asset.change24h || 0) >= 0 ? "text-emerald-300" : "text-red-300")}>
            {(asset.change24h || 0) >= 0 ? "+" : ""}{(asset.change24h || 0).toFixed(2)}% <span className="font-normal text-white/35">(24h)</span>
          </p>
        </div>
      </section>

      <section aria-label="Timeframe da análise" className="space-y-1.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-[9px] font-medium uppercase tracking-[0.16em] text-white/40">Timeframe da análise</span>
            <span className="text-[9px] text-white/35">Execução: {String(asset.executionTF || activeTF).toUpperCase()}</span>
          </div>
          <div role="tablist" aria-label="Selecionar timeframe da análise" className="grid grid-cols-5 gap-1 rounded-xl border border-white/[0.08] bg-[#090b0f] p-1">
            {["5m", "15m", "1h", "4h", "1d"].map((timeframe) => {
              const signal = getTimeframeSignal(timeframe);
              const styles = getTfSignalStyles(signal);
              const selected = activeTF === timeframe;
              const available = rawAsset.isMultiTimeframe || timeframe === String(asset.executionTF || rawAsset.executionTF || rawAsset.timeframe || "1h").toLowerCase();
              const hasDirectionalSignal = available && Boolean(styles.direction);
              return (
                <button
                  key={timeframe}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-label={`${timeframe}: ${available ? `${styles.label}${styles.direction ? ' · direção provável' : ''}` : "sem dados para análise"}`}
                  disabled={!available}
                  title={!available ? `Análise indisponível em ${timeframe}` : undefined}
                  onClick={() => available && setActiveTF(timeframe)}
                  className={cn(
                    "flex min-h-[42px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg border text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D8BE78]",
                    hasDirectionalSignal
                      ? cn(styles.border, styles.bg, styles.text, "motion-safe:animate-pulse motion-reduce:animate-none")
                      : selected
                        ? "border-[#D8BE78]/55 bg-[#C7A85F]/[0.17] text-[#F0D99A] shadow-[inset_0_0_14px_rgba(199,168,95,0.12)]"
                        : available ? "border-transparent text-white/60 hover:bg-white/[0.045] hover:text-white" : "cursor-not-allowed border-transparent text-white/25"
                  )}
                >
                  <span>{timeframe}</span>
                  {hasDirectionalSignal && <span className="text-[8px] leading-none">{styles.direction}</span>}
                </button>
              );
            })}
          </div>
      </section>

      <section className="grid min-w-0 grid-cols-[minmax(0,1fr)_76px] gap-2 rounded-xl border border-[#C7A85F]/45 bg-[linear-gradient(110deg,#12120f_0%,#0a0b0d_62%,#08090b_100%)] p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.035)]" aria-labelledby="andros-decision-title">
        <div className="flex min-w-0 items-start gap-2">
          {onOpenAssistant ? (
            <button type="button" onClick={onOpenAssistant} title="Abrir assistente Andros IA" aria-label="Abrir assistente Andros IA" className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#D8BE78]/70 bg-[#C7A85F]/[0.06] text-[#E4CA78] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D8BE78]">
              <BrainCircuit size={24} strokeWidth={1.6} />
            </button>
          ) : (
            <div className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#D8BE78]/70 bg-[#C7A85F]/[0.06] text-[#E4CA78]" aria-hidden="true"><BrainCircuit size={24} strokeWidth={1.6} /></div>
          )}
          <div className="min-w-0">
            <p className="text-[9px] font-semibold uppercase tracking-[0.17em] text-[#D8BE78]">Decisão Andros</p>
            <h2 id="andros-decision-title" className={cn("mt-1 break-words text-[17px] font-semibold leading-[1.15] text-white", (canEnterNow || hasDirectionalConditionalPlan) && directionTone)}>{decisionTitle}</h2>
            <p className="mt-1.5 text-[11px] leading-[1.4] text-white/60">{decisionSummary}</p>
            <p aria-label="Direção provável e estado da entrada" className="mt-1.5 text-[10px] leading-4 text-white/75">
              <span className={cn("font-semibold", planDirection === 'LONG' ? "text-emerald-300" : planDirection === 'SHORT' ? "text-red-300" : "text-amber-200")}>{directionDisplayLabel}</span>
              {!canEnterNow && planDirection && <span className="text-white/55"> · Entrada agora: não liberada</span>}
            </p>
            {hasDirectionalConditionalPlan && (
              <p role="note" className="mt-1.5 text-[10px] leading-4 text-amber-100/75">
                Não opere fora do nível de entrada indicado ({displayPlanLevel(plannedEntry)}). O plano é condicional: estar nesse preço não libera a entrada; reavalie direção e risco antes de decidir.
              </p>
            )}
          </div>
        </div>
        <div className="flex min-w-0 flex-col items-end border-l border-white/[0.12] pl-2 text-right">
          {isAdmin && (
            <>
              <p className="number-mono whitespace-nowrap text-[18px] font-semibold leading-tight tabular-nums text-white">{confidenceValue === null ? "Indisponível" : `${confidenceValue}/100`}</p>
              <p title="Score técnico; não é probabilidade de acerto" aria-label="Score técnico, não é probabilidade de acerto" className="mt-1 whitespace-nowrap text-[8px] leading-3 text-white/45">Score técnico</p>
            </>
          )}
          <span className={cn("mt-auto inline-flex min-h-7 items-center rounded-full border px-2 text-[9px] font-medium", riskTone)}>Risco {riskLevelText.toLowerCase()}</span>
        </div>
      </section>

      <section className="grid grid-cols-4 overflow-hidden rounded-xl border border-white/[0.09] bg-[#090b0f]" aria-label={hasValidConditionalPlan && !canEnterNow ? "Plano condicional" : "Plano operacional"}>
        {hasValidConditionalPlan && !canEnterNow && (
          <p role="status" className="col-span-4 border-b border-white/[0.08] px-2.5 py-2 text-[9px] leading-relaxed text-amber-100/75">
            Plano técnico condicional; entrada não liberada. Os níveis não representam uma ordem executada.
          </p>
        )}
        {[
          { label: "Entrada", value: displayPlanLevel(plannedEntry), tone: "text-white/55" },
          { label: "Stop", value: displayPlanLevel(plannedStop), tone: "text-red-300/80" },
          { label: "Alvo 1", value: displayPlanLevel(plannedTargets[0]), tone: "text-emerald-300/80" },
          { label: "Alvo 2", value: displayPlanLevel(plannedTargets[1]), tone: "text-emerald-300/80" },
        ].map((level, index) => (
          <div key={level.label} className={cn("min-w-0 px-1.5 py-3 text-center", index > 0 && "border-l border-white/[0.08]")}>
            <p className={cn("truncate text-[8px] font-medium uppercase tracking-[0.12em]", level.tone)}>{level.label}</p>
            <p title={level.value} className="mt-1 truncate text-[10px] font-semibold number-mono tabular-nums text-white">{level.value}</p>
          </div>
        ))}
      </section>

      <section className="min-w-0 overflow-hidden rounded-xl border border-white/[0.09] bg-[#080a0d]" aria-label="Gráfico do ativo">
        <PremiumGate title="Gráfico Interativo">
          <TradingChart
            symbol={chartSymbol}
            market={asset.marketType}
            initialPrice={asset.price}
            entryPrice={canEnterNow && showPlanLevels ? plannedEntry : undefined}
            takeProfit={canEnterNow && showPlanLevels ? plannedTargets[0] : undefined}
            takeProfit2={canEnterNow && showPlanLevels ? plannedTargets[1] : undefined}
            takeProfit3={canEnterNow && showPlanLevels ? plannedTargets[2] : undefined}
            stopLoss={canEnterNow && showPlanLevels ? plannedStop : undefined}
            analysis={chartAnalysisContext}
            kronos={kronos.job?.status === 'AVAILABLE' ? kronos.job.result : null}
            simulationContext={{
              analysisInterval: kronosTimeframe,
              analysisRevision: analysisRevision.current.revision,
              exchange: String(asset.exchangeSource || rawAsset.exchangeSource || '').toLowerCase(),
              analysisStatus: validationMapStatus,
              analysisMessage: getUserFacingDecisionReason(validationMapFallbackMessage, "Condições oficiais indisponíveis."),
              zoneMap: asset.smartMoneyData?.zoneMap,
              direction: planDirection as 'LONG' | 'SHORT' | undefined,
              supports: supportItems.map(value => parsePrice(value)).filter((value): value is number => value !== undefined),
              resistances: resistanceItems.map(value => parsePrice(value)).filter((value): value is number => value !== undefined),
              validationMap,
              plan: showPlanLevels ? { entry: plannedEntry, stop: plannedStop, targets: planTargetsByLevel, rr: asset.tradeStrategy?.riskReward } : undefined,
              trend: asset.marketScenario?.trend,
              movement: asset.marketScenario?.situation,
              confirmation: requiredConfirmation,
              invalidation: cleanInvalidationReason,
              blockers: safeArray<string>(asset.executionBlockers).map(reason =>
                getUserFacingDecisionReason(reason, "Filtro técnico aplicado.")),
            }}
            compact
          />
        </PremiumGate>
      </section>

      <CollapsibleSection
        title="Padrões Técnicos"
        icon={<Target size={18} className="text-accent" />}
        isOpen={expandedSections.has("patterns")}
        onToggle={() => toggle("patterns")}
      >
        <PremiumGate title="Padrões Gráficos">
          {technicalPatterns.length === 0 ? (
            <div className="rounded-lg border border-white/[0.08] bg-white/[0.02] p-4 text-center">
              <p className="text-xs text-muted-foreground">Nenhum padrão gráfico ou candle detectado nesta análise.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {technicalPatterns.map((pattern, index) => {
                const isCandlestick = pattern.patternFamily === "candlestick";
                const imageErrorKey = `${pattern.patternFamily || "chart"}:${pattern.name || index}`;
                const displayName = patternNameLabel(pattern.name || "Padrão sem nome");
                const chartImage = typeof pattern.chartSvg === "string" && pattern.chartSvg.startsWith("data:image/svg+xml")
                  ? pattern.chartSvg
                  : null;
                const referenceImage = !chartImage && typeof pattern.imageUrl === "string" && /^\/patterns\/[a-z0-9_-]+\.png$/i.test(pattern.imageUrl)
                  ? pattern.imageUrl
                  : null;
                const patternImage = chartImage || referenceImage;
                const invalidated = pattern.lifecycle?.state === "INVALIDATED";
                const status = invalidated ? "Invalidado" : pattern.confirmed ? "Confirmado" : "Em formação";

                return (
                  <article
                    key={`${pattern.patternFamily || "chart"}-${imageErrorKey}-${pattern.timeframe || "na"}-${index}`}
                    className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#090b0f]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-white">{displayName}</h3>
                        <span className="text-[10px] uppercase tracking-wide text-white/45">
                          {isCandlestick ? "Candle" : patternTypeLabel(pattern)}
                        </span>
                        {pattern.timeframe && <span className="text-[10px] uppercase tracking-wide text-white/45">{pattern.timeframe}</span>}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={cn(
                          "text-[10px] font-medium",
                          invalidated ? "text-destructive" : pattern.confirmed ? "text-success" : "text-warning",
                        )}>
                          {status}
                        </span>
                        <SignalBadge
                          signal={pattern.direction?.toUpperCase() === "LONG" ? "Long" : pattern.direction?.toUpperCase() === "SHORT" ? "Short" : "Aguardar"}
                          size="sm"
                        />
                      </div>
                    </div>

                    {patternImage && !imageErrors[imageErrorKey] ? (
                      <figure className="bg-black/20 p-3">
                        <img
                          src={patternImage}
                          alt={chartImage ? `Gráfico do padrão ${displayName}` : `Imagem de referência do padrão ${displayName}`}
                          className="h-auto w-full rounded-md border border-white/[0.08]"
                          onError={() => handleImageError(imageErrorKey)}
                        />
                        <figcaption className="mt-2 text-[10px] text-white/45">
                          {chartImage ? "Desenho do motor sobre os candles analisados." : "Imagem de referência; confirme no gráfico atual."}
                        </figcaption>
                      </figure>
                    ) : imageErrors[imageErrorKey] ? (
                      <p className="px-4 pt-3 text-[10px] text-white/45">Imagem indisponível; os dados textuais do padrão continuam disponíveis.</p>
                    ) : null}

                    <div className="space-y-2 p-4">
                      {pattern.description && <p className="text-xs leading-relaxed text-muted-foreground">{pattern.description}</p>}
                      {!isCandlestick && pattern.lifecycle && (
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-muted-foreground">
                          {pattern.lifecycle.breakLevel != null && <span>Nível de rompimento: {formatCurrency(pattern.lifecycle.breakLevel)}</span>}
                          {pattern.lifecycle.requiresBreak && <span>Aguardando rompimento</span>}
                          {pattern.lifecycle.requiresRetestOrAcceptance && <span>Aguardando reteste ou aceitação</span>}
                          {pattern.lifecycle.visualOnlyReason && (
                            <span>{getUserFacingDecisionReason(pattern.lifecycle.visualOnlyReason, "Padrão visual; confirme no gráfico.")}</span>
                          )}
                        </div>
                      )}
                      {isCandlestick && pattern.requiresConfirmation && (
                        <p className="text-[11px] text-warning">Este candle exige confirmação posterior.</p>
                      )}
                      {isCandlestick && (pattern.trigger != null || pattern.invalidation != null) && (
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-muted-foreground">
                          {pattern.trigger != null && <span>Gatilho: {formatCurrency(pattern.trigger)}</span>}
                          {pattern.invalidation != null && <span>Invalidação: {formatCurrency(pattern.invalidation)}</span>}
                        </div>
                      )}
                      <p className="border-t border-white/[0.06] pt-2 text-[10px] text-white/45">
                        Padrão informativo; não autoriza uma entrada por si só.
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </PremiumGate>
      </CollapsibleSection>

      <details className="group overflow-hidden rounded-xl border border-white/[0.09] bg-[#090b0f]">
        <summary className="flex min-h-[76px] cursor-pointer list-none items-center gap-3 px-3 py-2 marker:hidden [&::-webkit-details-marker]:hidden">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#C7A85F]/[0.10] text-[#D8BE78]"><BarChart3 size={20} /></span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span className="text-[13px] font-semibold text-white">Mapa de Validação Andros</span>
              <span className="rounded-full border border-white/[0.09] bg-black/20 px-2 py-1 text-[9px] text-white/60">{validationStatusLabel}</span>
            </span>
            <span className="mt-1 block text-[11px] leading-[1.45] text-white/55">{validationSummary}</span>
          </span>
          <ChevronDown size={17} className="shrink-0 text-white/55 transition-transform group-open:rotate-180" />
        </summary>
        <div className="border-t border-white/[0.08] px-3 py-3">
          {shouldShowValidationMap ? (
            <ValidationMapCard validationMap={validationMap} analysisStatus={validationMapStatus || "SETUP_FORMING"} fallbackMessage={validationMapFallbackMessage} />
          ) : !canEnterNow && validationPlan ? (
            <div className="space-y-3 text-xs leading-relaxed text-white/65">
              <p className="font-semibold text-white/80">{validationPlan.decisionNow}</p>
              <p>{validationPlan.waitReason}</p>
              <p>{validationPlan.longScenario?.triggerText}</p>
              <p>{validationPlan.shortScenario?.triggerText}</p>
              {validationPlan.rangePlan?.text && <p>{validationPlan.rangePlan.text}</p>}
            </div>
          ) : canEnterNow ? (
            <p className="text-xs leading-relaxed text-white/60">O plano técnico está disponível para revisão. A permissão de execução não foi avaliada.</p>
          ) : (
            <p className="text-xs leading-relaxed text-white/55">{validationSummary}</p>
          )}
        </div>
      </details>

      <details className="group overflow-hidden rounded-xl border border-white/[0.09] bg-[#090b0f]">
        <summary className="flex min-h-[76px] cursor-pointer list-none items-center gap-3 px-3 py-2 marker:hidden [&::-webkit-details-marker]:hidden">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#C7A85F]/[0.10] text-[#D8BE78]"><BookOpen size={19} /></span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span className="text-[13px] font-semibold text-white">Contexto detectado</span>
              <span className="rounded-full border border-white/[0.09] bg-black/20 px-2 py-1 text-[9px] text-white/60">{radarStatusLabel}</span>
            </span>
            <span className="mt-1 block truncate text-[12px] font-medium text-white/80">{radarDirection}{radarTimeframe ? ` • ${radarTimeframe}` : ""}</span>
            <span className="mt-1 block text-[10px] leading-[1.4] text-white/45">{radarFirstDetection ? radarAuthorityHint : "Nenhum contexto histórico registrado para esta análise."}</span>
          </span>
          <ChevronDown size={17} className="shrink-0 text-white/55 transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-3 border-t border-white/[0.08] px-3 py-3">
          {radarContext?.found ? (
            <RadarMemoryCard context={radarContext} onOpenRadar={onOpenRadar} onOpenPricing={onOpenPricing} />
          ) : (
            <p className="text-xs leading-relaxed text-white/50">O Radar não retornou um registro histórico anterior a esta busca.</p>
          )}
          <div className="border-t border-white/[0.08] pt-3">
            <p className="mb-2 text-[9px] font-medium uppercase tracking-[0.15em] text-white/40">Cenários Kronos</p>
            <KronosScenarios state={kronos} supported={!kronosReason} unavailableReason={kronosReason} />
          </div>
        </div>
      </details>
    </div>
  );

  const analysisDetailSections = (
    <div className="mx-auto w-full max-w-[1120px]">
      <Accordion type="single" collapsible className="w-full space-y-1">
        <AccordionItem value="context" className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#090b0f] px-3">
          <AccordionTrigger className="py-3 hover:no-underline">
            <span className="flex min-w-0 items-center gap-3 text-left"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#C7A85F]/[0.12] text-[10px] font-semibold text-[#D8BE78]">01</span><span className="text-[12px] font-semibold text-white">Contexto do preço</span></span>
          </AccordionTrigger>
          <AccordionContent className="pb-3">
            <div className="space-y-2 border-t border-white/[0.07] pt-3">
              <div className="rounded-lg border border-white/[0.06] bg-black/20 p-3">
                <p className="text-[9px] uppercase tracking-[0.13em] text-white/38">Estrutura</p>
                <p className="mt-1 text-xs leading-relaxed text-white/75">{asset.cockpit?.context?.structure || asset.marketStructure?.topsBottoms || "Sem contexto de preço disponível."}</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-white/[0.06] bg-black/20 p-3"><p className="text-[9px] uppercase text-white/38">EMA 50</p><p className="mt-1 break-words text-[11px] text-white/75">{asset.cockpit?.context?.ema50Status || "Não informado"}</p></div>
                <div className="rounded-lg border border-white/[0.06] bg-black/20 p-3"><p className="text-[9px] uppercase text-white/38">Distância ATR</p><p className="mt-1 break-words text-[11px] text-white/75">{asset.cockpit?.context?.atrStretch || "Não informada"}</p></div>
              </div>
              <p className="text-[11px] leading-relaxed text-white/55">{publicSignalReason}</p>
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="zones" className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#090b0f] px-3">
          <AccordionTrigger className="py-3 hover:no-underline">
            <span className="flex min-w-0 items-center gap-3 text-left"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#C7A85F]/[0.12] text-[10px] font-semibold text-[#D8BE78]">02</span><span className="text-[12px] font-semibold text-white">Zonas da operação</span></span>
          </AccordionTrigger>
          <AccordionContent className="pb-3">
            <div className="space-y-3 border-t border-white/[0.07] pt-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded-lg border border-emerald-300/15 bg-emerald-300/[0.035] p-3"><p className="text-[9px] font-medium uppercase tracking-[0.12em] text-emerald-200/70">Zona de compra</p><p className="mt-1 text-xs font-semibold text-white/80">{asset.cockpit?.zones?.buyZone?.range || "Não informada"}</p>{asset.cockpit?.zones?.buyZone?.reason && <p className="mt-1 text-[10px] leading-relaxed text-white/45">{asset.cockpit.zones.buyZone.reason}</p>}</div>
                <div className="rounded-lg border border-red-300/15 bg-red-300/[0.035] p-3"><p className="text-[9px] font-medium uppercase tracking-[0.12em] text-red-200/70">Zona de venda</p><p className="mt-1 text-xs font-semibold text-white/80">{asset.cockpit?.zones?.sellZone?.range || "Não informada"}</p>{asset.cockpit?.zones?.sellZone?.reason && <p className="mt-1 text-[10px] leading-relaxed text-white/45">{asset.cockpit.zones.sellZone.reason}</p>}</div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-white/[0.06] bg-black/20 p-3"><p className="text-[9px] uppercase text-emerald-200/65">Suportes</p><p className="mt-1 break-words text-[10px] text-white/65">{asset.supports?.length ? asset.supports.map(formatCurrency).join(" · ") : "Não informados"}</p></div>
                <div className="rounded-lg border border-white/[0.06] bg-black/20 p-3"><p className="text-[9px] uppercase text-red-200/65">Resistências</p><p className="mt-1 break-words text-[10px] text-white/65">{asset.resistances?.length ? asset.resistances.map(formatCurrency).join(" · ") : "Não informadas"}</p></div>
              </div>
              <p className="text-[11px] leading-relaxed text-white/55"><span className="font-medium text-white/70">Para validar:</span> {tradeGetsGoodIf}</p>
              <p className="text-[11px] leading-relaxed text-white/50"><span className="font-medium text-red-200/80">Invalidação:</span> {cleanInvalidationReason}</p>
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="flow" className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#090b0f] px-3">
          <AccordionTrigger className="py-3 hover:no-underline">
            <span className="flex min-w-0 items-center gap-3 text-left"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#C7A85F]/[0.12] text-[10px] font-semibold text-[#D8BE78]">03</span><span className="text-[12px] font-semibold text-white">Fluxo institucional</span></span>
          </AccordionTrigger>
          <AccordionContent className="pb-3">
            <div className="space-y-2 border-t border-white/[0.07] pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-black/20 p-3"><span className="text-[10px] uppercase text-white/45">Força do volume</span><span className="text-[10px] font-semibold text-white/75">{asset.cockpit?.indicators?.volume?.status || "Não informada"}</span></div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-white/[0.06] bg-black/20 p-3"><p className="text-[9px] uppercase text-white/38">Liquidez acima</p><p className="mt-1 break-words text-[11px] text-red-200/80">{asset.cockpit?.institutional?.liquidityAbove || "Não informada"}</p></div>
                <div className="rounded-lg border border-white/[0.06] bg-black/20 p-3"><p className="text-[9px] uppercase text-white/38">Liquidez abaixo</p><p className="mt-1 break-words text-[11px] text-emerald-200/80">{asset.cockpit?.institutional?.liquidityBelow || "Não informada"}</p></div>
              </div>
              {asset.institutionalFlow && (
                <div className="space-y-2 rounded-lg border border-white/[0.06] bg-black/20 p-3">
                  <p className="text-[9px] uppercase tracking-[0.13em] text-white/38">Confluências registradas</p>
                  {institutionalConfluences.length > 0 ? (
                    <ul className="space-y-1 text-[11px] leading-relaxed text-white/65">
                      {institutionalConfluences.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-white/50">Nenhuma confluência institucional registrada.</p>
                  )}
                </div>
              )}
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="alerts" className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#090b0f] px-3">
          <AccordionTrigger className="py-3 hover:no-underline">
            <span className="flex min-w-0 items-center gap-3 text-left"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#C7A85F]/[0.12] text-[10px] font-semibold text-[#D8BE78]">04</span><span className="text-[12px] font-semibold text-white">Alertas de risco</span></span>
          </AccordionTrigger>
          <AccordionContent className="pb-3">
            <div className="space-y-2 border-t border-white/[0.07] pt-3">
              {cockpitAlerts.length > 0 ? cockpitAlerts.map((alert, index) => <div key={`${alert.message}-${index}`} className={cn("rounded-lg border p-3 text-[11px] leading-relaxed", alert.type === "danger" ? "border-red-300/20 bg-red-300/[0.05] text-red-100/80" : alert.type === "warning" ? "border-amber-300/20 bg-amber-300/[0.05] text-amber-100/80" : "border-white/[0.08] bg-black/20 text-white/65")}>{alert.message}</div>) : <p className="text-[11px] leading-relaxed text-white/50">Nenhum alerta de risco operacional ativo.</p>}
              {signalJustificationFilteredReasons.length > 0 && <ul className="space-y-1 border-t border-white/[0.07] pt-2 text-[11px] leading-relaxed text-red-100/70">{signalJustificationFilteredReasons.map((reason, index) => <li key={`${reason}-${index}`}>{getUserFacingDecisionReason(reason, "Filtro técnico de risco aplicado.")}</li>)}</ul>}
              <p className="border-t border-white/[0.07] pt-2 text-[10px] leading-relaxed text-white/42">A leitura técnica não prevê o resultado. Confira stop, tamanho da posição e nível de invalidação antes de decidir.</p>
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  );

  const operationAction = (
    <div className="mx-auto w-full max-w-[1120px] pt-1">
      {canUseLiveExecution ? (
        <Button onClick={handleExecuteManual} disabled={isExecuting || !canEnterNow || !manualExecutionAuthorized} className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#C7A85F] text-sm font-semibold text-[#050608] hover:bg-[#E0C77F]">
          {isExecuting ? <Loader2 size={16} className="animate-spin" /> : <Zap size={16} fill="currentColor" />}
          {isExecuting ? "Executando..." : canEnterNow && manualExecutionAuthorized ? "Executar operação" : "Aguardar confirmação"}
        </Button>
      ) : (
        <Button onClick={onSimulate} className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#C7A85F] text-sm font-semibold text-[#050608] hover:bg-[#E0C77F]">
          <Play size={16} fill="currentColor" /> Simular operação
        </Button>
      )}
    </div>
  );

  if (isMobile) {
    return (
      <div className="box-border min-h-[100dvh] w-full space-y-3 overflow-x-clip bg-[#050609] px-3 pb-[calc(6rem+var(--safe-area-bottom,0px))] pt-[max(env(safe-area-inset-top),20px)] font-heading">
        {analysisOverview}
        <ExperimentalPlanDiagnostic value={(asset as unknown as { experimentalPlanDiagnostic?: unknown }).experimentalPlanDiagnostic} />
        {analysisDetailSections}
        {operationAction}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1240px] space-y-3">
      {analysisOverview}
      <ExperimentalPlanDiagnostic value={(asset as unknown as { experimentalPlanDiagnostic?: unknown }).experimentalPlanDiagnostic} />
      {analysisDetailSections}
      <details
        open={legacyDetailsOpen}
        className="mx-auto w-full max-w-[1120px] overflow-hidden rounded-xl border border-white/[0.08] bg-[#07090d]"
      >
        <summary onClick={(event) => { event.preventDefault(); setLegacyDetailsOpen((open) => !open); }} className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 px-4 text-sm font-medium text-white/75">
          Mais análises e painéis complementares
          <ChevronDown size={16} className="shrink-0 text-white/45" />
        </summary>
        {legacyDetailsOpen && (
          <div className="space-y-6 border-t border-white/[0.08] p-3 sm:p-5">
                <div className="space-y-6">
                  {/* Cabeçalho compacto: ativo, preço e ações secundárias */}
                  <header className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#07090d] p-4 shadow-andros-sm sm:p-5">
                    <div className="pointer-events-none absolute -right-24 -top-24 h-56 w-56 rounded-full bg-[#C7A85F]/[0.05] blur-3xl" />
                    <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">

                      {/* Left: Andros Logo, Title & Subtext */}
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#C7A85F]/25 bg-[#C7A85F]/[0.06] p-1.5">
                          <img src="/alpha-logo.png?v=10" alt="ANDROS Logo" className="w-full h-full object-contain" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            <h1 className="truncate text-xl font-semibold tracking-[-0.04em] text-white">{asset.symbol}</h1>
                            <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/45">{marketLabel}</span>
                          </div>
                          <p className="mt-1 truncate text-xs text-white/40">{asset.name}</p>
                          <p className="mt-1 text-[10px] uppercase tracking-[0.14em] text-white/25">
                            {asset.exchangeSource || (['forex', 'stock', 'commodity'].includes(asset.marketType) ? 'Yahoo Finance' : 'Binance')}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-baseline gap-3 lg:ml-auto">
                        <span className="number-mono text-[28px] font-semibold leading-none tracking-[-0.04em] text-white">{formatCurrency(asset.price)}</span>
                        <span className={cn("number-mono text-sm font-semibold", (asset.change24h || 0) >= 0 ? "text-success" : "text-destructive")}>
                          {(asset.change24h || 0) >= 0 ? "+" : ""}{(asset.change24h || 0).toFixed(2)}%
                        </span>
                      </div>

                      {/* Right: Actions, Market Intelligence Toggle & Back button */}
                      <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-3 lg:border-0 lg:pt-0">
                        {/* Market Intelligence Toggle Button inside Header */}
                        <button
                          onClick={() => setIntelligenceOpen(v => !v)}
                          aria-expanded={intelligenceOpen}
                          aria-label={`${intelligenceOpen ? "Fechar" : "Abrir"} inteligência de mercado`}
                          className={cn(
                            "min-h-[40px] rounded-lg px-3 text-xs font-medium transition-colors flex items-center gap-1.5",
                            intelligenceOpen
                              ? "bg-primary text-primary-foreground"
                              : "bg-white/[0.06] text-white/65 hover:bg-white/[0.1] hover:text-white"
                          )}
                        >
                          <Zap size={14} className={cn("text-[#C7A85F]", intelligenceOpen && "animate-pulse")} />
                          Inteligência de mercado
                        </button>

                        <button
                          onClick={onBack}
                          className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-white/[0.06] px-3 text-xs font-medium text-white/65 transition-colors hover:bg-white/[0.1] hover:text-white"
                        >
                          ← {t('back')}
                        </button>

                        <div className="flex min-h-[40px] items-center gap-2 px-1 text-[10px] text-white/35">
                          <span className="h-1.5 w-1.5 rounded-full bg-success" />
                          <span>Dados ativos</span>
                        </div>
                      </div>

                    </div>
                  </header>

                  {/* 🧠 COLLAPSIBLE MARKET INTELLIGENCE EXPANDED PANEL DIRECTLY UNDER HEADER */}
                  {intelligenceOpen && (
                    <div className="relative overflow-hidden rounded-xl border border-[#C7A85F]/20 bg-[#090b0f] p-5 shadow-andros-sm">
                      <div className="mb-4 flex items-center justify-between border-b border-white/[0.08] pb-3">
                        <div className="flex items-center gap-2">
                          <Zap size={16} className="text-[#C7A85F]" />
                          <h3 className="text-sm font-semibold text-white">Inteligência fundamentalista e macro</h3>
                        </div>
                        <button onClick={() => setIntelligenceOpen(false)} className="min-h-[40px] px-2 text-xs text-white/45 hover:text-white">Fechar</button>
                      </div>
                      {isFree ? (
                        <PremiumGate title="Market Intelligence">
                          <div className="h-48 rounded-xl bg-white/[0.02]" />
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

                  {rawAsset.isMultiTimeframe && (
                    <section className="relative z-10" aria-label="Timeframes da análise">
                      <div className="mb-2 flex items-center justify-between px-1">
                        <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/40">Timeframes</span>
                        <span className="text-[10px] text-white/30">Execução: {String(asset.executionTF || activeTF).toUpperCase()}</span>
                      </div>
                      <div role="tablist" aria-label="Selecionar timeframe" className="flex gap-1 overflow-x-auto rounded-xl border border-white/[0.08] bg-white/[0.025] p-1 no-scrollbar">
                          {["5m", "15m", "1h", "4h", "1d"].map((tf) => {
                            const signal = getTimeframeSignal(tf);
                            const styles = getTfSignalStyles(signal);
                            const isActive = activeTF === tf;
                            return (
                              <button
                                key={tf}
                                onClick={() => setActiveTF(tf)}
                                role="tab"
                                aria-selected={isActive}
                                aria-label={`${tf}: ${styles.label}`}
                                className={cn(
                                  "relative flex min-h-[42px] min-w-[72px] flex-1 flex-col items-center justify-center gap-1 rounded-lg px-2 py-1 transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-primary/70",
                                  styles.direction
                                    ? cn(styles.border, styles.bg, styles.text, "motion-safe:animate-pulse motion-reduce:animate-none")
                                    : isActive
                                      ? "bg-primary text-primary-foreground shadow-andros-xs"
                                      : "text-white/55 hover:bg-white/[0.06] hover:text-white"
                                )}
                              >
                                <span className={cn("text-[11px] font-semibold tracking-wide", styles.direction ? styles.text : isActive ? "text-primary-foreground" : "text-white/75")}>
                                    {tf.toUpperCase()}
                                </span>
                                {styles.direction
                                  ? <span className={cn("text-[8px] leading-none", styles.text)}>{styles.direction}</span>
                                  : <span className={cn("h-1.5 w-1.5 rounded-full bg-current", isActive ? "text-primary-foreground/70" : styles.text)} aria-hidden="true" />}
                                <span className="sr-only">{styles.label}</span>
                                {isActive && (
                                  <div className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary-foreground/70" />
                                )}
                              </button>
                            );
                          })}
                      </div>
                    </section>
                  )}

                  {/* AVISO DE NORMALIZAÇÃO DE ATIVO */}
                  {asset.normalizationNote && (
                    <div className="flex items-start gap-3 border-l-2 border-[#C7A85F]/70 bg-[#C7A85F]/[0.05] p-3 text-white/70">
                      <Info size={16} className="mt-0.5 shrink-0 text-[#C7A85F]" />
                      <p className="text-sm leading-relaxed">
                        {asset.normalizationNote}
                      </p>
                    </div>
                  )}



                  {/* ─── GRID LAYOUT: USER SPECIFIED ORDER ─── */}
                  <div className="space-y-6">

                    {/* 1. Resumo Operacional (occupying entire screen width) */}
                    <div className="w-full">
                            {/* Resumo operacional: leitura rapida antes dos detalhes tecnicos */}
                  <section className="glass-card overflow-hidden border border-white/[0.08] p-0">
                    <div className="flex flex-col gap-4 border-b border-white/[0.08] bg-white/[0.02] px-5 py-5 md:flex-row md:items-start md:justify-between">
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#C7A85F]">Decisão Andros</p>
                        <h2 className={cn("mt-1 text-2xl font-semibold leading-tight tracking-[-0.04em]", canEnterNow ? directionTone : "text-white")}>{decisionTitle}</h2>
                        <p className="mt-2 max-w-2xl text-sm leading-6 text-white/58">{decisionSummary}</p>
                        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/42">
                          <span className={cn("font-medium", canEnterNow && isLongPlan ? "text-success" : canEnterNow && isShortPlan ? "text-destructive" : "text-warning")}>{directionDisplayLabel}</span>
                          {publicSignalReason && publicSignalReason !== decisionSummary && <span className="max-w-xl">{publicSignalReason}</span>}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-5 md:pt-1">
                        {isAdmin && <div className="text-right">
                          <p className="number-mono text-2xl font-semibold leading-none text-white">{confidenceValue === null ? "Indisponível" : `${confidenceValue}/100`}</p>
                          <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-white/35">Índice técnico interno; não é probabilidade</p>
                        </div>}
                        <RiskIndicator level={asset.riskLevel} className="text-xs" />
                      </div>
                    </div>
                    <div className="grid gap-4 border-b border-white/[0.08] px-5 py-4 md:grid-cols-2">
                      <div className="border-l-2 border-[#C7A85F]/70 pl-3">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#C7A85F]">O que falta para validar</p>
                        <p className="mt-1 text-xs leading-5 text-white/62">{tradeGetsGoodIf}</p>
                      </div>
                      <div className="border-l-2 border-destructive/60 pl-3">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-destructive/80">Evite a entrada quando</p>
                        <p className="mt-1 text-xs leading-5 text-white/52">{cleanInvalidationReason}</p>
                      </div>
                    </div>
                    {hasValidConditionalPlan && !canEnterNow && (
                      <p role="status" className="border-b border-white/[0.08] px-5 py-3 text-xs leading-relaxed text-amber-100/75">
                        Plano técnico condicional; entrada não liberada. Os níveis são referências do plano, não uma ordem executada.
                      </p>
                    )}
                    <div className="grid grid-cols-2 divide-x divide-y divide-white/[0.08] bg-black/10 sm:grid-cols-4 sm:divide-y-0">
                      {[
                        { label: "Entrada", value: displayPlanLevel(plannedEntry), tone: "text-white/50" },
                        { label: "Stop", value: displayPlanLevel(plannedStop), tone: "text-destructive/80" },
                        { label: "Alvo 1", value: displayPlanLevel(plannedTargets[0]), tone: "text-success/80" },
                        { label: "Alvo 2", value: displayPlanLevel(plannedTargets[1]), tone: "text-success/80" },
                      ].map((level) => (
                        <div key={level.label} className="px-5 py-3">
                          <p className={cn("text-[10px] font-bold uppercase", level.tone)}>{level.label}</p>
                          <p className="mt-1 text-base font-semibold number-mono text-foreground">{level.value !== "Não definido" ? level.value : pendingLevelLabel}</p>
                        </div>
                      ))}
                    </div>
                    {shouldShowValidationMap ? (
                      <div className="border-t border-white/10 px-5 py-4">
                        <ValidationMapCard
                          validationMap={validationMap}
                          analysisStatus={validationMapStatus || "SETUP_FORMING"}
                          fallbackMessage={validationMapFallbackMessage}
                        />
                      </div>
                    ) : validationPlan && !canEnterNow && (
                      <div className="border-t border-white/[0.08] px-5 py-4">
                        <div className="mb-3 flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#C7A85F]">Plano de validação</p>
                            <p className="mt-1 text-sm font-semibold text-white/75">{validationPlan.decisionNow}</p>
                          </div>
                          <span className="w-fit text-[10px] font-medium uppercase tracking-[0.14em] text-white/35">
                            Reavaliar no {validationPlan.nextCheckTimeframe || asset.executionTF || "15m"}
                          </span>
                        </div>
                        <p className="mb-3 text-xs text-white/40">{validationPlan.waitReason}</p>
                        <div className="grid gap-3 md:grid-cols-2">
                          <div className="border-l-2 border-success/60 pl-3">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-success">{validationLongLabel}</p>
                            <p className="mt-1 text-xs leading-relaxed text-white/65">{validationPlan.longScenario?.triggerText}</p>
                            <p className="mt-2 text-[11px] text-white/35">{validationPlan.longScenario?.invalidationText}</p>
                          </div>
                          <div className="border-l-2 border-destructive/60 pl-3">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-destructive">{validationShortLabel}</p>
                            <p className="mt-1 text-xs leading-relaxed text-white/65">{validationPlan.shortScenario?.triggerText}</p>
                            <p className="mt-2 text-[11px] text-white/35">{validationPlan.shortScenario?.invalidationText}</p>
                          </div>
                        </div>
                        <p className="mt-3 text-xs text-white/35">{validationPlan.rangePlan?.text}</p>
                      </div>
                    )}
                    <div className="grid gap-3 border-t border-white/[0.08] px-5 py-3 text-xs md:grid-cols-2">
                      <p className="text-muted-foreground"><span className="mr-2 font-bold text-foreground">Para entrar:</span>{requiredConfirmation}</p>
                      <p className="text-muted-foreground"><span className="mr-2 font-bold text-destructive">Cancela a ideia:</span>{cleanInvalidationReason}</p>
                    </div>
                  </section>

                      <RadarMemoryCard context={radarContext} onOpenRadar={onOpenRadar} onOpenPricing={onOpenPricing} />
                      <KronosScenarios state={kronos} supported={!kronosReason} unavailableReason={kronosReason} />


                    </div>

                    {/* 2. Gráfico de Trading (occupying entire screen width) */}
                    <div className="w-full">
                      <section className="glass-card overflow-hidden border border-white/[0.08] p-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-5 py-3">
                      <div className="flex items-center gap-2">
                        <BarChart3 size={16} className="text-primary" />
                        <span className="text-xs font-semibold text-foreground">Gráfico e níveis da operação</span>
                      </div>
                      <div className="flex items-center gap-4 text-[10px] font-medium">
                        <span className="text-white/55">Entrada</span>
                        <span className="text-success">Alvos</span>
                        <span className="text-destructive">Stop</span>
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
                        kronos={kronos.job?.status === 'AVAILABLE' ? kronos.job.result : null}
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
                                  {isAdmin && <span className="text-[11px] font-black text-white uppercase tracking-widest">Índice técnico interno (não é probabilidade): {Number.isFinite(Number(asset?.confidenceScore)) ? `${Number(asset.confidenceScore)}/100` : "Indisponível"}</span>}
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
                          {isAdmin && <span className="gradient-text-primary font-semibold number-mono">Estimativa técnica interna: {asset.potentialMove}%</span>}
                        </div>
                      </div>
                      <div className="md:text-right text-sm space-y-1">
                        <div className="flex justify-between md:justify-end gap-4"><span className="text-muted-foreground">{t('volume_24h')}</span><span className="number-mono text-foreground">{formatCurrency(asset.volume24h)}</span></div>
                      </div>
                    </div>

                    <div className="mt-4 p-4 rounded-lg bg-secondary/50">
                      <p className="text-sm font-medium text-foreground mb-1">📊 {t('analysis_summary')}</p>
                      <p className="text-sm text-muted-foreground leading-relaxed">{publicSignalReason}</p>
                    </div>
                  </div>

                  {/* 🧠 JUSTIFICATIVA INTELIGENTE DO SINAL */}
                  {asset.signalJustification && (
                    <div className={`border-l-2 border-y-0 border-r-0 bg-transparent p-5 ${
                      asset.signalJustification.confidenceLevel === "Alta" ? "border-success/50" :
                      asset.signalJustification.confidenceLevel === "Média" ? "border-warning/40" :
                      asset.signalJustification.confidenceLevel === "Ignorado" ? "border-muted/30" :
                      "border-destructive/30 bg-destructive/5"
                    }`}>
                      <div className="flex items-start gap-3 mb-4">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-2">
                            <span className={`text-[11px] font-semibold uppercase tracking-wider ${
                              asset.signalJustification.confidenceLevel === "Alta" ? "text-success" :
                              asset.signalJustification.confidenceLevel === "Média" ? "text-warning" :
                              asset.signalJustification.confidenceLevel === "Ignorado" ? "text-muted-foreground" :
                              "text-destructive"
                            }`}>
                              {confluenceLabel}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-foreground leading-relaxed">
                            {publicJustificationHeadline}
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
                        <div className="mb-3 border-l-2 border-destructive/50 py-1 pl-3">
                          <p className="text-[10px] uppercase font-semibold text-destructive mb-1.5 tracking-wider">⚠️ {t('applied_filters')}</p>
                          <div className="space-y-1">
                            {signalJustificationFilteredReasons.map((r, i) => (
                              <div key={i} className="flex items-start gap-2">
                                <XCircle size={12} className="text-destructive shrink-0 mt-0.5" />
                                <p className="text-xs text-muted-foreground">{getUserFacingDecisionReason(r, "Um filtro de risco pede cautela nesta leitura.")}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Nota de Risco */}
                      <div className="mb-2 border-t border-white/[0.08] pt-3">
                        <p className="text-xs text-foreground/90 leading-relaxed">A leitura técnica não prevê o resultado. Confira stop, tamanho da posição e nível de invalidação antes de decidir.</p>
                      </div>

                      {/* Nota do ATR */}
                      <div className="flex items-start gap-1.5">
                        <Activity size={12} className="text-primary shrink-0 mt-0.5" />
                        <p className="text-[11px] text-muted-foreground leading-relaxed italic">{asset.signalJustification.atrNote}</p>
                      </div>
                    </div>
                  )}
                    </div>

                    {/* Conteúdo legado oculto; padrões técnicos são exibidos no resumo principal. */}
                    <div className={cn(
                      "grid grid-cols-1 gap-6 items-start",
                      technicalPatterns.length === 0 && "lg:grid-cols-2"
                    )}>
                      <div className="w-full">
                              {/* 🎨 REPLAY VISUAL PREMIUM DO SETUP */}
                  {asset.visualReplayDataUri && (
                    <div className="mb-8 overflow-hidden rounded-xl border border-white/[0.08] bg-[#090b0f] shadow-andros-sm">
                      <div className="flex flex-col gap-3 border-b border-white/[0.08] bg-white/[0.02] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-2">
                          <Layers size={18} className="text-[#C7A85F]" />
                          <div>
                            <h3 className="text-sm font-semibold text-white">Gráfico do plano operacional</h3>
                            <p className="mt-0.5 text-[9px] font-medium uppercase tracking-widest leading-none text-white/40">Entrada, proteção e alvos sobre os candles analisados</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 text-[10px] font-medium uppercase tracking-wider">
                          <span className="text-white/55">Entrada</span>
                          <span className="text-success">Alvos</span>
                          <span className="text-destructive">Stop</span>
                        </div>
                      </div>

                      <PremiumGate title="Gráfico do Plano Operacional">
                        <div className="flex items-center justify-center bg-black/20 p-4">
                          {imageErrors['plan_visual'] ? (
                            <div className="flex flex-col items-center justify-center py-10 px-4 text-center border border-white/10 rounded-xl bg-[#070b13] w-full">
                              <AlertTriangle className="text-amber-500 mb-2 w-8 h-8" />
                              <p className="text-xs text-white/70">O gráfico do plano operacional não pôde ser carregado.</p>
                              <p className="text-[10px] text-white/40 mt-1">Os níveis operacionais numéricos continuam disponíveis abaixo.</p>
                            </div>
                          ) : (
                            <img
                              src={asset.visualReplayDataUri}
                              alt={`Plano operacional visual para ${asset.symbol}`}
                              className="h-auto w-full max-w-[1080px] rounded-lg border border-white/[0.08]"
                              onError={() => handleImageError('plan_visual')}
                            />
                          )}
                        </div>
                      </PremiumGate>
                    </div>
                  )}


                      </div>
                      <div className="w-full">
                        <CollapsibleSection title="Padrões Técnicos" icon={<Target size={18} className="text-accent" />} isOpen={expandedSections.has("patterns")} onToggle={() => toggle("patterns")}>
                    <PremiumGate title="Padrões Gráficos">
                      <div className={technicalPatterns.length > 1 ? "grid grid-cols-1 lg:grid-cols-2 gap-5" : "grid grid-cols-1 gap-5"}>
                        {technicalPatterns.map((p) => (
                          <article key={`${p.patternFamily || "chart"}-${p.name}`} className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#090b0f]">
                            {/* Header do padrão */}
                          <div className="flex flex-col gap-3 border-b border-white/[0.08] bg-white/[0.02] px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="mr-1 text-base font-semibold text-white">{patternNameLabel(p.name)}</span>
                              <span className="text-[10px] font-medium uppercase tracking-wide text-white/45">
                                {patternTypeLabel(p)}
                              </span>
                              {p.patternFamily === "candlestick" && p.requiresConfirmation && (
                                <span className="text-[10px] font-medium uppercase tracking-wide text-warning">
                                  exige confirmacao
                                </span>
                              )}
                              {p.timeframe && (
                                <span className="text-[10px] font-medium uppercase tracking-wide text-white/45">
                                  {p.timeframe}
                                </span>
                              )}
                              {patternLifecycleLabel(p) && (
                                <span className={cn(
                                  "text-[10px] font-medium uppercase tracking-wide",
                                  patternLifecycleTone(p)
                                )}>
                                  {patternLifecycleLabel(p)}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              {p.confirmed !== undefined && (
                                <span className={cn(
                                  "text-[9px] font-medium uppercase tracking-wide",
                                  p.confirmed ? "text-success" : "text-warning"
                                )}>
                                  {p.confirmed ? "Confirmado" : "Formando"}
                                </span>
                              )}
                              <SignalBadge signal={p.direction?.toUpperCase() === 'LONG' ? 'Long' : p.direction?.toUpperCase() === 'SHORT' ? 'Short' : 'Aguardar'} size="sm" />
                            </div>
                          </div>

                          {/* Gráfico real com padrão desenhado */}
                          {p.chartSvg && (
                              <figure className="bg-black/20 p-3">
                              {imageErrors[p.name] ? (
                                <div className="flex flex-col items-center justify-center py-6 text-center border border-white/5 rounded-xl bg-white/[0.01]">
                                  <AlertTriangle className="text-amber-500/50 mb-1 w-6 h-6 animate-pulse" />
                                  <p className="text-[10px] text-white/50">Gráfico do padrão temporariamente indisponível.</p>
                                </div>
                              ) : (
                                <img
                                  src={p.chartSvg}
                                  alt={`Gráfico com o padrão ${patternNameLabel(p.name)}`}
                                  className="h-auto w-full rounded-lg border border-white/[0.08]"
                                  onError={() => handleImageError(p.name)}
                                />
                              )}
                              <figcaption className="mt-2 text-[10px] font-medium text-white/45">Desenho automático do motor sobre os candles analisados.</figcaption>
                            </figure>
                          )}

                          {/* Imagem de referência (fallback se não tiver chartSvg) */}
                          {!p.chartSvg && p.imageUrl && (
                            <figure className="bg-black/20 p-3">
                              {imageErrors[`ref:${p.name}`] ? (
                                <div className="flex flex-col items-center justify-center py-6 text-center border border-white/5 rounded-xl bg-white/[0.01]">
                                  <AlertTriangle className="text-amber-500/50 mb-1 w-6 h-6 animate-pulse" />
                                  <p className="text-[10px] text-white/50">Imagem de referência do padrão indisponível.</p>
                                </div>
                              ) : (
                                <img
                                  src={p.imageUrl}
                                  alt={`Referencia visual de ${patternNameLabel(p.name)}`}
                                  className="h-auto w-full rounded-lg border border-white/[0.08] opacity-80"
                                  onError={() => handleImageError(`ref:${p.name}`)}
                                />
                              )}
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
                      </div>
                    </div>

                    {/* 4. Consenso por Timeframe */}
                    <div className="w-full">
                            {/* Consenso Timeframes */}
                  <CollapsibleSection title="Consenso por Timeframe" icon={<BarChart3 size={18} className="text-primary" />} isOpen={expandedSections.has("tf")} onToggle={() => toggle("tf")}>
                    <div className="space-y-3">
                      {mtfComposite && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-white/[0.08] pb-3">
                          <span className="text-xs font-medium text-white/55">Resultado MTF</span>
                          <span className="text-xs font-semibold text-[#C7A85F]">{getTfSignalStyles(mtfComposite.signal || asset.timeframeConsensus?.composite || "Aguardar").label}</span>
                          <span className="text-[10px] uppercase tracking-widest text-white/35">
                            Gatilho {String(asset.executionTF || mtfComposite.executionTimeframe || "1h").toUpperCase()}
                          </span>
                        </div>
                      )}
                      <div className="divide-y divide-white/[0.06]">
                        {timeframeRows.map(tf => {
                          const tfStyles = getTfSignalStyles(tf.value);
                          return (
                            <div key={tf.label} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                              <span className={cn("font-medium", tf.selected ? "text-white" : "text-white/45")}>{tf.label}</span>
                              <div className="flex items-center gap-3">
                                <span className={cn("font-medium", tfStyles.text)}>{tfStyles.label}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </CollapsibleSection>


                    </div>

                    {/* 5. Detecção de Manipulação (Alert if active) */}
                          {/* 1️⃣2️⃣ DETECÇÃO DE MANIPULAÇÃO (SMART MONEY) */}
                  {asset.manipulationDetection?.manipulationDetected && (
                    <div className="glass-card p-6 border-l-4 border-l-destructive bg-destructive/10 animate-pulse-glow">
                      <div className="flex items-center gap-3 mb-3">
                        <AlertTriangle className="text-destructive w-8 h-8" />
                        <div>
                          <h3 className="font-bold text-destructive text-lg uppercase tracking-wider">Sinais atípicos de preço e volume</h3>
                          <p className="text-xs font-semibold text-destructive/80">Leitura automática; não confirma manipulação.</p>
                        </div>
                        <div className="ml-auto text-right">
                          <span className="text-sm font-black text-destructive">Revisar</span>
                          <p className="text-[10px] uppercase text-destructive/70">Confirme no gráfico</p>
                        </div>
                      </div>
                      <p className="text-sm text-foreground/90 mt-2 p-3 bg-background/50 rounded-lg">
                        O padrão detectado pode ter outras explicações. Não o trate como prova de manipulação nem como sinal de entrada isolado.
                      </p>
                    </div>
                  )}



                    {/* 6. Collapsible sections starting with Setup Identificado and others */}
                    {asset.detailedAnalysis && (
                      <div className="space-y-6">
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
                              <p className="text-sm font-black uppercase">{regimeLabel(marketRegime.dominantRegime)}</p>
                            </div>
                            <div className="flex items-center gap-2">
                              <SignalBadge signal={regimeSignal(marketRegime.direction)} size="sm" />
                            </div>
                          </div>
                          <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                            <div className="p-2 rounded bg-black/20 border border-white/5">
                              <p className="text-[10px] uppercase tracking-widest opacity-60">Leitura</p>
                              <p className="font-bold text-foreground">{getUserFacingDecisionReason(marketRegime.action, "Aguardar confirmação do mercado.")}</p>
                            </div>
                            <div className="p-2 rounded bg-black/20 border border-white/5">
                              <p className="text-[10px] uppercase tracking-widest opacity-60">O que observar</p>
                              <p className="text-muted-foreground">{getUserFacingDecisionReason(marketRegime.nextTrigger, "Aguardar confirmação do mercado.")}</p>
                            </div>
                          </div>
                          {isAdmin && marketRegime.executionPolicy && (
                            <div className="mt-3 space-y-2 text-[10px] text-muted-foreground">
                              <div className="flex items-center gap-2">
                                <Eye size={12} />
                                <span>Detalhes internos: esta leitura pode bloquear um sinal, mas não cria uma operação.</span>
                              </div>
                              {(marketRegime.executionPolicy.blockers || []).length > 0 && (
                                <p className="text-warning">
                                  Motivos: {(marketRegime.executionPolicy.blockers || []).slice(0, 3).map((reason: string) => getUserFacingDecisionReason(reason, "Filtro técnico aplicado.")).join("; ")}
                                </p>
                              )}
                            </div>
                          )}
                          {hybridTrigger && (
                            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                              <div className="p-2 rounded bg-black/20 border border-white/5">
                                <p className="text-[10px] uppercase tracking-widest opacity-60">Confirmação de curto prazo</p>
                                <p className={cn("font-bold", hybridTrigger.allowed ? "text-success" : "text-warning")}>
                                  {hybridTrigger.allowed ? "Observada" : "Aguardando"}
                                </p>
                              </div>
                              <div className="p-2 rounded bg-black/20 border border-white/5">
                                <p className="text-[10px] uppercase tracking-widest opacity-60">Detalhe</p>
                                <p className="text-muted-foreground">{getUserFacingDecisionReason(hybridTrigger.reason, "Aguardando confirmação do preço e do volume.")}</p>
                              </div>
                            </div>
                          )}
                          {isAdmin && scannerEquivalence && (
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

                        {isAdmin && <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
                          {regimeModules.map((module) => (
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
                        </div>}

                        {isAdmin && (marketRegime.conflicts || []).length > 0 && (
                          <div className="space-y-2">
                            {(marketRegime.conflicts || []).map((conflict) => (
                              <div key={conflict.type} className="flex items-start gap-2 p-2 rounded-lg bg-warning/10 border border-warning/20">
                                <AlertTriangle size={14} className="text-warning shrink-0 mt-0.5" />
                                <div>
                                  <p className="text-xs font-black text-warning uppercase">{conflict.type}</p>
                                  <p className="text-xs text-muted-foreground">{getUserFacingDecisionReason(conflict.message, "Há divergência entre as leituras. Aguarde uma confirmação mais clara.")}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </CollapsibleSection>
                  )}
                      </div>
                    )}

                  </div>{/* /grid */}

                  {/* ISENÇÃO DE RESPONSABILIDADE */}
                  <div className="mt-6 p-4 rounded-lg bg-secondary/20 border border-border/40 text-center">
                    <p className="text-[10px] text-muted-foreground max-w-3xl mx-auto leading-relaxed">
                      <strong className="block mb-1 text-foreground/70">Aviso de Isenção de Responsabilidade (Disclaimer):</strong>
                      As leituras automatizadas são informativas e não constituem recomendação de investimento ou indicação de compra e venda. Criptoativos podem sofrer oscilações bruscas e causar perda de capital. Confira os dados, considere custos e limites de risco e procure orientação financeira independente quando necessário.
                    </p>
                    <div className="mt-10 pt-10 border-t border-white/5 flex items-center justify-between">
                      <div className="flex items-center gap-4">
                         <button
                          onClick={onSimulate}
                          className="px-8 py-4 rounded-2xl bg-white text-slate-950 font-black uppercase tracking-widest text-xs hover:shadow-[0_0_30px_rgba(255,255,255,0.25)] hover:bg-white/90 transition-all active:scale-95 flex items-center gap-3"
                         >
                           <Play size={18} fill="currentColor" />
                           Simular plano de operação
                         </button>
                         <button className="px-8 py-4 rounded-2xl bg-white/[0.08] border border-white/15 text-white font-black uppercase tracking-widest text-xs hover:bg-white/[0.15] hover:border-white/30 transition-all active:scale-95">
                           Adicionar Alerta
                         </button>
                      </div>

                    </div>
                  </div>
                </div>
          </div>
        )}
      </details>
      {operationAction}
    </div>
  );
}

function CollapsibleSection({ title, icon, isOpen, onToggle, children }: {
  title: string; icon: React.ReactNode; isOpen: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden border-b border-white/[0.08]">
      <button onClick={onToggle} className="w-full flex min-h-[48px] items-center justify-between px-1 py-3 text-left hover:bg-white/[0.03] transition-colors">
        <div className="flex items-center gap-2">
          {icon}
          <span className="font-semibold text-foreground text-sm">{title}</span>
        </div>
        {isOpen ? <ChevronUp size={16} className="text-muted-foreground" /> : <ChevronDown size={16} className="text-muted-foreground" />}
      </button>
      {isOpen && <div className="px-1 pb-4">{children}</div>}
    </div>
  );
}
