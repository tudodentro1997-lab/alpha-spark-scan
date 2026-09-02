// @ts-nocheck
import React, { useState, useCallback, useEffect, useRef } from "react";
import { mockSentiment, normalizeCryptoAsset, type CryptoAsset } from "@/lib/crypto-data";
import { authFetch, fetchMarketScan, fetchAssetAnalysis, fetchMarketOverview } from "@/lib/exchange-hub-api";
import { useAuth } from "@/context/AuthContext";
import { useI18n } from "@/lib/i18n";
import { CryptoCard } from "@/components/CryptoCard";
import { CoinDetailView } from "@/components/CoinDetailView";
import { SmartSummary } from "@/components/SmartSummary";
import { MetricsGrid } from "@/components/MetricsGrid";
import { SignalBadge } from "@/components/SignalBadge";
import { AIBrain } from "@/components/AIBrain";
import { AuthModal, LoginWall, UpgradeWall, PlanBadge, UpgradeModal } from "@/components/AuthModal";
import { LanguageSelector } from "@/components/LanguageSelector";
import { PricingModal } from "@/components/PricingModal";
import { RadarPanel } from "@/components/RadarPanel";
import { RadarAuditPanel } from "@/components/RadarAuditPanel";
import { AutoSignalsAuditPanel } from "@/components/AutoSignalsAuditPanel";
import { AndrosIntelligentPanel } from "@/components/AndrosIntelligentPanel";
import { 
  Zap, Shield, Star, Crown, Settings, 
  TrendingUp, TrendingDown, Clock, Search, 
  BarChart3, LayoutDashboard, History, Wallet, 
  Globe, Info, MessageSquare, Newspaper, 
  Maximize2, ChevronRight, Menu, X, Filter,
  ArrowRight, ArrowLeft, Download, Share2, Eye, EyeOff, Brain,
  Bell, Radar, Loader2, ShieldCheck, Sun, Moon, Coins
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
import { MarketMacroDashboard } from "@/components/MarketMacroDashboard";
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
import { authApi } from "@/lib/auth-api";
import { DevLocalControlPanel } from "@/components/DevLocalControlPanel";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { useLocalStorage } from "@/hooks/useLocalStorage";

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
  const [data, setData] = useState<any>(null);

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
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [marketType, setMarketType] = useState<'spot' | 'futures'>('spot');
  const [scanMode, setScanMode] = useState<'safe' | 'aggressive'>('safe');
  const [searchQuery, setSearchQuery] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<CryptoAsset | null>(null);
  const [scanResults, setScanResults] = useState<CryptoAsset[] | null>(null);
  const [isScanModalOpen, setIsScanModalOpen] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [cryptoSymbols, setCryptoSymbols] = useState<string[]>([]);
  const [scanLogs, setScanLogs] = useState<any[]>([]);
  const [scanProgress, setScanProgress] = useState(0);
  const [currentScanSymbol, setCurrentScanSymbol] = useState<string | null>(null);
  // Manual analysis state
  const [isManualAnalysisOpen, setIsManualAnalysisOpen] = useState(false);
  const [isManualAnalysisFast, setIsManualAnalysisFast] = useState(false);
  const [lastAnalyzedSymbol, setLastAnalyzedSymbol] = useState("");
  const [pendingManualResult, setPendingManualResult] = useState<CryptoAsset | null>(null);

  const [showUpgrade, setShowUpgrade] = useState(false);
  const [isPricingOpen, setIsPricingOpen] = useState(false);
  const [isAccountPlanOpen, setIsAccountPlanOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [isBotActive, setIsBotActive] = useState(false);

  const onboardingKey = `alpha_spark_onboarding_v1_${user?.email || 'anonymous'}`;

  useEffect(() => {
    const isPremiumUser = isAdmin || (user?.plano && ['plus', 'pro', 'ultra', 'premium'].includes(user.plano.toLowerCase()));
    setMarketType(isPremiumUser ? 'futures' : 'spot');
  }, [isAdmin, user?.plano]);

  useEffect(() => {
    const loadCryptoSymbols = async () => {
      try {
        const response = await fetch(`${getApiBaseUrl()}/market/exchange-info?market=spot`, {
          headers: { 'Bypass-Tunnel-Reminder': 'true' }
        });
        if (response.ok) {
          const json = await response.json();
          const symbolsData = (json.data?.symbols || [])
            .filter((s: any) => s.quote === 'USDT')
            .map((s: any) => `${s.base}/${s.quote}`);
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
    if ((user as any)?.onboardingCompleted) {
      localStorage.setItem(onboardingKey, 'done');
      return;
    }
    if (localStorage.getItem(onboardingKey) === 'done') return;
    const timer = window.setTimeout(() => setIsOnboardingOpen(true), 500);
    return () => window.clearTimeout(timer);
  }, [isAuthenticated, user?.email, onboardingKey]);

  const closeOnboarding = useCallback((preferences: Record<string, any> = {}) => {
    localStorage.setItem(onboardingKey, 'done');
    setUser((current: any) => current ? { ...current, onboardingCompleted: true } : current);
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
  }, [closeOnboarding]);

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
              setUser((prev: any) => ({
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
  const aiBrainRef = useRef<any>(null);
  const scanTransportRef = useRef<'ws' | 'http' | null>(null);
  const httpScanAbortRef = useRef<AbortController | null>(null);
  const httpScanCancelledRef = useRef(false);
  const isMobile = useIsMobile();

  // Carousel for mobile swipe between assets
  const [emblaRef, emblaApi] = useEmblaCarousel({ 
    loop: false, 
    skipSnaps: false,
    draggable: true, // Force draggable for swipe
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
    return () => emblaApi.off('select', onSelect);
  }, [emblaApi, scanResults]);

  useEffect(() => {
    const handleOpenPricing = () => setIsPricingOpen(true);
    window.addEventListener('open-pricing-modal', handleOpenPricing);
    return () => window.removeEventListener('open-pricing-modal', handleOpenPricing);
  }, []);

  const { isLive, send: sendWS } = useWebSocket({
    url: getWsUrl(),
    onMessage: (msg: any) => {
      // 📡 Processamento de Sinais de Varredura via WebSocket
      switch (msg.type) {
        case 'AUTH_REQUIRED':
          setIsScanning(false);
          toast.error(msg.data?.message || 'Apenas o administrador pode controlar a varredura do Nexus.');
          break;

        case 'SCAN_UPDATE':
          if (['ERRO', 'CANCELADO'].includes(msg.data?.status)) {
            setIsScanning(false);
            toast.error(msg.data?.detail || 'Varredura interrompida.');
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
          setScanLogs(prev => [
            ...prev,
            {
              id: Math.random().toString(36).substring(7),
              type: msg.data?.status || 'INFO',
              message: msg.data?.detail || '',
              timestamp: new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }),
              stats: msg.data?.stats
            }
          ].slice(-50));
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
              const stage = (normalizedAsset as any).signalStage;
              const stageLabel = stage === 'EXECUTABLE' ? 'EXECUTABLE' : stage === 'ENTRY' ? 'ENTRY' : stage === 'SETUP' ? 'SETUP' : stage === 'WATCHING' ? 'WATCHING' : 'SINAL';
              const guardNote = (normalizedAsset as any).blockedByGuard
                  ? ` | sinal bloqueado: ${(normalizedAsset as any).guardReason || 'guarda de risco ativo'}`
                : '';
              setScanLogs(prev => [
                { id: Math.random().toString(), type: stage === 'EXECUTABLE' ? 'ALPHA' : 'SETUP', message: `${stageLabel}: ${normalizedAsset.symbol} com ${normalizedAsset.confidenceScore}% de confluência${guardNote}`, timestamp: new Date().toLocaleTimeString() },
                ...prev
              ].slice(0, 50));
            } catch (err) {
              console.error("Error normalizing scan result:", err);
            }
          }
          break;

        case 'SCAN_COMPLETE':
          setIsScanning(false);
          setScanProgress(100);
          {
            const executableSymbols = Array.isArray(msg.data?.executableSymbols)
              ? msg.data.executableSymbols.map((item: any) => item?.symbol || item?.base).filter(Boolean)
              : [];
            const executionDecisions = Array.isArray(msg.data?.executionDecisions) ? msg.data.executionDecisions : [];
            if (executableSymbols.length > 0) {
              setScanLogs(prev => [
                {
                  id: Math.random().toString(36).substring(7),
                  type: 'EXECUTABLE',
                  message: `Oportunidades fortes: ${executableSymbols.slice(0, 6).join(', ')}${executableSymbols.length > 6 ? '...' : ''}`,
                  timestamp: new Date().toLocaleTimeString()
                },
                ...executionDecisions.slice(0, 4).map((decision: any) => ({
                  id: Math.random().toString(36).substring(7),
                  type: decision.status || 'NEXUS',
                  message: `${decision.symbol || decision.base}: ${decision.reason || decision.status}`,
                  timestamp: new Date().toLocaleTimeString()
                })),
                ...prev
              ].slice(0, 50));
            }
          }
          if (Array.isArray(msg.data?.results) && msg.data.results.length > 0) {
            const normalizedResults = msg.data.results.map(normalizeCryptoAsset);
            setScanResults(normalizedResults);
            const executableSymbols = Array.isArray(msg.data?.executableSymbols)
              ? msg.data.executableSymbols.map((item: any) => item?.symbol || item?.base).filter(Boolean)
              : [];
            toast.success(executableSymbols.length > 0
              ? `Varredura concluida: ${normalizedResults.length} sinais publicados. Destaques: ${executableSymbols.slice(0, 3).join(', ')}`
              : `Varredura concluida: ${normalizedResults.length} sinais publicados.`);
            break;
          }
          if (Number(msg.data?.signals || 0) === 0) {
            toast.info(msg.data?.detail || "Varredura concluida. Nenhum setup operacional no momento.");
            break;
          }
          console.log("🏁 [WS] Scan Sequence Completed");
          toast.success(msg.data?.detail || "Varredura concluída com sucesso.");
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
    setScanLogs([]);
    setScanProgress(0);
    setCurrentScanSymbol(null);
    setIsScanModalOpen(true);
    setIsScanning(true);

    if (isAdmin && isLive) {
      scanTransportRef.current = 'ws';
      setScanLogs([{
        id: '1',
        type: 'INFO',
        message: `Iniciando varredura ${marketType.toUpperCase()} via WebSocket em tempo real...`,
        timestamp: new Date().toLocaleTimeString([], { hour12: false }),
        stats: { analyzed: 0, total: 0, signals: 0, avgQuality: 0 }
      }]);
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

    // Usuário público usa HTTP autenticado. WebSocket de controle é restrito ao admin.
    scanTransportRef.current = 'http';
    const controller = new AbortController();
    httpScanAbortRef.current = controller;
    const initialMessage = `Iniciando varredura ${marketType.toUpperCase()} via API Binance...`;
    setScanLogs([{
      id: '1',
      type: 'INFO',
      message: initialMessage,
      timestamp: new Date().toLocaleTimeString([], { hour12: false }),
      stats: { analyzed: 0, total: 0, signals: 0, avgQuality: 0 }
    }]);

    let tick = 0;
    const progressTimer = window.setInterval(() => {
      tick += 1;
      setScanProgress(prev => Math.min(88, prev + (prev < 35 ? 7 : prev < 65 ? 4 : 2)));
      if ([2, 5, 9, 14, 20].includes(tick)) {
        setScanLogs(prev => [
          ...prev,
          {
            id: Math.random().toString(36).substring(7),
            type: 'HTTP',
            message: 'Hub ainda processando a varredura. A resposta final traz os sinais e estatisticas.',
            timestamp: new Date().toLocaleTimeString([], { hour12: false }),
            stats: prev.slice().reverse().find((log: any) => log.stats)?.stats || null
          }
        ].slice(-50));
      }
    }, 1500);

    try {
      setScanProgress(10);
      const results = await fetchMarketScan(marketType, scanMode, { signal: controller.signal });
      const scanStats = (results as any).__scanStats || {};
      const finalStats = {
        analyzed: Number(scanStats.analyzed || 0),
        total: Number(scanStats.total || scanStats.routeSize || scanStats.universe || scanStats.analyzed || 0),
        routeSize: Number(scanStats.routeSize || 0),
        universe: Number(scanStats.universe || 0),
        candidates: Number(scanStats.candidates || 0),
        finalists: Number(scanStats.finalists || 0),
        signals: Number(scanStats.signals ?? results.length ?? 0),
        executable: Number(scanStats.executable || 0),
        displayed: Number(scanStats.displayed || results.length || 0),
        radarOnly: Boolean(scanStats.radarOnly),
        radarCandidates: Number(scanStats.radarCandidates || 0),
        avgQuality: results.length > 0
          ? Math.round(results.reduce((sum: number, item: any) => sum + Number(item.confidenceScore || 0), 0) / results.length)
          : 0
      };
      void refreshProfile();
      setScanProgress(100);
      setScanLogs(prev => [
        ...prev,
        {
          id: Math.random().toString(36).substring(7),
          type: 'CONCLUIDO',
          message: scanStats.running === true
            ? `Ja existe uma varredura em andamento. Exibindo ${finalStats.displayed || results.length || 0} resultados recentes disponiveis.`
            : finalStats.radarOnly
            ? `Varredura concluida: nenhuma entrada pronta, ${finalStats.displayed} ativos ficaram em observacao no radar.`
            : finalStats.signals > 0
            ? `Varredura concluida: ${finalStats.signals} sinais encontrados.`
            : `Varredura concluida: ${finalStats.analyzed || finalStats.total || 0} ativos avaliados e nenhum sinal aprovado pelos filtros.`,
          timestamp: new Date().toLocaleTimeString([], { hour12: false }),
          stats: finalStats
        }
      ].slice(-50));
      if (results && results.length > 0) {
        setScanResults(results);
        if (scanStats.radarOnly) {
          toast.success(`Radar atualizado: ${results.length} ativos em observacao.`);
        } else {
          toast.success(`Varredura concluída: ${results.length} ativos encontrados.`);
        }
      } else {
        toast.info("Varredura concluída. Nenhum ativo passou pelos filtros institucionais no momento.");
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        const message = httpScanCancelledRef.current
          ? 'Varredura cancelada pelo usuário.'
          : 'Tempo limite da varredura atingido. Tente novamente em alguns segundos.';
        setScanLogs(prev => [
          ...prev,
          {
            id: Math.random().toString(36).substring(7),
            type: 'CANCELADO',
            message,
            timestamp: new Date().toLocaleTimeString([], { hour12: false }),
            stats: prev.slice().reverse().find((log: any) => log.stats)?.stats || null
          }
        ].slice(-50));
        if (!httpScanCancelledRef.current) toast.error(message);
      } else {
        toast.error(`Falha na varredura: ${err.message || "Erro de conexão com o Hub"}`);
      }
    } finally {
      window.clearInterval(progressTimer);
      if (httpScanAbortRef.current === controller) {
        httpScanAbortRef.current = null;
      }
      scanTransportRef.current = null;
      setIsScanning(false);
    }
  }, [marketType, scanMode, refreshProfile, isAdmin, isLive, sendWS]);

  const handleCancelScan = useCallback(() => {
    if (scanTransportRef.current === 'http') {
      httpScanCancelledRef.current = true;
      httpScanAbortRef.current?.abort();
    } else if (scanTransportRef.current === 'ws' && isAdmin) {
      sendWS({ type: 'STOP_SCAN' });
    }
    setIsScanning(false);
    setIsScanModalOpen(false);
  }, [isAdmin, sendWS]);

  // ===== BUSCA MANUAL =====
  // Função para disparar análise manual de qualquer lugar (ex: lista de ganhadores)
  const triggerManualAnalysis = useCallback(async (
    symbol: string,
    options: { source?: 'radar' | 'manual' | 'live'; timeframe?: string } = {}
  ) => {
    const cleanSymbol = symbol.trim().toUpperCase();
    if (!cleanSymbol) return;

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
      const activeSegment = (user as any)?.activeSegment || 'crypto';
      const targetMarket = ['forex', 'stock', 'commodity'].includes(activeSegment)
        ? activeSegment
        : marketType;
      const found = await fetchAssetAnalysis(cleanSymbol, targetMarket, options);
      void refreshProfile();
      if (found) {
        setPendingManualResult(found);
        // ✅ FIX: informar usuário quando análise retorna mas sem sinal de entrada
        if (found.signal === 'NO_TRADE' || found.rawSignal === 'NO_TRADE') {
          toast.info(`${symbol.toUpperCase()} analisado — ${found.reason || 'Sem confluência institucional no momento.'}`);
        }
      } else {
        setIsManualAnalysisOpen(false);
        toast.error(`Ativo "${symbol.toUpperCase()}" não encontrado ou sem dados suficientes para análise.`);
      }
    } catch (err: any) {
      setIsManualAnalysisOpen(false);
      // ✅ FIX: traduzir erros técnicos em mensagens amigáveis
      const rawMsg = err.message || '';
      let friendlyMsg = rawMsg;
      if (rawMsg.includes('422') || rawMsg.toLowerCase().includes('insufficient')) {
        friendlyMsg = 'Dados insuficientes para análise. Tente novamente.';
      } else if (rawMsg.includes('404')) {
        friendlyMsg = `Ativo "${symbol.toUpperCase()}" não encontrado na exchange.`;
      } else if (rawMsg.includes('429')) {
        friendlyMsg = 'Muitas requisições. Aguarde alguns segundos e tente novamente.';
      } else if (rawMsg.includes('fetch') || rawMsg.includes('network')) {
        friendlyMsg = 'Erro de conexão com o servidor. Verifique sua internet.';
      }
      toast.error(`Falha na análise: ${friendlyMsg}`);
    } finally {
      setIsSearching(false);
    }
  }, [isMobile, marketType, refreshProfile, setActiveTab, user]);

  const handleSegmentChange = useCallback(async (segment: 'crypto' | 'forex' | 'stock' | 'commodity') => {
    try {
      if (!isAuthenticated) {
        toast.error("Você precisa estar logado para alterar o segmento de mercado.");
        return;
      }
      toast.loading("Alterando mercado ativo...", { id: 'segment-change' });
      await authApi.updateActiveSegment(segment);
      setUser((prev: any) => prev ? { ...prev, activeSegment: segment } : prev);
      toast.success(`Mercado ativo alterado para ${segment.toUpperCase()}!`, { id: 'segment-change' });
    } catch (err: any) {
      toast.error(`Erro ao alterar mercado: ${err.message}`, { id: 'segment-change' });
    }
  }, [isAuthenticated, setUser]);

  const handleSearch = useCallback(() => {
    if (!searchQuery.trim()) return;
    triggerManualAnalysis(searchQuery);
  }, [searchQuery, triggerManualAnalysis]);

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

  // Escuta o botão voltar físico do Android e trata navegação
  useEffect(() => {
    const handleBackButton = () => {
      if (isScanModalOpen) {
        handleCancelScan();
      } else if (isManualAnalysisOpen) {
        setIsManualAnalysisOpen(false);
      } else if (isPricingOpen) {
        setIsPricingOpen(false);
      } else if (isAccountPlanOpen) {
        setIsAccountPlanOpen(false);
      } else if (isOnboardingOpen) {
        setIsOnboardingOpen(false);
      } else if (isMoreMenuOpen) {
        setIsMoreMenuOpen(false);
      } else if (selectedAsset) {
        setSelectedAsset(null);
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
    handleCancelScan
  ]);

  if (selectedAsset && !isMobile) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#0a0a1a] via-[#0d0d24] to-[#05060f]">
        <MarketTicker />
        <div className="w-full max-w-none px-4 md:px-6 lg:px-8 py-8">
          <CoinDetailView 
            asset={selectedAsset} 
            onBack={() => setSelectedAsset(null)} 
            onSimulate={() => aiBrainRef.current?.setTab("simulador")}
          />
        </div>
        <AIBrain ref={aiBrainRef} asset={selectedAsset} />
      </div>
    );
  }

  return (
    <div className={cn("min-h-screen bg-[radial-gradient(circle_at_18%_10%,rgba(255,255,255,0.055),transparent_30%),radial-gradient(circle_at_86%_8%,rgba(199,168,95,0.075),transparent_28%),linear-gradient(135deg,#020304_0%,#090B10_44%,#050608_100%)] text-white selection:bg-[#C7A85F]/25 no-select pb-20 relative overflow-x-hidden", isMobile && "andros-apk-shell")}>
      <MarketTicker />
      {/* 🌐 Futuristic World Map background — rotates per active tab */}
      <TechWorldMap
        rotationIndex={['overview','signals','nexus','live','analysis','ico','news'].indexOf(activeTab)}
        total={7}
      />
      {/* Institutional ambient light */}
      <div className="absolute top-0 left-1/4 w-[600px] h-[400px] bg-white/[0.025] blur-[150px] rounded-full pointer-events-none z-0" />
      <div className="absolute top-[18%] right-0 w-[460px] h-[620px] bg-[#C7A85F]/7 blur-[180px] rounded-full pointer-events-none z-0" />
      <div className="absolute top-[62%] left-0 w-[520px] h-[520px] bg-[#68717D]/7 blur-[180px] rounded-full pointer-events-none z-0" />

      <div className={cn("relative z-10 flex w-full max-w-none gap-4 px-0 py-0 md:gap-5 md:px-4 md:py-4 xl:px-6 xl:py-5", isMobile && "block px-0 py-0")}>
        <AndrosBrandRail />
        <div className={cn("min-w-0 flex-1 overflow-hidden bg-[#020305]/96 shadow-[0_34px_100px_rgba(0,0,0,0.68)] backdrop-blur-2xl md:border border-white/[0.075]", isMobile && "bg-transparent border-0 shadow-none")}>

      {isMobile ? (
        <header className="border-b border-white/[0.06] bg-[#020305]/98 backdrop-blur-2xl sticky top-0 z-50 py-3 px-4 flex items-center justify-between pt-safe">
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
                <Zap size={12} className="text-[#C7A85F]" />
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
      ) : (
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
                        {isMobile ? (isLive ? "LIVE" : "HTTP") : (isLive ? t("ai_active_status") : t("http_mode"))}
                      </span>
                   </div>
                   {!isMobile && (
                     <span className="text-[10px] font-black text-white/35 uppercase tracking-[0.2em]">{t("hub_online")}</span>
                   )}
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
                          const rawPlano = (user as any)?.plano?.toUpperCase() || 'FREE';
                          // Admin usa "premium" internamente, mas exibe como ULTRA
                          const plano = rawPlano === 'PREMIUM' ? 'ULTRA' : rawPlano;
                          const planStyles: Record<string, string> = {
                            'FREE': 'bg-gray-500/10 border-gray-500/30 text-gray-400',
                            'PLUS': 'bg-white/[0.055] border-white/10 text-white/75',
                            'PRO': 'bg-[#C7A85F]/10 border-[#C7A85F]/25 text-[#D6B66C]',
                            'ULTRA': 'bg-[#C7A85F]/12 border-[#C7A85F]/30 text-[#D6B66C]',
                          };
                          const planIcons: Record<string, any> = {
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
                           {isAdmin ? t("admin_spark") : (user?.displayName || (user as any)?.name || user?.email?.split('@')[0] || "Trader")}
                         </span>
                         <span className="text-[10px] font-bold text-white/42 opacity-90 mt-0.5">
                           {isAdmin ? t("pro_trader") : `${(user as any)?.plano?.toUpperCase() || 'FREE'} MEMBER`}
                         </span>
                      </div>
                    )}
                    <div className="relative">
                      <div className="absolute inset-0 bg-gradient-to-br from-white/30 to-[#C7A85F]/20 blur-md opacity-50 rounded-full" />
                      <div className="relative w-9 h-9 md:w-11 md:h-11 rounded-full bg-gradient-to-br from-white/10 to-[#C7A85F]/10 border-2 border-white/15 flex items-center justify-center text-[11px] md:text-[13px] font-black text-white group-hover:scale-105 transition-all">
                        {isAdmin ? 'AS' : (user?.displayName || (user as any)?.name || user?.email || 'U').substring(0, 2).toUpperCase()}
                      </div>
                    </div>
                 </button>
            </div>
          </div>
        </header>
      )}


      <main className={cn("w-full max-w-none", isMobile ? "px-3 py-4 space-y-4" : "px-4 md:px-6 lg:px-8 py-6 space-y-6 md:space-y-8")}>
        {/* 🚀 Navigation Tabs - Hidden on Mobile (using BottomNav instead) */}
        {!isMobile && (
          <Tabs defaultValue="overview" className="w-full space-y-6 relative z-10" onValueChange={setActiveTab} value={activeTab}>
            <div className="flex items-center justify-between gap-4 rounded-3xl border border-white/10 bg-[#050609]/88 p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
              <div className="hidden lg:flex items-center gap-3 pl-3 pr-5 border-r border-white/10">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#C7A85F]/25 bg-[#C7A85F]/10">
                  <LayoutDashboard size={16} className="text-[#D6B66C]" />
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.26em] text-white/35">Workspace</p>
                  <p className="text-sm font-black text-white">ANDROS Terminal</p>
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
            <AndrosExecutiveStrip activeTab={activeTab} isLive={isLive} isAdmin={isAdmin} user={user} />
          </Tabs>
        )}


        {/* Render Active Content directly on mobile, or via TabsContent on desktop */}
        <div className="relative z-10">
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <MarketMacroDashboard onAnalyze={triggerManualAnalysis} onOpenNews={() => setActiveTab('news')} onSwitchTab={setActiveTab} />
              <DisclaimerBanner />
            </div>
          )}
          {activeTab === 'signals' && (
            <div className="space-y-6 md:space-y-10">
              {/* Section title */}
              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-gradient-to-r from-transparent via-white/12 to-white/12" />
                <span className="text-[10px] md:text-[11px] font-black text-white/45 uppercase tracking-[0.3em] flex items-center gap-2">
                  <Radar size={12} className="text-white/55" />
                  Centro de Sinais
                </span>
                <div className="h-px flex-1 bg-gradient-to-l from-transparent via-white/12 to-white/12" />
              </div>

              {/* Seletor de Segmento Ativo */}
              <div className="flex justify-center my-4 font-heading">
                <div className="relative w-full rounded-2xl border border-white/[0.075] bg-[#050609]/92 p-1.5 shadow-andros-xs">
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                    {[
                      { id: 'all', label: 'Todos', icon: LayoutDashboard },
                      { id: 'crypto', label: 'Cripto', icon: Zap },
                      { id: 'forex', label: 'Forex', icon: Globe },
                      { id: 'stock', label: 'Ações', icon: BarChart3 },
                      { id: 'commodity', label: 'Commodities', icon: Crown }
                    ].map((seg) => {
                      const activeSegment = (user as any)?.activeSegment || 'crypto';
                      const isActive = activeSegment === seg.id;
                      return (
                        <button
                          key={seg.id}
                          onClick={() => handleSegmentChange(seg.id as any)}
                          className={cn(
                            "flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3.5 rounded-xl text-[10px] md:text-xs font-black uppercase tracking-widest transition-all border border-transparent whitespace-nowrap text-white/70 hover:text-white shrink-0",
                            isActive 
                              ? "bg-white text-slate-950 shadow-andros-xs border-white" 
                              : "hover:bg-white/[0.12]"
                          )}
                        >
                          <seg.icon size={14} />
                          {seg.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className={cn("grid gap-4 md:gap-8", isMobile ? "grid-cols-1" : "grid-cols-2")}>
                 {/* CARD: Autoscan */}
                 <div className="relative group">
                   <div className="absolute -inset-px rounded-2xl bg-white/[0.055] opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
                   <div className="relative glass-premium p-4 md:p-7 h-full">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4 md:mb-6">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-white/[0.055] border border-white/10 flex items-center justify-center">
                            <Radar size={15} className="text-white/65" />
                          </div>
                          <div>
                            <h3 className="text-[11px] md:text-[12px] font-black text-white uppercase tracking-[0.18em]">Autoscan Global</h3>
                            <div className="flex items-center gap-2 mt-0.5">
                              <p className="text-[9px] md:text-[10px] text-[#9CA3D4]/70 font-bold">Feed automático a cada 15 min + varredura sob demanda</p>
                              <FeatureCostBadge feature="globalScan" />
                            </div>
                          </div>
                        </div>
                        <div className={cn("text-[9px] font-black uppercase tracking-widest px-2.5 py-1.5 rounded-md border self-start sm:self-auto", scanMode === 'aggressive' ? 'bg-destructive/10 text-destructive border-destructive/25' : 'bg-white/[0.045] text-white/55 border-white/10')}>
                          {scanMode === 'aggressive' ? 'AGRESSIVO' : 'SEGURO'}
                        </div>
                      </div>
                      <div className="flex gap-2.5 md:gap-3">
                        <Button onClick={handleScan} disabled={isScanning} className="flex-1 font-black h-12 md:h-14 rounded-xl md:rounded-2xl text-xs md:text-sm">
                           {isScanning ? `VARRENDO...` : "INICIAR VARREDURA"}
                        </Button>
                        <Button onClick={() => setScanMode(prev => prev === 'safe' ? 'aggressive' : 'safe')} variant="outline" className={cn("w-24 md:w-32 h-12 md:h-14 rounded-xl md:rounded-2xl font-black text-[9px] md:text-[10px] uppercase tracking-widest transition-all border", scanMode === 'aggressive' ? 'bg-destructive/10 text-destructive border-destructive/25 hover:bg-destructive/15' : 'bg-white/[0.08] border-white/15 text-white/70 hover:bg-white/[0.15] hover:border-white/30')}>
                           {scanMode === 'aggressive' ? `🔥 ON` : `🛡️ SAFE`}
                        </Button>
                      </div>
                   </div>
                 </div>

                 {/* CARD: Busca Manual */}
                 <div className="relative group">
                     <div className="absolute -inset-px rounded-2xl bg-white/[0.055] opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
                     <div className="relative glass-premium p-4 md:p-7 h-full">
                        <div className="flex items-center gap-2.5 mb-4 md:mb-5">
                          <div className="w-8 h-8 rounded-lg bg-white/[0.055] border border-white/10 flex items-center justify-center">
                            <Search size={15} className="text-white/65" />
                          </div>
                          <div>
                            <h3 className="text-[11px] md:text-[12px] font-black text-white uppercase tracking-[0.18em]">Busca Manual</h3>
                            <div className="flex items-center gap-2 mt-0.5">
                              <p className="text-[9px] md:text-[10px] text-[#9CA3D4]/70 font-bold">Análise pontual de qualquer ativo</p>
                              <FeatureCostBadge feature="manualAnalysis" />
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 p-1 bg-black/25 border border-white/10 rounded-xl mb-3 md:mb-4">
                          <button onClick={() => setMarketType('spot')} className={`flex-1 py-2 md:py-2.5 text-[10px] md:text-[11px] font-black rounded-lg transition-all ${marketType === 'spot' ? 'bg-white/[0.16] text-white border border-white/10 shadow-andros-xs' : 'text-white/42 hover:text-white'}`}>SPOT</button>
                          {isAdmin && (
                            <button onClick={() => setMarketType('futures')} className={`flex-1 py-2 md:py-2.5 text-[10px] md:text-[11px] font-black rounded-lg transition-all ${marketType === 'futures' ? 'bg-white/[0.16] text-white border border-white/10 shadow-andros-xs' : 'text-white/42 hover:text-white'}`}>FUTUROS</button>
                          )}
                        </div>
                        {(() => {
                          const activeSegment = (user as any)?.activeSegment || 'crypto';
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
                              className="space-y-3 w-full"
                            >
                              <div className="flex gap-2.5 md:gap-3 w-full relative">
                                <div className="relative flex-1">
                                  <Input
                                    placeholder={
                                      activeSegment === 'crypto'
                                        ? "Buscar ativo (Ex: BTC, SOL...)"
                                        : activeSegment === 'forex'
                                        ? "Buscar Forex (Ex: EUR/USD, GBP/USD...)"
                                        : activeSegment === 'stock'
                                        ? "Buscar Ação (Ex: AAPL, PETR4...)"
                                        : "Buscar Commodity (Ex: GOLD, OIL...)"
                                    }
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    onFocus={() => setShowSuggestions(true)}
                                    onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                                    className="bg-black/25 border-white/10 focus-visible:border-white/24 h-12 md:h-14 w-full rounded-xl md:rounded-2xl text-xs md:text-[14px] font-medium placeholder:text-white/32"
                                  />
                                  
                                  {/* Autocomplete Dropdown */}
                                  {showSuggestions && filteredSuggestions.length > 0 && (
                                    <div className="absolute z-50 left-0 right-0 mt-1 max-h-60 overflow-y-auto rounded-xl border border-white/10 bg-[#020305]/98 backdrop-blur-md shadow-[0_18px_45px_rgba(0,0,0,0.72)] scrollbar-thin">
                                      <div className="py-1.5">
                                        {filteredSuggestions.map((suggestion) => (
                                          <button
                                            key={suggestion}
                                            type="button"
                                            onMouseDown={() => {
                                              setSearchQuery(suggestion);
                                              setShowSuggestions(false);
                                              triggerManualAnalysis(suggestion);
                                            }}
                                            className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-bold text-[#9CA3D4] hover:bg-[#4F46E5]/20 hover:text-white transition-colors"
                                          >
                                            <span>{suggestion}</span>
                                            <span className="text-[10px] text-white/42 font-semibold uppercase tracking-wider">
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
                                  className="w-12 md:w-14 h-12 md:h-14 rounded-xl md:rounded-2xl shrink-0 shadow-andros-sm"
                                >
                                  {isSearching ? <Loader2 size={18} className="animate-spin" /> : <Search size={isMobile ? 20 : 22} />}
                                </Button>
                              </div>
                            </form>
                          );
                        })()}
                     </div>
                 </div>
              </div>

              <AutoSignalFeed
                market={['forex', 'stock', 'commodity', 'all'].includes((user as any)?.activeSegment || 'crypto') ? ((user as any)?.activeSegment || 'crypto') : marketType}
                isAdmin={isAdmin}
                isAuthenticated={isAuthenticated}
                onAnalyzeAsset={(symbol) => triggerManualAnalysis(symbol, { source: 'radar' })}
              />

              <ChartScreenshotSignal />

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
                        <CryptoCard key={asset.symbol} asset={asset} rank={index} onClick={() => setSelectedAsset(asset)} />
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
                  {/* Painel de Operação Persistente (Não desmota ao trocar de aba) */}
                  {isAdmin && (
                    <div className="flex justify-center">
                      <NexusHero active={isBotActive} rightSlot={<TradingBotSettings onStatusChange={setIsBotActive} />} />
                    </div>
                  )}

                  {isAdmin && <DevLocalControlPanel />}

                  <div className="w-full">
                    <Tabs defaultValue="monitor" className="w-full">
                      <div className="relative rounded-2xl border border-white/[0.075] bg-[#050609]/92 p-1.5 shadow-andros-xs overflow-hidden">
                        <span className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/18 to-transparent" />
                        <TabsList className={cn("bg-transparent p-0 gap-1.5 w-full", isMobile ? "flex overflow-x-auto no-scrollbar py-0.5" : cn("grid h-12", isAdmin ? "grid-cols-6" : "grid-cols-2"))}>
                          <TabsTrigger value="monitor" className={cn("relative rounded-xl data-[state=active]:bg-white data-[state=active]:text-slate-950 data-[state=active]:border data-[state=active]:border-white data-[state=active]:shadow-[0_8px_24px_rgba(255,255,255,0.15)] text-white/70 hover:bg-white/[0.12] hover:text-white font-black uppercase text-[10px] tracking-widest gap-2 transition-all", isMobile ? "flex-shrink-0 px-4 py-2.5 h-11 whitespace-nowrap" : "w-full h-full")}>
                            <ShieldCheck size={14} /> {isAdmin ? "Controle" : "Em breve"}
                          </TabsTrigger>
                          <TabsTrigger value="radar" className={cn("relative rounded-xl data-[state=active]:bg-white data-[state=active]:text-slate-950 data-[state=active]:border data-[state=active]:border-white data-[state=active]:shadow-[0_8px_24px_rgba(255,255,255,0.15)] text-white/70 hover:bg-white/[0.12] hover:text-white font-black uppercase text-[10px] tracking-widest gap-2 transition-all", isMobile ? "flex-shrink-0 px-4 py-2.5 h-11 whitespace-nowrap" : "w-full h-full")}>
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
                      
                      <div className="mt-8">
                        <TabsContent value="monitor">
                          {isAdmin ? <TradeMonitorPanel /> : <PublicNexusComingSoon />}
                        </TabsContent>
                        <TabsContent value="radar">
                          <RadarPanel onAnalyzeAsset={triggerManualAnalysis} maxCoins={!isAdmin && (user?.plano || '').toLowerCase() === 'plus' ? 5 : undefined} />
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
              <DisclaimerBanner />
            </div>
          </div>

          {activeTab === 'live' && (
            <div className="space-y-6">
              {isAuthenticated ? (
                ['free'].includes((user?.plano || '').toLowerCase()) ? <UpgradeWall feature="Live Pro (Tempo Real)" /> : <LiveTradingEngine />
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
              <NewsMonitor />
              <DisclaimerBanner />
            </div>
          )}

          {activeTab === 'manual-analysis' && isMobile && (
            <div className="space-y-5">
              {selectedAsset ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-3 px-1">
                    <button 
                      onClick={() => setSelectedAsset(null)}
                      className="h-11 w-11 rounded-xl border border-white/10 shrink-0 bg-white/[0.04] text-white/80 hover:text-white flex items-center justify-center"
                    >
                      <ArrowLeft size={16} />
                    </button>
                    <div>
                      <h2 className="text-base font-black text-white">{selectedAsset.symbol}</h2>
                      <p className="text-[10px] font-bold text-white/40 uppercase tracking-wider">{selectedAsset.name}</p>
                    </div>
                  </div>
                  <CoinDetailView 
                    asset={selectedAsset} 
                    onBack={() => setSelectedAsset(null)} 
                    onSimulate={() => aiBrainRef.current?.setTab("simulador")}
                  />
                </div>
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
                    const activeSegment = (user as any)?.activeSegment || 'crypto';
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
              <DisclaimerBanner />
            </div>
          )}
        </div>
      </main>
        </div>
      </div>

      {isMobile && (
        <MobileBottomNav 
          activeTab={activeTab} 
          onTabChange={(tab) => {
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

      <AIBrain asset={scanResults?.[0] ?? undefined} />
      {showUpgrade && <UpgradeModal onClose={() => setShowUpgrade(false)} />}
      {isPricingOpen && <PricingModal onClose={() => setIsPricingOpen(false)} currentPlan={(user as any)?.plano?.toUpperCase() || 'FREE'} />}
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
        onClose={() => { setIsScanModalOpen(false); }}
        logs={scanLogs}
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
        speed={isManualAnalysisFast ? 'fast' : 'normal'}
        onComplete={handleManualAnalysisComplete}
      />
    </div>
  );
};

export default Index;
