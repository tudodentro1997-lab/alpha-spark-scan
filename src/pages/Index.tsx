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
import * as LucideIcons from "lucide-react";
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
import { DigitalGlobe } from "@/components/DigitalGlobe";

const Index = () => {
  const { user, isAuthenticated, logout } = useAuth();
  const { t } = useI18n();

  const [activeTab, setActiveTab] = useState("overview");
  const [marketType, setMarketType] = useState<'spot' | 'futures'>('spot');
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
  const [pendingManualResult, setPendingManualResult] = useState<CryptoAsset | null>(null);
  const [showUpgrade, setShowUpgrade] = useState(false);

  const { isLive, send: sendWS } = useWebSocket({
    url: getWsUrl(),
    onMessage: (msg: any) => {
      // 📡 Processamento de Sinais de Varredura via WebSocket
      switch (msg.type) {
        case 'SCAN_UPDATE':
          if (msg.data?.status === 'PROGRESSO') {
            const stats = msg.data.stats;
            if (stats && stats.total > 0) {
              const calc = Math.round((stats.analyzed / stats.total) * 100);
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
            setScanResults(prev => prev ? [...prev, msg.data] : [msg.data]);
          }
          break;

        case 'SCAN_COMPLETE':
          setIsScanning(false);
          setScanProgress(100);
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
      const results = await fetchMarketScan();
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
  const handleSearch = useCallback(async () => {
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    // Abre o modal de animação enquanto carrega
    setIsManualAnalysisOpen(true);
    setPendingManualResult(null);
    try {
      const found = await fetchAssetAnalysis(searchQuery, marketType);
      if (found) {
        setPendingManualResult(found);
        // Resultado salvo — ManualAnalysisModal vai chamar onComplete() depois da animação
      } else {
        setIsManualAnalysisOpen(false);
        toast.error(`Ativo "${searchQuery.toUpperCase()}" não encontrado na Binance nem na ByBit em modo ${marketType.toUpperCase()}.`);
      }
    } catch (err: any) {
      setIsManualAnalysisOpen(false);
      toast.error(`Falha na análise: ${err.message || "Erro de conexão com o Hub"}`);
    } finally {
      setIsSearching(false);
    }
  }, [searchQuery, marketType]);

  // Quando animação de análise manual termina → mostra o resultado real
  const handleManualAnalysisComplete = useCallback(() => {
    setIsManualAnalysisOpen(false);
    if (pendingManualResult) {
      setSelectedAsset(pendingManualResult);
      setPendingManualResult(null);
    }
  }, [pendingManualResult]);

  if (selectedAsset) {
    return (
      <div className="min-h-screen bg-[#0B0F14]">
        <div className="max-w-[1400px] mx-auto px-6 py-12">
          <CoinDetailView asset={selectedAsset} onBack={() => setSelectedAsset(null)} />
        </div>
        <AIBrain asset={selectedAsset} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0F14] text-white selection:bg-primary/30 no-select pb-20 relative overflow-x-hidden">
      {/* 🔮 Background Atmospheric Enhancements */}
      <DigitalGlobe />
      <div className="absolute top-0 left-1/4 w-[600px] h-[400px] bg-primary/5 blur-[140px] rounded-full pointer-events-none z-0" />
      <div className="absolute top-[20%] right-0 w-[400px] h-[600px] bg-accent/5 blur-[160px] rounded-full pointer-events-none z-0" />
      <header className="border-b border-white/5 bg-[#0B0F14]/80 backdrop-blur-3xl sticky top-0 z-50 py-4">
        <div className="max-w-[1400px] mx-auto px-10 flex items-center justify-between">
          
          {/* Logo & Status Left Section */}
          <div className="flex items-center gap-6">
            <div className="w-12 h-12 rounded-2xl bg-secondary border border-white/10 flex items-center justify-center shadow-[0_8px_20px_rgba(0,0,0,0.4)] transition-transform hover:scale-105 active:scale-95 cursor-pointer">
              <LucideIcons.Zap size={24} className="text-primary drop-shadow-[0_0_8px_rgba(0,255,156,0.4)]" />
            </div>
            <div className="space-y-1">
              <h1 className="text-xl font-black tracking-tightest uppercase leading-none font-heading">
                 Alpha Spark <span className="text-primary italic">Scan</span>
              </h1>
              <div className="flex items-center gap-2">
                 <span className="text-[10px] font-black text-[#8B9CAD] uppercase tracking-[0.2em]">HUB ONLINE</span>
                 <div className="w-1 h-1 rounded-full bg-[#8B9CAD]/30" />
                 <div className="flex items-center gap-1.5">
                    <div className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-primary' : 'bg-amber-400'} animate-pulse`} />
                    <span className={`text-[10px] font-black uppercase tracking-widest ${isLive ? 'text-primary' : 'text-amber-400'}`}>
                      {isLive ? 'IA ATIVA' : 'MODO HTTP'}
                    </span>
                 </div>
              </div>
            </div>
          </div>

          {/* Action Right Section */}
          <div className="flex items-center gap-6">
               <div className="flex items-center gap-3 pr-6 border-r border-white/5">
                  <div className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-[11px] font-black text-[#8B9CAD] cursor-pointer hover:text-white transition-colors uppercase tracking-widest">
                     pt-BR
                  </div>
                  <button className="p-2.5 rounded-xl border border-white/5 hover:bg-white/5 transition-all text-[#8B9CAD] hover:text-white">
                     <LucideIcons.RefreshCw size={18} />
                  </button>
                  <button className="p-2.5 rounded-xl border border-white/5 hover:bg-white/5 transition-all text-[#8B9CAD] hover:text-white relative">
                     <LucideIcons.Bell size={18} />
                     <div className="absolute top-2.5 right-2.5 w-2 h-2 bg-[#FF4D4F] rounded-full border-2 border-[#0B0F14]" />
                  </button>
               </div>
               
               <button onClick={() => logout()} className="flex items-center gap-4 group transition-all">
                  <div className="flex flex-col items-end">
                     <span className="text-[12px] font-black text-white leading-none">Admin Spark</span>
                     <span className="text-[10px] font-bold text-primary opacity-60">PRO Trader</span>
                  </div>
                  <div className="w-11 h-11 rounded-full bg-primary/10 border-2 border-primary/20 flex items-center justify-center text-[13px] font-black text-primary group-hover:bg-primary group-hover:text-black transition-all shadow-[0_0_15px_rgba(0,255,156,0.1)]">
                    AS
                  </div>
               </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1400px] mx-auto px-10 py-12 space-y-12">
        {/* 🚀 Navigation Tabs - Fully Rounded Pill Style */}
        <Tabs defaultValue="overview" className="w-full space-y-12 relative z-10" onValueChange={setActiveTab}>
          <div className="flex items-center justify-center relative">
            {/* Neon highlight behind tabs */}
            <div className="absolute -inset-10 bg-primary/10 blur-[60px] rounded-full opacity-50 pointer-events-none" />
            
            <TabsList className="bg-white/5 border border-white/10 p-1.5 rounded-full h-auto gap-1 shadow-2xl relative z-10">
              {[
                { id: 'overview', label: 'Mercado Macro', icon: LucideIcons.Eye },
                { id: 'signals', label: 'Sinais Alpha', icon: LucideIcons.TrendingUp },
                { id: 'live', label: 'Live Pro', icon: LucideIcons.Zap },
                { id: 'analysis', label: 'Análise Deep', icon: LucideIcons.BarChart3 },
                { id: 'ico', label: 'ICOs & Gems', icon: LucideIcons.ShieldCheck },
                { id: 'news', label: 'Notícias IA', icon: LucideIcons.Newspaper },
              ].map((tab) => (
                <TabsTrigger 
                  key={tab.id}
                  value={tab.id} 
                  className="px-8 py-3 rounded-full text-[11px] font-black uppercase tracking-widest transition-all data-[state=active]:bg-primary data-[state=active]:text-black data-[state=active]:shadow-[0_8px_20px_rgba(0,255,156,0.37)] gap-3 border border-transparent data-[state=active]:border-white/20 whitespace-nowrap"
                >
                  <tab.icon size={16} />
                  {tab.label}
                  {tab.id === 'live' && <div className="w-1.5 h-1.5 rounded-full bg-destructive animate-pulse ml-1 shadow-[0_0_8px_rgba(255,77,79,0.6)]" />}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <TabsContent value="overview" className="mt-0 border-0 p-0">
            <MarketMacroDashboard />
          </TabsContent>

          <TabsContent value="signals" className="mt-0 border-0 p-0">
             <div className="space-y-10">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                   <div className="glass-premium p-8">
                      <div className="flex items-center gap-3 mb-6">
                        <LucideIcons.Radar size={18} className="text-primary" />
                        <h3 className="text-[12px] font-black text-white/40 uppercase tracking-[0.2em]">{t("auto_scan")}</h3>
                      </div>
                      <div className="flex gap-4">
                        <Button onClick={handleScan} disabled={isScanning} className="flex-1 gradient-bg-primary text-black font-black h-14 rounded-2xl shadow-lg hover:shadow-primary/20 transition-all">
                           {isScanning ? `${t("scanning")}...` : t("scan_button")}
                        </Button>
                        <Button onClick={() => setScanMode(prev => prev === 'safe' ? 'aggressive' : 'safe')} variant="outline" className={`w-36 h-14 rounded-2xl border-white/10 font-black text-[10px] uppercase tracking-widest ${scanMode === 'aggressive' ? 'bg-destructive/10 text-destructive border-destructive/20' : 'bg-white/5 text-[#8B9CAD]'}`}>
                           {scanMode === 'aggressive' ? '🔥 Agressivo' : '🛡️ Seguro'}
                        </Button>
                      </div>
                   </div>

                   <div className="glass-premium p-8">
                      <div className="flex items-center gap-1 p-1 bg-white/5 rounded-2xl mb-6">
                        <button onClick={() => setMarketType('spot')} className={`flex-1 py-3 text-[11px] font-black rounded-xl transition-all ${marketType === 'spot' ? 'bg-primary text-black shadow-xl scale-100' : 'text-[#8B9CAD] hover:text-white scale-95'}`}>💧 SPOT</button>
                        <button onClick={() => setMarketType('futures')} className={`flex-1 py-3 text-[11px] font-black rounded-xl transition-all ${marketType === 'futures' ? 'bg-accent text-black shadow-xl scale-100' : 'text-[#8B9CAD] hover:text-white scale-95'}`}>⚡ FUTUROS</button>
                      </div>
                      <div className="flex gap-4">
                        <Input 
                          placeholder={t("search_placeholder")} 
                          value={searchQuery} 
                          onChange={(e) => setSearchQuery(e.target.value)} 
                          onKeyDown={(e) => e.key === "Enter" && !isSearching && handleSearch()} 
                          className="bg-white/5 border-white/10 h-14 rounded-2xl text-[14px] font-medium placeholder:opacity-30" 
                        />
                        <Button 
                          onClick={handleSearch} 
                          disabled={isSearching || !searchQuery.trim()} 
                          className="bg-primary hover:bg-primary/90 text-black w-14 h-14 rounded-2xl shrink-0"
                        >
                          {isSearching ? <LucideIcons.Loader2 size={20} className="animate-spin" /> : <LucideIcons.Search size={24} />}
                        </Button>
                      </div>
                   </div>
                </div>

                {scanResults && scanResults.length > 0 && (
                   <div className="space-y-4">
                     <h3 className="text-[12px] font-black text-white/40 uppercase tracking-[0.2em] flex items-center gap-2">
                       <LucideIcons.Zap size={14} className="text-primary" />
                       {scanResults.length} Sinais Alpha Encontrados
                     </h3>
                     <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
                        {scanResults.map((asset) => (
                          <CryptoCard key={asset.symbol} asset={asset} onClick={() => setSelectedAsset(asset)} />
                        ))}
                     </div>
                   </div>
                )}

                {scanResults && scanResults.length === 0 && !isScanning && (
                  <div className="glass-premium p-10 text-center space-y-3">
                    <LucideIcons.BarChart3 size={36} className="text-amber-400 mx-auto" />
                    <h4 className="text-sm font-bold text-amber-400">Mercado em Calmaria</h4>
                    <p className="text-[11px] text-white/30 max-w-md mx-auto leading-relaxed">
                      Os filtros institucionais não identificaram nenhum ativo com confluência suficiente. Tente o modo Agressivo ou aguarde maior volatilidade.
                    </p>
                  </div>
                )}
             </div>
          </TabsContent>

          <TabsContent value="live" className="mt-0 border-0 p-0">
            <LiveTradingEngine />
          </TabsContent>
          
          <TabsContent value="analysis" className="mt-0 border-0 p-0 space-y-8">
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
        onClose={() => { setIsScanModalOpen(false); }}
        logs={scanLogs}
        progress={scanProgress}
        currentSymbol={currentScanSymbol}
        foundCount={scanResults?.length || 0}
        onCancel={handleCancelScan}
      />

      {/* Modal de animação da análise manual */}
      <ManualAnalysisModal 
        isOpen={isManualAnalysisOpen}
        symbol={searchQuery}
        onComplete={handleManualAnalysisComplete}
      />
    </div>
  );
};

export default Index;
