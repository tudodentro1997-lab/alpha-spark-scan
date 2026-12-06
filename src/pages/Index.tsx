import type { MarketOverview, SupportedMarketType, ScanStats } from '@/lib/exchange-hub-api';
import React, { useState, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { mockSentiment, normalizeCryptoAsset, type CryptoAsset } from "@/lib/crypto-data";
import { authFetch, fetchMarketScan, fetchAssetAnalysis, fetchMarketOverview } from "@/lib/exchange-hub-api";
import { useAuth } from "@/context/AuthContext";
import { useI18n } from "@/lib/i18n";
import { CryptoCard } from "@/components/CryptoCard";
import { CoinDetailView } from "@/components/CoinDetailView";
import { SmartSummary } from "@/components/SmartSummary";
import { MetricsGrid } from "@/components/MetricsGrid";
import { SignalBadge } from "@/components/SignalBadge";
import { AIBrain, type AIBrainHandle } from "@/components/AIBrain";
import { AuthModal, LoginWall, UpgradeWall, PlanBadge, UpgradeModal } from "@/components/AuthModal";
import { LanguageSelector } from "@/components/LanguageSelector";
import { PricingModal } from "@/components/PricingModal";
import { RadarPanel } from "@/components/RadarPanel";
import { RadarHero } from "@/components/RadarOverview";
import { RadarAuditPanel } from "@/components/RadarAuditPanel";
import { AutoSignalsAuditPanel } from "@/components/AutoSignalsAuditPanel";
import { AndrosIntelligentPanel } from "@/components/AndrosIntelligentPanel";
import { 
  Zap, Shield, Star, Crown, Settings, 
  TrendingUp, TrendingDown, Clock, Search, 
  BarChart3, LayoutDashboard, History, Wallet, 
  Globe, Info, MessageSquare, Newspaper, 
  Maximize2, ChevronRight, ChevronDown, Menu, X, Filter,
  ArrowRight, ArrowLeft, Download, Share2, Eye, EyeOff, Brain,
  Bell, Radar, Loader2, ShieldCheck, Sun, Moon, Coins, Play
} from "lucide-react";
import { useTheme } from "next-themes";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { ICOScanner } from "@/components/ICOScanner";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { NewsMonitor } from "@/components/NewsMonitor";
import { FundamentalAnalysis } from "@/components/FundamentalAnalysis";
import { AndrosHome, type AndrosHomeMode } from "@/components/AndrosHome";
import { ScanProgressModal } from "@/components/ScanProgressModal";
import { ManualAnalysisModal } from "@/components/ManualAnalysisModal";
import { TradingBotSettings } from "@/components/TradingBotSettings";
import { NexusHistory } from "@/components/NexusHistory";
import { NexusHero } from "@/components/NexusHero";
import { TradeMonitorPanel } from "@/components/TradeMonitorPanel";
import { getApiBaseUrl, getWsUrl } from "@/lib/exchange-hub-api";
import { useWebSocket } from "@/hooks/useWebSocket";
import { LiveTradingEngine } from "../LiveTrading";
import { DigitalGlobe } from "@/components/DigitalGlobe";
import { TechWorldMap } from "@/components/TechWorldMap";
import { useIsMobile } from "@/hooks/use-mobile";
import { allowedCryptoMarket, canAcceptSharedScan, useCryptoMarket, useMarketRoleEpoch } from "@/hooks/useCryptoMarket";
import { MobileBottomNav } from "@/components/MobileBottomNav";
import { Skeleton } from "@/components/ui/skeleton";
import useEmblaCarousel from 'embla-carousel-react';
import { cn } from "@/lib/utils";
import { MarketTicker } from "@/components/MarketTicker";
import { ChartScreenshotSignal } from "@/components/ChartScreenshotSignal";
import { FeatureCostBadge } from "@/components/FeatureCostBadge";
import { AccountPlanModal } from "@/components/AccountPlanModal";
import { OnboardingModal } from "@/components/OnboardingModal";
import { AutoSignalFeed } from "@/components/AutoSignalFeed";
import { SignalCenterActions } from "@/components/SignalCenterActions";
import { authApi } from "@/lib/auth-api";
import { DevLocalControlPanel } from "@/components/DevLocalControlPanel";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { getUserFacingDecisionReason, getUserFacingErrorMessage } from "@/lib/public-messages";
import type { MarketNavigationAsset } from "@/lib/market-navigation";
import { openScanOpportunity } from "@/lib/scan-opportunity-navigation";
import "@/styles/andros-home.css";
import "@/styles/signal-center.css";

const PublicNexusComingSoon = () => (
  <div className="py-16 text-center rounded-2xl border border-primary/15 bg-gradient-to-br from-primary/5 via-white/[0.02] to-cyan-400/5 px-6">
    <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.055] shadow-andros-sm">
      <ShieldCheck size={28} className="text-white/70" />
    </div>
    <h2 className="text-xl font-black text-white mb-2 uppercase tracking-widest">Execução automática em breve</h2>
    <p className="mx-auto max-w-xl text-sm leading-6 text-white/55">
      O Nexus já entrega radar, sinais, análise, entrada sugerida, stop e alvos.
      A automação completa fica em desenvolvimento para uma próxima etapa.
    </p>
  </div>
);

const AndrosBrandRail = () => {
  const features = [
    { icon: Brain, title: "Analise inteligente", text: "IA privada para ler contexto, risco e estrutura de mercado." },
    { icon: TrendingUp, title: "Sinais filtrados", text: "Oportunidades com entrada, stop, alvos e invalidacao." },
    { icon: ShieldCheck, title: "Gestao de risco", text: "Disciplina operacional antes de qualquer decisao." },
    { icon: Radar, title: "Radar continuo", text: "Mercado monitorado para separar ruido de setup real." },
  ];

  return (
    <aside className="hidden xl:flex w-[292px] 2xl:w-[328px] shrink-0 flex-col overflow-hidden rounded-[28px] border border-white/[0.08] bg-[linear-gradient(155deg,rgba(255,255,255,0.06),rgba(255,255,255,0.018)_46%,rgba(199,168,95,0.055))] shadow-[0_28px_86px_rgba(0,0,0,0.56)] min-h-[calc(100vh-40px)] sticky top-5">
      <div className="relative flex flex-1 flex-col px-6 py-7">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-white/10 blur-[90px]" />
          <div className="absolute bottom-12 right-[-80px] h-72 w-72 rounded-full bg-[#C7A85F]/12 blur-[100px]" />
          <img src="/brand/andros-watermark.svg" alt="" className="absolute bottom-24 left-[-90px] w-[360px] opacity-[0.035]" />
        </div>

        <div className="relative flex flex-col items-center text-center">
          <div className="relative -mx-6 -mt-7 h-[286px] w-[calc(100%+48px)] overflow-hidden">
            <img src="/andros-overview-logo.png?v=3" alt="ANDROS" className="h-full w-full object-cover object-center opacity-95 mix-blend-screen" />
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_0%,transparent_45%,rgba(5,6,9,0.34)_72%,rgba(5,6,9,0.82)_100%)]" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-b from-transparent to-[#050609]" />
          </div>
          <div className="mt-2 h-px w-28 bg-gradient-to-r from-transparent via-[#C7A85F]/60 to-transparent" />
          <p className="mt-5 text-[9px] font-semibold uppercase tracking-[0.38em] text-white/42">Inteligencia - Estrategia - Resultado</p>
          <h2 className="mt-7 max-w-[260px] text-[26px] font-black uppercase leading-[1.05] tracking-[-0.045em] text-white">
            Inteligencia que <span className="text-[#D6B66C]">transforma</span> o mercado
          </h2>
          <p className="mt-4 max-w-[250px] text-[13px] leading-6 text-white/50">
            Uma plataforma premium para analisar, filtrar e executar decisoes com mais clareza.
          </p>
        </div>

        <div className="relative mt-8 grid grid-cols-1 gap-2.5">
          {features.map((feature) => (
            <div key={feature.title} className="rounded-2xl border border-white/[0.075] bg-black/18 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.045)]">
              <div className="flex items-start gap-3">
                <feature.icon size={16} className="mt-0.5 shrink-0 text-[#C7A85F]" />
                <div>
                  <h3 className="text-[10px] font-black uppercase tracking-[0.16em] text-white/88">{feature.title}</h3>
                  <p className="mt-1.5 text-[11px] leading-5 text-white/42">{feature.text}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="relative mt-auto overflow-hidden rounded-2xl border border-[#D6B66C]/18 bg-[#D6B66C]/[0.055] p-4">
          <div className="absolute -right-8 -top-8 h-24 w-24 rounded-full bg-[#D6B66C]/20 blur-2xl" />
          <p className="text-[9px] font-black uppercase tracking-[0.28em] text-[#D6B66C]">Plano - Execute - Evolua</p>
          <p className="mt-2.5 text-[13px] font-semibold leading-6 text-white/64">
            Mente forte. Estrategia afiada. Resultados extraordinarios.
          </p>
        </div>
      </div>
    </aside>
  );
};

const AndrosExecutiveStrip = ({ activeTab, isLive, isAdmin, user }) => {
  const [data, setData] = useState<MarketOverview | null>(null);

  useEffect(() => {
    fetchMarketOverview().then(setData).catch(console.error);
    const timer = setInterval(() => {
      fetchMarketOverview().then(setData).catch(console.error);
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  const sentimentAdapter = {
    fearGreedIndex: data?.fearGreed || 50,
    fearGreedLabel: data?.fearGreed && data.fearGreed > 50 ? "Ganância" : "Medo",
    btcDominance: data?.btcDominance || 0,
    totalMarketCap: data?.marketCap || 0,
    total24hVolume: data?.volume24h || 0,
    topGainers: data?.topGainers?.length || 0,
    topLosers: data?.topLosers?.length || 0,
    longShortRatio: data?.longShortRatio ?? 0,
  };

  return (
    <div className="w-full mt-4">
      <MetricsGrid
        sentiment={sentimentAdapter}
        proMode={true}
        fundingRate={data?.fundingRate}
        openInterest={data?.openInterest}
        longShortRatio={data?.longShortRatio}
      />
    </div>
  );
};

const SEGMENT_SUGGESTIONS: Record<string, string[]> = {
  crypto: [
    "BTC/USDT", "ETH/USDT", "BNB/USDT", "SOL/USDT", "XRP/USDT",
    "ADA/USDT", "AVAX/USDT", "DOT/USDT", "MATIC/USDT", "LINK/USDT",
    "UNI/USDT", "LTC/USDT", "ATOM/USDT", "NEAR/USDT", "APT/USDT",
    "ARB/USDT", "OP/USDT", "SUI/USDT", "DOGE/USDT", "SHIB/USDT"
  ],
  forex: [
    "EUR/USD", "GBP/USD", "USD/JPY", "AUD/USD", "USD/CAD", "USD/CHF", "NZD/USD",
    "EUR/GBP", "EUR/JPY", "GBP/JPY", "AUD/JPY", "CAD/JPY", "CHF/JPY", "EUR/AUD",
    "EUR/CAD", "EUR/CHF", "GBP/AUD", "GBP/CAD", "GBP/CHF", "AUD/CAD", "AUD/CHF"
  ],
  stock: [
    "AAPL", "MSFT", "GOOG", "AMZN", "TSLA", "NVDA", "META", "NFLX", "DIS",
    "AMD", "INTC", "PYPL", "COIN", "BABA", "PETR4", "VALE3", "ITUB4", "BBDC4", 
    "ABEV3", "BBAS3", "WEGE3", "MGLU3", "RENT3", "ITSAS4", "SUZB3", "GGBR4"
  ],
  commodity: [
    "GOLD", "SILVER", "OIL", "BRENT", "NATURAL_GAS", "COPPER", "PLATINUM"
  ]
};

const Index = () => {
  const { user, isAuthenticated, logout, setUser, isAdmin, refreshProfile } = useAuth();
  const { t } = useI18n();
  const { theme, setTheme } = useTheme();

  const [activeTab, setActiveTab] = useLocalStorage("andros_mobile_active_tab_v1", "overview");
  const [homeMode, setHomeMode] = useLocalStorage<AndrosHomeMode>("andros_home_presentation_v1", "macro");
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const { marketType, setMarketType } = useCryptoMarket(isAdmin);
  const marketRoleEpoch = useMarketRoleEpoch(isAdmin, user?.id || user?.email || null, isAuthenticated);
  const listenerRoleEpoch = marketRoleEpoch.current.epoch;
  const [scanMode, setScanMode] = useState<'safe' | 'aggressive'>('safe');
  const [searchQuery, setSearchQuery] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<CryptoAsset | null>(null);
  const [scanResults, setScanResults] = useState<CryptoAsset[] | null>(null);
  const [isScanModalOpen, setIsScanModalOpen] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [cryptoSymbols, setCryptoSymbols] = useState<string[]>([]);
  const [liveAsset, setLiveAsset] = useState<MarketNavigationAsset | null>(null);
  const [newsAsset, setNewsAsset] = useState<string | null>(null);
  const [scanProgress, setScanProgress] = useState(0);
  const [currentScanSymbol, setCurrentScanSymbol] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  // Manual analysis state
  const [isManualAnalysisOpen, setIsManualAnalysisOpen] = useState(false);
  const [isManualAnalysisFast, setIsManualAnalysisFast] = useState(false);
  const [lastAnalyzedSymbol, setLastAnalyzedSymbol] = useState("");
  const [pendingManualResult, setPendingManualResult] = useState<CryptoAsset | null>(null);
  const [manualContext, setManualContext] = useState<{ market: SupportedMarketType; timeframe?: string }>({ market: 'spot' });
  const manualAbortRef = useRef<AbortController | null>(null);
  const scanDetailReturnTabRef = useRef<string | null>(null);
  useEffect(() => () => { manualAbortRef.current?.abort(); }, []);

  const [showUpgrade, setShowUpgrade] = useState(false);
  const [isPricingOpen, setIsPricingOpen] = useState(false);
  const [isAccountPlanOpen, setIsAccountPlanOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [isBotActive, setIsBotActive] = useState(false);
  const [nexusTab, setNexusTab] = useState('radar');
  const [radarWideShell, setRadarWideShell] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px) and (max-width: 1024px)');
    const update = () => setRadarWideShell(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const compactRadar = activeTab === 'nexus' && radarWideShell;
  const [radarActivating, setRadarActivating] = useState(false);

  const activateRadar = async () => {
    if (radarActivating || user?.alphaRadarEnabled) return;
    setRadarActivating(true);
    try {
      await authApi.toggleAlphaRadar(true);
      await refreshProfile();
      setNexusTab('radar');
      toast.success('Solicitação enviada. Confira o estado do Radar.');
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, 'Não foi possível habilitar o Radar.'));
    } finally {
      setRadarActivating(false);
    }
  };

  const onboardingKey = `alpha_spark_onboarding_v1_${user?.email || 'anonymous'}`;

  useEffect(() => {
    const loadCryptoSymbols = async () => {
      try {
        const response = await fetch(`${getApiBaseUrl()}/market/exchange-info?market=spot`, {
          headers: { 'Bypass-Tunnel-Reminder': 'true' }
        });
        if (response.ok) {
          const json = await response.json();
          const exchangeSymbols: Array<{ base: string; quote: string }> = json.data?.symbols || [];
          const symbolsData = exchangeSymbols
            .filter((s) => s.quote === 'USDT')
            .map((s) => `${s.base}/${s.quote}`);
          if (symbolsData.length > 0) {
            setCryptoSymbols(symbolsData);
          }
        }
      } catch (err) {
        console.warn("Falha ao carregar símbolos dinâmicos para autocomplete:", err);
      }
    };
    void loadCryptoSymbols();
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !user?.email) return;
    if (user?.onboardingCompleted) {
      localStorage.setItem(onboardingKey, 'done');
      return;
    }
    if (localStorage.getItem(onboardingKey) === 'done') return;
    const timer = window.setTimeout(() => setIsOnboardingOpen(true), 500);
    return () => window.clearTimeout(timer);
  }, [isAuthenticated, user?.email, onboardingKey]);

  const closeOnboarding = useCallback((preferences: Record<string, unknown> = {}) => {
    localStorage.setItem(onboardingKey, 'done');
    setUser((current) => current ? { ...current, onboardingCompleted: true } : current);
    authApi.completeOnboarding(preferences).catch((error) => {
      console.warn("Nao foi possivel salvar onboarding no backend.", error);
    });
    setIsOnboardingOpen(false);
  }, [onboardingKey, setUser]);

  const completeOnboarding = useCallback((result: { tab: string; marketType: 'spot' | 'futures'; scanMode: 'safe' | 'aggressive' }) => {
    setActiveTab(result.tab);
    setMarketType(result.marketType);
    setScanMode(result.scanMode);
    closeOnboarding(result);
  }, [closeOnboarding, setMarketType]);

  useEffect(() => {
    if (!isAdmin) return;
    const checkBotStatus = async () => {
      try {
        const res = await authFetch('/api/bot/status');
        const data = await res.json();
        if (data.success) setIsBotActive(data.active);
      } catch (e) {
        console.error("Erro ao checar status do Nexus", e);
      }
    };
    checkBotStatus();
  }, [isAdmin]);

  useEffect(() => {
    if (activeTab === 'market-intelligence') {
      setActiveTab('signals');
    }
  }, [activeTab]);

  // Verificar pagamento Stripe no retorno
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('session_id');
    const payment = params.get('payment');

    if (payment === 'success' && sessionId) {
      toast.loading("Verificando pagamento...", { id: 'stripe-verify' });
      
      authFetch(`${getApiBaseUrl()}/stripe/verify-session?session_id=${sessionId}`)
        .then(res => res.json())
        .then(data => {
          if (data.success && data.data?.status === 'paid') {
            // Atualizar o plano e créditos do usuário no contexto
            if (data.data?.user) {
              const updatedUser = data.data.user;
              setUser((prev) => ({
                ...prev,
                plano: updatedUser.plano || prev?.plano,
                creditBalance: updatedUser.creditBalance ?? prev?.creditBalance
              }));
            }
            toast.success("Pagamento confirmado! Benefícios liberados.", { id: 'stripe-verify', duration: 5000 });
            // Limpa a URL sem recarregar a página
            window.history.replaceState({}, '', window.location.pathname);
          } else {
            toast.error("O pagamento ainda não foi processado ou falhou.", { id: 'stripe-verify' });
          }
        })
        .catch(err => {
          toast.error("Erro ao verificar pagamento.", { id: 'stripe-verify' });
        });
    } else if (payment === 'canceled') {
      toast.error("Pagamento cancelado.");
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);
  const aiBrainRef = useRef<AIBrainHandle>(null);
  const scanTransportRef = useRef<'ws' | 'http' | null>(null);
  const httpScanAbortRef = useRef<AbortController | null>(null);
  const httpScanCancelledRef = useRef(false);
  const previousMarketRoleEpochRef = useRef(marketRoleEpoch.current.epoch);
  useLayoutEffect(() => {
    if (previousMarketRoleEpochRef.current !== marketRoleEpoch.current.epoch) {
      manualAbortRef.current?.abort();
      manualAbortRef.current = null;
      httpScanAbortRef.current?.abort();
      httpScanAbortRef.current = null;
      scanTransportRef.current = null;
      scanDetailReturnTabRef.current = null;
      setIsSearching(false);
      setIsScanning(false);
      setIsManualAnalysisOpen(false);
      setIsScanModalOpen(false);
      setPendingManualResult(null);
      setSelectedAsset(null);
      setScanResults(null);
      setScanNotice(null);
    }
    previousMarketRoleEpochRef.current = marketRoleEpoch.current.epoch;
  }, [isAdmin, isAuthenticated, marketRoleEpoch, user?.id, user?.email]);
  const isMobile = useIsMobile();

  // Carousel for mobile swipe between assets
  const [emblaRef, emblaApi] = useEmblaCarousel({ 
    loop: false, 
    skipSnaps: false,
  });

  // Sync Carousel with selected asset
  useEffect(() => {
    if (emblaApi && selectedAsset && scanResults) {
      const index = scanResults.findIndex(a => a.symbol === selectedAsset.symbol);
      if (index !== -1) emblaApi.scrollTo(index);
    }
  }, [emblaApi, selectedAsset, scanResults]);

  // Sync selected asset with Carousel index
  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => {
      const index = emblaApi.selectedScrollSnap();
      if (scanResults && scanResults[index]) {
        setSelectedAsset(scanResults[index]);
      }
    };
    emblaApi.on('select', onSelect);
    return () => { emblaApi.off('select', onSelect); };
  }, [emblaApi, scanResults]);

  useEffect(() => {
    const handleOpenPricing = () => setIsPricingOpen(true);
    window.addEventListener('open-pricing-modal', handleOpenPricing);
    return () => window.removeEventListener('open-pricing-modal', handleOpenPricing);
  }, []);

  const { isLive, send: sendWS } = useWebSocket<Partial<CryptoAsset> & { status?: string; detail?: string; stats?: ScanStats; results?: CryptoAsset[]; signals?: number }>({
    url: getWsUrl(),
    connectionScope: listenerRoleEpoch,
    onMessage: (msg) => {
      if (['SCAN_UPDATE', 'SCAN_RESULT', 'SCAN_COMPLETE'].includes(msg.type) &&
          !canAcceptSharedScan(marketRoleEpoch.current, listenerRoleEpoch)) return;
      // 📡 Processamento de Sinais de Varredura via WebSocket
      switch (msg.type) {
        case 'AUTH_REQUIRED':
          setIsScanning(false);
          setScanProgress(0);
          setScanNotice('Não foi possível iniciar a análise. Entre novamente na sua conta.');
          toast.error('Não foi possível iniciar a análise. Entre novamente na sua conta e tente de novo.');
          break;

        case 'SCAN_UPDATE':
          if (msg.data?.status === 'ERRO') {
            setIsScanning(false);
            setScanProgress(0);
            setScanNotice('Não foi possível concluir a análise. Tente novamente.');
            toast.error('Não foi possível concluir a análise agora. Tente novamente em instantes.');
          } else if (msg.data?.status === 'CANCELADO') {
            setIsScanning(false);
            setScanProgress(0);
            setScanNotice('O servidor informou que a análise foi cancelada. Resultados parciais não são uma conclusão da rodada.');
            toast.info('O servidor informou uma interrupção na varredura compartilhada.');
          }
          if (['RADAR', 'PROGRESSO', 'INDICADORES', 'DADOS', 'ALPHA', 'SETUP', 'ENTRY', 'EXECUTABLE'].includes(msg.data?.status)) {
            setIsScanning(true);
          }
          if (msg.data?.status === 'PROGRESSO') {
            const stats = msg.data.stats;
            if (stats && stats.total > 0) {
              const calc = typeof stats.progressPercent === 'number'
                ? Math.round(stats.progressPercent)
                : Math.round((stats.analyzed / stats.total) * 100);
              setScanProgress(calc);
            }
          }
          if (msg.data?.symbol) setCurrentScanSymbol(msg.data.symbol);
          break;

        case 'SCAN_RESULT':
          if (msg.data) {
            try {
              const normalizedAsset = normalizeCryptoAsset(msg.data);
              setScanResults(prev => {
                const results = prev || [];
                const exists = results.find(a => a.symbol === normalizedAsset.symbol);
                if (exists) return results.map(a => a.symbol === normalizedAsset.symbol ? normalizedAsset : a);
                return [normalizedAsset, ...results];
              });
            } catch (err) {
              console.error("Falha ao preparar resultado da varredura:", err);
            }
          }
          break;

        case 'SCAN_COMPLETE':
          setIsScanning(false);
          if (msg.data?.detail === 'Varredura interrompida pelo usuario.') {
            setScanProgress(0);
            setScanNotice('A interrupção foi informada pelo servidor. Resultados parciais não são uma conclusão da rodada.');
            toast.info('O servidor informou que a varredura foi interrompida.');
            break;
          }
          setScanProgress(100);
          if (Array.isArray(msg.data?.results)) {
            const normalizedResults = msg.data.results.map(normalizeCryptoAsset);
            setScanResults(normalizedResults);
            if (normalizedResults.length > 0) {
              toast.success(`Atualização compartilhada: ${normalizedResults.length} ${normalizedResults.length === 1 ? 'ativo disponível' : 'ativos disponíveis'} para revisar.`);
            } else {
              toast.info('A atualização compartilhada não trouxe ativos para revisão.');
            }
            break;
          }
          if (Number(msg.data?.signals || 0) > 0) {
            toast.success(`Atualização compartilhada: ${Number(msg.data.signals)} ${Number(msg.data.signals) === 1 ? 'ativo disponível' : 'ativos disponíveis'} para revisar.`);
          } else {
            setScanResults([]);
            toast.info('A atualização compartilhada não trouxe ativos para revisão.');
          }
          break;
      }
    }
  });

  // ===== VARREDURA AUTOMÁTICA =====
  const handleScan = useCallback(async () => {
    if (httpScanAbortRef.current) {
      httpScanCancelledRef.current = true;
      httpScanAbortRef.current.abort();
    }
    scanTransportRef.current = null;
    httpScanCancelledRef.current = false;
    httpScanAbortRef.current = null;
    setScanResults([]);
    setScanProgress(0);
    setCurrentScanSymbol(null);
    setScanNotice(null);
    setIsScanModalOpen(true);
    setIsScanning(true);

    if (isAdmin && isLive) {
      scanTransportRef.current = 'ws';
      sendWS({ type: 'SUBSCRIBE', data: { channel: 'scans' } });
      sendWS({
        type: 'START_SCAN',
        data: {
          options: {
            market: marketType,
            mode: scanMode,
            scanScope: 'fast_discovery',
            executeNexus: false
          }
        }
      });
      return;
    }

    // A varredura pública é autenticada e executada sob demanda.
    scanTransportRef.current = 'http';
    const controller = new AbortController();
    const requestRoleEpoch = marketRoleEpoch.current.epoch;
    httpScanAbortRef.current = controller;

    try {
      const results = await fetchMarketScan(marketType, scanMode, { signal: controller.signal });
      if (httpScanAbortRef.current !== controller || marketRoleEpoch.current.epoch !== requestRoleEpoch) return;
      const scanStats = results.__scanStats || {};
      void refreshProfile();
      setScanProgress(scanStats.running === true ? 0 : 100);
      if (scanStats.running === true) setScanNotice('A varredura continua em andamento; os resultados mostrados são recentes e podem ser parciais.');
      if (results && results.length > 0) {
        setScanResults(results);
        if (scanStats.radarOnly) {
          toast.info(`Radar atualizado. ${results.length} ${results.length === 1 ? 'ativo permanece' : 'ativos permanecem'} em observação; ainda sem entrada validada.`);
        } else if (scanStats.running === true) {
          toast.info("A varredura continua em andamento. Estes são os resultados recentes disponíveis.");
        } else {
          toast.success(`Análise concluída. ${results.length} ${results.length === 1 ? 'ativo encontrado' : 'ativos encontrados'} para revisar.`);
        }
      } else {
        setScanResults([]);
        toast.info(scanStats.running === true ? 'A varredura continua em andamento; ainda não há resultados disponíveis.' : 'Nenhuma oportunidade passou pelos critérios nesta rodada. Esperar também é uma decisão de gestão de risco.');
      }
    } catch (err: unknown) {
      if (httpScanAbortRef.current !== controller || marketRoleEpoch.current.epoch !== requestRoleEpoch) return;
      if (err instanceof Error && err.name === 'AbortError') {
        const message = httpScanCancelledRef.current
          ? 'Varredura cancelada pelo usuário.'
          : 'Tempo limite da varredura atingido. Tente novamente em alguns segundos.';
        if (!httpScanCancelledRef.current) {
          setScanNotice('Tempo limite atingido. A conclusão no servidor não foi confirmada.');
          toast.error(message);
        }
      } else {
        setScanNotice('Não foi possível concluir a análise. Tente novamente.');
        toast.error(getUserFacingErrorMessage(err, "Não foi possível concluir a análise agora. Tente novamente em instantes."));
      }
    } finally {
      if (httpScanAbortRef.current === controller) {
        httpScanAbortRef.current = null;
        scanTransportRef.current = null;
        setIsScanning(false);
      }
    }
  }, [marketType, marketRoleEpoch, scanMode, refreshProfile, isAdmin, isLive, sendWS]);

  const handleCancelScan = useCallback(() => {
    if (scanTransportRef.current === 'http') {
      httpScanCancelledRef.current = true;
      httpScanAbortRef.current?.abort();
      toast.info('Solicitação de interrupção enviada; a conclusão no servidor não foi confirmada.');
    } else if (scanTransportRef.current === 'ws' && isAdmin) {
      if (!window.confirm('A varredura é compartilhada. Interromper pode afetar outro ciclo em andamento. Deseja solicitar a parada?')) return;
      sendWS({ type: 'STOP_SCAN' });
      toast.info('Solicitação de interrupção enviada; aguardando resposta do servidor.');
    }
    setIsScanning(false);
    setIsScanModalOpen(false);
  }, [isAdmin, sendWS]);

  // ===== BUSCA MANUAL =====
  // Função para disparar análise manual de qualquer lugar (ex: lista de ganhadores)
  const triggerManualAnalysis = useCallback(async (
    symbol: string,
    options: { source?: 'radar' | 'manual' | 'live'; timeframe?: string; marketType?: 'spot' | 'futures' } = {}
  ) => {
    const cleanSymbol = symbol.trim().toUpperCase();
    if (!cleanSymbol) return;
    if (manualAbortRef.current) {
      toast.info('Uma análise já está em andamento. Aguarde ou cancele antes de iniciar outra.');
      return;
    }
    const activeSegment = user?.activeSegment || 'crypto';
    const targetMarket = ['forex', 'stock', 'commodity'].includes(activeSegment)
      ? activeSegment as SupportedMarketType
      : allowedCryptoMarket(options.marketType || marketType, isAdmin);
    if (!targetMarket) {
      toast.info('A análise de Futuros está disponível apenas para administradores.');
      return;
    }
    scanDetailReturnTabRef.current = null;
    const controller = new AbortController();
    const requestRoleEpoch = marketRoleEpoch.current.epoch;
    manualAbortRef.current = controller;
    setManualContext({ market: targetMarket, timeframe: options.timeframe });

    // No mobile, o detalhe da análise vive em uma aba própria. Trocar a aba
    // antes da requisição evita concluir a busca fora da área que renderiza o resultado.
    if (isMobile) {
      setActiveTab('manual-analysis');
    }

    setLastAnalyzedSymbol(cleanSymbol);
    setIsManualAnalysisFast(options.source === 'radar');
    setIsSearching(true);
    setIsManualAnalysisOpen(true);
    setPendingManualResult(null);
    try {
      const found = await fetchAssetAnalysis(cleanSymbol, targetMarket, { ...options, signal: controller.signal });
      if (controller.signal.aborted || manualAbortRef.current !== controller || marketRoleEpoch.current.epoch !== requestRoleEpoch) return;
      void refreshProfile();
      if (found) {
        setPendingManualResult(found);
        // ✅ FIX: informar usuário quando análise retorna mas sem sinal de entrada
        if (found.signal === 'NO_TRADE' || found.rawSignal === 'NO_TRADE') {
          toast.info(`${symbol.toUpperCase()} analisado. ${getUserFacingDecisionReason(found.reason, 'Ainda não há confirmação suficiente para uma entrada.')}`);
        }
      } else {
        setIsManualAnalysisOpen(false);
        toast.error(`Ativo "${symbol.toUpperCase()}" não encontrado ou sem dados suficientes para análise.`);
      }
    } catch (err: unknown) {
      if (controller.signal.aborted || manualAbortRef.current !== controller || marketRoleEpoch.current.epoch !== requestRoleEpoch) return;
      setIsManualAnalysisOpen(false);
      toast.error(getUserFacingErrorMessage(err, `Não foi possível analisar ${symbol.toUpperCase()} agora. Confira o ativo e tente novamente.`));
    } finally {
      if (manualAbortRef.current === controller) { manualAbortRef.current = null; setIsSearching(false); }
    }
  }, [isAdmin, isMobile, marketRoleEpoch, marketType, refreshProfile, setActiveTab, user]);

  const handleSegmentChange = useCallback(async (segment: 'crypto' | 'forex' | 'stock' | 'commodity') => {
    try {
      if (!isAuthenticated) {
        toast.error("Você precisa estar logado para alterar o segmento de mercado.");
        return;
      }
      toast.loading("Alterando mercado ativo...", { id: 'segment-change' });
      await authApi.updateActiveSegment(segment);
      setUser((prev) => prev ? { ...prev, activeSegment: segment } : prev);
      toast.success(`Mercado ativo alterado para ${segment.toUpperCase()}!`, { id: 'segment-change' });
    } catch (err: unknown) {
      toast.error(getUserFacingErrorMessage(err, "Não foi possível alterar o mercado. Tente novamente."), { id: 'segment-change' });
    }
  }, [isAuthenticated, setUser]);

  const handleSearch = useCallback(() => {
    if (!searchQuery.trim()) return;
    triggerManualAnalysis(searchQuery);
  }, [searchQuery, triggerManualAnalysis]);

  const handleOpenScanOpportunity = useCallback((asset: CryptoAsset) => {
    scanDetailReturnTabRef.current = openScanOpportunity(asset, {
      activeTab: String(activeTab),
      isMobile,
      setSelectedAsset,
      setActiveTab,
    });
  }, [activeTab, isMobile, setActiveTab]);

  const handleDetailBack = useCallback(() => {
    setSelectedAsset(null);
    const returnTab = scanDetailReturnTabRef.current;
    scanDetailReturnTabRef.current = null;
    if (isMobile && returnTab) setActiveTab(returnTab);
  }, [isMobile, setActiveTab]);

  // Quando animação de análise manual termina → mostra o resultado real
  const handleManualAnalysisComplete = useCallback(() => {
    setIsManualAnalysisOpen(false);
    setIsManualAnalysisFast(false);
    if (pendingManualResult) {
      setSelectedAsset(pendingManualResult);
      if (isMobile) {
        setActiveTab('manual-analysis');
      }
      setPendingManualResult(null);
    }
  }, [isMobile, pendingManualResult, setActiveTab]);

  const handleManualAnalysisCancel = useCallback(() => {
    if (!window.confirm('Interromper a solicitação no navegador? O servidor ainda pode concluir a análise e aplicar créditos.')) return;
    manualAbortRef.current?.abort();
    manualAbortRef.current = null;
    setIsSearching(false);
    setIsManualAnalysisOpen(false);
    setPendingManualResult(null);
    toast.info('Solicitação interrompida no navegador. O servidor ainda pode processá-la e aplicar créditos.');
  }, []);

  // Escuta o botão voltar físico do Android e trata navegação
  useEffect(() => {
    const handleBackButton = () => {
      if (isScanModalOpen) {
        handleCancelScan();
      } else if (isManualAnalysisOpen) {
        handleManualAnalysisCancel();
      } else if (isPricingOpen) {
        setIsPricingOpen(false);
      } else if (isAccountPlanOpen) {
        setIsAccountPlanOpen(false);
      } else if (isOnboardingOpen) {
        setIsOnboardingOpen(false);
      } else if (isMoreMenuOpen) {
        setIsMoreMenuOpen(false);
      } else if (selectedAsset) {
        handleDetailBack();
      } else {
        // Se estiver na tela principal e sem modais, minimiza ou fecha o app
        import("@capacitor/app").then(({ App }) => {
          App.exitApp();
        }).catch(() => {});
      }
    };

    window.addEventListener("android-back-button", handleBackButton);
    return () => window.removeEventListener("android-back-button", handleBackButton);
  }, [
    selectedAsset,
    isScanModalOpen,
    isManualAnalysisOpen,
    isPricingOpen,
    isAccountPlanOpen,
    isOnboardingOpen,
    isMoreMenuOpen,
    handleCancelScan,
    handleManualAnalysisCancel,
    handleDetailBack
  ]);

  if (selectedAsset && !isMobile) {
    return (
      <div className="min-h-screen bg-[#050609] px-4 py-5 text-white md:px-6 md:py-7">
        <div className="mx-auto w-full max-w-[1240px]">
          <CoinDetailView 
            asset={selectedAsset} 
            onBack={handleDetailBack}
            onOpenRadar={() => { scanDetailReturnTabRef.current = null; setSelectedAsset(null); setActiveTab('radar'); }}
            onOpenPricing={() => { setIsPricingOpen(true); setIsMoreMenuOpen(false); }}
            onSimulate={() => aiBrainRef.current?.setTab("simulador")}
            onOpenAssistant={() => aiBrainRef.current?.open()}
          />
        </div>
        <AIBrain ref={aiBrainRef} asset={selectedAsset} hideLauncher />
      </div>
    );
  }

  return (
    <div className={cn("min-h-screen text-white selection:bg-[#C7A85F]/25 no-select relative overflow-x-hidden", selectedAsset && isMobile ? "bg-[#050609] pb-0" : activeTab === 'overview' ? "andros-home-shell pb-20" : activeTab === 'signals' ? "andros-signal-center-shell" : activeTab === 'nexus' ? "bg-[#030809] pb-20" : "bg-[radial-gradient(circle_at_18%_10%,rgba(255,255,255,0.055),transparent_30%),radial-gradient(circle_at_86%_8%,rgba(199,168,95,0.075),transparent_28%),linear-gradient(135deg,#020304_0%,#090B10_44%,#050608_100%)] pb-20", isMobile && "andros-apk-shell", compactRadar && "radar-wide-reference")}>
      {!selectedAsset && activeTab !== 'overview' && activeTab !== 'live' && activeTab !== 'signals' && activeTab !== 'nexus' && <MarketTicker />}
      {/* 🌐 Futuristic World Map background — rotates per active tab */}
      {!selectedAsset && activeTab !== 'overview' && activeTab !== 'live' && activeTab !== 'signals' && activeTab !== 'nexus' && <TechWorldMap
        rotationIndex={['overview','signals','nexus','live','analysis','ico','news'].indexOf(activeTab)}
        total={7}
      />}
      {/* Institutional ambient light */}
      {!selectedAsset && activeTab !== 'overview' && activeTab !== 'live' && activeTab !== 'signals' && activeTab !== 'nexus' && <>
        <div className="absolute top-0 left-1/4 w-[600px] h-[400px] bg-white/[0.025] blur-[150px] rounded-full pointer-events-none z-0" />
        <div className="absolute top-[18%] right-0 w-[460px] h-[620px] bg-[#C7A85F]/7 blur-[180px] rounded-full pointer-events-none z-0" />
        <div className="absolute top-[62%] left-0 w-[520px] h-[520px] bg-[#68717D]/7 blur-[180px] rounded-full pointer-events-none z-0" />
      </>}

      <div className={cn("relative z-10 flex w-full max-w-none gap-4 px-0 py-0 md:gap-5 md:px-4 md:py-4 xl:px-6 xl:py-5", (isMobile || compactRadar) && "block !px-0 !py-0")}>
        {activeTab !== 'overview' && activeTab !== 'signals' && !compactRadar && (activeTab !== 'live' || !isMobile) && <AndrosBrandRail />}
        <div className={cn("min-w-0 flex-1 overflow-hidden bg-[#020305]/96 shadow-[0_34px_100px_rgba(0,0,0,0.68)] backdrop-blur-2xl md:border border-white/[0.075]", (isMobile || compactRadar) && "!bg-transparent !border-0 !shadow-none")}>

      {activeTab === 'live' || activeTab === 'overview' && !selectedAsset ? null : (isMobile || compactRadar) && !selectedAsset ? (
        <header className={cn("border-b border-white/[0.06] bg-[#020305]/98 backdrop-blur-2xl sticky top-0 z-50 py-3 px-4 flex items-center justify-between pt-safe", activeTab === 'nexus' && 'radar-header', compactRadar && "radar-wide-header")}>
          {/* Logo Andros */}
          <div className="flex items-center gap-2 select-none">
            <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-[#FFE57F] to-[#8C6D0F] p-1 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 100 100" className="w-full h-full text-black fill-current">
                <path d="M50,15 L18,72 L36,72 L46,62 L38,62 L48,32 Z" />
                <path d="M52,22 L82,72 L62,72 L54,62 L62,62 L52,42 Z" />
              </svg>
            </div>
            <span className="font-heading font-black text-base tracking-widest text-white">ANDROS</span>
          </div>

          {/* Créditos e Perfil */}
          <div className="flex items-center gap-3">
            {isAuthenticated && (
              <button 
                onClick={() => setIsAccountPlanOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/10 hover:bg-white/[0.08] transition-colors"
              >
                {isAdmin && activeTab === 'nexus' ? <Crown size={14} className="text-[#C7A85F]" /> : <Zap size={12} className="text-[#C7A85F]" />}
                <span className="text-xs font-black text-white">
                  {isAdmin ? "ADMIN" : (user?.creditBalance ?? 0)}
                </span>
              </button>
            )}
            
            <button 
              onClick={() => setIsAccountPlanOpen(true)}
              className="w-8 h-8 rounded-full border border-white/10 overflow-hidden bg-white/5 flex items-center justify-center text-[10px] font-black text-white hover:border-white/20 active:scale-95 transition-all"
            >
              {isAdmin ? 'AD' : (user?.displayName || user?.email || 'U').substring(0, 2).toUpperCase()}
            </button>
          </div>
        </header>
      ) : !isMobile ? (
        <header className="border-b border-white/[0.075] bg-[#020305]/96 backdrop-blur-2xl sticky top-0 z-50 py-2.5 md:py-3.5 relative pt-safe">
          {/* Top gradient line */}
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />
          <div className="w-full max-w-none px-4 md:px-6 lg:px-8 flex items-center justify-between">
            
            {/* Logo & Status Left Section */}
            <div className="flex items-center gap-2 md:gap-4">
              <div className="space-y-0.5 md:space-y-1">
                <style dangerouslySetInnerHTML={{__html: `
                  @keyframes textShine {
                    0% { background-position: 200% 0; }
                    100% { background-position: -200% 0; }
                  }
                  .shimmer-text-andros {
                    background: linear-gradient(120deg, #ffffff 40%, #00e5ff 50%, #ffffff 60%);
                    background-size: 200% auto;
                    -webkit-background-clip: text;
                    -webkit-text-fill-color: transparent;
                    animation: textShine 4s linear infinite;
                  }
                  .shimmer-text-sub {
                    background: linear-gradient(120deg, rgba(255,255,255,0.4) 40%, #00e5ff 50%, rgba(255,255,255,0.4) 60%);
                    background-size: 200% auto;
                    -webkit-background-clip: text;
                    -webkit-text-fill-color: transparent;
                    animation: textShine 4s linear infinite;
                  }
                `}} />
                <h1 className="font-heading uppercase leading-none select-none flex items-baseline gap-1.5 md:gap-2">
                  <span className="shimmer-text-andros text-sm xs:text-base md:text-2xl font-black tracking-tightest drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                    ANDROS
                  </span>
                  <span className="shimmer-text-sub text-[10px] xs:text-[12px] md:text-lg font-bold tracking-tight">
                    AI Market Intelligence
                  </span>
                </h1>
                <div className="flex items-center gap-2">
                   <div className="flex items-center gap-1.5 px-1.5 md:px-2 py-0.5 rounded-md bg-black/45 border border-white/10">
                      <div className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-primary' : 'bg-amber-400'} animate-pulse`} />
                      <span className={`text-[8px] md:text-[10px] font-black uppercase tracking-widest ${isLive ? 'text-primary' : 'text-amber-400'}`}>
                        {isLive ? t("ai_active_status") : t("http_mode")}
                      </span>
                   </div>
                </div>
              </div>
            </div>

            {/* Action Right Section */}
            <div className="flex items-center gap-2 md:gap-5">
                 <div className="flex items-center gap-1.5 md:gap-2 pr-0 sm:pr-5 border-0 sm:border-r border-white/[0.075]">
                    {isAuthenticated && (
                      <>
                        {/* Badge do plano atual */}
                        {(() => {
                          const rawPlano = user?.plano?.toUpperCase() || 'FREE';
                          // Admin usa "premium" internamente, mas exibe como ULTRA
                          const plano = rawPlano === 'PREMIUM' ? 'ULTRA' : rawPlano;
                          const planStyles: Record<string, string> = {
                            'FREE': 'bg-gray-500/10 border-gray-500/30 text-gray-400',
                            'PLUS': 'bg-white/[0.055] border-white/10 text-white/75',
                            'PRO': 'bg-[#C7A85F]/10 border-[#C7A85F]/25 text-[#D6B66C]',
                            'ULTRA': 'bg-[#C7A85F]/12 border-[#C7A85F]/30 text-[#D6B66C]',
                          };
                          const planIcons: Record<string, React.ReactNode> = {
                            'FREE': null,
                            'PLUS': <Zap size={12} />,
                            'PRO': <Star size={12} className="fill-current" />,
                            'ULTRA': <Crown size={12} />,
                          };
                          return (
                            <button title="Meu plano" onClick={() => setIsAccountPlanOpen(true)} className={`flex items-center gap-1 px-2 md:px-2.5 py-0.5 md:py-1 rounded-full border transition hover:brightness-125 ${planStyles[plano] || planStyles['FREE']}`}>
                              {planIcons[plano]}
                              <span className="text-[9px] md:text-[10px] font-black uppercase tracking-widest">{plano}</span>
                            </button>
                          );
                        })()}
                        <button title="Upgrade" onClick={() => setIsPricingOpen(true)} className="hidden sm:flex items-center gap-1 md:gap-2 mr-1 md:mr-2 px-2 md:px-3 py-1 md:py-1.5 rounded-full bg-[#C7A85F]/15 border border-[#C7A85F]/35 hover:border-[#D6B66C]/70 transition-colors group">
                          <Crown size={14} className="text-amber-400 group-hover:scale-110 transition-transform" />
                          <span className="text-[10px] md:text-[11px] font-black text-amber-400">UPGRADE</span>
                        </button>
                        <button title="Meu plano e créditos" onClick={() => setIsAccountPlanOpen(true)} className="hidden md:flex items-center gap-2 mr-2 px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/15 hover:bg-white/[0.12] hover:border-white/30 transition-colors group">
                           <Zap size={14} className="text-white/55 group-hover:scale-110 transition-transform" />
                           <span className="text-[11px] font-black text-white">{isAdmin ? "INCLUÍDO" : (user?.creditBalance ?? 0)} <span className="text-white/38">{isAdmin ? "ADMIN" : "SPARK CREDITS"}</span></span>
                        </button>
                      </>
                    )}
                    {!isMobile && (
                      <LanguageSelector />
                    )}
                    
                    <button 
                      title="Alternar tema claro/escuro" 
                      onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} 
                      className="p-2 md:p-2.5 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] hover:border-white/30 transition-all text-white/50 hover:text-white"
                    >
                      {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
                    </button>
                    
                    <button title="Guia rápido" onClick={() => setIsOnboardingOpen(true)} className="hidden sm:block p-2 md:p-2.5 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] hover:border-white/30 transition-all text-white/50 hover:text-white">
                       <Info size={16} />
                    </button>
                    <button className="hidden sm:block p-2 md:p-2.5 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] hover:border-white/30 transition-all text-white/50 hover:text-white relative">
                       <Bell size={16} />
                       <div className="absolute top-1.5 md:top-2 right-1.5 md:right-2 w-1.5 h-1.5 bg-[#FF4D4F] rounded-full border-2 border-[#0a0a1a] animate-pulse" />
                    </button>
                 </div>
                 
                 <button onClick={() => logout()} className="flex items-center gap-2 md:gap-3 group transition-all" title="Sair da conta">
                    {!isMobile && (
                      <div className="flex flex-col items-end">
                         <span className="text-[12px] font-black text-white leading-none">
                           {isAdmin ? t("admin_spark") : (user?.displayName || user?.name || user?.email?.split('@')[0] || "Trader")}
                         </span>
                         <span className="text-[10px] font-bold text-white/42 opacity-90 mt-0.5">
                           {isAdmin ? t("pro_trader") : `${user?.plano?.toUpperCase() || 'FREE'} MEMBER`}
                         </span>
                      </div>
                    )}
                    <div className="relative">
                      <div className="absolute inset-0 bg-gradient-to-br from-white/30 to-[#C7A85F]/20 blur-md opacity-50 rounded-full" />
                      <div className="relative w-9 h-9 md:w-11 md:h-11 rounded-full bg-gradient-to-br from-white/10 to-[#C7A85F]/10 border-2 border-white/15 flex items-center justify-center text-[11px] md:text-[13px] font-black text-white group-hover:scale-105 transition-all">
                        {isAdmin ? 'AS' : (user?.displayName || user?.name || user?.email || 'U').substring(0, 2).toUpperCase()}
                      </div>
                    </div>
                 </button>
            </div>
          </div>
        </header>
      ) : null}


      <main className={cn(
        "w-full max-w-none",
        (isMobile || compactRadar)
          ? selectedAsset
            ? "andros-detail-main px-0 py-0"
            : compactRadar ? "px-[23px] py-3 space-y-4" : "px-3 py-4 space-y-4"
          : "px-4 md:px-6 lg:px-8 py-6 space-y-6 md:space-y-8"
      )}>
        {/* 🚀 Navigation Tabs - Hidden on Mobile (using BottomNav instead) */}
        {!isMobile && !compactRadar && (
          <Tabs defaultValue="overview" className="w-full space-y-6 relative z-10" onValueChange={setActiveTab} value={activeTab}>
            <div className="andros-workspace-nav flex items-center justify-between gap-4 rounded-3xl border border-white/10 bg-[#050609]/88 p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
              <div className="hidden lg:flex items-center gap-3 pl-3 pr-5 border-r border-white/10">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#C7A85F]/25 bg-[#C7A85F]/10">
                  <LayoutDashboard size={16} className="text-[#D6B66C]" />
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.26em] text-white/35">Workspace</p>
                  <p className="text-sm font-black text-white">Área de análise</p>
                </div>
              </div>
              <div className="min-w-0 flex-1 overflow-x-auto no-scrollbar">
                <TabsList className="bg-transparent border-0 p-0 rounded-none h-auto gap-1 justify-start">
                  {[
                    { id: 'overview', label: "OVERVIEW", icon: Eye },
                    { id: 'signals', label: "SINAIS", icon: TrendingUp },
                    { id: 'nexus', label: "NEXUS", icon: ShieldCheck, isBot: true },
                    { id: 'live', label: "LIVE PRO", icon: Zap },
                    { id: 'analysis', label: "ANÁLISE HOLD", icon: BarChart3 },
                    { id: 'ico', label: "ICO SCANNER", icon: ShieldCheck },
                    { id: 'news', label: "ALPHA NEWS", icon: Newspaper },
                  ].map((tab) => (
                    <TabsTrigger 
                      key={tab.id}
                      value={tab.id} 
                      className={cn(
                        "px-4 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all gap-2 border border-transparent whitespace-nowrap text-white/70 hover:text-white hover:bg-white/[0.12]",
                        tab.isBot 
                          ? "data-[state=active]:bg-[#D6B66C] data-[state=active]:text-slate-950 data-[state=active]:shadow-[0_14px_34px_rgba(214,182,108,0.3)]" 
                          : "data-[state=active]:bg-white data-[state=active]:text-slate-950 data-[state=active]:border-white data-[state=active]:shadow-[0_8px_24px_rgba(255,255,255,0.15)]"
                      )}
                    >
                      <tab.icon size={14} />
                      {tab.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>
            </div>
            {activeTab !== 'overview' && activeTab !== 'signals' && <AndrosExecutiveStrip activeTab={activeTab} isLive={isLive} isAdmin={isAdmin} user={user} />}
          </Tabs>
        )}


        {/* Render Active Content directly on mobile, or via TabsContent on desktop */}
        <div className="relative z-10">
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <AndrosHome
                mode={homeMode}
                onModeChange={setHomeMode}
                onTabChange={setActiveTab}
                onAnalyze={triggerManualAnalysis}
                onHeatmapAnalyze={asset => {
                  if (user?.activeSegment && user.activeSegment !== 'crypto') {
                    toast.info('Selecione o segmento cripto para analisar este par.');
                    return;
                  }
                  void triggerManualAnalysis(asset.pair, { marketType: asset.market });
                }}
                onLive={asset => { setLiveAsset(asset); setActiveTab('live'); }}
                onNews={asset => { setNewsAsset(asset.newsTerm); setActiveTab('news'); }}
                onProfile={() => setIsAccountPlanOpen(true)}
                onOpenAssistant={() => aiBrainRef.current?.open()}
                isAuthenticated={isAuthenticated}
                autoSignalsEnabled={Boolean(user?.autoSignalsEnabled)}
                plan={user?.plano || 'free'}
                market={marketType}
                heatmapPairs={cryptoSymbols}
              />
              <DisclaimerBanner />
            </div>
          )}
          {activeTab === 'signals' && (
            <div className="andros-signal-center space-y-1.5 md:space-y-6">
              <section className="andros-signal-hero" aria-labelledby="signal-center-title">
                <img className="andros-signal-earth" src="/brand/market-macro-earth.png" alt="" aria-hidden="true" />
                <div className="andros-signal-hero-copy">
                  <span className="andros-signal-eyebrow"><Radar size={14} /> DISCIPLINA EM DADOS</span>
                  <h1 id="signal-center-title">Centro de <span>Sinais</span></h1>
                  <p>Encontre oportunidades, analise ativos e acompanhe os sinais do Andros em tempo real.</p>
                </div>
              </section>

              <div className="andros-signal-markets" role="group" aria-label="Segmento de mercado">
                {[
                  { id: 'crypto', label: 'Cripto', icon: Coins },
                  { id: 'forex', label: 'Forex', icon: Globe },
                  { id: 'stock', label: 'Ações', icon: BarChart3 },
                  { id: 'commodity', label: 'Commodities', icon: LayoutDashboard },
                ].map(segment => {
                  const selectedSegment = user?.activeSegment || 'crypto';
                  return <button
                    key={segment.id}
                    type="button"
                    aria-pressed={selectedSegment === segment.id}
                    onClick={() => handleSegmentChange(segment.id as 'crypto' | 'forex' | 'stock' | 'commodity')}
                    className="andros-signal-market"
                  ><segment.icon size={17} />{segment.label}</button>;
                })}
              </div>

              <SignalCenterActions
                isScanning={isScanning}
                onScan={() => void handleScan()}
                scanCost={<FeatureCostBadge feature="globalScan" />}
                manualCost={<FeatureCostBadge feature="manualAnalysis" />}
                printCost={<FeatureCostBadge feature="screenshotSignal" />}
                manualPanel={(
                  <div className="rounded-xl border border-[#2A3038] bg-[#0C1118] p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div><h2 className="text-sm font-bold text-white">Análise Manual</h2><p className="mt-1 text-xs text-white/55">Busca do ativo e critérios existentes.</p></div>
                      <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-black/25 p-1" role="group" aria-label="Tipo de mercado da análise manual">
                        <button type="button" aria-pressed={marketType === 'spot'} onClick={() => setMarketType('spot')} className={cn("min-h-9 rounded-md px-3 text-[10px] font-bold", marketType === 'spot' ? "bg-[#E8BC58]/15 text-[#FFDA82]" : "text-white/55")}>Spot</button>
                        {isAdmin && <button type="button" aria-pressed={marketType === 'futures'} onClick={() => setMarketType('futures')} className={cn("min-h-9 rounded-md px-3 text-[10px] font-bold", marketType === 'futures' ? "bg-[#E8BC58]/15 text-[#FFDA82]" : "text-white/55")}>Futuros</button>}
                      </div>
                    </div>
                    {(() => {
                      const activeSegment = user?.activeSegment || 'crypto';
                      const suggestions = activeSegment === 'crypto' && cryptoSymbols.length > 0 ? cryptoSymbols : (SEGMENT_SUGGESTIONS[activeSegment] || SEGMENT_SUGGESTIONS.crypto);
                      const filteredSuggestions = searchQuery.trim()
                        ? suggestions.filter(value => value.toLowerCase().replace('/', '').includes(searchQuery.trim().toLowerCase().replace('/', '')))
                        : suggestions.slice(0, 5);
                      return <form onSubmit={event => { event.preventDefault(); if (!isSearching && searchQuery.trim()) { handleSearch(); setShowSuggestions(false); } }} className="w-full">
                        <div className="relative flex gap-2">
                          <div className="relative min-w-0 flex-1">
                            <Input
                              placeholder={activeSegment === 'crypto' ? "Buscar ativo (ex.: BTC, SOL)" : activeSegment === 'forex' ? "Buscar Forex (ex.: EUR/USD)" : activeSegment === 'stock' ? "Buscar ação (ex.: AAPL, PETR4)" : "Buscar commodity (ex.: GOLD, OIL)"}
                              value={searchQuery}
                              onChange={event => setSearchQuery(event.target.value)}
                              onFocus={() => setShowSuggestions(true)}
                              onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                              className="h-11 w-full rounded-lg border-white/10 bg-black/25 text-xs placeholder:text-white/35"
                            />
                            {showSuggestions && filteredSuggestions.length > 0 && <div className="absolute inset-x-0 top-full z-50 mt-1 max-h-60 overflow-y-auto rounded-lg border border-white/10 bg-[#070b10] shadow-xl">
                              {filteredSuggestions.map(suggestion => <button key={suggestion} type="button" onMouseDown={() => { setSearchQuery(suggestion); setShowSuggestions(false); void triggerManualAnalysis(suggestion); }} className="flex min-h-10 w-full items-center justify-between px-3 text-left text-xs text-white/75 hover:bg-white/5">
                                <span>{suggestion}</span><span className="text-[9px] text-white/40">{activeSegment === 'crypto' ? 'Cripto' : activeSegment.toUpperCase()}</span>
                              </button>)}
                            </div>}
                          </div>
                          <Button type="submit" aria-label="Iniciar análise manual" disabled={isSearching || !searchQuery.trim()} className="h-11 w-11 shrink-0 rounded-lg bg-[#E8BC58] p-0 text-[#17120a] hover:bg-[#FFDA82]">
                            {isSearching ? <Loader2 size={17} className="animate-spin" /> : <Search size={17} />}
                          </Button>
                        </div>
                      </form>;
                    })()}
                  </div>
                )}
                printPanel={<ChartScreenshotSignal />}
              />

              <details className="andros-scan-mode-config">
                <summary><span>Modo da varredura</span><strong>{scanMode === 'safe' ? 'Simples' : 'Pro'}</strong><ChevronDown size={14} /></summary>
                <div className="inline-flex rounded-lg border border-white/10 bg-black/25 p-1" role="group" aria-label="Modo da varredura sob demanda">
                  {(['safe', 'aggressive'] as const).map(mode => <button key={mode} type="button" aria-pressed={scanMode === mode} onClick={() => setScanMode(mode)} className={cn("min-h-8 rounded-md px-3 text-[10px] font-bold transition-colors", scanMode === mode ? "bg-[#E8BC58]/15 text-[#FFDA82]" : "text-white/50 hover:text-white")}>{mode === 'safe' ? 'Simples' : 'Pro'}</button>)}
                </div>
              </details>


              <AutoSignalFeed
                market={['forex', 'stock', 'commodity'].includes(user?.activeSegment || 'crypto') ? (user?.activeSegment as SupportedMarketType) : marketType}
                isAdmin={isAdmin}
                isAuthenticated={isAuthenticated}
                onAnalyzeAsset={(symbol) => triggerManualAnalysis(symbol, { source: 'radar' })}
              />

              {scanResults && scanResults.length > 0 && (
                 <div className="space-y-4 md:space-y-5">
                   <div className="flex items-center justify-between gap-3">
                     <div className="flex items-center gap-2.5">
                       <div className="w-7 h-7 rounded-lg bg-primary/15 border border-primary/30 flex items-center justify-center">
                         <Zap size={13} className="text-primary" />
                       </div>
                       <h3 className="text-[11px] md:text-[13px] font-black text-white uppercase tracking-[0.2em]">
                         {scanResults.length} Resultados do Radar
                       </h3>
                     </div>
                     <div className="h-px flex-1 bg-gradient-to-r from-white/12 to-transparent" />
                   </div>
                   <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
                      {[...scanResults].sort((a, b) => (b.confidenceScore || 0) - (a.confidenceScore || 0)).map((asset, index) => (
                         <CryptoCard key={asset.symbol} asset={asset} rank={index} onClick={() => handleOpenScanOpportunity(asset)} />
                      ))}
                   </div>
                 </div>
              )}
              <DisclaimerBanner />
            </div>
          )}






          <div className={cn(activeTab === 'nexus' ? "block" : "hidden")}>
            <div className="space-y-8">
              {(!isAuthenticated) ? (
                <LoginWall feature="Motor Institucional Nexus" />
              ) : (!isAdmin && (!user?.plano || ['free'].includes((user?.plano || '').toLowerCase()))) ? (
                <div className="py-20 text-center">
                  <Crown size={50} className="mx-auto text-amber-500 mb-4" />
                  <h2 className="text-2xl font-black text-white mb-2">NEXUS REQUER PLANO PLUS OU PRO</h2>
                  <p className="text-sm text-gray-400 mb-6">O Motor Institucional Nexus é exclusivo para assinantes dos planos <strong>PLUS</strong> e <strong>PRO</strong>. Faça upgrade e tenha acesso ao Nexus Radar.</p>
                  <Button onClick={() => window.dispatchEvent(new CustomEvent('open-pricing-modal'))} className="bg-[#D6B66C] hover:bg-[#E4C87C] text-black font-black w-full max-w-xs h-12 rounded-xl shadow-andros-sm">
                    FAZER UPGRADE
                  </Button>
                </div>
              ) : (
                <div className="space-y-8">
                  <div className="w-full">
                    <Tabs value={nexusTab} onValueChange={setNexusTab} className="w-full">
                      {nexusTab === 'radar' && <div className="mb-3"><RadarHero enabled={Boolean(user?.alphaRadarEnabled)} showSchedule={isAdmin} active={activeTab === 'nexus'} /></div>}
                      {isAdmin && <div hidden={nexusTab !== 'monitor'} className="space-y-5 mb-5"><NexusHero active={isBotActive} rightSlot={<TradingBotSettings onStatusChange={setIsBotActive} />} /><DevLocalControlPanel /></div>}
                      <div className="radar-main-actions grid grid-cols-3 gap-1.5">
                        <button type="button" disabled={radarActivating || Boolean(user?.alphaRadarEnabled)} onClick={activateRadar} className="flex min-h-11 items-center disabled:opacity-75"><span className="flex h-9 w-full items-center justify-center gap-1 rounded-lg border border-[#e1bd62] bg-gradient-to-b from-[#f2d27c] to-[#aa8532] px-1 text-[11px] font-bold text-[#171208]"><Play size={13} />{radarActivating ? 'Ativando...' : user?.alphaRadarEnabled ? 'Habilitado' : 'Habilitar Radar'}</span></button>
                        <button type="button" onClick={() => { setNexusTab('radar'); requestAnimationFrame(() => document.getElementById('radar-monitoramento')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })); }} className="flex min-h-11 items-center"><span className="flex h-9 w-full items-center justify-center gap-1 rounded-lg border border-white/20 bg-[#0b1014] px-1 text-[11px] font-bold text-white"><Eye size={14} />Monitorar</span></button>
                        <button type="button" disabled={!isAdmin} onClick={() => setNexusTab('monitor')} className="flex min-h-11 items-center disabled:opacity-40"><span className="flex h-9 w-full items-center justify-center gap-1 rounded-lg border border-white/20 bg-[#0b1014] px-1 text-[11px] font-bold text-white"><Settings size={14} />Controle</span></button>
                      </div>
                      <details className="radar-more-tabs mb-3 text-xs text-[#a8b1bc]">
                      <summary>Mais opções do Radar</summary>
                      <div className="relative rounded-2xl border border-white/[0.075] bg-[#050609]/92 p-1.5 shadow-andros-xs overflow-hidden">
                        <span className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/18 to-transparent" />
                        <TabsList className={cn("bg-transparent p-0 gap-1.5 w-full", isMobile ? "flex h-auto flex-wrap py-0.5" : cn("grid h-12", isAdmin ? "grid-cols-6" : "grid-cols-2"))}>
                          <TabsTrigger value="monitor" className={cn("relative rounded-lg border border-white/10 data-[state=active]:bg-[#c7a85f] data-[state=active]:text-black data-[state=active]:border-[#e8bc58] text-white/70 hover:bg-white/[0.08] hover:text-white font-bold uppercase text-xs gap-2 transition-colors", isMobile ? "flex-shrink-0 px-4 py-2.5 h-11 whitespace-nowrap" : "w-full h-full")}>
                            <ShieldCheck size={14} /> {isAdmin ? "Controle" : "Em breve"}
                          </TabsTrigger>
                          <TabsTrigger value="radar" className={cn("relative rounded-lg border border-white/10 data-[state=active]:bg-[#c7a85f] data-[state=active]:text-black data-[state=active]:border-[#e8bc58] text-white/70 hover:bg-white/[0.08] hover:text-white font-bold uppercase text-xs gap-2 transition-colors", isMobile ? "flex-shrink-0 px-4 py-2.5 h-11 whitespace-nowrap" : "w-full h-full")}>
                            <Radar size={14} /> Nexus Radar
                          </TabsTrigger>
                          {isAdmin && (
                            <TabsTrigger value="audit" className={cn("relative rounded-xl data-[state=active]:bg-white data-[state=active]:text-slate-950 data-[state=active]:border data-[state=active]:border-white data-[state=active]:shadow-[0_8px_24px_rgba(255,255,255,0.15)] text-white/70 hover:bg-white/[0.12] hover:text-white font-black uppercase text-[10px] tracking-widest gap-2 transition-all", isMobile ? "flex-shrink-0 px-4 py-2.5 h-11 whitespace-nowrap" : "w-full h-full")}>
                              <BarChart3 size={14} /> Auditoria
                            </TabsTrigger>
                          )}
                          {isAdmin && (
                            <TabsTrigger value="auto-audit" className={cn("relative rounded-xl data-[state=active]:bg-white data-[state=active]:text-slate-950 data-[state=active]:border data-[state=active]:border-white data-[state=active]:shadow-[0_8px_24px_rgba(255,255,255,0.15)] text-white/70 hover:bg-white/[0.12] hover:text-white font-black uppercase text-[10px] tracking-widest gap-2 transition-all", isMobile ? "flex-shrink-0 px-4 py-2.5 h-11 whitespace-nowrap" : "w-full h-full")}>
                              <BarChart3 size={14} /> Auditoria Auto
                            </TabsTrigger>
                          )}
                          {isAdmin && (
                            <TabsTrigger value="history" className={cn("relative rounded-xl data-[state=active]:bg-white data-[state=active]:text-slate-950 data-[state=active]:border data-[state=active]:border-white data-[state=active]:shadow-[0_8px_24px_rgba(255,255,255,0.15)] text-white/70 hover:bg-white/[0.12] hover:text-white font-black uppercase text-[10px] tracking-widest gap-2 transition-all", isMobile ? "flex-shrink-0 px-4 py-2.5 h-11 whitespace-nowrap" : "w-full h-full")}>
                              <History size={14} /> Histórico
                            </TabsTrigger>
                          )}
                          {isAdmin && (
                            <TabsTrigger value="andros-ai" className={cn("relative rounded-xl data-[state=active]:bg-white data-[state=active]:text-slate-950 data-[state=active]:border data-[state=active]:border-white data-[state=active]:shadow-[0_8px_24px_rgba(255,255,255,0.15)] text-white/70 hover:bg-white/[0.12] hover:text-white font-black uppercase text-[10px] tracking-widest gap-2 transition-all", isMobile ? "flex-shrink-0 px-4 py-2.5 h-11 whitespace-nowrap" : "w-full h-full")}>
                              <Brain size={14} /> Andros IA
                            </TabsTrigger>
                          )}
                        </TabsList>
                      </div>
                      </details>
                      
                      <div className="mt-3">
                        <TabsContent value="monitor">
                          {isAdmin ? <TradeMonitorPanel active={activeTab === 'nexus'} /> : <PublicNexusComingSoon />}
                        </TabsContent>
                        <TabsContent value="radar">
                          <RadarPanel onAnalyzeAsset={triggerManualAnalysis} active={activeTab === 'nexus' && nexusTab === 'radar'} maxCoins={!isAdmin && (user?.plano || '').toLowerCase() === 'plus' ? 5 : undefined} />
                        </TabsContent>
                        {isAdmin && (
                          <TabsContent value="audit">
                            <RadarAuditPanel />
                          </TabsContent>
                        )}
                        {isAdmin && (
                          <TabsContent value="auto-audit">
                            <AutoSignalsAuditPanel />
                          </TabsContent>
                        )}
                        {isAdmin && (
                          <TabsContent value="history">
                            <NexusHistory />
                          </TabsContent>
                        )}
                        {isAdmin && (
                          <TabsContent value="andros-ai">
                            <AndrosIntelligentPanel />
                          </TabsContent>
                        )}
                      </div>
                    </Tabs>
                  </div>
                </div>
              )}
              {!(isAuthenticated && (isAdmin || (user?.plano && !['free'].includes(user.plano.toLowerCase()))) && nexusTab === 'radar' && user?.alphaRadarEnabled) && <DisclaimerBanner />}
            </div>
          </div>

          {activeTab === 'live' && (
            <div className="space-y-6">
              {isAuthenticated ? (
                ['free'].includes((user?.plano || '').toLowerCase()) ? <UpgradeWall feature="Live Pro (Tempo Real)" /> : <LiveTradingEngine initialAsset={liveAsset} availablePairs={cryptoSymbols} onBack={() => setActiveTab('overview')} onOpenNews={asset => { setNewsAsset(asset.newsTerm); setActiveTab('news'); }} />
              ) : <LoginWall feature="Live Pro (Sinais em Tempo Real)" />}
              <DisclaimerBanner />
            </div>
          )}

          {activeTab === 'analysis' && (
            <div className="space-y-6 md:space-y-8">
              {isAuthenticated ? (
                ['free'].includes((user?.plano || '').toLowerCase()) ? <UpgradeWall feature="Análise Institucional" /> : <FundamentalAnalysis />
              ) : <LoginWall feature="Análise Institucional" />}
              <DisclaimerBanner />
            </div>
          )}
          {activeTab === 'ico' && (
            <div className="space-y-6">
              {isAuthenticated ? (
                ['free', 'plus'].includes((user?.plano || '').toLowerCase()) ? <UpgradeWall feature="ICO & Pre-Sales Scanner" requiredPlan="PRO" /> : <ICOScanner />
              ) : <LoginWall feature={t("ico_analysis")} />}
              <DisclaimerBanner isRigid={true} />
            </div>
          )}
          {activeTab === 'news' && (
            <div className="space-y-6">
              <NewsMonitor initialAsset={newsAsset} onClearAsset={() => setNewsAsset(null)} />
              <DisclaimerBanner />
            </div>
          )}

          {activeTab === 'manual-analysis' && isMobile && (
            <div className="space-y-5">
              {selectedAsset ? (
                  <CoinDetailView 
                    asset={selectedAsset} 
                    onBack={handleDetailBack}
                    onOpenRadar={() => { scanDetailReturnTabRef.current = null; setSelectedAsset(null); setActiveTab('radar'); }}
                    onOpenPricing={() => { setIsPricingOpen(true); setIsMoreMenuOpen(false); }}
                    onSimulate={() => aiBrainRef.current?.setTab("simulador")}
                    onOpenAssistant={() => aiBrainRef.current?.open()}
                  />
              ) : (
                <div className="px-1 space-y-5 animate-in fade-in duration-300">
                  <div>
                    <h2 className="text-xl font-black uppercase tracking-tight text-white flex items-center gap-2 font-heading">
                      <Search size={18} className="text-[#C7A85F]" />
                      Analisar Ativo
                    </h2>
                    <div className="flex items-center gap-2 mt-1">
                      <p className="text-xs text-white/45 font-bold uppercase tracking-wider">
                        Análise técnica ao vivo
                      </p>
                      <FeatureCostBadge feature="manualAnalysis" />
                    </div>
                  </div>

                  <div className="p-1 rounded-xl border border-white/[0.08] bg-[#050608]/92 shadow-andros-xs">
                    <div className="flex items-center gap-1">
                      <button 
                        onClick={() => setMarketType('spot')} 
                        className={`flex-1 py-2 text-xs font-black rounded-lg transition-all min-h-[40px] ${marketType === 'spot' ? 'bg-white text-slate-950 shadow-andros-xs border border-white' : 'text-white/45 hover:text-white'}`}
                      >
                        SPOT
                      </button>
                      {isAdmin && (
                        <button 
                          onClick={() => setMarketType('futures')} 
                          className={`flex-1 py-2 text-xs font-black rounded-lg transition-all min-h-[40px] ${marketType === 'futures' ? 'bg-white text-slate-950 shadow-andros-xs border border-white' : 'text-white/45 hover:text-white'}`}
                        >
                          FUTUROS
                        </button>
                      )}
                    </div>
                  </div>

                  {(() => {
                    const activeSegment = user?.activeSegment || 'crypto';
                    const suggestions = (activeSegment === 'crypto' && cryptoSymbols.length > 0)
                      ? cryptoSymbols
                      : (SEGMENT_SUGGESTIONS[activeSegment] || SEGMENT_SUGGESTIONS.crypto);
                    const filteredSuggestions = searchQuery.trim()
                      ? suggestions.filter(s => {
                          const cleanSearch = searchQuery.trim().toLowerCase().replace('/', '');
                          const cleanSuggestion = s.toLowerCase().replace('/', '');
                          return cleanSuggestion.includes(cleanSearch);
                        })
                      : suggestions.slice(0, 5);

                    return (
                      <form 
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!isSearching && searchQuery.trim()) {
                            handleSearch();
                            setShowSuggestions(false);
                          }
                        }}
                        className="space-y-4 w-full"
                      >
                        <div className="relative w-full">
                          <Input
                            placeholder={
                              activeSegment === 'crypto'
                                ? "Ex: BTC, ETH, SOL..."
                                : activeSegment === 'forex'
                                ? "Ex: EUR/USD, GBP/USD..."
                                : activeSegment === 'stock'
                                ? "Ex: AAPL, TSLA..."
                                : "Ex: GOLD, SI=F..."
                            }
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            onFocus={() => setShowSuggestions(true)}
                            onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                            className="bg-white/[0.03] border-white/10 focus-visible:border-white/20 h-14 w-full rounded-xl text-sm font-medium placeholder:text-white/30 text-white"
                          />
                          
                          {/* Autocomplete Dropdown */}
                          {showSuggestions && filteredSuggestions.length > 0 && (
                            <div className="absolute z-50 left-0 right-0 mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-white/10 bg-[#020305]/98 backdrop-blur-md shadow-2xl">
                              <div className="py-2">
                                {filteredSuggestions.map((suggestion) => (
                                  <button
                                    key={suggestion}
                                    type="button"
                                    onMouseDown={() => {
                                      setSearchQuery(suggestion);
                                      setShowSuggestions(false);
                                      triggerManualAnalysis(suggestion);
                                    }}
                                    className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-bold text-white/70 hover:bg-white/10 hover:text-white transition-colors"
                                  >
                                    <span>{suggestion}</span>
                                    <span className="text-[10px] text-white/40 font-black uppercase tracking-wider">
                                      {activeSegment === 'crypto' ? 'Cripto' : activeSegment.toUpperCase()}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        <Button
                          type="submit"
                          disabled={isSearching || !searchQuery.trim()}
                          className="w-full h-14 rounded-xl font-black text-sm uppercase tracking-wider bg-white text-slate-950 hover:bg-white/90 shadow-lg flex items-center justify-center gap-2"
                        >
                          {isSearching ? <Loader2 size={18} className="animate-spin" /> : <Search size={18} />}
                          Iniciar Análise Técnica
                        </Button>
                      </form>
                    );
                  })()}
                </div>
              )}
              {!selectedAsset && <DisclaimerBanner />}
            </div>
          )}
        </div>
      </main>
        </div>
      </div>

      {(isMobile || compactRadar) && (
        <MobileBottomNav 
          radarWide={compactRadar}
          activeTab={selectedAsset ? (scanDetailReturnTabRef.current === 'signals' ? 'signals' : 'overview') : activeTab}
          visualMode={!selectedAsset && activeTab === 'overview' ? homeMode : undefined}
          onTabChange={(tab) => {
            scanDetailReturnTabRef.current = null;
            setSelectedAsset(null);
            if (tab === 'profile') {
              setIsAccountPlanOpen(true);
              return;
            }
            if (tab === 'more') {
              setIsMoreMenuOpen(true);
            } else {
              setActiveTab(tab);
            }
          }} 
        />
      )}

      <Sheet open={isMoreMenuOpen} onOpenChange={setIsMoreMenuOpen}>
        <SheetContent side="bottom" className="bg-[#020305]/98 border-white/10 rounded-t-[24px] pb-10 pt-6 px-6 text-white shadow-2xl z-[150]">
          <SheetHeader className="text-left border-b border-white/5 pb-4 mb-4 font-heading">
            <SheetTitle className="text-white text-base font-black tracking-widest uppercase">Mais Opções</SheetTitle>
            <SheetDescription className="text-[#8B9CAD] text-xs font-semibold">Acesse os recursos adicionais do Andros AI.</SheetDescription>
          </SheetHeader>
          <div className="grid grid-cols-2 gap-3 pb-safe font-heading">
            <button 
              onClick={() => {
                setActiveTab('live');
                setIsMoreMenuOpen(false);
              }}
              className={cn(
                "flex flex-col items-center justify-center gap-2 p-4 rounded-xl border transition-all text-[#8B9CAD] hover:text-white",
                activeTab === 'live' ? "bg-white/[0.15] border-white/20 text-white" : "bg-white/[0.08] border-white/10"
              )}
            >
              <Zap size={20} className={activeTab === 'live' ? "text-white/70" : ""} />
              <span className="text-[10px] font-black uppercase tracking-widest">Live Pro</span>
            </button>

            <button 
              onClick={() => {
                setActiveTab('analysis');
                setIsMoreMenuOpen(false);
              }}
              className={cn(
                "flex flex-col items-center justify-center gap-2 p-4 rounded-xl border transition-all text-[#8B9CAD] hover:text-white",
                activeTab === 'analysis' ? "bg-white/[0.15] border-white/20 text-white" : "bg-white/[0.08] border-white/10"
              )}
            >
              <BarChart3 size={20} className={activeTab === 'analysis' ? "text-white/70" : ""} />
              <span className="text-[10px] font-black uppercase tracking-widest">Análise Hold</span>
            </button>

            <button 
              onClick={() => {
                setActiveTab('ico');
                setIsMoreMenuOpen(false);
              }}
              className={cn(
                "flex flex-col items-center justify-center gap-2 p-4 rounded-xl border transition-all text-[#8B9CAD] hover:text-white",
                activeTab === 'ico' ? "bg-white/[0.15] border-white/20 text-white" : "bg-white/[0.08] border-white/10"
              )}
            >
              <ShieldCheck size={20} className={activeTab === 'ico' ? "text-white/70" : ""} />
              <span className="text-[10px] font-black uppercase tracking-widest">ICO Scanner</span>
            </button>

            <button 
              onClick={() => {
                setActiveTab('news');
                setIsMoreMenuOpen(false);
              }}
              className={cn(
                "flex flex-col items-center justify-center gap-2 p-4 rounded-xl border transition-all text-[#8B9CAD] hover:text-white",
                activeTab === 'news' ? "bg-white/[0.15] border-white/20 text-white" : "bg-white/[0.08] border-white/10"
              )}
            >
              <Newspaper size={20} className={activeTab === 'news' ? "text-white/70" : ""} />
              <span className="text-[10px] font-black uppercase tracking-widest">Alpha News</span>
            </button>

            <button 
              onClick={() => {
                setIsPricingOpen(true);
                setIsMoreMenuOpen(false);
              }}
              className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border bg-gradient-to-br from-amber-500/15 to-orange-500/15 border-amber-500/35 text-amber-400 hover:brightness-125 transition-all"
            >
              <Crown size={20} />
              <span className="text-[10px] font-black uppercase tracking-widest">Upgrade</span>
            </button>
            
            <button 
              onClick={() => {
                setIsAccountPlanOpen(true);
                setIsMoreMenuOpen(false);
              }}
              className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border bg-white/[0.08] border-white/10 text-[#8B9CAD] hover:text-white transition-all"
            >
              <Coins size={20} />
              <span className="text-[10px] font-black uppercase tracking-widest">Créditos</span>
            </button>

            <button 
              onClick={() => {
                setIsOnboardingOpen(true);
                setIsMoreMenuOpen(false);
              }}
              className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border bg-white/[0.08] border-white/10 text-[#8B9CAD] hover:text-white transition-all"
            >
              <Info size={20} />
              <span className="text-[10px] font-black uppercase tracking-widest">Guia Rápido</span>
            </button>
            
            <div className="col-span-2 mt-2 flex items-center justify-between p-3 rounded-xl border border-white/5 bg-white/5">
              <span className="text-xs font-bold text-[#8B9CAD]">Tema Claro / Escuro</span>
              <button 
                onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} 
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 text-xs font-bold text-white"
              >
                {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
                <span>{theme === 'light' ? 'Escuro' : 'Claro'}</span>
              </button>
            </div>

            <div className="col-span-2 mt-2 flex items-center justify-between p-3 rounded-xl border border-white/5 bg-white/5">
              <span className="text-xs font-bold text-[#8B9CAD]">Alterar Idioma</span>
              <LanguageSelector />
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <AIBrain ref={aiBrainRef} asset={selectedAsset ?? scanResults?.[0] ?? undefined} hideLauncher={Boolean(selectedAsset) || activeTab === 'live' || activeTab === 'signals' || activeTab === 'nexus'} compactLauncher={activeTab === 'overview' && !selectedAsset} />
      {showUpgrade && <UpgradeModal onClose={() => setShowUpgrade(false)} />}
      {isPricingOpen && <PricingModal onClose={() => setIsPricingOpen(false)} currentPlan={user?.plano?.toUpperCase() || 'FREE'} />}
      <AccountPlanModal
        open={isAccountPlanOpen}
        onClose={() => setIsAccountPlanOpen(false)}
        onOpenPricing={() => setIsPricingOpen(true)}
      />
      <OnboardingModal
        open={isOnboardingOpen}
        isAdmin={isAdmin}
        onClose={closeOnboarding}
        onComplete={completeOnboarding}
      />
      
      <ScanProgressModal 
        isOpen={isScanModalOpen}
        isScanning={isScanning}
        isIndeterminate={isScanning}
        notice={scanNotice}
        sharedScan={scanTransportRef.current === 'ws'}
        onClose={() => { setIsScanModalOpen(false); }}
        progress={scanProgress}
        currentSymbol={currentScanSymbol}
        results={scanResults || []}
        foundCount={scanResults?.length || 0}
        onCancel={handleCancelScan}
      />

      {/* Modal de animação da análise manual */}
      <ManualAnalysisModal 
        isOpen={isManualAnalysisOpen}
        symbol={lastAnalyzedSymbol}
        isDataLoaded={!!pendingManualResult}
        market={manualContext.market}
        timeframe={manualContext.timeframe}
        speed={isManualAnalysisFast ? 'fast' : 'normal'}
        onComplete={handleManualAnalysisComplete}
        onCancel={handleManualAnalysisCancel}
      />
    </div>
  );
};

export default Index;
