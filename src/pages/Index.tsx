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
import { Radar, Search, Activity, Zap, TrendingUp, ShieldCheck, Newspaper, LogOut, Eye, BarChart3, Bell } from "lucide-react";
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

  const [isScanModalOpen, setIsScanModalOpen] = useState(false);
  const [scanLogs, setScanLogs] = useState<any[]>([]);
  const [scanProgress, setScanProgress] = useState(0);
  const [currentScanSymbol, setCurrentScanSymbol] = useState<string | null>(null);

  const [showUpgrade, setShowUpgrade] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanResults, setScanResults] = useState<CryptoAsset[] | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<CryptoAsset | null>(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [hubStatus, setHubStatus] = useState<'online' | 'offline' | 'checking' | 'waking'>('checking');
  const [isCloud, setIsCloud] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResult, setSearchResult] = useState<CryptoAsset | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [marketType, setMarketType] = useState<'spot' | 'futures'>('spot');
  const [scanMode, setScanMode] = useState<'safe' | 'aggressive'>('safe');
  const [isManualAnalysisOpen, setIsManualAnalysisOpen] = useState(false);
  const [pendingManualResult, setPendingManualResult] = useState<CryptoAsset | null>(null);

  useEffect(() => {
    if (user) {
      // AI Stats update logic if needed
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

  useEffect(() => {
    if (isLive && isScanning) {
      sendWS({ type: 'SUBSCRIBE', data: { channel: 'scans' } });
    }
  }, [isLive, isScanning, sendWS]);

  const handleScan = useCallback(async () => {
    if (!isLive) {
      toast.error("Sem conexão técnica com o backend institucional.");
      return;
    }
    setScanResults([]);
    setScanLogs([]);
    setScanProgress(0);
    setCurrentScanSymbol(null);
    setIsScanModalOpen(true);
    setIsScanning(true);
    sendWS({ type: 'SUBSCRIBE', data: { channel: 'scans' } });
    sendWS({ type: 'START_SCAN', data: { options: { market: marketType, mode: scanMode } } });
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
        toast.error(`Par não encontrado em ${marketType === 'futures' ? 'Futuros' : 'Spot'}.`);
      } else {
        setPendingManualResult(found);
        setIsManualAnalysisOpen(true);
      }
    } catch (err: any) {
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

  useEffect(() => {
    const checkHub = async () => {
      try {
        const response = await fetch(`${getApiBaseUrl()}/market/health`);
        if (response.ok) setHubStatus('online');
      } catch (err) {}
    };
    checkHub();
    const interval = setInterval(checkHub, 45000);
    return () => clearInterval(interval);
  }, []);

  if (selectedAsset) {
    return (
      <div className="min-h-screen bg-background">
        <div className="max-w-[1400px] mx-auto px-6 py-6">
          <CoinDetailView asset={selectedAsset} onBack={() => setSelectedAsset(null)} />
        </div>
        <AIBrain asset={selectedAsset} />
      </div>
    );
  }

  if (searchResult) {
    return (
      <div className="min-h-screen bg-background">
        <div className="max-w-[1400px] mx-auto px-6 py-6">
          <CoinDetailView asset={searchResult} onBack={() => setSearchResult(null)} />
        </div>
        <AIBrain asset={searchResult} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-20 no-select">
      <header className="border-b border-white/5 bg-[#0B0F14]/80 backdrop-blur-2xl sticky top-0 z-50 py-3">
        <div className="max-w-[1400px] mx-auto px-6 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center shadow-[0_0_20px_rgba(0,255,156,0.3)]">
              <Zap size={22} className="text-black" />
            </div>
            <div>
              <h1 className="text-xl font-black text-white tracking-tight leading-none uppercase">Alpha Spark <span className="text-primary italic">Scan</span></h1>
              <div className="flex items-center gap-2 mt-1">
                 <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                 <span className="text-[10px] font-black text-muted-foreground tracking-widest uppercase">IA ATIVA • HUB ONLINE</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
               <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10">
                  <LanguageSelector />
               </div>
               <div className="w-px h-6 bg-white/10 mx-2" />
               <button className="p-2 rounded-xl border border-white/5 hover:bg-white/5 transition-colors relative">
                  <Bell size={18} className="text-muted-foreground" />
                  <div className="absolute top-2 right-2 w-2 h-2 bg-primary rounded-full border-2 border-[#0B0F14]" />
               </button>
               <button onClick={() => logout()} className="flex items-center gap-3 pl-4 border-l border-white/10 group">
                  <div className="w-9 h-9 rounded-full bg-primary/20 border-2 border-primary/40 flex items-center justify-center text-[11px] font-black text-primary group-hover:bg-primary group-hover:text-black transition-all">
                    AS
                  </div>
               </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1400px] mx-auto px-6 py-8 space-y-8">
        <Tabs defaultValue="overview" className="space-y-8 w-full" onValueChange={setActiveTab}>
          <div className="flex items-center justify-start overflow-x-auto scrollbar-hide">
            <TabsList className="bg-white/5 border border-white/10 p-1.5 rounded-2xl h-auto gap-1">
              {[
                { id: 'overview', label: 'Mercado Macro', icon: Eye },
                { id: 'signals', label: 'Sinais Alpha', icon: TrendingUp },
                { id: 'live', label: 'Live Pro', icon: Zap },
                { id: 'analysis', label: 'Análise Deep', icon: BarChart3 },
                { id: 'ico', label: 'ICOs & Gems', icon: ShieldCheck },
                { id: 'news', label: 'Notícias IA', icon: Newspaper },
              ].map((tab) => (
                <TabsTrigger 
                  key={tab.id}
                  value={tab.id} 
                  className="px-6 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all data-[state=active]:bg-primary data-[state=active]:text-black data-[state=active]:shadow-[0_0_20px_rgba(0,255,156,0.2)] gap-2 border border-transparent data-[state=active]:border-primary/20"
                >
                  <tab.icon size={14} className={tab.id === 'live' ? 'text-amber-400 group-data-[state=active]:text-black' : ''} />
                  {tab.label}
                  {tab.id === 'live' && <div className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse ml-0.5" />}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <TabsContent value="overview" className="mt-0 border-0 p-0">
            <MarketMacroDashboard />
          </TabsContent>

          <TabsContent value="signals" className="mt-0 border-0 p-0">
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="glass-premium p-6">
                  <div className="flex items-center gap-2 mb-4">
                    <Radar size={16} className="text-primary" />
                    <h3 className="text-xs font-black text-muted-foreground uppercase tracking-widest">{t("auto_scan")}</h3>
                  </div>
                  <div className="flex gap-4">
                    <Button onClick={handleScan} disabled={isScanning} className="flex-1 gradient-bg-primary text-black font-black h-12 rounded-xl">
                      {isScanning ? `${t("scanning")}...` : t("scan_button")}
                    </Button>
                    <Button onClick={() => setScanMode(prev => prev === 'safe' ? 'aggressive' : 'safe')} variant="outline" className={`w-32 h-12 rounded-xl border-white/10 font-black text-[10px] uppercase tracking-widest ${scanMode === 'aggressive' ? 'bg-destructive/10 text-destructive border-destructive/20' : 'bg-white/5 text-muted-foreground'}`}>
                      {scanMode === 'aggressive' ? '🔥 Agressivo' : '🛡️ Seguro'}
                    </Button>
                  </div>
                </div>

                <div className="glass-premium p-6">
                  <div className="flex items-center gap-1 p-1 bg-white/5 rounded-xl mb-4">
                    <button onClick={() => setMarketType('spot')} className={`flex-1 py-2 text-[10px] font-black rounded-lg transition-all ${marketType === 'spot' ? 'bg-primary text-black shadow-lg' : 'text-muted-foreground hover:text-white'}`}>💧 SPOT</button>
                    <button onClick={() => setMarketType('futures')} className={`flex-1 py-2 text-[10px] font-black rounded-lg transition-all ${marketType === 'futures' ? 'bg-amber-400 text-black shadow-lg' : 'text-muted-foreground hover:text-white'}`}>⚡ FUTUROS</button>
                  </div>
                  <div className="flex gap-3">
                    <Input placeholder={t("search_placeholder")} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleSearch()} className="bg-white/5 border-white/10 h-12 rounded-xl text-sm" />
                    <Button onClick={handleSearch} disabled={isSearching || !searchQuery.trim()} className="bg-primary hover:bg-primary/90 text-black w-12 h-12 rounded-xl shrink-0"><Search size={20} /></Button>
                  </div>
                </div>
              </div>

              {scanResults && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                  {scanResults.map((asset) => (
                    <CryptoCard key={asset.symbol} asset={asset} onClick={() => setSelectedAsset(asset)} />
                  ))}
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="live" className="mt-0 border-0 p-0">
            <LiveTradingEngine />
          </TabsContent>

          <TabsContent value="analysis" className="mt-0 border-0 p-0 space-y-6">
            {isAuthenticated ? (
              <>
                <LiquidityMap />
                <FundamentalAnalysis />
              </>
            ) : <LoginWall feature={t("analysis")} />}
          </TabsContent>

          <TabsContent value="ico" className="mt-0 border-0 p-0">
            {isAuthenticated ? <ICOScanner /> : <LoginWall feature={t("ico_analysis")} />}
          </TabsContent>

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
