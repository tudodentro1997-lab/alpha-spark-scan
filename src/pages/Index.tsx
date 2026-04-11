import { useState, useCallback } from "react";
import { mockSentiment, type CryptoAsset } from "@/lib/crypto-data";
import { scanMarket, searchAndAnalyze } from "@/lib/binance-api";
import { getAIStats } from "@/lib/ai-learning";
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
import { Radar, Search, Activity, Zap, TrendingUp, ShieldCheck, Newspaper, LogOut, Eye, BarChart3, Sparkles } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { ICOScanner } from "@/components/ICOScanner";
import { NewsMonitor } from "@/components/NewsMonitor";
import { FundamentalAnalysis } from "@/components/FundamentalAnalysis";
import { LiquidityMap } from "@/components/LiquidityMap";

const Index = () => {
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  const { t } = useI18n();
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanResults, setScanResults] = useState<CryptoAsset[] | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<CryptoAsset | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResult, setSearchResult] = useState<CryptoAsset | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [aiStats, setAiStats] = useState(getAIStats());
  const [proMode, setProMode] = useState(false);

  const updateAiStats = useCallback(() => setAiStats(getAIStats()), []);

  const handleScan = useCallback(async () => {
    setIsScanning(true);
    setSelectedAsset(null);
    setSearchResult(null);
    try {
      const results = await scanMarket();
      setScanResults(results);
      toast.success(`${results.length} ${t("opportunities_detected").toLowerCase()}!`);
    } catch (err) {
      console.error(err);
      toast.error("Erro ao conectar com a Binance.");
    } finally {
      setIsScanning(false);
      updateAiStats();
    }
  }, [t]);

  const handleSearch = useCallback(async () => {
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    setSelectedAsset(null);
    setScanResults(null);
    try {
      const found = await searchAndAnalyze(searchQuery);
      setSearchResult(found);
      if (!found) toast.error("Moeda não encontrada.");
    } catch (err) {
      console.error(err);
      toast.error("Erro ao analisar.");
    } finally {
      setIsSearching(false);
      updateAiStats();
    }
  }, [searchQuery]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <AuthModal defaultMode="login" />;
  }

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
                <div className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
                <span className="text-[10px] text-muted-foreground">{t("market_connected")}</span>
                <span className="text-[10px] text-primary font-semibold">• {t("ai_active")}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {/* AI Stats compact */}
            <div className="hidden sm:flex items-center gap-1.5 mr-2 text-[10px] text-muted-foreground">
              <span>{aiStats.winRate.toFixed(0)}% WR</span>
              <span className="text-success">+{aiStats.avgProfitPct.toFixed(1)}%</span>
              {aiStats.isInDrawdown && <span className="text-warning">{t("defensive_mode")}</span>}
            </div>
            <LanguageSelector />
            {isAuthenticated && user && (
              <div className="flex items-center gap-1 ml-1">
                <PlanBadge plano={user.plano as "free" | "premium" | "admin"} />
                {user.plano === "free" && (
                  <button
                    onClick={() => setShowUpgrade(true)}
                    className="px-2 py-1 rounded-md text-[10px] font-bold text-warning bg-warning/10 border border-warning/30 hover:bg-warning/20 transition-colors"
                  >
                    ↑ {t("upgrade")}
                  </button>
                )}
                <button
                  onClick={logout}
                  title={t("logout")}
                  className="p-1.5 rounded-md hover:bg-secondary/50 transition-colors text-muted-foreground hover:text-foreground"
                >
                  <LogOut size={14} />
                </button>
              </div>
            )}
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
          <TabsContent value="overview" className="space-y-3 mt-0 border-0 p-0">
            {/* Smart Summary */}
            <SmartSummary sentiment={mockSentiment} />

            {/* Pro Mode Toggle */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity size={14} className="text-primary" />
                <h2 className="text-sm font-semibold text-foreground">{t("market_sentiment")}</h2>
              </div>
              <div className="flex items-center bg-secondary/50 rounded-lg p-0.5 border border-border/30">
                <button
                  onClick={() => setProMode(false)}
                  className={`px-3 py-1 text-[11px] font-semibold rounded-md transition-all duration-200 ${
                    !proMode ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t("simple")}
                </button>
                <button
                  onClick={() => setProMode(true)}
                  className={`px-3 py-1 text-[11px] font-semibold rounded-md transition-all duration-200 ${
                    proMode ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t("pro")}
                </button>
              </div>
            </div>

            {/* Metrics Grid */}
            <MetricsGrid sentiment={mockSentiment} proMode={proMode} />

            {/* Quick Actions */}
            <div className="grid grid-cols-1 gap-2">
              <div className="glass-card p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Radar size={15} className="text-accent" />
                  <h3 className="text-sm font-semibold text-foreground">{t("auto_scan")}</h3>
                </div>
                <p className="text-[11px] text-muted-foreground mb-3">{t("auto_scan_desc")}</p>
                <Button
                  onClick={handleScan}
                  disabled={isScanning}
                  className="w-full gradient-bg-primary text-background font-semibold hover:opacity-90 transition-opacity border-0 h-11"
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
              </div>

              <div className="glass-card p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Search size={15} className="text-primary" />
                  <h3 className="text-sm font-semibold text-foreground">{t("manual_search")}</h3>
                </div>
                <p className="text-[11px] text-muted-foreground mb-3">{t("manual_search_desc")}</p>
                <div className="flex gap-2">
                  <Input
                    placeholder={t("search_placeholder")}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                    className="bg-secondary/50 border-border/50 h-11 text-sm"
                  />
                  <Button
                    onClick={handleSearch}
                    disabled={isSearching || !searchQuery.trim()}
                    className="bg-primary text-primary-foreground hover:bg-primary/90 border-0 shrink-0 h-11 w-11"
                  >
                    {isSearching ? (
                      <div className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                    ) : (
                      <Search size={16} />
                    )}
                  </Button>
                </div>
              </div>
            </div>

            {/* Scan Results */}
            {scanResults && (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <TrendingUp size={15} className="text-success" />
                    <h2 className="text-sm font-semibold text-foreground">{t("opportunities_detected")}</h2>
                    <span className="text-[11px] text-muted-foreground">({scanResults.length} {t("assets")})</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-success/20 text-success border border-success/30">🚀 {t("confirmed")}</span>
                    <span className="text-xs text-muted-foreground number-mono">{scanResults.filter(a => a.scanClassification === "MOVIMENTO_CONFIRMADO").length}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-warning/20 text-warning border border-warning/30">⚡ {t("pre_movement")}</span>
                    <span className="text-xs text-muted-foreground number-mono">{scanResults.filter(a => a.scanClassification === "PRE_MOVIMENTO").length}</span>
                  </div>
                </div>

                {scanResults.length === 0 && (
                  <div className="glass-card p-6 text-center">
                    <p className="text-sm text-muted-foreground">{t("no_opportunities")}</p>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {scanResults.map((asset) => (
                    <CryptoCard key={asset.symbol} asset={asset} onClick={() => setSelectedAsset(asset)} />
                  ))}
                </div>
              </section>
            )}

            {!scanResults && !searchResult && (
              <div className="glass-card p-8 text-center">
                <div className="w-12 h-12 rounded-xl gradient-bg-primary mx-auto flex items-center justify-center mb-3 opacity-50">
                  <Radar size={24} className="text-background" />
                </div>
                <h3 className="text-sm font-semibold text-foreground mb-1">{t("ready_to_analyze")}</h3>
                <p className="text-[12px] text-muted-foreground max-w-xs mx-auto">{t("ready_desc")}</p>
              </div>
            )}
          </TabsContent>

          {/* ═══ SIGNALS TAB ═══ */}
          <TabsContent value="signals" className="mt-0 border-0 p-0">
            <div className="space-y-3">
              <div className="glass-card p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Radar size={15} className="text-accent" />
                  <h3 className="text-sm font-semibold text-foreground">{t("auto_scan")}</h3>
                </div>
                <Button
                  onClick={handleScan}
                  disabled={isScanning}
                  className="w-full gradient-bg-primary text-background font-semibold hover:opacity-90 transition-opacity border-0 h-11"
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
              </div>

              <div className="glass-card p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Search size={15} className="text-primary" />
                  <h3 className="text-sm font-semibold text-foreground">{t("manual_search")}</h3>
                </div>
                <div className="flex gap-2">
                  <Input
                    placeholder={t("search_placeholder")}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                    className="bg-secondary/50 border-border/50 h-11 text-sm"
                  />
                  <Button
                    onClick={handleSearch}
                    disabled={isSearching || !searchQuery.trim()}
                    className="bg-primary text-primary-foreground hover:bg-primary/90 border-0 shrink-0 h-11 w-11"
                  >
                    {isSearching ? (
                      <div className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                    ) : (
                      <Search size={16} />
                    )}
                  </Button>
                </div>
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

      {/* AI Scan FAB */}
      <button
        onClick={() => {
          const brain = document.querySelector('[data-ai-brain-trigger]') as HTMLButtonElement;
          if (brain) brain.click();
        }}
        className="fixed bottom-4 right-4 z-50 w-12 h-12 rounded-full gradient-bg-primary flex items-center justify-center shadow-lg shadow-primary/20 hover:shadow-primary/40 transition-all duration-200 hover:scale-105 active:scale-95"
      >
        <Sparkles size={20} className="text-background" />
      </button>

      <AIBrain asset={scanResults?.[0] ?? undefined} />
      {showUpgrade && <UpgradeModal onClose={() => setShowUpgrade(false)} />}
    </div>
  );
};

export default Index;
