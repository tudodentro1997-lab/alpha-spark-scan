// @ts-nocheck
import React, { useState, useEffect } from "react";
import {
  Zap, Globe, BarChart3, Loader2,
  Sparkles, AlertTriangle, TrendingUp,
  DollarSign, Activity, Calendar, ShieldAlert, BadgeInfo,
  CheckCircle2, Coins, Landmark
} from "lucide-react";
import { fetchMarketIntelligence } from "@/lib/exchange-hub-api";
import { cn } from "@/lib/utils";

// =====================================================
// Tipos
// =====================================================
interface BlockScore {
  score?: number;
  bias?: string;
  summary?: string;
  [key: string]: any;
}

export interface MarketIntelligenceData {
  symbol: string;
  marketType: string;
  finalScore: number | null;
  finalBias: "bullish" | "bearish" | "neutral";
  confidenceLevel: "high" | "medium" | "low";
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

interface MarketIntelligencePanelProps {
  symbol: string;
  marketType: string;
  initialData?: MarketIntelligenceData;
  /** Modo compacto: títulos menores, padding reduzido */
  compact?: boolean;
}

// =====================================================
// Helpers de cores
// =====================================================
const getBiasColor = (bias: string) => {
  if (bias === "bullish" || bias === "ALTA")
    return "text-[#00FF9C] border-[#00FF9C]/30 bg-[#00FF9C]/10 shadow-[0_0_15px_rgba(0,255,156,0.15)]";
  if (bias === "bearish" || bias === "BAIXA")
    return "text-destructive border-destructive/30 bg-destructive/10 shadow-[0_0_15px_rgba(239,68,68,0.15)]";
  return "text-amber-400 border-amber-500/30 bg-amber-500/10 shadow-[0_0_15px_rgba(245,158,11,0.15)]";
};

const getScoreColor = (score: number | null) => {
  if (score === null) return "text-white/40 border-white/10 bg-white/5";
  if (score >= 75) return "text-[#00FF9C] border-[#00FF9C]/30 bg-[#00FF9C]/5";
  if (score >= 50) return "text-amber-400 border-amber-500/20 bg-amber-500/5";
  return "text-destructive border-destructive/20 bg-destructive/5";
};

// =====================================================
// Componente principal
// =====================================================
export const MarketIntelligencePanel: React.FC<MarketIntelligencePanelProps> = ({
  symbol,
  marketType,
  initialData,
  compact = false,
}) => {
  const [analysis, setAnalysis] = useState<MarketIntelligenceData | null>(initialData || null);
  const [loading, setLoading] = useState<boolean>(!initialData);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialData) {
      setAnalysis(initialData);
      setLoading(false);
      return;
    }
    if (!symbol || !marketType) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchMarketIntelligence(symbol.trim().toUpperCase(), marketType)
      .then((data) => {
        if (!cancelled) setAnalysis(data);
      })
      .catch((err: any) => {
        if (!cancelled) {
          const msg = err?.message || "";
          let friendly = "Erro ao carregar inteligência de mercado.";
          if (msg.includes("400")) friendly = "Parâmetros inválidos para Market Intelligence.";
          else if (msg.includes("404")) friendly = `Ativo "${symbol}" não encontrado para análise de inteligência.`;
          else if (msg.includes("429")) friendly = "Limite de requisições. Tente novamente em instantes.";
          else if (msg.includes("500")) friendly = "Erro interno no servidor de inteligência.";
          setError(friendly);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [symbol, marketType, initialData]);

  // ──────────────────────────────────────────────────
  // Helpers de renderização
  // ──────────────────────────────────────────────────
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
        {!isUnavailable && (
          <div className="absolute -inset-[100px] bg-gradient-to-tr from-[#4F46E5]/5 via-transparent to-[#00D1FF]/5 blur-3xl opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
        )}
        <div className={cn("relative space-y-4", compact ? "p-4" : "p-5 md:p-6")}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={cn(
                "w-8 h-8 rounded-xl flex items-center justify-center border",
                isUnavailable
                  ? "bg-white/5 border-white/10 text-white/40"
                  : "bg-[#4F46E5]/10 border-[#4F46E5]/20 text-[#00D1FF]"
              )}>
                {icon}
              </div>
              <h4 className={cn(
                "font-black text-white uppercase tracking-wider",
                compact ? "text-[10px]" : "text-[11px] md:text-sm"
              )}>{title}</h4>
            </div>
            {data && typeof data === "object" && typeof data.score === "number" && (
              <span className={cn("text-[10px] font-black px-2 py-0.5 rounded-md border", getScoreColor(data.score))}>
                {data.score} PTS
              </span>
            )}
            {isUnavailable && (
              <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded bg-white/5 border border-white/10 text-white/40">
                Indisponível
              </span>
            )}
          </div>

          <div className="text-xs leading-relaxed text-[#9CA3D4]/95">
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

  // ──────────────────────────────────────────────────
  // Estados de Loading e Erro
  // ──────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="py-8 flex flex-col items-center gap-3 text-center">
        <Loader2 size={28} className="text-[#00D1FF] animate-spin" />
        <p className="text-[10px] font-black uppercase tracking-widest text-[#9CA3D4]/70 animate-pulse">
          Carregando inteligência de mercado...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 rounded-xl border border-destructive/15 bg-destructive/5 text-destructive text-center text-xs font-semibold flex items-center justify-center gap-2">
        <AlertTriangle size={14} />
        <span>{error}</span>
      </div>
    );
  }

  if (!analysis) return null;

  // ──────────────────────────────────────────────────
  // Renderização dos Cards
  // ──────────────────────────────────────────────────
  return (
    <div className="space-y-5">
      
      {/* Aviso de Confiança Baixa */}
      {analysis.confidenceLevel === "low" && (
        <div className="relative">
          <div className="absolute -inset-px rounded-xl bg-gradient-to-r from-amber-500/25 to-destructive/25 opacity-100 blur-[2px] pointer-events-none" />
          <div className="relative bg-gradient-to-r from-amber-500/10 to-destructive/10 border border-amber-500/30 p-3 rounded-xl flex items-start gap-3">
            <ShieldAlert size={16} className="text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <h5 className="text-[10px] font-black text-amber-400 uppercase tracking-wider">Baixa Confiança de Dados</h5>
              <p className="text-[10px] text-[#9CA3D4] leading-relaxed">
                Análise com integridade reduzida — blocos de dados parciais ou indisponíveis. Prossiga com cautela extra.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Banner: Símbolo, Score e Viés */}
      <div className="relative">
        <div className="absolute -inset-px rounded-2xl bg-gradient-to-br from-[#4F46E5]/20 via-transparent to-[#00D1FF]/20 opacity-60 pointer-events-none" />
        <div className={cn(
          "relative bg-[#0a0a1a]/70 border border-[#4F46E5]/15 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4",
          compact ? "p-4" : "p-5 md:p-7"
        )}>
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={cn("font-black text-white tracking-tight uppercase leading-none", compact ? "text-lg" : "text-xl md:text-2xl")}>
                {analysis.symbol}
              </span>
              <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded bg-[#4F46E5]/10 border border-[#4F46E5]/20 text-[#00D1FF]">
                {analysis.marketType}
              </span>
              {analysis.isMock && (
                <span className="text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/25 text-amber-400">
                  MOCK/DEV
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[10px] text-[#9CA3D4]">
              <div className="flex items-center gap-1">
                <CheckCircle2 size={11} className="text-[#00FF9C]" />
                <span>Confiança: <strong className="text-white uppercase">{analysis.confidenceLevel}</strong></span>
              </div>
              {analysis.unavailableData.length > 0 && (
                <div className="flex items-center gap-1">
                  <AlertTriangle size={11} className="text-amber-400" />
                  <span>Blocos omitidos: <strong className="text-white">{analysis.unavailableData.length}</strong></span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4 self-start md:self-auto">
            <div className="text-right">
              <span className="text-[9px] font-black text-[#9CA3D4]/60 uppercase tracking-wider block">Viés Ponderado</span>
              <span className={cn(
                "inline-block text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full border mt-1",
                getBiasColor(analysis.finalBias)
              )}>
                {analysis.finalBias}
              </span>
            </div>
            <div className="h-10 w-px bg-white/10" />
            <div className="flex items-center gap-2">
              <div className="text-right">
                <span className="text-[9px] font-black text-[#9CA3D4]/60 uppercase tracking-wider block">Score</span>
                <span className="text-xl font-black text-white tracking-tighter mt-0.5 block">
                  {analysis.finalScore !== null ? `${analysis.finalScore}` : "N/A"}
                </span>
              </div>
              <div className={cn(
                "w-10 h-10 rounded-xl flex items-center justify-center border font-black text-sm",
                getScoreColor(analysis.finalScore)
              )}>
                {analysis.finalScore !== null ? `${analysis.finalScore}` : "-"}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* AI Summary */}
      {isBlockVisible("aiSummary") && (
        <div className={cn(
          "relative rounded-2xl border border-[#4F46E5]/15 bg-[#141432]/35 backdrop-blur-md space-y-3",
          compact ? "p-4" : "p-5 md:p-6"
        )}>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#4F46E5]/15 border border-[#4F46E5]/30 flex items-center justify-center text-[#00D1FF]">
              <Sparkles size={13} className="animate-pulse" />
            </div>
            <h4 className={cn("font-black text-white uppercase tracking-wider", compact ? "text-[10px]" : "text-xs md:text-sm")}>
              Conclusão &amp; Resumo de IA
            </h4>
          </div>
          <p className="text-[11px] leading-relaxed text-[#9CA3D4]/95 font-medium italic">
            "{analysis.aiSummary}"
          </p>
        </div>
      )}

      {/* Grid de Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

        {renderBlockCard(
          "Leitura Técnica", "technicalAnalysis", analysis.technicalAnalysis,
          <Activity size={14} />,
          (info) => (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span>Tendência:</span>
                <span className={cn("font-black uppercase tracking-widest px-2 py-0.5 rounded text-[9px] border", getBiasColor(info.trend))}>
                  {info.trend}
                </span>
              </div>
              {info.indicators && (
                <div className="grid grid-cols-2 gap-1.5 bg-[#0a0a1a]/40 p-2 rounded-lg border border-white/5 text-[10px] font-bold">
                  {info.indicators.rsi !== undefined && <div>RSI: <span className="text-white">{info.indicators.rsi}</span></div>}
                  {info.indicators.ema9 !== undefined && <div>EMA 9: <span className="text-white">{info.indicators.ema9}</span></div>}
                  {info.indicators.ema21 !== undefined && <div>EMA 21: <span className="text-white">{info.indicators.ema21}</span></div>}
                  {info.indicators.macd !== undefined && <div className="truncate">MACD: <span className="text-white">{info.indicators.macd}</span></div>}
                </div>
              )}
              {info.supportResistance?.length > 0 && (
                <div>
                  <span className="text-[9px] text-white/55 font-bold uppercase tracking-wider block mb-1">Suporte/Resistência:</span>
                  <div className="flex flex-wrap gap-1">
                    {info.supportResistance.map((sr: string) => (
                      <span key={sr} className="text-[9px] bg-white/5 border border-white/10 px-1.5 py-0.5 rounded text-white">{sr}</span>
                    ))}
                  </div>
                </div>
              )}
              <p className="text-[10px] text-[#9CA3D4]/80 leading-relaxed border-t border-white/5 pt-2">{info.summary}</p>
            </div>
          )
        )}

        {renderBlockCard(
          "Fundamentos", "fundamentalAnalysis", analysis.fundamentalAnalysis,
          <Coins size={14} />,
          (info) => (
            <div className="space-y-2">
              {info.metrics && Object.keys(info.metrics).length > 0 && (
                <div className="grid grid-cols-2 gap-1.5 bg-[#0a0a1a]/40 p-2 rounded-lg border border-white/5 text-[10px] font-bold">
                  {Object.entries(info.metrics).map(([key, val]: any) => (
                    <div key={key} className="truncate">
                      <span className="text-[#9CA3D4]/60 uppercase tracking-wide mr-1">{key}:</span>
                      <span className="text-white">{val}</span>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[10px] text-[#9CA3D4]/80 leading-relaxed">{info.summary}</p>
            </div>
          )
        )}

        {renderBlockCard(
          "Macro / Setorial", "macroSectorAnalysis", analysis.macroSectorAnalysis,
          <Globe size={14} />,
          (info) => (
            <div className="space-y-2">
              <div className="grid grid-cols-1 gap-1 text-[10px] font-bold bg-[#0a0a1a]/40 p-2 rounded-lg border border-white/5">
                {info.sector && <div>Setor: <span className="text-white">{info.sector}</span></div>}
                {info.industry && <div>Indústria: <span className="text-white">{info.industry}</span></div>}
                {info.macroImpact && (
                  <div className="flex items-center gap-1">
                    Impacto Macro:
                    <span className={cn(
                      "px-1.5 py-0.5 rounded text-[9px] border font-black uppercase",
                      info.macroImpact.includes("positivo") || info.macroImpact === "bullish"
                        ? "bg-[#00FF9C]/10 border-[#00FF9C]/20 text-[#00FF9C]"
                        : info.macroImpact.includes("negativo") || info.macroImpact === "bearish"
                        ? "bg-destructive/10 border-destructive/20 text-destructive"
                        : "bg-amber-500/10 border-amber-500/20 text-amber-400"
                    )}>{info.macroImpact}</span>
                  </div>
                )}
              </div>
              <p className="text-[10px] text-[#9CA3D4]/80 leading-relaxed">{info.summary}</p>
            </div>
          )
        )}

        {renderBlockCard(
          "Fluxo / Orderflow", "flowAnalysis", analysis.flowAnalysis,
          <Activity size={14} />,
          (info) => (
            <div className="space-y-2">
              <div className="grid grid-cols-1 gap-1 text-[10px] font-bold bg-[#0a0a1a]/40 p-2 rounded-lg border border-white/5">
                {info.orderFlow && <div>Perfil do Fluxo: <span className="text-white capitalize">{info.orderFlow}</span></div>}
                {info.institutionalParticipation && <div>Adesão Institucional: <span className="text-white capitalize">{info.institutionalParticipation}</span></div>}
                {info.volumeProfile && info.volumeProfile !== "dados indisponíveis" && (
                  <div className="truncate">Volume Profile: <span className="text-white">{info.volumeProfile}</span></div>
                )}
              </div>
              <p className="text-[10px] text-[#9CA3D4]/80 leading-relaxed">{info.summary}</p>
            </div>
          )
        )}

        {renderBlockCard(
          "Catalisadores", "catalystAnalysis", analysis.catalystAnalysis,
          <Calendar size={14} />,
          (info) => (
            <div className="space-y-2">
              {info.newsSentiment && (
                <div className="flex items-center gap-2 text-[10px] font-bold bg-[#0a0a1a]/40 p-2 rounded-lg border border-white/5">
                  <span>Sentimento:</span>
                  <span className={cn(
                    "px-1.5 py-0.5 rounded text-[9px] border font-black uppercase",
                    info.newsSentiment === "positivo" || info.newsSentiment === "bullish"
                      ? "bg-[#00FF9C]/10 border-[#00FF9C]/20 text-[#00FF9C]"
                      : info.newsSentiment === "negativo" || info.newsSentiment === "bearish"
                      ? "bg-destructive/10 border-destructive/20 text-destructive"
                      : "bg-amber-500/10 border-amber-500/20 text-amber-400"
                  )}>{info.newsSentiment}</span>
                </div>
              )}
              {info.upcomingEvents?.length > 0 && (
                <ul className="space-y-1 text-[10px] font-medium text-white/80 list-disc pl-4">
                  {info.upcomingEvents.map((evt: string, i: number) => <li key={i}>{evt}</li>)}
                </ul>
              )}
              <p className="text-[10px] text-[#9CA3D4]/80 leading-relaxed border-t border-white/5 pt-2">{info.summary}</p>
            </div>
          )
        )}

        {renderBlockCard(
          "Matriz de Risco", "riskAnalysis", analysis.riskAnalysis,
          <ShieldAlert size={14} />,
          (info) => (
            <div className="space-y-2">
              <div className="grid grid-cols-1 gap-1 text-[10px] font-bold bg-[#0a0a1a]/40 p-2 rounded-lg border border-white/5">
                {info.volatilityRisk && <div>Volatilidade: <span className="text-white capitalize">{info.volatilityRisk}</span></div>}
                {info.liquidityRisk && <div>Liquidez: <span className="text-white capitalize">{info.liquidityRisk}</span></div>}
                {info.regulatoryRisk && <div>Regulatório: <span className="text-white capitalize">{info.regulatoryRisk}</span></div>}
              </div>
              <p className="text-[10px] text-[#9CA3D4]/80 leading-relaxed">{info.summary}</p>
            </div>
          )
        )}

        {renderBlockCard(
          "Dividendos & Rendimentos", "dividendAnalysis", analysis.dividendAnalysis,
          <DollarSign size={14} />,
          (info) => (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1.5 bg-[#0a0a1a]/40 p-2 rounded-lg border border-white/5 text-[10px] font-bold">
                {info.dividendYield !== undefined && <div>Yield: <span className="text-white">{info.dividendYield}</span></div>}
                {info.payoutRatio !== undefined && <div>Payout: <span className="text-white">{info.payoutRatio}</span></div>}
                {info.historyQuality && <div className="col-span-2">Histórico: <span className="text-white capitalize">{info.historyQuality}</span></div>}
              </div>
              <p className="text-[10px] text-[#9CA3D4]/80 leading-relaxed">{info.summary}</p>
            </div>
          )
        )}

        {renderBlockCard(
          "Valuation Tradicional", "valuationAnalysis", analysis.valuationAnalysis,
          <Landmark size={14} />,
          (info) => (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1.5 bg-[#0a0a1a]/40 p-2 rounded-lg border border-white/5 text-[10px] font-bold">
                {info.peRatio !== undefined && <div>P/E: <span className="text-white">{info.peRatio}</span></div>}
                {info.pbRatio !== undefined && <div>P/B: <span className="text-white">{info.pbRatio}</span></div>}
                {info.evToEbitda !== undefined && <div>EV/EBITDA: <span className="text-white">{info.evToEbitda}</span></div>}
                {info.fairValueEstimate !== undefined && <div>Preço Justo: <span className="text-white">${info.fairValueEstimate}</span></div>}
              </div>
              <p className="text-[10px] text-[#9CA3D4]/80 leading-relaxed">{info.summary}</p>
            </div>
          )
        )}
      </div>

      {/* Avisos */}
      {analysis.warnings.length > 0 && (
        <div className="p-3 rounded-xl border border-amber-500/20 bg-[#141432]/35 space-y-2">
          <div className="flex items-center gap-2 text-amber-400 font-bold text-[10px] uppercase tracking-wider">
            <AlertTriangle size={12} />
            <span>Observações e Avisos de Risco</span>
          </div>
          <ul className="list-disc pl-4 text-[10px] text-[#9CA3D4]/90 space-y-1">
            {analysis.warnings.map((w, idx) => (
              <li key={idx} className="leading-relaxed">{w}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
