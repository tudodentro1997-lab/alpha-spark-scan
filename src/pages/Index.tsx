import { useState, useCallback } from "react";
import { mockSentiment, type CryptoAsset } from "@/lib/crypto-data";
import { scanMarket, searchAndAnalyze } from "@/lib/binance-api";
import { getAIStats } from "@/lib/ai-learning";
import { useAuth } from "@/context/AuthContext";
import { CryptoCard } from "@/components/CryptoCard";
import { CoinDetailView } from "@/components/CoinDetailView";
import { SentimentDashboard } from "@/components/SentimentDashboard";
import { SignalBadge } from "@/components/SignalBadge";
import { AIBrain } from "@/components/AIBrain";
import { AuthModal, LoginWall, PlanBadge, UpgradeModal } from "@/components/AuthModal";
import { Radar, Search, Activity, Zap, TrendingUp, ShieldCheck, Newspaper, LogOut } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { ICOScanner } from "@/components/ICOScanner";
import { NewsMonitor } from "@/components/NewsMonitor";
import { FundamentalAnalysis } from "@/components/FundamentalAnalysis";

const Index = () => {
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanResults, setScanResults] = useState<CryptoAsset[] | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<CryptoAsset | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResult, setSearchResult] = useState<CryptoAsset | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [aiStats, setAiStats] = useState(getAIStats());

  // Updates AI stats when active
  const updateAiStats = useCallback(() => {
    setAiStats(getAIStats());
  }, []);

  const handleScan = useCallback(async () => {
    setIsScanning(true);
    setSelectedAsset(null);
    setSearchResult(null);
    try {
      const results = await scanMarket();
      setScanResults(results);
      toast.success(`${results.length} oportunidades encontradas!`);
    } catch (err) {
      console.error(err);
      toast.error("Erro ao conectar com a Binance. Tente novamente.");
    } finally {
      setIsScanning(false);
      updateAiStats();
    }
  }, []);

  const handleSearch = useCallback(async () => {
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    setSelectedAsset(null);
    setScanResults(null);
    try {
      const found = await searchAndAnalyze(searchQuery);
      setSearchResult(found);
      if (!found) {
        toast.error("Moeda não encontrada. Verifique o símbolo.");
      }
    } catch (err) {
      console.error(err);
      toast.error("Erro ao analisar. Tente novamente.");
    } finally {
      setIsSearching(false);
      updateAiStats();
    }
  }, [searchQuery]);

  // ── Auth Gate: show login screen while loading or not authenticated ───────
  if (isLoading) {
    return (
      <div style={{ minHeight: "100vh", background: "#0d1117", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ width: "40px", height: "40px", border: "3px solid #1f6feb", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <AuthModal defaultMode="login" />;  // No onClose — user MUST authenticate
  }

  // Detail view
  if (selectedAsset) {
    return (
      <div className="min-h-screen bg-background">
        <div className="max-w-6xl mx-auto px-4 py-8">
          <CoinDetailView asset={selectedAsset} onBack={() => setSelectedAsset(null)} />
        </div>
        <AIBrain asset={selectedAsset} />
      </div>
    );
  }

  // Search result detail
  if (searchResult) {
    return (
      <div className="min-h-screen bg-background">
        <div className="max-w-6xl mx-auto px-4 py-8">
          <CoinDetailView asset={searchResult} onBack={() => setSearchResult(null)} />
        </div>
        <AIBrain asset={searchResult} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border/50 bg-card/30 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl gradient-bg-primary flex items-center justify-center">
              <Zap size={20} className="text-background" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-foreground">Alpha Spark Scan</h1>
              <p className="text-xs text-muted-foreground">Análise Técnica Avançada</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex flex-col items-end mr-4">
              <span className="text-[10px] font-bold uppercase text-primary tracking-wider">Cérebro IA Ativo</span>
              <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                <span title="Win Rate nos trades registrados">{aiStats.winRate.toFixed(1)}% WR</span>
                <span className="w-1 h-1 rounded-full bg-border" />
                <span title="Média de Lucro nos Wins">+{aiStats.avgProfitPct.toFixed(1)}% R</span>
                <span className="w-1 h-1 rounded-full bg-border" />
                <span title="Média de Perda nos Stops">-{aiStats.avgLossPct.toFixed(1)}% R</span>
                {aiStats.isInDrawdown && (
                  <>
                     <span className="w-1 h-1 rounded-full bg-border" />
                     <span className="text-warning font-semibold">Modo Defensivo Ativo</span>
                  </>
                )}
              </div>
            </div>
            <div className="w-2 h-2 rounded-full bg-success animate-pulse-glow" />
            <span className="text-xs text-muted-foreground">Mercado Conectado</span>
            {/* User auth section */}
            {isAuthenticated && user ? (
              <div className="flex items-center gap-2 ml-4 pl-4 border-l border-border/50">
                <PlanBadge plano={user.plano as "free" | "premium" | "admin"} />
                <div className="hidden sm:flex flex-col">
                  <span className="text-xs font-semibold text-foreground leading-none">{user.nome.split(" ")[0]}</span>
                </div>
                {user.plano === "free" && (
                  <button
                    onClick={() => setShowUpgrade(true)}
                    style={{ padding: "4px 10px", borderRadius: "6px", background: "linear-gradient(135deg, rgba(245,158,11,0.2), rgba(249,115,22,0.2))", border: "1px solid rgba(245,158,11,0.4)", cursor: "pointer", color: "#f59e0b", fontSize: "10px", fontWeight: 700, letterSpacing: "0.3px", whiteSpace: "nowrap" }}
                  >
                    ↑ Upgrade
                  </button>
                )}
                <button
                  onClick={logout}
                  title="Sair"
                  className="p-1.5 rounded-md hover:bg-secondary/50 transition-colors text-muted-foreground hover:text-foreground"
                >
                  <LogOut size={14} />
                </button>
              </div>
            ) : null}
            {showUpgrade && <UpgradeModal onClose={() => setShowUpgrade(false)} />}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8 space-y-8">
        <Tabs defaultValue="market" className="space-y-8 w-full">
          <TabsList className="bg-card border border-border/50 flex w-full max-w-[780px] overflow-x-auto gap-2 p-1 scrollbar-hide">
            <TabsTrigger value="market" className="flex-0 whitespace-nowrap px-4 py-2 rounded-lg data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">Mercado Ativo</TabsTrigger>
            <TabsTrigger value="fundamental" className="flex-0 whitespace-nowrap px-4 py-2 rounded-lg data-[state=active]:bg-primary data-[state=active]:text-primary-foreground flex gap-1.5"><TrendingUp size={14}/>Análise de Mercado</TabsTrigger>
            <TabsTrigger value="ico" className="flex-0 whitespace-nowrap px-4 py-2 rounded-lg data-[state=active]:bg-primary data-[state=active]:text-primary-foreground flex gap-1.5"><ShieldCheck size={14}/> Análise de ICO</TabsTrigger>
            <TabsTrigger value="news" className="flex-0 whitespace-nowrap px-4 py-2 rounded-lg data-[state=active]:bg-primary data-[state=active]:text-primary-foreground flex gap-1.5"><Newspaper size={14}/> Notícias</TabsTrigger>
          </TabsList>

          <TabsContent value="market" className="space-y-8 mt-0 border-0 p-0">
        {/* Sentiment Dashboard */}
        <section>
          <div className="flex items-center gap-2 mb-4">
            <Activity size={18} className="text-primary" />
            <h2 className="text-lg font-semibold text-foreground">Sentimento de Mercado</h2>
          </div>
          <SentimentDashboard sentiment={mockSentiment} />
        </section>

        {/* Actions Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Auto Scan */}
          <div className="glass-card p-6">
            <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
              <Radar size={18} className="text-accent" />
              Varredura Automática
            </h3>
            <p className="text-sm text-muted-foreground mb-4">
              Varre as principais criptos e identifica oportunidades com potencial ≥2% usando análise multi-timeframe ponderada.
            </p>
            <Button
              onClick={handleScan}
              disabled={isScanning}
              className="w-full gradient-bg-primary text-background font-semibold hover:opacity-90 transition-opacity border-0"
              size="lg"
            >
              {isScanning ? (
                <span className="flex items-center gap-2">
                  <div className="w-4 h-4 border-2 border-background/30 border-t-background rounded-full animate-spin" />
                  Analisando mercado...
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <Radar size={18} />
                  Verificação Automática
                </span>
              )}
            </Button>
          </div>

          {/* Manual Search */}
          <div className="glass-card p-6">
            <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
              <Search size={18} className="text-primary" />
              Pesquisa Manual
            </h3>
            <p className="text-sm text-muted-foreground mb-4">
              Analise uma moeda específica com indicadores técnicos detalhados, padrões gráficos e suportes/resistências.
            </p>
            <div className="flex gap-2">
              <Input
                placeholder="Ex: BTC, ETH, SOL..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                className="bg-secondary/50 border-border/50"
              />
              <Button
                onClick={handleSearch}
                disabled={isSearching || !searchQuery.trim()}
                className="bg-primary text-primary-foreground hover:bg-primary/90 border-0 shrink-0"
              >
                {isSearching ? (
                  <div className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                ) : (
                  <Search size={18} />
                )}
              </Button>
            </div>
          </div>
        </div>

        {/* Scan Results */}
        {scanResults && (
          <section>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <TrendingUp size={18} className="text-success" />
                <h2 className="text-lg font-semibold text-foreground">
                  Oportunidades Detectadas
                </h2>
                <span className="text-sm text-muted-foreground">({scanResults.length} ativos)</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>Apenas movimentos reais</span>
              </div>
            </div>

            {/* Classification summary */}
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-success/20 text-success border border-success/30">🚀 Confirmados</span>
                <span className="text-sm text-muted-foreground number-mono">{scanResults.filter(a => a.scanClassification === "MOVIMENTO_CONFIRMADO").length}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-warning/20 text-warning border border-warning/30">⚡ Pré-Movimento</span>
                <span className="text-sm text-muted-foreground number-mono">{scanResults.filter(a => a.scanClassification === "PRE_MOVIMENTO").length}</span>
              </div>
            </div>

            {scanResults.length === 0 && (
              <div className="glass-card p-8 text-center">
                <p className="text-muted-foreground">Nenhuma oportunidade forte detectada no momento. Todos os ativos foram filtrados por não atenderem aos critérios rigorosos de movimento.</p>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {scanResults.map((asset) => (
                <CryptoCard
                  key={asset.symbol}
                  asset={asset}
                  onClick={() => setSelectedAsset(asset)}
                />
              ))}
            </div>
          </section>
        )}

        {/* Empty state */}
        {!scanResults && !searchResult && (
          <div className="glass-card p-12 text-center">
            <div className="w-16 h-16 rounded-2xl gradient-bg-primary mx-auto flex items-center justify-center mb-4 opacity-50">
              <Radar size={32} className="text-background" />
            </div>
            <h3 className="text-lg font-semibold text-foreground mb-2">Pronto para analisar</h3>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Use a varredura automática para encontrar oportunidades ou pesquise uma moeda específica para análise técnica detalhada.
            </p>
          </div>
        )}
          </TabsContent>

          <TabsContent value="fundamental" className="mt-0 border-0 p-0">
            {isAuthenticated
              ? <FundamentalAnalysis />
              : <LoginWall feature="Análise de Mercado" />}
          </TabsContent>

          <TabsContent value="ico" className="mt-0 border-0 p-0">
            {isAuthenticated
              ? <ICOScanner />
              : <LoginWall feature="Análise de ICO" />}
          </TabsContent>

          <TabsContent value="news" className="mt-0 border-0 p-0">
            <NewsMonitor />
          </TabsContent>
        </Tabs>
      </main>
      {/* AIBrain FAB — SEMPRE visível, mesmo sem ativo selecionado */}
      <AIBrain asset={scanResults?.[0] ?? undefined} />
    </div>
  );
};

export default Index;
