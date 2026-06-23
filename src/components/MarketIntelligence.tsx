import React, { useState, useEffect, useCallback } from "react";
import { 
  Zap, Globe, BarChart3, Crown, Search, Loader2, 
  Sparkles, AlertTriangle, TrendingUp, TrendingDown, 
  DollarSign, Activity, Calendar, ShieldAlert, BadgeInfo,
  CheckCircle2, Coins, Landmark
} from "lucide-react";
import { fetchMarketIntelligence } from "@/lib/exchange-hub-api";
import { useAuth } from "@/context/AuthContext";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

// Definindo sugestões estáticas de símbolos para autocomplete por mercado
const MARKET_SUGGESTIONS: Record<string, string[]> = {
  crypto: ["BTC/USDT", "ETH/USDT", "SOL/USDT", "BNB/USDT", "XRP/USDT"],
  stock: ["AAPL", "MSFT", "NVDA", "PETR4", "VALE3"],
  forex: ["EUR/USD", "GBP/USD", "USD/JPY", "AUD/USD", "USD/CAD"],
  commodity: ["GOLD", "SILVER", "OIL", "BRENT", "NATURAL_GAS"]
};

// Interface para tipagem do contrato de resposta (alinhado com src/lib/market-intelligence.ts)
interface BlockScore {
  score?: number;
  bias?: string;
  summary?: string;
  [key: string]: any;
}

interface AnalysisData {
  symbol: string;
  marketType: string;
  finalScore: number | null;
  finalBias: 'bullish' | 'bearish' | 'neutral';
  confidenceLevel: 'high' | 'medium' | 'low';
  applicableBlocks: string[];
  technicalAnalysis?: BlockScore | string;
  fundamentalAnalysis?: BlockScore | string;
  dividendAnalysis?: any | string;
  macroSectorAnalysis?: any | string;
  flowAnalysis?: any | string;
  catalystAnalysis?: any | string;
  valuationAnalysis?: any | string;
  riskAnalysis?: any | string;
  aiSummary: string;
  warnings: string[];
  unavailableData: string[];
  isMock?: boolean;
}

export const MarketIntelligence: React.FC = () => {
  const { user, isAdmin, refreshProfile } = useAuth();
  
  const [marketType, setMarketType] = useState<string>("crypto");
  const [symbol, setSymbol] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisData | null>(null);
  const [showSuggestions, setShowSuggestions] = useState<boolean>(false);

  // Sincronizar o mercado inicial com o segmento ativo do usuário
  useEffect(() => {
    const activeSegment = (user as any)?.activeSegment || "crypto";
    if (["crypto", "stock", "forex", "commodity"].includes(activeSegment)) {
      setMarketType(activeSegment);
    }
  }, [user]);

  const handleAnalyze = async (searchSymbol: string = symbol) => {
    const cleanSymbol = searchSymbol.trim().toUpperCase();
    if (!cleanSymbol) {
      toast.error("Por favor, digite um símbolo ativo.");
      return;
    }

    setLoading(true);
    setError(null);
    setSymbol(cleanSymbol);
    
    try {
      const data = await fetchMarketIntelligence(cleanSymbol, marketType);
      setAnalysis(data);
      void refreshProfile(); // Atualiza saldo de créditos ou perfil se necessário
      
      if (data.confidenceLevel === "low") {
        toast.warning("Análise concluída com baixo nível de confiança operacional.");
      } else {
        toast.success(`Análise de ${cleanSymbol} processada com sucesso!`);
      }
    } catch (err: any) {
      console.error("Erro na busca de Market Intelligence:", err);
      // Mensagens de erro amigáveis para o usuário
      const rawMsg = err.message || "";
      let friendlyMsg = "Ocorreu um erro ao obter os dados do ativo.";
      
      if (rawMsg.includes("400") || rawMsg.toLowerCase().includes("invalido") || rawMsg.toLowerCase().includes("obrigatório")) {
        friendlyMsg = "Parâmetros inválidos. Verifique se o ativo e o mercado estão corretos.";
      } else if (rawMsg.includes("404") || rawMsg.toLowerCase().includes("not found") || rawMsg.toLowerCase().includes("não encontrado")) {
        friendlyMsg = `O ativo "${cleanSymbol}" não foi encontrado no mercado ${marketType.toUpperCase()}.`;
      } else if (rawMsg.includes("429") || rawMsg.toLowerCase().includes("too many requests")) {
        friendlyMsg = "Limite de requisições excedido. Aguarde alguns segundos.";
      } else if (rawMsg.includes("fetch") || rawMsg.toLowerCase().includes("network") || rawMsg.toLowerCase().includes("conexão")) {
        friendlyMsg = "Falha de rede ao conectar-se ao Hub. Verifique sua conexão.";
      } else if (rawMsg.includes("500") || rawMsg.toLowerCase().includes("interno")) {
        friendlyMsg = "Erro interno no servidor de inteligência. Tente novamente mais tarde.";
      }
      
      setError(friendlyMsg);
      toast.error(friendlyMsg);
      setAnalysis(null);
    } finally {
      setLoading(false);
    }
  };

  const getBiasColor = (bias: string) => {
    if (bias === "bullish" || bias === "ALTA") return "text-primary border-primary/30 bg-primary/10 shadow-[0_0_15px_rgba(0,255,156,0.15)]";
    if (bias === "bearish" || bias === "BAIXA") return "text-destructive border-destructive/30 bg-destructive/10 shadow-[0_0_15px_rgba(239,68,68,0.15)]";
    return "text-amber-400 border-amber-500/30 bg-amber-500/10 shadow-[0_0_15px_rgba(245,158,11,0.15)]";
  };

  const getScoreColor = (score: number | null) => {
    if (score === null) return "text-white/40 border-white/10 bg-white/5";
    if (score >= 75) return "text-primary border-primary/30 bg-primary/5";
    if (score >= 50) return "text-amber-400 border-amber-500/20 bg-amber-500/5";
    return "text-destructive border-destructive/20 bg-destructive/5";
  };

  const getFilteredSuggestions = () => {
    const suggestions = MARKET_SUGGESTIONS[marketType] || [];
    if (!symbol.trim()) return suggestions.slice(0, 5);
    return suggestions.filter(s => s.toLowerCase().includes(symbol.toLowerCase()));
  };

  const isBlockVisible = (blockKey: string) => {
    if (!analysis) return false;
    return analysis.applicableBlocks.includes(blockKey);
  };

  const renderBlockCard = (
    title: string,
    blockKey: string,
    data: any,
    icon: React.ReactNode,
    renderContent: (info: any) => React.ReactNode
  ) => {
    if (!isBlockVisible(blockKey)) return null;

    const isUnavailable = data === "dados indisponíveis" || !data;

    return (
      <div 
        key={blockKey}
        className={cn(
          "relative group rounded-2xl border transition-all duration-300 overflow-hidden",
          isUnavailable 
            ? "border-white/5 bg-[#141432]/20 opacity-60" 
            : "border-[#4F46E5]/15 bg-[#141432]/45 backdrop-blur-md hover:border-[#4F46E5]/35 hover:shadow-[0_8px_24px_rgba(79,70,229,0.1)]"
        )}
      >
        {/* Glow de fundo ativo */}
        {!isUnavailable && (
          <div className="absolute -inset-[100px] bg-gradient-to-tr from-[#4F46E5]/5 via-transparent to-[#00D1FF]/5 blur-3xl opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
        )}

        <div className="relative p-5 md:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={cn(
                "w-9 h-9 rounded-xl flex items-center justify-center border",
                isUnavailable
                  ? "bg-white/5 border-white/10 text-white/40"
                  : "bg-[#4F46E5]/10 border-[#4F46E5]/20 text-[#00D1FF]"
              )}>
                {icon}
              </div>
              <h4 className="text-[12px] md:text-sm font-black text-white uppercase tracking-wider">{title}</h4>
            </div>
            {data && typeof data === "object" && typeof data.score === "number" && (
              <span className={cn(
                "text-xs font-black px-2 py-0.5 rounded-md border",
                getScoreColor(data.score)
              )}>
                {data.score} PTS
              </span>
            )}
            {isUnavailable && (
              <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded bg-white/5 border border-white/10 text-white/40">
                Indisponível
              </span>
            )}
          </div>

          <div className="text-xs md:text-sm leading-relaxed text-[#9CA3D4]/95">
            {isUnavailable ? (
              <div className="flex items-center gap-2 text-white/30 py-2">
                <BadgeInfo size={14} />
                <span>Dados indisponíveis para este bloco de análise.</span>
              </div>
            ) : (
              renderContent(data)
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="w-full max-w-6xl mx-auto space-y-8 relative z-10">
      
      {/* HUD de Entrada & Busca */}
      <div className="relative group">
        <div className="absolute -inset-px rounded-2xl bg-gradient-to-br from-[#4F46E5]/30 via-transparent to-[#00D1FF]/25 opacity-60 group-hover:opacity-100 transition-opacity pointer-events-none" />
        <div className="relative bg-[#0a0a1a]/80 backdrop-blur-xl border border-[#4F46E5]/15 p-5 md:p-8 rounded-2xl space-y-6">
          
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h3 className="text-base md:text-lg font-black text-white uppercase tracking-widest flex items-center gap-2">
                <Sparkles size={18} className="text-[#00D1FF] animate-pulse" />
                Market Intelligence Engine
              </h3>
              <p className="text-xs text-[#9CA3D4]/80 font-medium mt-1">
                Gere análises cruzadas unificadas de mercados tradicionais e digitais em tempo real.
              </p>
            </div>
            
            {/* Seletor de Tipo de Mercado */}
            <div className="flex p-1 bg-[#141432]/60 border border-[#4F46E5]/15 rounded-xl self-start md:self-auto">
              {[
                { id: "crypto", label: "Cripto", icon: Coins },
                { id: "stock", label: "Ações", icon: BarChart3 },
                { id: "forex", label: "Forex", icon: Globe },
                { id: "commodity", label: "Commodities", icon: Landmark }
              ].map(item => (
                <button
                  key={item.id}
                  onClick={() => {
                    setMarketType(item.id);
                    setSymbol("");
                    setAnalysis(null);
                    setError(null);
                  }}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all",
                    marketType === item.id 
                      ? "bg-gradient-to-r from-[#4F46E5] to-[#6366F1] text-white shadow-md"
                      : "text-[#9CA3D4] hover:text-white"
                  )}
                >
                  <item.icon size={12} />
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Input e Ação de Pesquisa */}
          <div className="relative flex gap-3 max-w-3xl">
            <div className="relative flex-1">
              <Input
                placeholder={
                  marketType === "crypto"
                    ? "Símbolo (Ex: BTC/USDT, ETH/USDT...)"
                    : marketType === "stock"
                    ? "Código da Ação (Ex: AAPL, PETR4...)"
                    : marketType === "forex"
                    ? "Par Cambial (Ex: EUR/USD, GBP/USD...)"
                    : "Commodity (Ex: GOLD, OIL, BRENT...)"
                }
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                className="bg-[#0a0a1a]/65 border-[#4F46E5]/20 focus-visible:border-[#00D1FF]/50 h-12 md:h-14 w-full rounded-xl text-xs md:text-sm font-medium placeholder:text-[#9CA3D4]/40"
              />
              
              {/* Autocomplete Suggestions */}
              {showSuggestions && getFilteredSuggestions().length > 0 && (
                <div className="absolute z-50 left-0 right-0 mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-[#4F46E5]/20 bg-[#0c0c20]/95 backdrop-blur-md shadow-[0_10px_30px_rgba(0,0,0,0.8)]">
                  <div className="py-1.5">
                    {getFilteredSuggestions().map(s => (
                      <button
                        key={s}
                        type="button"
                        onMouseDown={() => {
                          setSymbol(s);
                          setShowSuggestions(false);
                          handleAnalyze(s);
                        }}
                        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-bold text-[#9CA3D4] hover:bg-[#4F46E5]/20 hover:text-white transition-colors"
                      >
                        <span>{s}</span>
                        <span className="text-[9px] text-[#00D1FF]/70 font-semibold uppercase tracking-wider">
                          {marketType.toUpperCase()}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <Button
              onClick={() => handleAnalyze()}
              disabled={loading || !symbol.trim()}
              className="bg-gradient-to-r from-[#00D1FF] to-[#4F46E5] hover:brightness-110 text-white font-black px-6 h-12 md:h-14 rounded-xl shadow-[0_4px_16px_rgba(0,209,255,0.25)] shrink-0 transition-all gap-2 text-xs md:text-sm"
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>ANALISANDO...</span>
                </>
              ) : (
                <>
                  <Search size={16} />
                  <span>ANALISAR ATIVO</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* Exibição de Error State */}
      {error && (
        <div className="p-4 rounded-xl border border-destructive/15 bg-destructive/5 text-destructive text-center text-xs md:text-sm font-semibold max-w-3xl mx-auto flex items-center justify-center gap-2">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Loader Global */}
      {loading && (
        <div className="py-16 text-center space-y-4">
          <Loader2 size={40} className="text-[#00D1FF] animate-spin mx-auto" />
          <p className="text-xs text-[#9CA3D4] font-black uppercase tracking-widest animate-pulse">
            Consultando fontes do mercado tradicional e cruzando dados de IA...
          </p>
        </div>
      )}

      {/* Renderização da Análise */}
      {analysis && !loading && (
        <div className="space-y-6 md:space-y-8">
          
          {/* Alerta de Confiança Baixa (Confidence Level: Low) */}
          {analysis.confidenceLevel === "low" && (
            <div className="relative group">
              <div className="absolute -inset-px rounded-xl bg-gradient-to-r from-amber-500/25 to-destructive/25 opacity-100 blur-[2px] pointer-events-none" />
              <div className="relative bg-gradient-to-r from-amber-500/10 to-destructive/10 border border-amber-500/30 p-4 rounded-xl flex items-start gap-3">
                <ShieldAlert size={18} className="text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h5 className="text-xs font-black text-amber-400 uppercase tracking-wider">Aviso de Baixa Confiança de Dados</h5>
                  <p className="text-[11px] text-[#9CA3D4] leading-relaxed">
                    A análise retornou com baixo nível de integridade devido à ausência ou indisponibilidade de blocos de dados opcionais/obrigatórios para este ativo. Prossiga com cautela operacional extra.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Banner Principal de Viés, Score e Identificação */}
          <div className="relative group">
            <div className="absolute -inset-px rounded-2xl bg-gradient-to-br from-[#4F46E5]/20 via-transparent to-[#00D1FF]/20 opacity-60 pointer-events-none" />
            <div className="relative bg-[#0a0a1a]/70 border border-[#4F46E5]/15 p-5 md:p-8 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <h2 className="text-2xl md:text-3xl font-black text-white tracking-tight uppercase leading-none">{analysis.symbol}</h2>
                  <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded bg-[#4F46E5]/10 border border-[#4F46E5]/20 text-[#00D1FF]">
                    {analysis.marketType}
                  </span>
                  {analysis.isMock && (
                    <span className="text-[9px] font-black uppercase tracking-[0.15em] px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/25 text-amber-400">
                      MOCK/DEV
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3 md:gap-5 text-xs text-[#9CA3D4]">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 size={13} className="text-primary" />
                    <span>Nível de Confiança:</span>
                    <strong className="text-white uppercase tracking-wider">{analysis.confidenceLevel}</strong>
                  </div>
                  {analysis.unavailableData.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <AlertTriangle size={13} className="text-amber-400" />
                      <span>Blocos Omitidos:</span>
                      <strong className="text-white">{analysis.unavailableData.length}</strong>
                    </div>
                  )}
                </div>
              </div>

              {/* Score & Bias */}
              <div className="flex items-center gap-4 self-start md:self-auto">
                <div className="text-right">
                  <span className="text-[10px] font-black text-[#9CA3D4]/60 uppercase tracking-wider block">Bias Ponderado</span>
                  <span className={cn(
                    "inline-block text-xs font-black uppercase tracking-widest px-3 py-1 rounded-full border mt-1",
                    getBiasColor(analysis.finalBias)
                  )}>
                    {analysis.finalBias}
                  </span>
                </div>
                <div className="h-12 w-px bg-white/10" />
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="text-[10px] font-black text-[#9CA3D4]/60 uppercase tracking-wider block">Score Geral</span>
                    <span className="text-2xl md:text-3xl font-black text-white tracking-tighter mt-1 block">
                      {analysis.finalScore !== null ? `${analysis.finalScore}/100` : "N/A"}
                    </span>
                  </div>
                  <div className={cn(
                    "w-12 h-12 rounded-2xl flex items-center justify-center border font-black text-lg",
                    getScoreColor(analysis.finalScore)
                  )}>
                    {analysis.finalScore !== null ? `${analysis.finalScore}` : "-"}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Grid de Cards de Análise */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6">
            
            {/* CARD: Resumo IA (Renderizado completo em cima se aplicável) */}
            {isBlockVisible("aiSummary") && (
              <div className="col-span-1 md:col-span-2 relative group rounded-2xl border border-[#4F46E5]/15 bg-[#141432]/35 backdrop-blur-md p-5 md:p-6 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#4F46E5]/15 border border-[#4F46E5]/30 flex items-center justify-center text-[#00D1FF]">
                    <Sparkles size={14} className="animate-pulse" />
                  </div>
                  <h4 className="text-xs md:text-sm font-black text-white uppercase tracking-wider">Conclusão & Resumo de IA</h4>
                </div>
                <p className="text-xs md:text-sm leading-relaxed text-[#9CA3D4]/95 font-medium italic">
                  "{analysis.aiSummary}"
                </p>
              </div>
            )}

            {/* CARD: Técnico */}
            {renderBlockCard(
              "Leitura Técnica",
              "technicalAnalysis",
              analysis.technicalAnalysis,
              <Activity size={16} />,
              (info) => (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span>Tendência de Mercado:</span>
                    <span className={cn(
                      "font-black uppercase tracking-widest px-2 py-0.5 rounded text-[10px] border",
                      getBiasColor(info.trend)
                    )}>
                      {info.trend}
                    </span>
                  </div>
                  {info.indicators && (
                    <div className="grid grid-cols-2 gap-2 bg-[#0a0a1a]/40 p-2.5 rounded-lg border border-white/5 text-[11px] font-bold">
                      {info.indicators.rsi !== undefined && (
                        <div>RSI (14): <span className="text-white">{info.indicators.rsi}</span></div>
                      )}
                      {info.indicators.macd !== undefined && (
                        <div className="truncate">MACD: <span className="text-white">{info.indicators.macd}</span></div>
                      )}
                      {info.indicators.ema9 !== undefined && (
                        <div>EMA 9: <span className="text-white">{info.indicators.ema9}</span></div>
                      )}
                      {info.indicators.ema21 !== undefined && (
                        <div>EMA 21: <span className="text-white">{info.indicators.ema21}</span></div>
                      )}
                    </div>
                  )}
                  {info.supportResistance && info.supportResistance.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-[10px] text-white/55 font-bold uppercase tracking-wider block">Suportes / Resistências:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {info.supportResistance.map((sr: string) => (
                          <span key={sr} className="text-[10px] bg-white/5 border border-white/10 px-2 py-0.5 rounded text-white">{sr}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  <p className="text-[11px] text-[#9CA3D4]/80 leading-relaxed border-t border-white/5 pt-2 mt-2">{info.summary}</p>
                </div>
              )
            )}

            {/* CARD: Fundamentos (Hold/Tokenomics) */}
            {renderBlockCard(
              "Análise de Fundamentos",
              "fundamentalAnalysis",
              analysis.fundamentalAnalysis,
              <Coins size={16} />,
              (info) => (
                <div className="space-y-3">
                  {info.metrics && Object.keys(info.metrics).length > 0 && (
                    <div className="grid grid-cols-2 gap-2 bg-[#0a0a1a]/40 p-2.5 rounded-lg border border-white/5 text-[11px] font-bold">
                      {Object.entries(info.metrics).map(([key, val]: any) => (
                        <div key={key} className="truncate">
                          <span className="text-[#9CA3D4]/60 uppercase tracking-wide mr-1">{key}:</span>
                          <span className="text-white">{val}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="text-[11px] text-[#9CA3D4]/80 leading-relaxed">{info.summary}</p>
                </div>
              )
            )}

            {/* CARD: Macro/Setorial */}
            {renderBlockCard(
              "Análise Macro e Setorial",
              "macroSectorAnalysis",
              analysis.macroSectorAnalysis,
              <Globe size={16} />,
              (info) => (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-1.5 text-[11px] font-bold bg-[#0a0a1a]/40 p-2.5 rounded-lg border border-white/5">
                    {info.sector && (
                      <div>Setor Ativo: <span className="text-white">{info.sector}</span></div>
                    )}
                    {info.industry && (
                      <div>Indústria: <span className="text-white">{info.industry}</span></div>
                    )}
                    {info.macroImpact && (
                      <div className="flex items-center gap-1.5">
                        Impacto Macro: 
                        <span className={cn(
                          "px-2 py-0.5 rounded text-[9px] border font-black uppercase",
                          info.macroImpact.includes("positivo") || info.macroImpact === "bullish" 
                            ? "bg-primary/10 border-primary/20 text-primary" 
                            : info.macroImpact.includes("negativo") || info.macroImpact === "bearish"
                            ? "bg-destructive/10 border-destructive/20 text-destructive"
                            : "bg-amber-500/10 border-amber-500/20 text-amber-400"
                        )}>
                          {info.macroImpact}
                        </span>
                      </div>
                    )}
                  </div>
                  <p className="text-[11px] text-[#9CA3D4]/80 leading-relaxed">{info.summary}</p>
                </div>
              )
            )}

            {/* CARD: Fluxo de Ordens */}
            {renderBlockCard(
              "Fluxo e Volume (Orderflow)",
              "flowAnalysis",
              analysis.flowAnalysis,
              <Activity size={16} />,
              (info) => (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-1.5 text-[11px] font-bold bg-[#0a0a1a]/40 p-2.5 rounded-lg border border-white/5">
                    {info.orderFlow && (
                      <div>Perfil do Fluxo: <span className="text-white capitalize">{info.orderFlow}</span></div>
                    )}
                    {info.institutionalParticipation && (
                      <div>Adesão Institucional: <span className="text-white capitalize">{info.institutionalParticipation}</span></div>
                    )}
                    {info.volumeProfile && info.volumeProfile !== "dados indisponíveis" && (
                      <div className="truncate">Volume Profile: <span className="text-white">{info.volumeProfile}</span></div>
                    )}
                  </div>
                  <p className="text-[11px] text-[#9CA3D4]/80 leading-relaxed">{info.summary}</p>
                </div>
              )
            )}

            {/* CARD: Catalisadores */}
            {renderBlockCard(
              "Eventos & Catalisadores",
              "catalystAnalysis",
              analysis.catalystAnalysis,
              <Calendar size={16} />,
              (info) => (
                <div className="space-y-3">
                  {info.newsSentiment && (
                    <div className="flex items-center gap-2 text-[11px] font-bold bg-[#0a0a1a]/40 p-2.5 rounded-lg border border-white/5">
                      <span>Sentimento de Notícias:</span>
                      <span className={cn(
                        "px-2 py-0.5 rounded text-[9px] border font-black uppercase",
                        info.newsSentiment === "positivo" || info.newsSentiment === "bullish"
                          ? "bg-primary/10 border-primary/20 text-primary"
                          : info.newsSentiment === "negativo" || info.newsSentiment === "bearish"
                          ? "bg-destructive/10 border-destructive/20 text-destructive"
                          : "bg-amber-500/10 border-amber-500/20 text-amber-400"
                      )}>
                        {info.newsSentiment}
                      </span>
                    </div>
                  )}
                  {info.upcomingEvents && info.upcomingEvents.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[10px] text-white/55 font-bold uppercase tracking-wider block">Próximos Eventos do Ativo:</span>
                      <ul className="space-y-1 text-[11px] font-medium text-white/80 list-disc pl-4">
                        {info.upcomingEvents.map((evt: string, i: number) => (
                          <li key={i}>{evt}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <p className="text-[11px] text-[#9CA3D4]/80 leading-relaxed border-t border-white/5 pt-2">{info.summary}</p>
                </div>
              )
            )}

            {/* CARD: Riscos */}
            {renderBlockCard(
              "Matriz de Risco",
              "riskAnalysis",
              analysis.riskAnalysis,
              <ShieldAlert size={16} />,
              (info) => (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-1.5 text-[11px] font-bold bg-[#0a0a1a]/40 p-2.5 rounded-lg border border-white/5">
                    {info.volatilityRisk && (
                      <div>Risco de Volatilidade: <span className="text-white capitalize">{info.volatilityRisk}</span></div>
                    )}
                    {info.liquidityRisk && (
                      <div>Risco de Liquidez: <span className="text-white capitalize">{info.liquidityRisk}</span></div>
                    )}
                    {info.regulatoryRisk && (
                      <div>Risco Regulatório: <span className="text-white capitalize">{info.regulatoryRisk}</span></div>
                    )}
                  </div>
                  <p className="text-[11px] text-[#9CA3D4]/80 leading-relaxed">{info.summary}</p>
                </div>
              )
            )}

            {/* CARD: Dividendos (Stock apenas se aplicável) */}
            {renderBlockCard(
              "Dividendos & Rendimentos",
              "dividendAnalysis",
              analysis.dividendAnalysis,
              <DollarSign size={16} />,
              (info) => (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 bg-[#0a0a1a]/40 p-2.5 rounded-lg border border-white/5 text-[11px] font-bold">
                    {info.dividendYield !== undefined && (
                      <div>Dividend Yield: <span className="text-white">{info.dividendYield}</span></div>
                    )}
                    {info.payoutRatio !== undefined && (
                      <div>Payout Ratio: <span className="text-white">{info.payoutRatio}</span></div>
                    )}
                    {info.historyQuality && (
                      <div className="col-span-2">Qualidade do Histórico: <span className="text-white capitalize">{info.historyQuality}</span></div>
                    )}
                  </div>
                  <p className="text-[11px] text-[#9CA3D4]/80 leading-relaxed">{info.summary}</p>
                </div>
              )
            )}

            {/* CARD: Valuation (Stock apenas se aplicável) */}
            {renderBlockCard(
              "Valuation Tradicional",
              "valuationAnalysis",
              analysis.valuationAnalysis,
              <Landmark size={16} />,
              (info) => (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 bg-[#0a0a1a]/40 p-2.5 rounded-lg border border-white/5 text-[11px] font-bold">
                    {info.peRatio !== undefined && (
                      <div>P/E Ratio: <span className="text-white">{info.peRatio}</span></div>
                    )}
                    {info.pbRatio !== undefined && (
                      <div>P/B Ratio: <span className="text-white">{info.pbRatio}</span></div>
                    )}
                    {info.evToEbitda !== undefined && (
                      <div>EV/EBITDA: <span className="text-white">{info.evToEbitda}</span></div>
                    )}
                    {info.fairValueEstimate !== undefined && (
                      <div>Preço Justo (Valor): <span className="text-white">${info.fairValueEstimate}</span></div>
                    )}
                  </div>
                  <p className="text-[11px] text-[#9CA3D4]/80 leading-relaxed">{info.summary}</p>
                </div>
              )
            )}

          </div>

          {/* Avisos Extras/Alertas de Bloco */}
          {analysis.warnings.length > 0 && (
            <div className="p-4 rounded-xl border border-amber-500/20 bg-[#141432]/35 space-y-2">
              <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider">
                <AlertTriangle size={14} />
                <span>Observações e Avisos de Risco</span>
              </div>
              <ul className="list-disc pl-4 text-[11px] text-[#9CA3D4]/90 space-y-1">
                {analysis.warnings.map((w, idx) => (
                  <li key={idx} className="leading-relaxed">{w}</li>
                ))}
              </ul>
            </div>
          )}

        </div>
      )}

      {/* Placeholder do Estado Inicial */}
      {!analysis && !loading && (
        <div className="py-16 text-center rounded-2xl border border-[#4F46E5]/10 bg-[#141432]/10 max-w-xl mx-auto px-6 space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#4F46E5]/10 border border-[#4F46E5]/20 text-[#00D1FF]">
            <Sparkles size={20} />
          </div>
          <div className="space-y-1">
            <h4 className="text-sm font-black text-white uppercase tracking-wider">Nenhum Ativo Selecionado</h4>
            <p className="text-xs text-[#9CA3D4]/75 leading-relaxed">
              Use o seletor acima para escolher o mercado desejado e pesquise por um ativo para carregar o modelo de dados de inteligência multi-mercado.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1.5 border-t border-white/5 pt-4">
            <span className="text-[10px] font-black uppercase text-white/40 tracking-wider mr-1">Sugestões rápidas:</span>
            {MARKET_SUGGESTIONS[marketType]?.map(s => (
              <button
                key={s}
                onClick={() => {
                  setSymbol(s);
                  handleAnalyze(s);
                }}
                className="text-[9px] font-black bg-[#4F46E5]/10 hover:bg-[#4F46E5]/25 border border-[#4F46E5]/20 px-2.5 py-1 rounded-md text-white/80 transition-colors uppercase tracking-wider"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

    </div>
  );
};
