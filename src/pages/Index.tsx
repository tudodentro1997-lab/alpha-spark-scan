// @ts-nocheck
import React, { useState, useCallback, useEffect, useRef } from "react";
import { mockSentiment, normalizeCryptoAsset, type CryptoAsset } from "@/lib/crypto-data";
import { fetchMarketScan, fetchAssetAnalysis } from "@/lib/exchange-hub-api";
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
import { RadarPanel } from "@/components/RadarPanel";
import { 
  Zap, Brain, Shield, Star, Crown, Settings, 
  TrendingUp, TrendingDown, Clock, Search, 
  BarChart3, LayoutDashboard, History, Wallet, 
  Globe, Info, MessageSquare, Newspaper, 
  Maximize2, ChevronRight, Menu, X, Filter,
  ArrowRight, Download, Share2, Eye, EyeOff,
  RefreshCw, Bell, Radar, Loader2, ShieldCheck
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { ICOScanner } from "@/components/ICOScanner";
import { NewsMonitor } from "@/components/NewsMonitor";
import { FundamentalAnalysis } from "@/components/FundamentalAnalysis";
import { LiquidityMap } from "@/components/LiquidityMap";
import { MarketMacroDashboard } from "@/components/MarketMacroDashboard";
import { ScanProgressModal } from "@/components/ScanProgressModal";
import { ManualAnalysisModal } from "@/components/ManualAnalysisModal";
import { TradingBotSettings } from "@/components/TradingBotSettings";
import { NexusHistory } from "@/components/BebelHistory";
import { NexusHero } from "@/components/BebelHero";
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

const MANUAL_TIMEFRAMES = [
  { value: "5m", label: "5M" },
  { value: "15m", label: "15M" },
  { value: "1h", label: "1H" },
  { value: "4h", label: "4H" },
  { value: "1d", label: "1D" },
];

const Index = () => {
  const { user, isAuthenticated, logout } = useAuth();
  const isAdmin = user?.email === (import.meta.env.VITE_ADMIN_EMAIL || 'admin@alphaspark.com');
  const { t } = useI18n();

  const [activeTab, setActiveTab] = useState("overview");
  const [marketType, setMarketType] = useState<'spot' | 'futures'>('futures');
  const [scanMode, setScanMode] = useState<'safe' | 'aggressive'>('safe');
  const [searchQuery, setSearchQuery] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<CryptoAsset | null>(null);
  const [scanResults, setScanResults] = useState<CryptoAsset[] | null>(null);
  const [isScanModalOpen, setIsScanModalOpen] = useState(false);
  const [scanLogs, setScanLogs] = useState<any[]>([]);
  const [scanProgress, setScanProgress] = useState(0);
  const [currentScanSymbol, setCurrentScanSymbol] = useState<string | null>(null);
  // Manual analysis state
  const [isManualAnalysisOpen, setIsManualAnalysisOpen] = useState(false);
  const [lastAnalyzedSymbol, setLastAnalyzedSymbol] = useState("");
  const [pendingManualResult, setPendingManualResult] = useState<CryptoAsset | null>(null);
  const pendingManualRef = useRef<CryptoAsset | null>(null);
  
  // Sync ref with state for stable access in callbacks
  useEffect(() => {
    pendingManualRef.current = pendingManualResult;
  }, [pendingManualResult]);

  const [showUpgrade, setShowUpgrade] = useState(false);
  const [searchTimeframe, setSearchTimeframe] = useState("1h");
  const [isBotActive, setIsBotActive] = useState(false);

  useEffect(() => {
    const checkBotStatus = async () => {
      try {
        const res = await fetch('/api/bot/status');
        const data = await res.json();
        if (data.success) setIsBotActive(data.active);
      } catch (e) {
        console.error("Erro ao checar status do Nexus", e);
      }
    };
    checkBotStatus();
  }, []);
  const aiBrainRef = useRef<any>(null);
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

  const { isLive, send: sendWS } = useWebSocket({
    url: getWsUrl(),
    onMessage: (msg: any) => {
      // 📡 Processamento de Sinais de Varredura via WebSocket
      switch (msg.type) {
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
                ? ` | execucao bloqueada: ${(normalizedAsset as any).guardReason || 'guarda de risco ativo'}`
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
          if (Array.isArray(msg.data?.results) && msg.data.results.length > 0) {
            const normalizedResults = msg.data.results.map(normalizeCryptoAsset);
            setScanResults(normalizedResults);
            toast.success(`Varredura concluida: ${normalizedResults.length} sinais publicados.`);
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
    setScanResults([]);
    setScanLogs([]);
    setScanProgress(0);
    setCurrentScanSymbol(null);
    setIsScanModalOpen(true);
    setIsScanning(true);

    // Tenta via WebSocket primeiro (tempo real)
    if (isLive) {
      sendWS({ type: 'SUBSCRIBE', data: { channel: 'scans' } });
      sendWS({ type: 'START_SCAN', data: { options: { market: marketType, mode: scanMode } } });
      return; // WebSocket cuida do progresso
    }

    // Fallback HTTP: chama /api/market/scan diretamente
    setScanLogs([{
      id: '1',
      type: 'INFO',
      message: 'WebSocket indisponível. Iniciando varredura via HTTP...',
      timestamp: new Date().toLocaleTimeString([], { hour12: false }),
      stats: null
    }]);

    try {
      setScanProgress(10);
      const results = await fetchMarketScan(marketType, scanMode);
      setScanProgress(100);
      if (results && results.length > 0) {
        setScanResults(results);
        toast.success(`Varredura concluída: ${results.length} ativos encontrados.`);
      } else {
        toast.info("Varredura concluída. Nenhum ativo passou pelos filtros institucionais no momento.");
      }
    } catch (err: any) {
      toast.error(`Falha na varredura: ${err.message || "Erro de conexão com o Hub"}`);
    } finally {
      setIsScanning(false);
    }
  }, [isLive, marketType, scanMode, sendWS]);

  const handleCancelScan = useCallback(() => {
    if (isLive) sendWS({ type: 'STOP_SCAN' });
    setIsScanning(false);
    setIsScanModalOpen(false);
  }, [isLive, sendWS]);

  // ===== BUSCA MANUAL =====
  // Função para disparar análise manual de qualquer lugar (ex: lista de ganhadores)
  const triggerManualAnalysis = useCallback(async (symbol: string, timeframe?: string) => {
    const cleanSymbol = symbol.trim().toUpperCase();
    if (!cleanSymbol) return;

    setLastAnalyzedSymbol(cleanSymbol);
    setIsSearching(true);
    setIsManualAnalysisOpen(true);
    setPendingManualResult(null);
    try {
      const activeTF = timeframe || searchTimeframe;
      const found = await fetchAssetAnalysis(cleanSymbol, marketType, activeTF);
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
        friendlyMsg = 'Dados insuficientes para análise. Tente um timeframe maior (4H ou 1D).';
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
  }, [marketType, searchTimeframe]);

  const handleSearch = useCallback(() => {
    if (!searchQuery.trim()) return;
    triggerManualAnalysis(searchQuery);
  }, [searchQuery, triggerManualAnalysis]);

  // Quando animação de análise manual termina → mostra o resultado real
  const handleManualAnalysisComplete = useCallback(() => {
    setIsManualAnalysisOpen(false);
    if (pendingManualRef.current) {
      setSelectedAsset(pendingManualRef.current);
      setPendingManualResult(null);
    }
  }, []);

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
          <div className="max-w-[1400px] mx-auto px-6 py-12">
            <CoinDetailView 
              asset={selectedAsset} 
              onBack={() => setSelectedAsset(null)} 
              onSimulate={() => aiBrainRef.current?.setTab("simulador")}
            />
          </div>
        )}
        {!isMobile && <AIBrain ref={aiBrainRef} asset={selectedAsset} />}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0F14] text-white selection:bg-primary/30 no-select pb-20 relative overflow-x-hidden">
      <MarketTicker />
      {/* 🌐 Futuristic World Map background — rotates per active tab */}
      <TechWorldMap
        rotationIndex={['overview','signals','bebel','live','analysis','ico','news'].indexOf(activeTab)}
        total={7}
      />
      <div className="absolute top-0 left-1/4 w-[600px] h-[400px] bg-primary/5 blur-[140px] rounded-full pointer-events-none z-0" />
      <div className="absolute top-[20%] right-0 w-[400px] h-[600px] bg-accent/5 blur-[160px] rounded-full pointer-events-none z-0" />
      <header className="border-b border-white/5 bg-[#0B0F14]/80 backdrop-blur-3xl sticky top-0 z-50 py-2 md:py-4">
        <div className="max-w-[1400px] mx-auto px-4 md:px-10 flex items-center justify-between">
          
          {/* Logo & Status Left Section */}
          <div className="flex items-center gap-3 md:gap-6">
            <div className="w-10 h-10 md:w-12 md:h-12 rounded-xl md:rounded-2xl bg-secondary border border-white/10 flex items-center justify-center shadow-[0_8px_20px_rgba(0,0,0,0.4)] transition-transform hover:scale-105 active:scale-95 cursor-pointer overflow-hidden">
              <img src="/alpha-logo.png" alt="Alpha Spark" className="w-full h-full object-cover" />
            </div>
            <div className="space-y-0.5 md:space-y-1">
              <h1 className="text-sm md:text-xl font-black tracking-tightest uppercase leading-none font-heading">
                 Alpha Spark <span className="text-primary italic">Scan</span>
              </h1>
              {!isMobile && (
                <div className="flex items-center gap-2">
                   <span className="text-[10px] font-black text-[#8B9CAD] uppercase tracking-[0.2em]">{t("hub_online")}</span>
                   <div className="w-1 h-1 rounded-full bg-[#8B9CAD]/30" />
                   <div className="flex items-center gap-1.5">
                      <div className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-primary' : 'bg-amber-400'} animate-pulse`} />
                      <span className={`text-[10px] font-black uppercase tracking-widest ${isLive ? 'text-primary' : 'text-amber-400'}`}>
                        {isLive ? t("ai_active_status") : t("http_mode")}
                      </span>
                   </div>
                </div>
              )}
            </div>
          </div>

          {/* Action Right Section */}
          <div className="flex items-center gap-3 md:gap-6">
               <div className="flex items-center gap-2 md:gap-3 pr-2 md:pr-6 md:border-r border-white/5">
                  {!isMobile && (
                    <LanguageSelector />
                  )}
                  
                  <button className="p-2 md:p-2.5 rounded-xl border border-white/5 hover:bg-white/5 transition-all text-[#8B9CAD] hover:text-white">
                     <RefreshCw size={isMobile ? 16 : 18} />
                  </button>
                  <button className="p-2 md:p-2.5 rounded-xl border border-white/5 hover:bg-white/5 transition-all text-[#8B9CAD] hover:text-white relative">
                     <Bell size={isMobile ? 16 : 18} />
                     <div className="absolute top-2 md:top-2.5 right-2 md:right-2.5 w-1.5 h-1.5 bg-[#FF4D4F] rounded-full border-2 border-[#0B0F14]" />
                  </button>
               </div>
               
               <button onClick={() => logout()} className="flex items-center gap-2 md:gap-4 group transition-all">
                  {!isMobile && (
                    <div className="flex flex-col items-end">
                       <span className="text-[12px] font-black text-white leading-none">{t("admin_spark")}</span>
                       <span className="text-[10px] font-bold text-primary opacity-60">{t("pro_trader")}</span>
                    </div>
                  )}
                  <div className="w-9 h-9 md:w-11 md:h-11 rounded-full bg-primary/10 border-2 border-primary/20 flex items-center justify-center text-[11px] md:text-[13px] font-black text-primary group-hover:bg-primary group-hover:text-black transition-all shadow-[0_0_15px_rgba(0,255,156,0.1)]">
                    AS
                  </div>
               </button>
          </div>
        </div>
      </header>

      <main className={cn("max-w-[1400px] mx-auto space-y-6 md:space-y-12", isMobile ? "px-4 py-6" : "px-10 py-12")}>
        {/* 🚀 Navigation Tabs - Hidden on Mobile (using BottomNav instead) */}
        {!isMobile && (
          <Tabs defaultValue="overview" className="w-full space-y-12 relative z-10" onValueChange={setActiveTab} value={activeTab}>
            <div className="flex items-center justify-center relative">
              <div className="absolute -inset-10 bg-primary/10 blur-[60px] rounded-full opacity-50 pointer-events-none" />
              <TabsList className="bg-white/5 border border-white/10 p-1.5 rounded-full h-auto gap-1 shadow-2xl relative z-10">
                {[
                  { id: 'overview', label: "OVERVIEW", icon: Eye },
                  { id: 'signals', label: "SINAIS", icon: TrendingUp },
                  { id: 'nexus', label: "NEXUS", icon: ShieldCheck, isBot: true },
                  { id: 'live', label: "LIVE PRO", icon: Zap },
                  { id: 'analysis', label: "ANÁLISE", icon: BarChart3 },
                  { id: 'ico', label: "ICO SCANNER", icon: ShieldCheck },
                  { id: 'news', label: "NOTÍCIAS", icon: Newspaper },
                ].map((tab) => (
                  <TabsTrigger 
                    key={tab.id}
                    value={tab.id} 
                    className={cn(
                      "px-6 py-3 rounded-full text-[10px] font-black uppercase tracking-widest transition-all data-[state=active]:text-black gap-2 border border-transparent whitespace-nowrap",
                      tab.isBot 
                        ? "data-[state=active]:bg-primary data-[state=active]:shadow-[0_8px_20px_rgba(0,255,156,0.37)]" 
                        : "data-[state=active]:bg-white data-[state=active]:shadow-xl"
                    )}
                  >
                    <tab.icon size={14} />
                    {tab.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
          </Tabs>
        )}

        {/* Render Active Content directly on mobile, or via TabsContent on desktop */}
        <div className="relative z-10">
          {activeTab === 'overview' && <MarketMacroDashboard onAnalyze={triggerManualAnalysis} />}
          {activeTab === 'signals' && (
            <div className="space-y-6 md:space-y-10">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-8">
                 <div className="glass-premium p-4 md:p-8">
                    <div className="flex items-center gap-3 mb-4 md:mb-6">
                      <Radar size={18} className="text-primary" />
                      <h3 className="text-[10px] md:text-[12px] font-black text-white/40 uppercase tracking-[0.2em]">Autoscan Global</h3>
                    </div>
                    <div className="flex gap-3 md:gap-4">
                      <Button onClick={handleScan} disabled={isScanning} className="flex-1 gradient-bg-primary text-black font-black h-12 md:h-14 rounded-xl md:rounded-2xl shadow-lg hover:shadow-primary/20 transition-all text-xs md:text-sm">
                         {isScanning ? `VARRENDO...` : "INICIAR VARREDURA"}
                      </Button>
                      <Button onClick={() => setScanMode(prev => prev === 'safe' ? 'aggressive' : 'safe')} variant="outline" className={cn("w-28 md:w-36 h-12 md:h-14 rounded-xl md:rounded-2xl border-white/10 font-black text-[9px] md:text-[10px] uppercase tracking-widest transition-all", scanMode === 'aggressive' ? 'bg-destructive/10 text-destructive border-destructive/20' : 'bg-white/5 text-[#8B9CAD]')}>
                         {scanMode === 'aggressive' ? `🔥 AGRESSIVO` : `🛡️ SEGURO`}
                      </Button>
                    </div>
                 </div>

                 <div className="glass-premium p-4 md:p-8">
                    <div className="flex items-center gap-1 p-1 bg-white/5 rounded-xl md:rounded-2xl mb-4 md:mb-6">
                      <button onClick={() => setMarketType('spot')} className={`flex-1 py-2 md:py-3 text-[10px] md:text-[11px] font-black rounded-lg md:rounded-xl transition-all ${marketType === 'spot' ? 'bg-primary text-black shadow-xl scale-100' : 'text-[#8B9CAD] hover:text-white scale-95'}`}>💧 SPOT</button>
                      <button onClick={() => setMarketType('futures')} className={`flex-1 py-2 md:py-3 text-[10px] md:text-[11px] font-black rounded-lg md:rounded-xl transition-all ${marketType === 'futures' ? 'bg-accent text-black shadow-xl scale-100' : 'text-[#8B9CAD] hover:text-white scale-95'}`}>⚡ FUTUROS</button>
                    </div>
                    <form 
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!isSearching && searchQuery.trim()) handleSearch();
                      }}
                      className="space-y-3 w-full"
                    >
                      <div className="flex gap-3 md:gap-4 w-full">
                        <Input
                          placeholder="Buscar ativo (Ex: BTC, SOL...)"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="bg-white/5 border-white/10 h-12 md:h-14 rounded-xl md:rounded-2xl text-xs md:text-[14px] font-medium placeholder:opacity-30"
                        />
                        <Button
                          type="submit"
                          disabled={isSearching || !searchQuery.trim()}
                          className="bg-primary hover:bg-primary/90 text-black w-12 md:w-14 h-12 md:h-14 rounded-xl md:rounded-2xl shrink-0"
                        >
                          {isSearching ? <Loader2 size={18} className="animate-spin" /> : <Search size={isMobile ? 20 : 24} />}
                        </Button>
                      </div>
                      <div className="grid grid-cols-5 gap-1.5 rounded-xl bg-white/5 p-1 border border-white/10">
                        {MANUAL_TIMEFRAMES.map(tf => (
                          <button
                            key={tf.value}
                            type="button"
                            onClick={() => setSearchTimeframe(tf.value)}
                            className={cn(
                              "h-8 rounded-lg text-[10px] font-black tracking-widest transition-all",
                              searchTimeframe === tf.value
                                ? "bg-primary text-black shadow-[0_0_16px_rgba(0,255,156,0.22)]"
                                : "text-[#8B9CAD] hover:bg-white/5 hover:text-white"
                            )}
                          >
                            {tf.label}
                          </button>
                        ))}
                      </div>
                    </form>
                 </div>
              </div>

              {scanResults && scanResults.length > 0 && (
                 <div className="space-y-4">
                   <h3 className="text-[10px] md:text-[12px] font-black text-white/40 uppercase tracking-[0.2em] flex items-center gap-2">
                     <Zap size={14} className="text-primary" />
                     {scanResults.length} SINAIS ENCONTRADOS
                   </h3>
                   <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-8">
                      {[...scanResults].sort((a, b) => (b.confidenceScore || 0) - (a.confidenceScore || 0)).map((asset, index) => (
                        <CryptoCard key={asset.symbol} asset={asset} rank={index} onClick={() => setSelectedAsset(asset)} />
                      ))}
                   </div>
                 </div>
              )}
            </div>
          )}

          <div className={cn(activeTab === 'nexus' ? "block" : "hidden")}>
            <div className="space-y-8">
              {/* Painel de Operação Persistente (Não desmota ao trocar de aba) */}
              {isAdmin && (
                <div className="flex justify-center">
                  <NexusHero active={isBotActive} rightSlot={<TradingBotSettings onStatusChange={setIsBotActive} />} />
                </div>
              )}

              <div className="flex justify-center">
                <Tabs defaultValue="monitor" className="w-full max-w-4xl">
                  <div className="relative rounded-2xl border border-primary/20 bg-gradient-to-br from-[#0a1814] via-[#0D1117] to-[#0a0f1a] p-1.5 shadow-[0_0_30px_rgba(0,255,156,0.08)] overflow-hidden">
                    <span className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-primary to-transparent animate-nexus-scan" />
                    <TabsList className="grid w-full grid-cols-3 bg-transparent p-0 h-12 gap-1">
                      <TabsTrigger value="monitor" className="relative rounded-xl data-[state=active]:bg-gradient-to-br data-[state=active]:from-primary data-[state=active]:to-accent data-[state=active]:text-black data-[state=active]:shadow-[0_0_20px_rgba(0,255,156,0.4)] text-white/50 hover:text-white font-black uppercase text-[10px] tracking-widest gap-2 transition-all">
                        <ShieldCheck size={14} /> Controle
                      </TabsTrigger>
                      <TabsTrigger value="radar" className="relative rounded-xl data-[state=active]:bg-gradient-to-br data-[state=active]:from-primary data-[state=active]:to-accent data-[state=active]:text-black data-[state=active]:shadow-[0_0_20px_rgba(0,255,156,0.4)] text-white/50 hover:text-white font-black uppercase text-[10px] tracking-widest gap-2 transition-all">
                        <Radar size={14} /> Alpha Radar
                      </TabsTrigger>
                      <TabsTrigger value="history" className="relative rounded-xl data-[state=active]:bg-gradient-to-br data-[state=active]:from-primary data-[state=active]:to-accent data-[state=active]:text-black data-[state=active]:shadow-[0_0_20px_rgba(0,255,156,0.4)] text-white/50 hover:text-white font-black uppercase text-[10px] tracking-widest gap-2 transition-all">
                        <History size={14} /> Histórico
                      </TabsTrigger>
                    </TabsList>
                  </div>
                  
                  <div className="mt-8">
                    <TabsContent value="monitor">
                      {isAuthenticated ? <TradeMonitorPanel /> : <LoginWall feature="Controle do Trade Nexus" />}
                    </TabsContent>
                    <TabsContent value="radar">
                      {isAuthenticated ? <RadarPanel onAnalyzeAsset={triggerManualAnalysis} /> : <LoginWall feature="Alpha Radar" />}
                    </TabsContent>
                    <TabsContent value="history">
                      {isAuthenticated ? <NexusHistory /> : <LoginWall feature="Histórico de Trades" />}
                    </TabsContent>
                  </div>
                </Tabs>
              </div>
            </div>
          </div>

          {activeTab === 'live' && (
             isAuthenticated ? (
               user?.plano === 'free' ? <UpgradeWall feature="Live Pro (Tempo Real)" /> : <LiveTradingEngine />
             ) : <LoginWall feature="Live Pro (Sinais em Tempo Real)" />
          )}

          {activeTab === 'analysis' && (
            <div className="space-y-6 md:space-y-8">
              {isAuthenticated ? (
                user?.plano === 'free' ? <UpgradeWall feature="Mapa de Liquidez & SMC" /> : (
                <>
                  <LiquidityMap />
                  <FundamentalAnalysis />
                </>
                )
              ) : <LoginWall feature="Análise Institucional" />}
            </div>
          )}
          {activeTab === 'ico' && (
            isAuthenticated ? (
              user?.plano === 'free' ? <UpgradeWall feature="ICO & Pre-Sales Scanner" /> : <ICOScanner />
            ) : <LoginWall feature={t("ico_analysis")} />
          )}
          {activeTab === 'news' && <NewsMonitor />}
        </div>
      </main>

      {isMobile && <MobileBottomNav activeTab={activeTab} onTabChange={setActiveTab} />}

      <AIBrain asset={scanResults?.[0] ?? undefined} />
      {showUpgrade && <UpgradeModal onClose={() => setShowUpgrade(false)} />}
      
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
        onComplete={handleManualAnalysisComplete}
      />
    </div>
  );
};

export default Index;
