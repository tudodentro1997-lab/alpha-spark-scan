import { useState, useCallback, useEffect } from "react";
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
import { AuthModal, LoginWall, PlanBadge, UpgradeModal } from "@/components/AuthModal";
import { LanguageSelector } from "@/components/LanguageSelector";
import { Radar, Search, Activity, Zap, TrendingUp, ShieldCheck, Newspaper, LogOut, Eye, BarChart3 } from "lucide-react";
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
import { getApiBaseUrl, getWsUrl } from "@/lib/exchange-hub-api";
import { useWebSocket } from "@/hooks/useWebSocket";
import { LiveTradingEngine } from "../LiveTrading";


const Index = () => {
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  const { t } = useI18n();

  // AI Stats mocked data was removed as per Institutional Audit decisions

  const [isScanModalOpen, setIsScanModalOpen] = useState(false);
  const [scanLogs, setScanLogs] = useState<any[]>([]);
  const [scanProgress, setScanProgress] = useState(0);
  const [currentScanSymbol, setCurrentScanSymbol] = useState<string | null>(null);

  const [showUpgrade, setShowUpgrade] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanResults, setScanResults] = useState<CryptoAsset[] | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<CryptoAsset | null>(null);
  const [activeTab, setActiveTab] = useState("scan");
  const [hubStatus, setHubStatus] = useState<'online' | 'offline' | 'checking' | 'waking'>('checking');
  const [isCloud, setIsCloud] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResult, setSearchResult] = useState<CryptoAsset | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [marketType, setMarketType] = useState<'spot' | 'futures'>('spot');
  const [scanMode, setScanMode] = useState<'safe' | 'aggressive'>('safe');
  const [isManualAnalysisOpen, setIsManualAnalysisOpen] = useState(false);
  const [pendingManualResult, setPendingManualResult] = useState<CryptoAsset | null>(null);


  // Proteção obrigatória contra execução prematura
  useEffect(() => {
    if (user) {
      // AI Stats update removed
    }
  }, [user]);

  const { isLive, send: sendWS } = useWebSocket({
    url: getWsUrl(),
    onMessage: (msg) => {
      switch (msg.type) {
        case "PRICE_UPDATE":
          const update = msg.data;
          setScanResults(prev => prev ? prev.map(a => a.symbol === update.symbol ? { ...a, price: update.price } : a) : null);
          setSearchResult(prev => prev && prev.symbol === update.symbol ? { ...prev, price: update.price } : prev);
          break;
        case "SCAN_UPDATE":
          const logEntry = {
            id: Math.random().toString(36).substr(2, 9),
            type: msg.data.status,
            message: msg.data.detail,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
          };
          setScanLogs(prev => [...prev, logEntry]);
          if (msg.data.symbol) setCurrentScanSymbol(msg.data.symbol);
          break;
        case "SCAN_RESULT":
          const result = normalizeCryptoAsset(msg.data);
          if (result.symbol === "---") break; 
          setScanResults(prev => {
            const base = prev || [];
            if (base.find(a => a.symbol === result.symbol)) return base;
            return [...base, result].sort((a, b) => b.confidenceScore - a.confidenceScore);
          });
          setScanProgress(prev => Math.min(prev + 5, 95));
          break;
        case "SCAN_COMPLETE":
          setScanProgress(100);
          setIsScanning(false);
          toast.success("Varredura técnica concluída com sucesso.");
          break;
      }
    }
  });

  // 🔥 Sincronismo Institucional: Garante re-subscrição em caso de reconexão durante scan
  useEffect(() => {
    if (isLive && isScanning) {
      console.log("🔄 Reconexão detectada durante scan. Re-subscrevendo ao canal 'scans'...");
      sendWS({ type: 'SUBSCRIBE', data: { channel: 'scans' } });
    }
  }, [isLive, isScanning, sendWS]);

  const handleScan = useCallback(async () => {
    console.log(`🚀 Tentando iniciar varredura. Conexão ativa: ${isLive ? 'SIM' : 'NÃO'}`);

    if (!isLive) {
      toast.error("Sem conexão técnica com o backend institucional. Verifique se o servidor na Render está ativo.");
      console.warn("❌ Falha no disparo: WebSocket não está em estado LIVE (Handshake pendente). Verifique getApiBaseUrl().");
      return;
    }

    setScanResults([]);
    setScanLogs([]);
    setScanProgress(0);
    setCurrentScanSymbol(null);
    setIsScanModalOpen(true);
    setIsScanning(true);

    // 1. Assinar canal de telemetria
    sendWS({ type: 'SUBSCRIBE', data: { channel: 'scans' } });
    
    // 2. Iniciar varredura
    sendWS({ type: 'START_SCAN', data: { options: { market: marketType, mode: scanMode } } });
    localStorage.setItem('alpha_scan_mode', scanMode);
  }, [isLive, marketType, scanMode, sendWS]);

  const handleCancelScan = useCallback(() => {
    sendWS({ type: 'STOP_SCAN' });
    setIsScanning(false);
    setIsScanModalOpen(false);
    toast.error("Varredura interrompida pelo usuário.");
  }, [sendWS]);


  const handleSearch = useCallback(async () => {
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    setSelectedAsset(null);
    setScanResults(null);
    try {
      const found = await fetchAssetAnalysis(searchQuery, marketType);
      if (found === null || found.symbol === "---") {
        toast.error(`Par não encontrado em ${marketType === 'futures' ? 'Futuros' : 'Spot'}. Tente: BTC, ETH, SOL...`);
      } else {
        setPendingManualResult(found);
        setIsManualAnalysisOpen(true);
      }
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || "Erro na análise profunda.");
    } finally {
      setIsSearching(false);
    }
  }, [searchQuery, marketType]);

  const onManualAnalysisComplete = useCallback(() => {
    setIsManualAnalysisOpen(false);
    if (pendingManualResult) {
      setSearchResult(pendingManualResult);
      setPendingManualResult(null);
    }
  }, [pendingManualResult]);



  // Check Hub Connection Status with Cold Start handling
  useEffect(() => {
    let retryCount = 0;
    const maxRetries = 12; // Aumentado para 1.5 minutos de tolerância (12 * 8s)

    const checkHub = async () => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000); // 8s timeout manual

      try {
        const response = await fetch(`${getApiBaseUrl()}/market/health`, {
          signal: controller.signal
        });
        
        clearTimeout(timeoutId);
        
        if (response.ok) {
          setHubStatus('online');
          setIsCloud(!getApiBaseUrl().includes('localhost'));
          retryCount = 0;
        } else {
          handleFailure();
        }
      } catch (err) {
        clearTimeout(timeoutId);
        handleFailure();
      }
    };

    const handleFailure = () => {
      if (retryCount < maxRetries) {
        retryCount++;
        setHubStatus('waking');
        // Tenta novamente rapidamente durante o boot inicial
        setTimeout(checkHub, 8000); 
      } else {
        setHubStatus('offline');
      }
    };

    checkHub();
    const interval = setInterval(checkHub, 45000);
    return () => clearInterval(interval);
  }, []);

  // A proteção de autenticação e estado de loading agora é tratada pelo PrivateRoute no App.tsx

  if (selectedAsset) {
    return (
      <div className="min-h-screen bg-background">
        <div className="max-w-6xl mx-auto px-3 py-4">
          <CoinDetailView asset={selectedAsset} onBack={() => setSelectedAsset(null)} />
        </div>
        <AIBrain asset={selectedAsset} />
      </div>
    );
  }

  if (searchResult) {
    return (
      <div className="min-h-screen bg-background">
        <div className="max-w-6xl mx-auto px-3 py-4">
          <CoinDetailView asset={searchResult} onBack={() => setSearchResult(null)} />
        </div>
        <AIBrain asset={searchResult} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-20">
      {/* Compact Header */}
      <header className="border-b border-border/30 bg-card/40 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-3 py-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg gradient-bg-primary flex items-center justify-center">
              <Zap size={16} className="text-background" />
            </div>
            <div>
              <h1 className="text-base font-bold text-foreground leading-tight">{t("app_name")}</h1>
              <div className="flex items-center gap-1.5">
                <div className={`w-1.5 h-1.5 rounded-full ${
                  hubStatus === 'online' ? 'bg-success' : 
                  hubStatus === 'waking' ? 'bg-amber-500' : 'bg-destructive'
                } animate-pulse`} />
                <span className="text-[10px] text-muted-foreground uppercase">
                  {hubStatus === 'waking' ? 'Waking Up...' : `HUB ${hubStatus}`}
                </span>
                <span className="text-[10px] text-primary font-semibold">• {t("ai_active")}</span>
              </div>
            </div>
          </div>
            {/* Analytics and language block */}
            <div className="flex items-center gap-1">
              <LanguageSelector />
                <button
                  onClick={() => window.location.reload()}
                  title="Recarregar"
                  className="p-1.5 rounded-md hover:bg-secondary/50 transition-colors text-muted-foreground hover:text-foreground"
                >
                  <Activity size={14} />
                </button>
                <button
                  onClick={() => logout()}
                  title={t("logout")}
                  className="p-1.5 rounded-md hover:bg-secondary/50 transition-colors text-muted-foreground hover:text-foreground"
                >
                  <LogOut size={14} />
                </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-3 py-3 space-y-3">
        {/* Navigation Tabs */}
        <Tabs defaultValue="overview" className="space-y-3 w-full">
          <TabsList className="bg-card/80 border border-border/30 flex w-full gap-0.5 p-0.5 rounded-xl h-auto">
            <TabsTrigger value="overview" className="flex-1 text-[12px] py-2 px-2 rounded-lg data-[state=active]:bg-primary data-[state=active]:text-primary-foreground gap-1">
              <Eye size={13} />
              {t("overview")}
            </TabsTrigger>
            <TabsTrigger value="signals" className="flex-1 text-[12px] py-2 px-2 rounded-lg data-[state=active]:bg-primary data-[state=active]:text-primary-foreground gap-1">
              <TrendingUp size={13} />
              {t("signals")}
            </TabsTrigger>
            <TabsTrigger value="live" className="flex-1 text-[12px] py-2 px-2 rounded-lg data-[state=active]:bg-primary data-[state=active]:text-primary-foreground gap-1">
              <Zap size={13} className="text-amber-400" />
              Live
            </TabsTrigger>
            <TabsTrigger value="analysis" className="flex-1 text-[12px] py-2 px-2 rounded-lg data-[state=active]:bg-primary data-[state=active]:text-primary-foreground gap-1">
              <BarChart3 size={13} />
              {t("analysis")}
            </TabsTrigger>
            <TabsTrigger value="ico" className="flex-1 text-[12px] py-2 px-2 rounded-lg data-[state=active]:bg-primary data-[state=active]:text-primary-foreground gap-1">
              <ShieldCheck size={13} />
              {t("ico_analysis")}
            </TabsTrigger>
            <TabsTrigger value="news" className="flex-1 text-[12px] py-2 px-2 rounded-lg data-[state=active]:bg-primary data-[state=active]:text-primary-foreground gap-1">
              <Newspaper size={13} />
              {t("news")}
            </TabsTrigger>
          </TabsList>

          {/* ═══ OVERVIEW TAB ═══ */}
          <TabsContent value="overview" className="mt-0 border-0 p-0">
            <MarketMacroDashboard />
          </TabsContent>

          {/* ═══ SIGNALS TAB ═══ */}
          <TabsContent value="signals" className="mt-0 border-0 p-0">
            <div className="space-y-3">
              <div className="glass-card p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Radar size={15} className="text-accent" />
                  <h3 className="text-sm font-semibold text-foreground">{t("auto_scan")}</h3>
                </div>
                <div className="flex gap-2 mb-3">
                  <Button
                    onClick={handleScan}
                    disabled={isScanning}
                    className="flex-[3] gradient-bg-primary text-background font-semibold hover:opacity-90 transition-opacity border-0 h-11"
                  >
                    {isScanning ? (
                      <span className="flex items-center gap-2">
                        <div className="w-4 h-4 border-2 border-background/30 border-t-background rounded-full animate-spin" />
                        {t("scanning")}
                      </span>
                    ) : (
                      <span className="flex items-center gap-2">
                        <Radar size={16} />
                        {t("scan_button")}
                      </span>
                    )}
                  </Button>
                  <Button
                    onClick={() => setScanMode(prev => prev === 'safe' ? 'aggressive' : 'safe')}
                    variant="outline"
                    className={`flex-1 h-11 border-border/40 font-bold text-[10px] uppercase tracking-tighter transition-all ${
                      scanMode === 'aggressive' 
                        ? 'bg-red-500/10 text-red-500 border-red-500/30' 
                        : 'bg-slate-500/5 text-slate-400'
                    }`}
                  >
                    {scanMode === 'aggressive' ? '🔥 Agressivo' : '🛡️ Seguro'}
                  </Button>
                </div>
              </div>

              <div className="glass-card p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Search size={15} className="text-primary" />
                  <h3 className="text-sm font-semibold text-foreground">{t("manual_search")}</h3>
                </div>

                {/* Spot / Futuros toggle */}
                <div className="flex gap-1 p-1 bg-secondary/40 rounded-lg mb-3 w-full">
                  <button
                    onClick={() => setMarketType('spot')}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-md transition-all ${
                      marketType === 'spot'
                        ? 'bg-sky-500 text-white shadow'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    💧 Spot
                  </button>
                  <button
                    onClick={() => setMarketType('futures')}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-md transition-all ${
                      marketType === 'futures'
                        ? 'bg-amber-500 text-white shadow'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    ⚡ Futuros
                  </button>
                </div>

                <div className="flex gap-2">
                  <Input
                    placeholder={marketType === 'futures' ? 'BTC, ETH, SOL (perpetual)' : t("search_placeholder")}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                    className="bg-secondary/50 border-border/50 h-11 text-sm"
                  />
                  <Button
                    onClick={handleSearch}
                    disabled={isSearching || !searchQuery.trim()}
                    className={`border-0 shrink-0 h-11 w-11 ${
                      marketType === 'futures'
                        ? 'bg-amber-500 hover:bg-amber-500/90 text-white'
                        : 'bg-primary text-primary-foreground hover:bg-primary/90'
                    }`}
                  >
                    {isSearching ? (
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <Search size={16} />
                    )}
                  </Button>
                </div>
                {marketType === 'futures' && (
                  <p className="text-[10px] text-amber-400/70 mt-2">
                    ⚡ Modo Futuros — analisando contratos perpétuos (Binance USDT-M)
                  </p>
                )}
              </div>

              {scanResults && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {scanResults.map((asset) => (
                    <CryptoCard key={asset.symbol} asset={asset} onClick={() => setSelectedAsset(asset)} />
                  ))}
                </div>
              )}
            </div>
          </TabsContent>

          {/* ═══ LIVE TRADING TAB ═══ */}
          <TabsContent value="live" className="mt-0 border-0 p-0">
            <LiveTradingEngine />
          </TabsContent>

          {/* ═══ ANALYSIS TAB ═══ */}
          <TabsContent value="analysis" className="mt-0 border-0 p-0 space-y-3">
            {isAuthenticated ? (
              <>
                <LiquidityMap />
                <FundamentalAnalysis />
              </>
            ) : <LoginWall feature={t("analysis")} />}
          </TabsContent>

          {/* ═══ ICO TAB ═══ */}
          <TabsContent value="ico" className="mt-0 border-0 p-0">
            {isAuthenticated ? <ICOScanner /> : <LoginWall feature={t("ico_analysis")} />}
          </TabsContent>

          {/* ═══ NEWS TAB ═══ */}
          <TabsContent value="news" className="mt-0 border-0 p-0">
            <NewsMonitor />
          </TabsContent>
        </Tabs>
      </main>

      <AIBrain asset={scanResults?.[0] ?? undefined} />
      {showUpgrade && <UpgradeModal onClose={() => setShowUpgrade(false)} />}
      
      <ScanProgressModal 
        isOpen={isScanModalOpen}
        onClose={() => setIsScanModalOpen(false)}
        logs={scanLogs}
        progress={scanProgress}
        currentSymbol={currentScanSymbol}
        foundCount={scanResults?.length || 0}
        onCancel={handleCancelScan}
      />

      <ManualAnalysisModal 
        isOpen={isManualAnalysisOpen}
        symbol={searchQuery}
        onComplete={onManualAnalysisComplete}
      />
    </div>
  );
};

export default Index;
