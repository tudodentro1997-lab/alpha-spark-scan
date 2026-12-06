import React, { useState, useEffect, useRef, useImperativeHandle } from "react";
import type { CryptoAsset } from "@/lib/crypto-data";
import type { NewsItem } from "@/lib/news-api";
import { fetchAllNews } from "@/lib/news-api";
import { runBrain, type BrainOutput, type BrainInput, type ImageReading, type BTCContext } from "@/lib/trading-brain";
import { Brain, TrendingUp, TrendingDown, RefreshCw,
  X, Send, User, AlertTriangle,
  Clock, Shield, Newspaper, Upload, Loader2, Wallet,
} from "lucide-react";
import { simulateAIResponse } from "@/lib/ai-mock";
import { analyzeImageLocally, analyzeImageByText, analysisResultToImageReading, extractRichImageData, type AnalysisResult } from "@/lib/image-analyzer";
import { PaperTradingPanel } from "./PaperTradingPanel";
import { useI18n } from "@/lib/i18n";
import { useIsMobile } from "@/hooks/use-mobile";
import { getUserFacingErrorMessage, getUserFacingPublicText } from "@/lib/public-messages";
// ─── Types ────────────────────────────────────────────────────────────────────

interface AIBrainProps {
  asset?: CryptoAsset;
  hideLauncher?: boolean;
  compactLauncher?: boolean;
}

type TabType = "analise" | "simulador" | "oracle";

interface ChatMessage {
  id: string;
  role: "user" | "ai";
  content: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getBTCContext(asset: CryptoAsset): BTCContext | null {
  // Se o ativo é BTC, usa seus próprios dados
  if (asset.symbol === "BTC" || asset.symbol === "BTCUSDT") {
    return {
      preco: asset.price,
      variacao24h: asset.change24h,
      tendencia: asset.marketScenario.trend as "Alta" | "Baixa" | "Lateral",
      forca: asset.confidenceScore >= 70 ? "Forte" : asset.confidenceScore >= 40 ? "Moderada" : "Fraca",
      rsi: asset.rsi,
      emaAlinhada: asset.signal === "Long",
    };
  }
  return null;
}

function getDecisaoColor(decisao: string): string {
  if (decisao.includes("LONG")) return "#26a69a";
  if (decisao.includes("SHORT")) return "#ef5350";
  if (decisao === "AGUARDAR") return "#f7c948";
  return "#6e7681";
}

function getDecisaoIcon(decisao: string) {
  if (decisao.includes("LONG")) return <TrendingUp size={22} />;
  if (decisao.includes("SHORT")) return <TrendingDown size={22} />;
  if (decisao === "AGUARDAR") return <Clock size={22} />;
  return <Shield size={22} />;
}

function getPublicDecisionLabel(decisao: string) {
  const normalized = String(decisao || "").toUpperCase();
  if (normalized.includes("LONG")) return "Compra em análise";
  if (normalized.includes("SHORT")) return "Venda em análise";
  if (["AGUARDAR", "NO_TRADE", "WAIT"].includes(normalized)) return "Aguardar confirmação";
  return "Leitura em observação";
}

function getPublicNewsSentiment(value: string) {
  const normalized = String(value || "").toUpperCase();
  if (normalized === "BULLISH") return "Pressão compradora";
  if (normalized === "BEARISH") return "Pressão vendedora";
  if (normalized === "NEUTRAL") return "Neutro";
  return "Sem classificação";
}

// ─── Main Component ───────────────────────────────────────────────────────────

export interface AIBrainHandle {
  open(): void;
  setTab(tab: TabType): void;
}

export const AIBrain = React.forwardRef<AIBrainHandle, AIBrainProps>(
  ({ asset: assetProp, hideLauncher = false, compactLauncher = false }, ref) => {
  const asset = assetProp;
  const { t } = useI18n();
  const isMobile = useIsMobile();
  const isDefaultMode = !assetProp; // true quando nenhuma moeda foi pesquisada
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<TabType>(isDefaultMode ? "oracle" : "analise");
  const [brainOutput, setBrainOutput] = useState<BrainOutput | null>(null);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [imageAnalysis, setImageAnalysis] = useState<ImageReading | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageDescription, setImageDescription] = useState("");
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [imageProgress, setImageProgress] = useState("");
  const [imageError, setImageError] = useState<string | null>(null);
  const [analysisDetail, setAnalysisDetail] = useState<AnalysisResult | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useImperativeHandle(ref, () => ({
    open: () => setIsOpen(true),
    setTab: (tab: TabType) => {
      setIsOpen(true);
      setActiveTab(!assetProp && tab !== "oracle" ? "oracle" : tab);
    }
  }));

  // Fetch news and run brain on open
  useEffect(() => {
    if (!isOpen) return;
    if (!assetProp) {
      setBrainOutput(null);
      setNews([]);
      setActiveTab("oracle");
      setMessages([{
        id: "init",
        role: "ai",
        content: "Posso explicar conceitos de mercado e gestão de risco. Para analisar uma moeda específica, selecione o ativo primeiro.",
      }]);
      return;
    }
    runAnalysis();
  }, [isOpen, assetProp?.symbol]);

  // Scroll chat
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTyping]);

  const runAnalysis = async () => {
    if (!assetProp) return;
    setIsAnalyzing(true);
    try {
      const fetchedNews = await fetchAllNews().catch(() => [] as NewsItem[]);
      setNews(fetchedNews);
      const btc = getBTCContext(asset);
      const input: BrainInput = {
        asset,
        news: fetchedNews,
        btcContext: btc,
        imageAnalysis: imageAnalysis || undefined,
        timeframe: "1h",
      };
      const result = runBrain(input);
      result.justificativa = getUserFacingPublicText(
        result.justificativa,
        "Consulte os fatores observados e as condições de validação da análise."
      );
      setBrainOutput(result);
      // Init chat with context
      if (messages.length === 0) {
        setMessages([{
          id: "init",
          role: "ai",
          content: `Análise de **${asset.symbol}** pronta.\n\nLeitura atual: **${getPublicDecisionLabel(result.decisao)}**.\n\n${result.justificativa}\n\nComo posso ajudar?`,
        }]);
      }
    } catch {
      setMessages((prev) => [...prev, {
        id: `analysis-error-${Date.now()}`,
        role: "ai",
        content: "Não foi possível atualizar a análise agora. Confira os dados do ativo e tente novamente.",
      }]);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // ── Image Analysis ──────────────────────────────────────────────────────────

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setImagePreview(ev.target?.result as string);
    reader.readAsDataURL(file);
  };

  const analyzeImage = async () => {
    if (!imagePreview && !imageDescription.trim()) return;
    if (!assetProp) {
      setImageError("Selecione um ativo antes de pedir uma leitura de gráfico. Assim, a análise pode ser comparada com dados atuais do mercado.");
      return;
    }
    setIsProcessingImage(true);
    setImageError(null);
    setImageProgress("");
    try {
      let reading: ImageReading;
      let richData: ReturnType<typeof extractRichImageData> | null = null;

      if (imagePreview) {
        // ── Pipeline local completo (Canvas + Heurísticas visuais) ──
        setImageProgress("Carregando imagem...");
        const result = await analyzeImageLocally(imagePreview, (step) => setImageProgress(step));
        reading = analysisResultToImageReading(result);
        setAnalysisDetail(result);
      } else {
        reading = analyzeImageByText(imageDescription);
        setAnalysisDetail(null);
      }

      // Se o usuário forneceu texto descritivo, extrai dados ricos para enriquecer a análise
      if (imageDescription.trim()) {
        richData = extractRichImageData(imageDescription);
      }

      setImageAnalysis(reading);
      setImageProgress("Executando análise completa do Cérebro IA...");

      const fetchedNews = news.length > 0 ? news : await fetchAllNews().catch(() => [] as NewsItem[]);

      // ── Constrói ativo enriquecido com dados extraídos do texto ──
      const enrichedAsset: typeof asset = {
        ...asset,
        // Aplica RSI extraído do texto (se disponível)
        rsi: richData?.rsi ?? asset.rsi,
        // Aplica MACD extraído
        macdSignal: richData?.macdSignal ?? asset.macdSignal,
        // Aplica OBV extraído
        obv: richData?.obv ?? asset.obv,
        // Aplica tendência extraída
        marketScenario: {
          ...asset.marketScenario,
          trend: richData?.trend ?? asset.marketScenario.trend,
        },
        // Aplica consenso de timeframes baseado na tendência
        timeframeConsensus: richData ? {
          weekly: richData.trend === "Alta" ? "Long" : richData.trend === "Baixa" ? "Short" : "Aguardar",
          daily: richData.trend === "Alta" ? "Long" : richData.trend === "Baixa" ? "Short" : "Aguardar",
          h4: richData.trend === "Alta" ? "Long" : richData.trend === "Baixa" ? "Short" : "Aguardar",
          h1: richData.trend === "Alta" ? "Long" : richData.trend === "Baixa" ? "Short" : "Aguardar",
        } : asset.timeframeConsensus,
        // Aplica sinal baseado na tendência e rompimento
        signal: richData
          ? (richData.trend === "Alta" || richData.rompimento === "Alta" ? "Long"
            : richData.trend === "Baixa" || richData.rompimento === "Baixa" ? "Short"
            : "Aguardar")
          : asset.signal,
        // Setup baseado no padrão detectado
        setup: richData?.pattern ? {
          name: richData.pattern,
          status: richData.trend !== "Lateral" ? "Ativo" : "Aguardando",
          description: richData.contextoGeral,
        } : asset.setup,
        // Suporte/Resistência se detectados
        supports: richData?.suporte ? [richData.suporte] : asset.supports,
        resistances: richData?.resistencia ? [richData.resistencia] : asset.resistances,
        // Símbolo se detectado
        symbol: richData?.symbol ?? asset.symbol,
        name: richData?.symbol ? `${richData.symbol} (via imagem)` : asset.name,
      };

      const brainResult = runBrain({
        asset: enrichedAsset,
        news: fetchedNews,
        btcContext: getBTCContext(enrichedAsset),
        imageAnalysis: reading,
        timeframe: richData?.timeframe ?? "1h",
      });
      setBrainOutput(brainResult);
      // Não muda de aba — mantém o usuário na aba imagem para ver o relatório completo
    } catch (err: unknown) {
      setImageError(getUserFacingErrorMessage(err, "Não foi possível analisar a imagem agora. Tente novamente ou descreva o gráfico."));
    } finally {
      setIsProcessingImage(false);
      setImageProgress("");
    }
  };

  // ── Chat ────────────────────────────────────────────────────────────────────

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || isTyping) return;
    const userMsg: ChatMessage = { id: Date.now().toString(), role: "user", content: chatInput.trim() };
    setMessages((prev) => [...prev, userMsg]);
    setChatInput("");
    setIsTyping(true);
    try {
      // Enrich prompt with brain context
      const ctx = brainOutput
        ? `[Resumo da análise de ${assetProp?.symbol}: ${getPublicDecisionLabel(brainOutput.decisao)}. ${brainOutput.justificativa}] `
        : "";
      const response = assetProp
        ? await simulateAIResponse(ctx + userMsg.content, assetProp, messages)
        : "Sem um ativo selecionado, não vou estimar direção, entrada, stop ou alvo. Posso explicar conceitos financeiros gerais; selecione uma moeda para consultar a leitura atual.";
      setMessages((prev) => [...prev, {
        id: (Date.now() + 1).toString(),
        role: "ai",
        content: getUserFacingPublicText(response, "Não foi possível preparar uma resposta confiável com os dados disponíveis. Confira a análise do ativo e tente novamente."),
      }]);
    } finally {
      setIsTyping(false);
    }
  };

  // ── Render helpers ──────────────────────────────────────────────────────────

  const renderText = (txt: string) => {
    const parts = txt.split(/(\*\*.*?\*\*)/g);
    return parts.map((p, i) =>
      p.startsWith("**") && p.endsWith("**")
        ? <strong key={i} style={{ color: "#e6edf3" }}>{p.slice(2, -2)}</strong>
        : <span key={i}>{p}</span>
    );
  };

  const decisaoColor = brainOutput ? getDecisaoColor(brainOutput.decisao) : "#6e7681";
  const BG = "#0d1117";
  const BORDER = "#21262d";

  // ── FAB Button ──────────────────────────────────────────────────────────────

  return (
    <>
      {!hideLauncher && <button
        onClick={() => setIsOpen(true)}
        aria-label="Abrir assistente Andros IA"
        aria-expanded={isOpen}
        style={{
          position: "fixed", bottom: isMobile ? `calc(env(safe-area-inset-bottom, 0px) + ${compactLauncher ? 78 : 86}px)` : "24px", right: isMobile ? (compactLauncher ? "10px" : "16px") : "24px",
          width: isMobile ? (compactLauncher ? "42px" : "56px") : "60px", height: isMobile ? (compactLauncher ? "42px" : "56px") : "60px", borderRadius: "50%",
          background: "linear-gradient(135deg, #D6B66C, #8E6D31)",
          border: "none", cursor: "pointer", zIndex: 40,
          display: "flex", alignItems: "center", justifyContent: "center",
          boxShadow: "0 8px 28px rgba(0,0,0,0.38), 0 0 24px rgba(214,182,108,0.18)",
          transform: isOpen ? "scale(0)" : "scale(1)",
          opacity: isOpen ? 0 : 1,
          transition: "all 0.2s",
        }}
      >
        <Brain size={compactLauncher && isMobile ? 20 : 24} color="#050608" />
        <span style={{
          position: "absolute", top: 0, right: 0,
          width: compactLauncher && isMobile ? "11px" : "14px", height: compactLauncher && isMobile ? "11px" : "14px", borderRadius: "50%",
          background: brainOutput ? decisaoColor : "#f7c948",
          border: "2px solid #050608",
        }} />
      </button>}

      {/* Backdrop */}
      {isOpen && (
        <div
          onClick={() => setIsOpen(false)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 40 }}
        />
      )}

      {/* Main Panel */}
      <div 
        style={{
          position: "fixed", top: 0, right: 0, height: "100%",
          width: "100%", maxWidth: "440px",
          background: BG, borderLeft: `1px solid ${BORDER}`,
          zIndex: 50, display: "flex", flexDirection: "column",
          transform: isOpen ? "translateX(0)" : "translateX(100%)",
          transition: "transform 0.3s ease",
          boxShadow: isOpen ? "-8px 0 40px rgba(0,0,0,0.5)" : "none",
        }}
      >

        {/* Header */}
        <div style={{ padding: "16px", borderBottom: `1px solid ${BORDER}`, background: "#161b22", display: "flex", alignItems: "center", gap: "12px", flexShrink: 0 }}>
          <div style={{ width: "40px", height: "40px", borderRadius: "10px", background: "linear-gradient(135deg, #1f6feb22, #7c3aed22)", border: "1px solid #1f6feb40", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Brain size={20} color="#4a90e2" />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "#e6edf3" }}>
              {t("ai_brain")}
            </h3>
            <p style={{ margin: 0, fontSize: "11px", color: "#6e7681" }}>
              {isDefaultMode
                ? t("oracle_tab")
                : `${t("analysis")} multi-camada · ${asset.symbol}`}
            </p>
            <p style={{ margin: "4px 0 0", fontSize: "10px", color: "#6e7681", maxWidth: "290px" }}>
              Resumos automatizados com base nos dados exibidos; não calculam chance de lucro nem substituem a gestão de risco.
            </p>
          </div>
          <div style={{ marginLeft: "auto", display: "flex", gap: "8px", alignItems: "center" }}>
            {!isDefaultMode && <button
              onClick={runAnalysis}
              disabled={isAnalyzing}
              style={{ background: "transparent", border: "1px solid #21262d", borderRadius: "6px", padding: "5px 8px", cursor: "pointer", color: "#8b949e", display: "flex", alignItems: "center", gap: "4px", fontSize: "11px" }}
              title={t("refresh_analysis")}
            >
              <RefreshCw size={13} style={{ animation: isAnalyzing ? "spin 0.8s linear infinite" : "none" }} /> {t("refresh")}
            </button>}
            <button onClick={() => setIsOpen(false)} style={{ background: "transparent", border: "none", cursor: "pointer", color: "#6e7681", padding: "4px" }}>
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div style={{
          display: "flex",
          borderBottom: `1px solid ${BORDER}`,
          background: "#161b22",
          overflowX: "auto",
          whiteSpace: "nowrap",
          gap: "8px",
          padding: "8px",
          scrollbarWidth: "none",
        }}>
          <style>{`
            .tabs-wrapper::-webkit-scrollbar { display: none; }
          `}</style>
          {(isDefaultMode
            ? [{ id: "oracle" as const, label: `💬 ${t("oracle_tab")}`, icon: null }]
            : [
                { id: "analise" as const, label: `🧠 ${t("analysis_tab")}`, icon: null },
                { id: "simulador" as const, label: `💰 ${t("simulator_tab")}`, icon: null },
                { id: "oracle" as const, label: `💬 ${t("oracle_tab")}`, icon: null },
              ]).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                flex: "0 0 auto",
                padding: "10px 16px",
                borderRadius: "8px",
                border: "none",
                background: "transparent",
                fontSize: "11px",
                fontWeight: 600,
                cursor: "pointer",
                color: activeTab === tab.id ? "#4a90e2" : "#6e7681",
                borderBottom: `2px solid ${activeTab === tab.id ? "#4a90e2" : "transparent"}`,
                transition: "all 0.15s",
                whiteSpace: "nowrap",
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div style={{ flex: 1, overflowY: "auto" }}>

          {/* ── TAB: ANÁLISE (Decisão + Insights + Notícias) ─────────────── */}
          {!isDefaultMode && activeTab === "analise" && (
            <div style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "16px" }}>
              {isAnalyzing ? (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "40px 0", gap: "12px" }}>
                  <div style={{ width: "36px", height: "36px", border: "3px solid #1f6feb", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
                  <span style={{ color: "#8b949e", fontSize: "13px" }}>{t("computing_analysis")}</span>
                </div>
              ) : brainOutput ? (
                <>
                  {/* Decisão Principal */}
                  <div style={{
                    padding: "20px", borderRadius: "10px", 
                    background: `${decisaoColor}10`, border: `2px solid ${decisaoColor}40`,
                    display: "flex", alignItems: "center", gap: "14px",
                  }}>
                    <div style={{ color: decisaoColor }}>{getDecisaoIcon(brainOutput.decisao)}</div>
                    <div>
                      <p style={{ margin: 0, fontSize: "10px", color: "#6e7681", textTransform: "uppercase", letterSpacing: "1px" }}>{t("final_decision")}</p>
                      <p style={{ margin: 0, fontSize: "20px", fontWeight: 800, color: decisaoColor }}>{getPublicDecisionLabel(brainOutput.decisao)}</p>
                    </div>
                  </div>

                  {/* Confluências / Alertas Rápidos */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: "10px" }}>
                    <div style={{ background: "#161b22", borderRadius: "8px", padding: "14px", border: `1px solid ${BORDER}` }}>
                      <p style={{ margin: "0 0 9px", fontSize: "10px", fontWeight: 700, color: "#26a69a", textTransform: "uppercase", letterSpacing: "1px" }}>Fatores observados</p>
                      {brainOutput.confluencias.length ? brainOutput.confluencias.slice(0, 4).map((item, index) => (
                        <p key={`factor-${index}`} style={{ margin: "6px 0 0", fontSize: "11px", color: "#8b949e", lineHeight: 1.5 }}>{getUserFacingPublicText(item.replace(/\s*[—-]\s*score técnico penalizado/i, ""), "Fator indisponível para exibição.")}</p>
                      )) : <p style={{ margin: 0, fontSize: "11px", color: "#8b949e" }}>Nenhum fator adicional foi destacado nesta leitura.</p>}
                    </div>
                    <div style={{ background: "#161b22", borderRadius: "8px", padding: "14px", border: `1px solid ${BORDER}` }}>
                      <p style={{ margin: "0 0 9px", fontSize: "10px", fontWeight: 700, color: "#f7c948", textTransform: "uppercase", letterSpacing: "1px" }}>Pontos de atenção</p>
                      {brainOutput.alertas.length ? brainOutput.alertas.slice(0, 4).map((item, index) => (
                        <p key={`alert-${index}`} style={{ margin: "6px 0 0", fontSize: "11px", color: "#8b949e", lineHeight: 1.5 }}>{getUserFacingPublicText(item.replace(/\s*[—-]\s*score técnico penalizado/i, ""), "Ponto de atenção indisponível para exibição.")}</p>
                      )) : <p style={{ margin: 0, fontSize: "11px", color: "#8b949e" }}>A leitura não destacou alertas adicionais; isso não elimina os riscos do mercado.</p>}
                    </div>
                  </div>

                  {/* Insights / Backtest Section */}
                  <div style={{ background: "#161b22", borderRadius: "8px", padding: "14px", border: `1px solid ${BORDER}` }}>
                    <p style={{ margin: "0 0 4px", fontSize: "10px", fontWeight: 700, color: "#6e7681", textTransform: "uppercase", letterSpacing: "1px" }}>📊 Histórico observado</p>
                    <p style={{ margin: 0, fontSize: "11px", color: "#8b949e", lineHeight: 1.5 }}>
                      Esta leitura não representa uma taxa de acerto nem uma previsão de retorno. Para avaliar desempenho, confira sinais encerrados, custos, período e tamanho da amostra; resultados passados não garantem resultados futuros.
                    </p>
                  </div>

                   {/* Explicação dos Indicadores (Novo) */}
                   {asset.detailedAnalysis?.indicatorExplanations && asset.detailedAnalysis.indicatorExplanations.length > 0 && (
                     <div style={{ background: "#161b22", borderRadius: "8px", padding: "14px", border: `1px solid ${BORDER}`, marginBottom: "16px" }}>
                       <p style={{ margin: "0 0 12px", fontSize: "10px", fontWeight: 700, color: "#6e7681", textTransform: "uppercase", letterSpacing: "1px" }}>📊 {t("indicators_explanation") || "O QUE OS INDICADORES DIZEM?"}</p>
                       <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                         {asset.detailedAnalysis.indicatorExplanations.map((exp, idx) => (
                           <div key={idx} style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                             <div style={{ marginTop: "2px", width: "6px", height: "6px", borderRadius: "50%", background: "#1f6feb", flexShrink: 0 }} />
                           <p style={{ margin: 0, fontSize: "11px", color: "#8b949e", lineHeight: 1.5 }}>{getUserFacingPublicText(exp, "Explicação indisponível para exibição.")}</p>
                           </div>
                         ))}
                       </div>
                     </div>
                   )}

                   {/* Visão Institucional IA (Gemini) */}
                   {asset.aiAnalysis && (
                     <div style={{ padding: "14px", background: "linear-gradient(135deg, #7c3aed15, #1f6feb15)", borderRadius: "8px", border: "1px solid #7c3aed40", marginBottom: "16px" }}>
                       <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
                         <Brain size={16} color="#a78bfa" />
                         <span style={{ fontSize: "11px", fontWeight: 800, color: "#a78bfa", textTransform: "uppercase", letterSpacing: "1px" }}>Resumo automatizado</span>
                       </div>
                       <p style={{ margin: 0, fontSize: "12px", color: "#e6edf3", lineHeight: 1.6, fontStyle: "italic" }}>
                         "{getUserFacingPublicText(asset.aiAnalysis, "Resumo indisponível para exibição.")}"
                       </p>
                     </div>
                   )}

                   {/* Justificativa */}
                  <div style={{ padding: "12px", background: "#1f6feb08", borderRadius: "8px", border: `1px solid #1f6feb20`, borderLeft: "3px solid #1f6feb" }}>
                    <p style={{ margin: "0 0 6px", fontSize: "10px", fontWeight: 700, color: "#4a90e2", textTransform: "uppercase" }}>{t("brain_verdict")}</p>
                    <p style={{ margin: 0, fontSize: "12px", color: "#8b949e", lineHeight: 1.6 }}>{getUserFacingPublicText(brainOutput.justificativa, "Consulte os fatores observados e as condições de validação da análise.")}</p>
                  </div>

                  {/* Notícias Integradas */}
                  <div>
                    <p style={{ margin: "0 0 10px", fontSize: "10px", fontWeight: 700, color: "#6e7681", textTransform: "uppercase" }}>📰 {t("relevant_news")}</p>
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      {news.slice(0, 3).map((item) => (
                        <a key={item.id} href={item.url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
                          <div style={{ padding: "10px", background: "#161b22", borderRadius: "8px", border: `1px solid ${BORDER}`, borderLeft: `3px solid ${item.sentiment === "BULLISH" ? "#26a69a" : item.sentiment === "BEARISH" ? "#ef5350" : "#8b949e"}` }}>
                            <p style={{ margin: 0, fontSize: "11px", color: "#c9d1d9", fontWeight: 500, lineHeight: 1.4 }}>{getUserFacingPublicText(item.title, "Título da notícia indisponível.")}</p>
                            <p style={{ margin: "4px 0 0", fontSize: "9px", color: "#6e7681" }}>{getUserFacingPublicText(item.sourceName, "Fonte de notícias")} · {getPublicNewsSentiment(item.sentiment)}</p>
                          </div>
                        </a>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div style={{ textAlign: "center", padding: "40px 0", color: "#6e7681" }}>
                  <AlertTriangle size={32} style={{ marginBottom: "12px", opacity: 0.4 }} />
                  <p style={{ fontSize: "13px" }}>{t("no_analysis_available")}</p>
                </div>
              )}
            </div>
          )}

          {/* ── TAB: SIMULADOR ──────────────────────────────────────────── */}
          {!isDefaultMode && activeTab === "simulador" && (
            <div style={{ height: "100%" }}>
              <PaperTradingPanel 
                symbol={asset.symbol} 
                currentPrice={asset.price} 
              />
            </div>
          )}

          {/* ── TAB: ORACLE (Chat + Imagem) ──────────────────────────────── */}
          {activeTab === "oracle" && (
            <div style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 180px)" }}>
              
              {/* Seção de Imagem (Collapsible ou Compacta no topo) */}
              <div style={{ padding: "16px", borderBottom: `1px solid ${BORDER}`, background: "#161b2250" }}>
                {!imagePreview ? (
                  <button 
                    onClick={() => fileInputRef.current?.click()}
                    style={{ width: "100%", padding: "10px", borderRadius: "8px", background: "#1f6feb10", border: "1px dashed #1f6feb40", color: "#4a90e2", fontSize: "11px", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}
                  >
                    <Upload size={14} /> {t("analyze_chart_print")}
                  </button>
                ) : (
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <img src={imagePreview} style={{ width: "40px", height: "40px", borderRadius: "6px", objectFit: "cover" }} />
                    <div style={{ flex: 1 }}>
                      <p style={{ margin: 0, fontSize: "11px", color: "#c9d1d9", fontWeight: 700 }}>{t("image_loaded")}</p>
                      <button onClick={() => setImagePreview(null)} style={{ background: "transparent", border: "none", color: "#ef5350", fontSize: "10px", padding: 0, cursor: "pointer" }}>{t("remove")}</button>
                    </div>
                    <button 
                      onClick={analyzeImage}
                      disabled={isProcessingImage}
                      style={{ padding: "6px 12px", borderRadius: "6px", background: "#1f6feb", border: "none", color: "#fff", fontSize: "11px", fontWeight: 700 }}
                    >
                      {isProcessingImage ? "..." : t("analyze")}
                    </button>
                  </div>
                )}
                <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageUpload} style={{ display: "none" }} />
              </div>

              {/* Chat Messages */}
              <div style={{ flex: 1, overflowY: "auto", padding: "16px", display: "flex", flexDirection: "column", gap: "12px" }}>
                {messages.map((msg) => (
                  <div key={msg.id} style={{ display: "flex", gap: "8px", flexDirection: msg.role === "user" ? "row-reverse" : "row" }}>
                    <div style={{ width: "28px", height: "28px", borderRadius: "50%", background: msg.role === "user" ? "#1f6feb" : "#7c3aed22", border: msg.role === "ai" ? "1px solid #7c3aed40" : "none", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      {msg.role === "user" ? <User size={14} color="#fff" /> : <Brain size={14} color="#ab47bc" />}
                    </div>
                    <div style={{
                      maxWidth: "80%", padding: "10px 12px", borderRadius: "12px", fontSize: "12px", lineHeight: 1.5,
                      background: msg.role === "user" ? "#1f6feb" : "#161b22",
                      color: msg.role === "user" ? "#fff" : "#8b949e",
                      border: msg.role === "ai" ? `1px solid ${BORDER}` : "none",
                      borderTopRightRadius: msg.role === "user" ? "4px" : "12px",
                      borderTopLeftRadius: msg.role === "ai" ? "4px" : "12px",
                    }}>
                      {renderText(msg.content)}
                    </div>
                  </div>
                ))}
                {isTyping && (
                  <div style={{ display: "flex", gap: "8px" }}>
                    <div style={{ width: "28px", height: "28px", borderRadius: "50%", background: "#7c3aed22", border: "1px solid #7c3aed40", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <Brain size={14} color="#ab47bc" />
                    </div>
                    <div style={{ background: "#161b22", border: `1px solid ${BORDER}`, borderRadius: "12px", borderTopLeftRadius: "4px", padding: "12px 14px", display: "flex", gap: "4px", alignItems: "center" }}>
                      {[0, 150, 300].map((d) => (
                        <span key={d} style={{ width: "6px", height: "6px", borderRadius: "50%", background: "#6e7681", animation: `bounce 1s ease ${d}ms infinite` }} />
                      ))}
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Chat Input */}
              <div style={{ padding: "12px 16px", borderTop: `1px solid ${BORDER}`, background: "#161b22" }}>
                <form onSubmit={handleSendChat} style={{ display: "flex", gap: "8px" }}>
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={t("ask_or_send_print")}
                    style={{ flex: 1, background: "#0d1117", border: `1px solid ${BORDER}`, borderRadius: "8px", padding: "10px 14px", color: "#c9d1d9", fontSize: "12px", outline: "none" }}
                  />
                  <button type="submit" disabled={!chatInput.trim() || isTyping} style={{ width: "38px", height: "38px", borderRadius: "8px", background: "#1f6feb", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Send size={15} color="#fff" />
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes bounce { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
      `}</style>
    </>
    );
  }
);

AIBrain.displayName = "AIBrain";
