// @ts-nocheck
import React, { useState, useCallback, useEffect, useRef } from "react";
import { mockSentiment, normalizeCryptoAsset, type CryptoAsset } from "@/lib/crypto-data";
import { authFetch, fetchMarketScan, fetchAssetAnalysis } from "@/lib/exchange-hub-api";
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
  ArrowRight, Download, Share2, Eye, EyeOff, Brain,
  Bell, Radar, Loader2, ShieldCheck
} from "lucide-react";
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

const PublicNexusComingSoon = () => (
  <div className="py-16 text-center rounded-2xl border border-primary/15 bg-gradient-to-br from-primary/5 via-white/[0.02] to-cyan-400/5 px-6">
    <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 shadow-[0_0_24px_rgba(0,255,156,0.12)]">
      <ShieldCheck size={28} className="text-primary" />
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
    <aside className="hidden xl:flex w-[360px] 2xl:w-[410px] shrink-0 flex-col overflow-hidden rounded-[34px] border border-white/10 bg-[linear-gradient(155deg,rgba(255,255,255,0.075),rgba(255,255,255,0.018)_42%,rgba(199,168,95,0.08))] shadow-[0_30px_90px_rgba(0,0,0,0.58)] min-h-[calc(100vh-40px)] sticky top-5">
      <div className="relative flex flex-1 flex-col px-8 py-9">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-white/10 blur-[90px]" />
          <div className="absolute bottom-12 right-[-80px] h-72 w-72 rounded-full bg-[#C7A85F]/12 blur-[100px]" />
          <img src="/brand/andros-watermark.svg" alt="" className="absolute bottom-24 left-[-90px] w-[360px] opacity-[0.035]" />
        </div>

        <div className="relative flex flex-col items-center text-center">
          <img src="/brand/andros-logo-vertical.svg" alt="ANDROS" className="w-52 drop-shadow-[0_18px_40px_rgba(255,255,255,0.08)]" />
          <div className="mt-7 h-px w-36 bg-gradient-to-r from-transparent via-[#C7A85F]/80 to-transparent" />
          <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.46em] text-white/45">Inteligencia - Estrategia - Resultado</p>
          <h2 className="mt-8 max-w-[300px] text-3xl font-black uppercase leading-[1.05] tracking-[-0.04em] text-white">
            Inteligencia que <span className="text-[#D6B66C]">transforma</span> o mercado
          </h2>
          <p className="mt-5 max-w-[290px] text-sm leading-6 text-white/55">
            Uma plataforma premium para analisar, filtrar e executar decisoes com mais clareza.
          </p>
        </div>

        <div className="relative mt-10 grid grid-cols-2 gap-3">
          {features.map((feature) => (
            <div key={feature.title} className="rounded-2xl border border-white/10 bg-black/22 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
              <feature.icon size={18} className="mb-3 text-[#D6B66C]" />
              <h3 className="text-[10px] font-black uppercase tracking-[0.18em] text-white">{feature.title}</h3>
              <p className="mt-2 text-[11px] leading-5 text-white/45">{feature.text}</p>
            </div>
          ))}
        </div>

        <div className="relative mt-auto overflow-hidden rounded-3xl border border-[#D6B66C]/25 bg-gradient-to-br from-[#D6B66C]/12 via-white/[0.025] to-black/20 p-5">
          <div className="absolute -right-8 -top-8 h-24 w-24 rounded-full bg-[#D6B66C]/20 blur-2xl" />
          <p className="text-[10px] font-black uppercase tracking-[0.36em] text-[#D6B66C]">Plano - Execute - Evolua</p>
          <p className="mt-3 text-sm font-semibold leading-6 text-white/70">
            Mente forte. Estrategia afiada. Resultados extraordinarios.
          </p>
        </div>
      </div>
    </aside>
  );
};

const AndrosExecutiveStrip = ({ activeTab, isLive, isAdmin, user }) => {
  const stats = [
    { label: "Modulo ativo", value: activeTab === "overview" ? "Dashboard" : activeTab.toUpperCase(), delta: "online" },
    { label: "Status do motor", value: isLive ? "Live" : "HTTP", delta: isLive ? "tempo real" : "fallback" },
    { label: "Perfil", value: isAdmin ? "Admin" : ((user as any)?.plano?.toUpperCase?.() || "FREE"), delta: isAdmin ? "incluido" : "plano" },
    { label: "Radar", value: "Qualidade", delta: "gate ativo" },
  ];

  return (
    <div className="hidden lg:grid grid-cols-4 gap-3">
      {stats.map((item) => (
        <div key={item.label} className="rounded-2xl border border-white/10 bg-[#0B0F14]/78 px-5 py-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <p className="text-[10px] font-black uppercase tracking-[0.24em] text-white/38">{item.label}</p>
          <div className="mt-2 flex items-end justify-between gap-3">
            <span className="text-2xl font-black tracking-[-0.04em] text-white">{item.value}</span>
            <span className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-300/80">{item.delta}</span>
          </div>
        </div>
      ))}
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

  const [activeTab, setActiveTab] = useState("overview");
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
  }, [marketType, refreshProfile, user]);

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
      setPendingManualResult(null);
    }
  }, [pendingManualResult]);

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

  if (selectedAsset) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#0a0a1a] via-[#0d0d24] to-[#05060f]">
        <MarketTicker />
        {isMobile ? (
          <div className="embla overflow-hidden h-screen" ref={emblaRef}>
            <div className="embla__container flex h-full">
              {(() => {
                const list = (scanResults && scanResults.length > 0) ? [...scanResults] : [];
                if (selectedAsset && !list.find(a => a.symbol === selectedAsset.symbol)) {
                  list.unshift(selectedAsset);
                }
                return list.length > 0 ? list : [selectedAsset];
              })().map((asset) => (
                <div key={asset.symbol} className="embla__slide flex-[0_0_100%] min-w-0 h-full">
                  <CoinDetailView 
                    asset={asset} 
                    onBack={() => setSelectedAsset(null)} 
                    onSimulate={() => aiBrainRef.current?.setTab("simulador")}
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="w-full max-w-none px-4 md:px-6 lg:px-8 py-8">
            <CoinDetailView 
              asset={selectedAsset} 
              onBack={() => setSelectedAsset(null)} 
              onSimulate={() => aiBrainRef.current?.setTab("simulador")}
            />
          </div>
        )}
        <AIBrain ref={aiBrainRef} asset={selectedAsset} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_18%_12%,rgba(255,255,255,0.08),transparent_28%),radial-gradient(circle_at_85%_8%,rgba(199,168,95,0.12),transparent_28%),linear-gradient(135deg,#020304_0%,#090B10_42%,#050608_100%)] text-white selection:bg-[#C7A85F]/30 no-select pb-20 relative overflow-x-hidden">
      <MarketTicker />
      {/* 🌐 Futuristic World Map background — rotates per active tab */}
      <TechWorldMap
        rotationIndex={['overview','signals','nexus','live','analysis','ico','news'].indexOf(activeTab)}
        total={7}
      />
      {/* Institutional ambient light */}
      <div className="absolute top-0 left-1/4 w-[600px] h-[400px] bg-white/[0.035] blur-[140px] rounded-full pointer-events-none z-0" />
      <div className="absolute top-[18%] right-0 w-[460px] h-[620px] bg-[#C7A85F]/10 blur-[170px] rounded-full pointer-events-none z-0" />
      <div className="absolute top-[62%] left-0 w-[520px] h-[520px] bg-[#68717D]/10 blur-[170px] rounded-full pointer-events-none z-0" />

      <div className={cn("relative z-10 mx-auto flex w-full max-w-[1760px] gap-5 px-3 py-3 md:px-5 md:py-5", isMobile && "block px-0 py-0")}>
        <AndrosBrandRail />
        <div className="min-w-0 flex-1 overflow-hidden border-white/10 bg-[#070A0F]/88 shadow-[0_35px_110px_rgba(0,0,0,0.62)] backdrop-blur-2xl lg:rounded-[34px] lg:border">

      <header className="border-b border-white/10 bg-[#070A0F]/88 backdrop-blur-2xl sticky top-0 z-50 py-2.5 md:py-4 relative pt-safe">
        {/* Top gradient line */}
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />
        <div className="w-full max-w-none px-4 md:px-6 lg:px-8 flex items-center justify-between">
          
          {/* Logo & Status Left Section */}
          <div className="flex items-center gap-2 md:gap-4">
            <div className="relative">
              <div className="absolute inset-0 bg-white/12 blur-md rounded-xl md:rounded-2xl" />
              <div className="relative w-8 h-8 md:w-10 md:h-12 rounded-xl md:rounded-2xl bg-[#101318] border border-white/10 flex items-center justify-center shadow-[0_10px_24px_rgba(0,0,0,0.35)] transition-transform hover:scale-105 active:scale-95 cursor-pointer overflow-hidden">
                <img src="/brand/andros-mark.svg" alt="ANDROS" className="w-6 h-6 md:w-8 md:h-8 object-contain" />
              </div>
            </div>
            <div className="space-y-0.5 md:space-y-1">
              <h1 className="text-[11px] xs:text-sm md:text-xl font-black tracking-tightest uppercase leading-none font-heading">
                 {isMobile ? "ANDROS" : "ANDROS AI"}
              </h1>
              <div className="flex items-center gap-2">
                 <div className="flex items-center gap-1.5 px-1.5 md:px-2 py-0.5 rounded-md bg-white/[0.035] border border-white/10">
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
               <div className="flex items-center gap-1.5 md:gap-2 pr-0 sm:pr-5 border-0 sm:border-r border-[#4F46E5]/15">
                  {isAuthenticated && (
                    <>
                      {/* Badge do plano atual */}
                      {(() => {
                        const rawPlano = (user as any)?.plano?.toUpperCase() || 'FREE';
                        // Admin usa "premium" internamente, mas exibe como ULTRA
                        const plano = rawPlano === 'PREMIUM' ? 'ULTRA' : rawPlano;
                        const planStyles: Record<string, string> = {
                          'FREE': 'bg-gray-500/10 border-gray-500/30 text-gray-400',
                          'PLUS': 'bg-[#00D1FF]/10 border-[#00D1FF]/30 text-[#00D1FF]',
                          'PRO': 'bg-[#4F46E5]/10 border-[#4F46E5]/30 text-[#4F46E5]',
                          'ULTRA': 'bg-gradient-to-r from-[#00D1FF]/10 to-[#7C3AED]/10 border-[#7C3AED]/30 text-[#7C3AED]',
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
                      <button title="Upgrade" onClick={() => setIsPricingOpen(true)} className="hidden sm:flex items-center gap-1 md:gap-2 mr-1 md:mr-2 px-2 md:px-3 py-1 md:py-1.5 rounded-full bg-gradient-to-r from-amber-500/10 to-orange-500/10 border border-amber-500/30 hover:border-amber-400 transition-colors group">
                        <Crown size={14} className="text-amber-400 group-hover:scale-110 transition-transform" />
                        <span className="text-[10px] md:text-[11px] font-black text-amber-400">UPGRADE</span>
                      </button>
                      <button title="Meu plano e créditos" onClick={() => setIsAccountPlanOpen(true)} className="hidden md:flex items-center gap-2 mr-2 px-3 py-1.5 rounded-full bg-gradient-to-r from-[#00D1FF]/10 to-[#4F46E5]/10 border border-[#00D1FF]/30 hover:border-[#00D1FF] transition-colors group">
                         <Zap size={14} className="text-[#00D1FF] group-hover:scale-110 transition-transform" />
                         <span className="text-[11px] font-black text-white">{isAdmin ? "INCLUÍDO" : (user?.creditBalance ?? 0)} <span className="text-[#9CA3D4]">{isAdmin ? "ADMIN" : "SPARK CREDITS"}</span></span>
                      </button>
                    </>
                  )}
                  {!isMobile && (
                    <LanguageSelector />
                  )}
                  
                  <button title="Guia rápido" onClick={() => setIsOnboardingOpen(true)} className="hidden sm:block p-2 md:p-2.5 rounded-xl border border-white/10 bg-white/[0.035] hover:bg-white/[0.07] hover:border-white/20 transition-all text-white/45 hover:text-white">
                     <Info size={16} />
                  </button>
                  <button className="hidden sm:block p-2 md:p-2.5 rounded-xl border border-white/10 bg-white/[0.035] hover:bg-white/[0.07] hover:border-white/20 transition-all text-white/45 hover:text-white relative">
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
                       <span className="text-[10px] font-bold text-[#00D1FF] opacity-70 mt-0.5">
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


      <main className={cn("w-full max-w-none space-y-6 md:space-y-8", isMobile ? "px-4 py-6" : "px-4 md:px-6 lg:px-8 py-6")}>
        {/* 🚀 Navigation Tabs - Hidden on Mobile (using BottomNav instead) */}
        {!isMobile && (
          <Tabs defaultValue="overview" className="w-full space-y-6 relative z-10" onValueChange={setActiveTab} value={activeTab}>
            <div className="flex items-center justify-between gap-4 rounded-3xl border border-white/10 bg-[#0B0F14]/78 p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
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
                    { id: 'analysis', label: "ANÁLISE", icon: BarChart3 },
                    { id: 'ico', label: "ICO SCANNER", icon: ShieldCheck },
                    { id: 'news', label: "ALPHA NEWS", icon: Newspaper },
                  ].map((tab) => (
                    <TabsTrigger 
                      key={tab.id}
                      value={tab.id} 
                      className={cn(
                        "px-4 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all gap-2 border border-transparent whitespace-nowrap text-white/45 hover:text-white hover:bg-white/[0.045]",
                        tab.isBot 
                          ? "data-[state=active]:bg-[#D6B66C] data-[state=active]:text-black data-[state=active]:shadow-[0_14px_34px_rgba(214,182,108,0.22)]" 
                          : "data-[state=active]:bg-white/[0.09] data-[state=active]:text-white data-[state=active]:border-white/12 data-[state=active]:shadow-[0_14px_34px_rgba(0,0,0,0.28)]"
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
              <MarketMacroDashboard onAnalyze={triggerManualAnalysis} />
              <DisclaimerBanner />
            </div>
          )}
          {activeTab === 'signals' && (
            <div className="space-y-6 md:space-y-10">
              {/* Section title */}
              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[#4F46E5]/40 to-[#4F46E5]/40" />
                <span className="text-[10px] md:text-[11px] font-black text-[#9CA3D4] uppercase tracking-[0.3em] flex items-center gap-2">
                  <Radar size={12} className="text-[#00D1FF]" />
                  Centro de Sinais
                </span>
                <div className="h-px flex-1 bg-gradient-to-l from-transparent via-[#4F46E5]/40 to-[#4F46E5]/40" />
              </div>

              {/* Seletor de Segmento Ativo */}
              <div className="flex justify-center my-4 font-heading">
                <div className="relative p-[1.5px] rounded-2xl bg-gradient-to-r from-[#4F46E5]/30 via-[#00D1FF]/30 to-[#7C3AED]/30 shadow-[0_0_24px_rgba(79,70,229,0.15)] max-w-2xl w-full">
                  <div className="flex items-center bg-[#0a0a1a]/85 backdrop-blur-xl p-1.5 rounded-2xl gap-1 overflow-x-auto no-scrollbar">
                    {[
                      { id: 'all', label: 'Todos', icon: LayoutDashboard, color: 'from-teal-500 to-emerald-500' },
                      { id: 'crypto', label: 'Cripto', icon: Zap, color: 'from-[#4F46E5] to-[#7C3AED]' },
                      { id: 'forex', label: 'Forex', icon: Globe, color: 'from-[#00D1FF] to-[#4F46E5]' },
                      { id: 'stock', label: 'Ações', icon: BarChart3, color: 'from-amber-500 to-orange-500' },
                      { id: 'commodity', label: 'Commodities', icon: Crown, color: 'from-purple-500 to-pink-500' }
                    ].map((seg) => {
                      const activeSegment = (user as any)?.activeSegment || 'crypto';
                      const isActive = activeSegment === seg.id;
                      return (
                        <button
                          key={seg.id}
                          onClick={() => handleSegmentChange(seg.id as any)}
                          className={cn(
                            "flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3.5 rounded-xl text-[10px] md:text-xs font-black uppercase tracking-widest transition-all border border-transparent whitespace-nowrap text-[#9CA3D4] hover:text-white shrink-0",
                            isActive 
                              ? `bg-gradient-to-br ${seg.color} text-white shadow-lg shadow-black/35 scale-[1.02] border-[#ffffff]/10` 
                              : "hover:bg-[#141432]/40"
                          )}
                        >
                          <seg.icon size={14} className={isActive ? "animate-pulse" : ""} />
                          {seg.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-8">
                 {/* CARD: Autoscan */}
                 <div className="relative group">
                   <div className="absolute -inset-px rounded-2xl bg-gradient-to-br from-[#4F46E5]/40 via-transparent to-[#00D1FF]/30 opacity-60 group-hover:opacity-100 transition-opacity pointer-events-none" />
                   <div className="relative glass-premium p-4 md:p-7 h-full">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4 md:mb-6">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-[#4F46E5]/15 border border-[#4F46E5]/30 flex items-center justify-center">
                            <Radar size={15} className="text-[#00D1FF]" />
                          </div>
                          <div>
                            <h3 className="text-[11px] md:text-[12px] font-black text-white uppercase tracking-[0.18em]">Autoscan Global</h3>
                            <div className="flex items-center gap-2 mt-0.5">
                              <p className="text-[9px] md:text-[10px] text-[#9CA3D4]/70 font-bold">Feed automático a cada 15 min + varredura sob demanda</p>
                              <FeatureCostBadge feature="globalScan" />
                            </div>
                          </div>
                        </div>
                        <div className={cn("text-[9px] font-black uppercase tracking-widest px-2.5 py-1.5 rounded-md border self-start sm:self-auto", scanMode === 'aggressive' ? 'bg-destructive/10 text-destructive border-destructive/30' : 'bg-primary/10 text-primary border-primary/30')}>
                          {scanMode === 'aggressive' ? 'AGRESSIVO' : 'SEGURO'}
                        </div>
                      </div>
                      <div className="flex gap-2.5 md:gap-3">
                        <Button onClick={handleScan} disabled={isScanning} className="flex-1 bg-gradient-to-r from-[#4F46E5] via-[#6366F1] to-[#00D1FF] text-white font-black h-12 md:h-14 rounded-xl md:rounded-2xl shadow-[0_8px_24px_rgba(79,70,229,0.35)] hover:shadow-[0_12px_32px_rgba(79,70,229,0.5)] hover:scale-[1.01] transition-all text-xs md:text-sm">
                           {isScanning ? `VARRENDO...` : "INICIAR VARREDURA"}
                        </Button>
                        <Button onClick={() => setScanMode(prev => prev === 'safe' ? 'aggressive' : 'safe')} variant="outline" className={cn("w-24 md:w-32 h-12 md:h-14 rounded-xl md:rounded-2xl font-black text-[9px] md:text-[10px] uppercase tracking-widest transition-all border", scanMode === 'aggressive' ? 'bg-destructive/10 text-destructive border-destructive/30 hover:bg-destructive/20' : 'bg-[#141432]/60 text-[#9CA3D4] border-[#4F46E5]/20 hover:border-[#4F46E5]/40')}>
                           {scanMode === 'aggressive' ? `🔥 ON` : `🛡️ SAFE`}
                        </Button>
                      </div>
                   </div>
                 </div>

                 {/* CARD: Busca Manual */}
                 <div className="relative group">
                   <div className="absolute -inset-px rounded-2xl bg-gradient-to-br from-[#00D1FF]/30 via-transparent to-[#7C3AED]/30 opacity-60 group-hover:opacity-100 transition-opacity pointer-events-none" />
                   <div className="relative glass-premium p-4 md:p-7 h-full">
                      <div className="flex items-center gap-2.5 mb-4 md:mb-5">
                        <div className="w-8 h-8 rounded-lg bg-[#00D1FF]/15 border border-[#00D1FF]/30 flex items-center justify-center">
                          <Search size={15} className="text-[#00D1FF]" />
                        </div>
                        <div>
                          <h3 className="text-[11px] md:text-[12px] font-black text-white uppercase tracking-[0.18em]">Busca Manual</h3>
                          <div className="flex items-center gap-2 mt-0.5">
                            <p className="text-[9px] md:text-[10px] text-[#9CA3D4]/70 font-bold">Análise pontual de qualquer ativo</p>
                            <FeatureCostBadge feature="manualAnalysis" />
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 p-1 bg-[#0a0a1a]/60 border border-[#4F46E5]/15 rounded-xl mb-3 md:mb-4">
                        <button onClick={() => setMarketType('spot')} className={`flex-1 py-2 md:py-2.5 text-[10px] md:text-[11px] font-black rounded-lg transition-all ${marketType === 'spot' ? 'bg-gradient-to-r from-[#4F46E5] to-[#6366F1] text-white shadow-md' : 'text-[#9CA3D4] hover:text-white'}`}>💧 SPOT</button>
                        {isAdmin && (
                          <button onClick={() => setMarketType('futures')} className={`flex-1 py-2 md:py-2.5 text-[10px] md:text-[11px] font-black rounded-lg transition-all ${marketType === 'futures' ? 'bg-gradient-to-r from-[#00D1FF] to-[#4F46E5] text-white shadow-md' : 'text-[#9CA3D4] hover:text-white'}`}>⚡ FUTUROS</button>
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
                                  className="bg-[#0a0a1a]/60 border-[#4F46E5]/20 focus-visible:border-[#00D1FF]/50 h-12 md:h-14 w-full rounded-xl md:rounded-2xl text-xs md:text-[14px] font-medium placeholder:text-[#9CA3D4]/40"
                                />
                                
                                {/* Autocomplete Dropdown */}
                                {showSuggestions && filteredSuggestions.length > 0 && (
                                  <div className="absolute z-50 left-0 right-0 mt-1 max-h-60 overflow-y-auto rounded-xl border border-[#4F46E5]/20 bg-[#0a0a1a]/95 backdrop-blur-md shadow-[0_10px_30px_rgba(0,0,0,0.8)] scrollbar-thin scrollbar-thumb-[#4F46E5]/30">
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
                                          <span className="text-[10px] text-[#00D1FF]/70 font-semibold uppercase tracking-wider">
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
                                className="bg-gradient-to-br from-[#00D1FF] to-[#4F46E5] hover:opacity-90 text-white w-12 md:w-14 h-12 md:h-14 rounded-xl md:rounded-2xl shrink-0 shadow-[0_4px_16px_rgba(0,209,255,0.3)]"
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
                     <div className="h-px flex-1 bg-gradient-to-r from-[#4F46E5]/40 to-transparent" />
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
                  <Button onClick={() => window.dispatchEvent(new CustomEvent('open-pricing-modal'))} className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-black font-black w-full max-w-xs h-12 rounded-xl shadow-[0_0_20px_rgba(245,158,11,0.3)]">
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

                  <div className="flex justify-center">
                    <Tabs defaultValue="monitor" className="w-full max-w-6xl">
                      <div className="relative rounded-2xl border border-primary/20 bg-gradient-to-br from-[#0a1814] via-[#0D1117] to-[#0a0f1a] p-1.5 shadow-[0_0_30px_rgba(0,255,156,0.08)] overflow-hidden">
                        <span className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-primary to-transparent animate-nexus-scan" />
                        <TabsList className={cn("grid w-full bg-transparent p-0 h-12 gap-1", isAdmin ? "grid-cols-6" : "grid-cols-2")}>
                          <TabsTrigger value="monitor" className="relative rounded-xl data-[state=active]:bg-gradient-to-br data-[state=active]:from-primary data-[state=active]:to-accent data-[state=active]:text-black data-[state=active]:shadow-[0_0_20px_rgba(0,255,156,0.4)] text-white/50 hover:text-white font-black uppercase text-[10px] tracking-widest gap-2 transition-all">
                            <ShieldCheck size={14} /> {isAdmin ? "Controle" : "Em breve"}
                          </TabsTrigger>
                          <TabsTrigger value="radar" className="relative rounded-xl data-[state=active]:bg-gradient-to-br data-[state=active]:from-primary data-[state=active]:to-accent data-[state=active]:text-black data-[state=active]:shadow-[0_0_20px_rgba(0,255,156,0.4)] text-white/50 hover:text-white font-black uppercase text-[10px] tracking-widest gap-2 transition-all">
                            <Radar size={14} /> Nexus Radar
                          </TabsTrigger>
                          {isAdmin && (
                            <TabsTrigger value="audit" className="relative rounded-xl data-[state=active]:bg-gradient-to-br data-[state=active]:from-primary data-[state=active]:to-accent data-[state=active]:text-black data-[state=active]:shadow-[0_0_20px_rgba(0,255,156,0.4)] text-white/50 hover:text-white font-black uppercase text-[10px] tracking-widest gap-2 transition-all">
                              <BarChart3 size={14} /> Auditoria
                            </TabsTrigger>
                          )}
                          {isAdmin && (
                            <TabsTrigger value="auto-audit" className="relative rounded-xl data-[state=active]:bg-gradient-to-br data-[state=active]:from-primary data-[state=active]:to-accent data-[state=active]:text-black data-[state=active]:shadow-[0_0_20px_rgba(0,255,156,0.4)] text-white/50 hover:text-white font-black uppercase text-[10px] tracking-widest gap-2 transition-all">
                              <BarChart3 size={14} /> Auditoria Auto
                            </TabsTrigger>
                          )}
                          {isAdmin && (
                            <TabsTrigger value="history" className="relative rounded-xl data-[state=active]:bg-gradient-to-br data-[state=active]:from-primary data-[state=active]:to-accent data-[state=active]:text-black data-[state=active]:shadow-[0_0_20px_rgba(0,255,156,0.4)] text-white/50 hover:text-white font-black uppercase text-[10px] tracking-widest gap-2 transition-all">
                              <History size={14} /> Histórico
                            </TabsTrigger>
                          )}
                          {isAdmin && (
                            <TabsTrigger value="andros-ai" className="relative rounded-xl data-[state=active]:bg-gradient-to-br data-[state=active]:from-primary data-[state=active]:to-accent data-[state=active]:text-black data-[state=active]:shadow-[0_0_20px_rgba(0,255,156,0.4)] text-white/50 hover:text-white font-black uppercase text-[10px] tracking-widest gap-2 transition-all">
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
        </div>
      </main>
        </div>
      </div>

      {isMobile && (
        <MobileBottomNav 
          activeTab={activeTab} 
          onTabChange={(tab) => {
            if (tab === 'more') {
              setIsMoreMenuOpen(true);
            } else {
              setActiveTab(tab);
            }
          }} 
        />
      )}

      {/* Drawer com mais opções no mobile */}
      <Sheet open={isMoreMenuOpen} onOpenChange={setIsMoreMenuOpen}>
        <SheetContent side="bottom" className="bg-[#0B0F14]/95 border-white/10 rounded-t-[24px] pb-10 pt-6 px-6 text-white shadow-2xl z-[150]">
          <SheetHeader className="text-left border-b border-white/5 pb-4 mb-4 font-heading">
            <SheetTitle className="text-white text-base font-black tracking-widest uppercase">Mais Opções</SheetTitle>
            <SheetDescription className="text-[#8B9CAD] text-xs font-semibold">Acesse os recursos adicionais do Andros AI.</SheetDescription>
          </SheetHeader>
          <div className="grid grid-cols-2 gap-3 pb-safe font-heading">
            <button 
              onClick={() => {
                setActiveTab('analysis');
                setIsMoreMenuOpen(false);
              }}
              className={cn(
                "flex flex-col items-center justify-center gap-2 p-4 rounded-xl border transition-all text-[#8B9CAD] hover:text-white",
                activeTab === 'analysis' ? "bg-[#4F46E5]/10 border-[#4F46E5]/30 text-white" : "bg-white/5 border-white/5"
              )}
            >
              <BarChart3 size={20} className={activeTab === 'analysis' ? "text-[#00D1FF]" : ""} />
              <span className="text-[10px] font-black uppercase tracking-widest">Análise</span>
            </button>

            <button 
              onClick={() => {
                setActiveTab('ico');
                setIsMoreMenuOpen(false);
              }}
              className={cn(
                "flex flex-col items-center justify-center gap-2 p-4 rounded-xl border transition-all text-[#8B9CAD] hover:text-white",
                activeTab === 'ico' ? "bg-[#4F46E5]/10 border-[#4F46E5]/30 text-white" : "bg-white/5 border-white/5"
              )}
            >
              <ShieldCheck size={20} className={activeTab === 'ico' ? "text-[#00D1FF]" : ""} />
              <span className="text-[10px] font-black uppercase tracking-widest">ICO Scanner</span>
            </button>

            <button 
              onClick={() => {
                setActiveTab('news');
                setIsMoreMenuOpen(false);
              }}
              className={cn(
                "flex flex-col items-center justify-center gap-2 p-4 rounded-xl border transition-all text-[#8B9CAD] hover:text-white",
                activeTab === 'news' ? "bg-[#4F46E5]/10 border-[#4F46E5]/30 text-white" : "bg-white/5 border-white/5"
              )}
            >
              <Newspaper size={20} className={activeTab === 'news' ? "text-[#00D1FF]" : ""} />
              <span className="text-[10px] font-black uppercase tracking-widest">Alpha News</span>
            </button>

            <button 
              onClick={() => {
                setIsPricingOpen(true);
                setIsMoreMenuOpen(false);
              }}
              className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border bg-gradient-to-br from-amber-500/10 to-orange-500/10 border-amber-500/20 text-amber-400 hover:brightness-110 transition-all"
            >
              <Crown size={20} />
              <span className="text-[10px] font-black uppercase tracking-widest">Upgrade</span>
            </button>
            
            <button 
              onClick={() => {
                setIsAccountPlanOpen(true);
                setIsMoreMenuOpen(false);
              }}
              className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border bg-white/5 border-white/5 text-[#8B9CAD] hover:text-white transition-all"
            >
              <Zap size={20} />
              <span className="text-[10px] font-black uppercase tracking-widest">Créditos</span>
            </button>

            <button 
              onClick={() => {
                setIsOnboardingOpen(true);
                setIsMoreMenuOpen(false);
              }}
              className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border bg-white/5 border-white/5 text-[#8B9CAD] hover:text-white transition-all"
            >
              <Info size={20} />
              <span className="text-[10px] font-black uppercase tracking-widest">Guia Rápido</span>
            </button>
            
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
