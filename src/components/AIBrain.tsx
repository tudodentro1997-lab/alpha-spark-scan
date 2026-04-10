import { useState, useEffect, useRef } from "react";
import type { CryptoAsset } from "@/lib/crypto-data";
import type { NewsItem } from "@/lib/news-api";
import { fetchAllNews } from "@/lib/news-api";
import { runBrain, type BrainOutput, type BrainInput, type ImageReading, type BTCContext } from "@/lib/trading-brain";
import { Brain, TrendingUp, TrendingDown, RefreshCw,
  X, Send, User, AlertTriangle,
  CheckCircle2, Clock, Shield, Newspaper, Upload, Loader2,
} from "lucide-react";
import { simulateAIResponse } from "@/lib/ai-mock";
import { analyzeImageLocally, analyzeImageByText, analysisResultToImageReading } from "@/lib/image-analyzer";

// ─── Types ────────────────────────────────────────────────────────────────────

interface AIBrainProps {
  asset?: CryptoAsset; // opcional — se não passar, usa placeholder BTC
}

// Ativo placeholder usado quando nenhum ativo foi pesquisado
const DEFAULT_ASSET: CryptoAsset = {
  marketType: "spot",
  symbol: "BTC",
  name: "Bitcoin",
  price: 0,
  change24h: 0,
  potentialMove: 0,
  signal: "Aguardar",
  confidenceScore: 50,
  signalReason: "Aguardando análise",
  signalJustification: { headline: "", probability: 50, confidenceLevel: "Média", indicators: [], riskNote: "", atrNote: "" },
  riskLevel: "Médio",
  volume24h: 0,
  marketCap: 0,
  sparklineData: [],
  indicators: [],
  patterns: [],
  supports: [],
  resistances: [],
  rsi: 50,
  macdSignal: "Neutro",
  adx: 25,
  bollingerPosition: "Médio",
  obv: "Estável",
  timeframeConsensus: { weekly: "Aguardar", daily: "Aguardar", h4: "Aguardar", h1: "Aguardar" },
  marketScenario: { trend: "Lateral", situation: "Consolidação", description: "Aguardando dados" },
  marketStructure: { topsBottoms: "", bos: "", choch: "" },
  setup: { name: "Nenhum", status: "Aguardando", description: "" },
  entryConditions: { whenToEnter: "", whenNotToEnter: "" },
  tradeStrategy: { entry: "", stopLoss: 0, stopLossReason: "", takeProfit: 0, takeProfitReason: "", riskLevel: "Médio", riskReward: "" },
  traps: [],
  decisionFilter: { action: "Esperar", reasons: [] },
  manipulationDetection: { manipulationDetected: false, type: "Nenhuma", signal: "Aguardar", probability: 0, justification: "", score: 0 },
  preMovimento: { ativo: false, score: 0, direcaoProvavel: "LONG", intensidade: "BAIXA", status: "", detalhes: [] },
  confirmedMovement: { ativo: false, score: 0, direcao: "LONG", forca: "FRACO", status: "", detalhes: [] },
  scanClassification: "IGNORAR",
  finalConclusion: "",
  stepByStep: [],
};

type TabType = "decisao" | "imagem" | "chat" | "noticias";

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
  // Para outros ativos, usa como proxy: tendência e signal do próprio ativo vs BTC correlação
  return {
    preco: 0,
    variacao24h: asset.change24h,
    tendencia: asset.timeframeConsensus.weekly === "Long" ? "Alta" : asset.timeframeConsensus.weekly === "Short" ? "Baixa" : "Lateral",
    forca: asset.confidenceScore >= 70 ? "Forte" : "Moderada",
    rsi: asset.rsi,
    emaAlinhada: asset.signal === "Long",
  };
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

function ScoreBar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  const pct = Math.min(100, (value / max) * 100);
  return (
    <div style={{ marginBottom: "10px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "3px" }}>
        <span style={{ fontSize: "11px", color: "#8b949e" }}>{label}</span>
        <span style={{ fontSize: "11px", fontWeight: 700, color }}>{value.toFixed(1)}/{max}</span>
      </div>
      <div style={{ height: "5px", borderRadius: "3px", background: "#21262d", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: color, borderRadius: "3px", transition: "width 0.6s ease" }} />
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function AIBrain({ asset: assetProp }: AIBrainProps) {
  const asset = assetProp ?? DEFAULT_ASSET;
  const isDefaultMode = !assetProp; // true quando nenhuma moeda foi pesquisada
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<TabType>(isDefaultMode ? "imagem" : "decisao");
  const [brainOutput, setBrainOutput] = useState<BrainOutput | null>(null);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [imageAnalysis, setImageAnalysis] = useState<ImageReading | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageDescription, setImageDescription] = useState("");
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [imageProgress, setImageProgress] = useState("");
  const [imageError, setImageError] = useState<string | null>(null);
  const [analysisDetail, setAnalysisDetail] = useState<any>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Fetch news and run brain on open
  useEffect(() => {
    if (!isOpen) return;
    runAnalysis();
  }, [isOpen, asset.symbol]);

  // Scroll chat
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTyping]);

  const runAnalysis = async () => {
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
      setBrainOutput(result);
      // Init chat with context
      if (messages.length === 0) {
        setMessages([{
          id: "init",
          role: "ai",
          content: `🧠 **Cérebro IA ativo** para **${asset.symbol}**.\n\nDecisão computada: **${result.decisao}** (Score: ${result.score.total.toFixed(1)}/10, Confiança: ${result.confianca}%).\n\n${result.justificativa}\n\nComo posso ajudar?`,
        }]);
      }
    } catch (err) {
      console.error("Brain error:", err);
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
    setIsProcessingImage(true);
    setImageError(null);
    setImageProgress("");
    try {
      let reading: ImageReading;

      if (imagePreview) {
        // ── Pipeline local completo (Canvas + OCR + Heurísticas) ──
        const result = await analyzeImageLocally(imagePreview, (step) => setImageProgress(step));
        reading = analysisResultToImageReading(result);
        setAnalysisDetail(result); // guarda detalhes para exibição
      } else {
        // Somente texto (sem imagem)
        reading = analyzeImageByText(imageDescription);
        setAnalysisDetail(null);
      }

      setImageAnalysis(reading);
      const fetchedNews = news.length > 0 ? news : await fetchAllNews().catch(() => [] as NewsItem[]);
      const brainResult = runBrain({
        asset, news: fetchedNews, btcContext: getBTCContext(asset), imageAnalysis: reading, timeframe: "1h",
      });
      setBrainOutput(brainResult);
      setActiveTab("decisao");
    } catch (err: any) {
      setImageError(err?.message || "Erro na análise local. Verifique se tesseract.js foi instalado.");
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
        ? `[Contexto Brain: Decisão=${brainOutput.decisao}, Score=${brainOutput.score.total.toFixed(1)}/10, Confiança=${brainOutput.confianca}%] `
        : "";
      const response = await simulateAIResponse(ctx + userMsg.content, asset);
      setMessages((prev) => [...prev, { id: (Date.now() + 1).toString(), role: "ai", content: response }]);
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
      {/* Floating Action Button */}
      <button
        onClick={() => setIsOpen(true)}
        style={{
          position: "fixed", bottom: "24px", right: "24px",
          width: "60px", height: "60px", borderRadius: "50%",
          background: "linear-gradient(135deg, #1f6feb, #7c3aed)",
          border: "none", cursor: "pointer", zIndex: 40,
          display: "flex", alignItems: "center", justifyContent: "center",
          boxShadow: "0 8px 32px rgba(31,111,235,0.4)",
          transform: isOpen ? "scale(0)" : "scale(1)",
          opacity: isOpen ? 0 : 1,
          transition: "all 0.2s",
        }}
      >
        <Brain size={26} color="white" />
        <span style={{
          position: "absolute", top: 0, right: 0,
          width: "14px", height: "14px", borderRadius: "50%",
          background: brainOutput ? decisaoColor : "#f7c948",
          border: "2px solid #0d1117",
        }} />
      </button>

      {/* Backdrop */}
      {isOpen && (
        <div
          onClick={() => setIsOpen(false)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 40 }}
        />
      )}

      {/* Main Panel */}
      <div style={{
        position: "fixed", top: 0, right: 0, height: "100%",
        width: "100%", maxWidth: "440px",
        background: BG, borderLeft: `1px solid ${BORDER}`,
        zIndex: 50, display: "flex", flexDirection: "column",
        transform: isOpen ? "translateX(0)" : "translateX(100%)",
        transition: "transform 0.3s ease",
        boxShadow: isOpen ? "-8px 0 40px rgba(0,0,0,0.5)" : "none",
      }}>

        {/* Header */}
        <div style={{ padding: "16px", borderBottom: `1px solid ${BORDER}`, background: "#161b22", display: "flex", alignItems: "center", gap: "12px", flexShrink: 0 }}>
          <div style={{ width: "40px", height: "40px", borderRadius: "10px", background: "linear-gradient(135deg, #1f6feb22, #7c3aed22)", border: "1px solid #1f6feb40", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Brain size={20} color="#4a90e2" />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "#e6edf3" }}>
              Cérebro IA <span style={{ fontSize: "10px", background: "#1f6feb20", color: "#4a90e2", padding: "1px 6px", borderRadius: "4px", marginLeft: "4px" }}>UNIFIED</span>
            </h3>
            <p style={{ margin: 0, fontSize: "11px", color: "#6e7681" }}>
              {isDefaultMode
                ? "Modo Imagem · Envie um print para analisar"
                : `Análise multi-camada · ${asset.symbol}`}
            </p>
          </div>
          <div style={{ marginLeft: "auto", display: "flex", gap: "8px", alignItems: "center" }}>
            <button
              onClick={runAnalysis}
              disabled={isAnalyzing}
              style={{ background: "transparent", border: "1px solid #21262d", borderRadius: "6px", padding: "5px 8px", cursor: "pointer", color: "#8b949e", display: "flex", alignItems: "center", gap: "4px", fontSize: "11px" }}
              title="Atualizar análise"
            >
              <RefreshCw size={13} style={{ animation: isAnalyzing ? "spin 0.8s linear infinite" : "none" }} /> Atualizar
            </button>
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
          {([
            { id: "decisao", label: "🧠 Decisão", icon: null },
            { id: "imagem", label: "📸 Imagem", icon: null },
            { id: "chat", label: "💬 Chat", icon: null },
            { id: "noticias", label: "📰 Notícias", icon: null },
          ] as const).map((tab) => (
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

          {/* ── TAB: DECISÃO ─────────────────────────────────────────────── */}
          {activeTab === "decisao" && (
            <div style={{ padding: "16px" }}>
              {isAnalyzing ? (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "40px 0", gap: "12px" }}>
                  <div style={{ width: "36px", height: "36px", border: "3px solid #1f6feb", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
                  <span style={{ color: "#8b949e", fontSize: "13px" }}>Calculando decisão unificada...</span>
                </div>
              ) : brainOutput ? (
                <>
                  {/* Decisão Principal */}
                  <div style={{
                    padding: "20px", borderRadius: "10px", marginBottom: "16px",
                    background: `${decisaoColor}10`, border: `2px solid ${decisaoColor}40`,
                    display: "flex", alignItems: "center", gap: "14px",
                  }}>
                    <div style={{ color: decisaoColor }}>{getDecisaoIcon(brainOutput.decisao)}</div>
                    <div>
                      <p style={{ margin: 0, fontSize: "10px", color: "#6e7681", textTransform: "uppercase", letterSpacing: "1px" }}>Decisão Final</p>
                      <p style={{ margin: 0, fontSize: "20px", fontWeight: 800, color: decisaoColor }}>{brainOutput.decisao}</p>
                    </div>
                    <div style={{ marginLeft: "auto", textAlign: "right" }}>
                      <p style={{ margin: 0, fontSize: "22px", fontWeight: 800, color: decisaoColor }}>{brainOutput.score.total.toFixed(1)}</p>
                      <p style={{ margin: 0, fontSize: "10px", color: "#6e7681" }}>de 10.0</p>
                    </div>
                  </div>

                  {/* Score Bars */}
                  <div style={{ background: "#161b22", borderRadius: "8px", padding: "14px", marginBottom: "16px", border: `1px solid ${BORDER}` }}>
                    <p style={{ margin: "0 0 12px", fontSize: "10px", fontWeight: 700, color: "#6e7681", textTransform: "uppercase", letterSpacing: "1px" }}>Score por Categoria</p>
                    <ScoreBar label="Técnica (RSI, MACD, EMAs, Estrutura)" value={brainOutput.score.tecnica} max={4} color="#4a90e2" />
                    <ScoreBar label="Volume (OBV + Vol. 24h)" value={brainOutput.score.volume} max={2} color="#26a69a" />
                    <ScoreBar label="Sentimento / Notícias" value={brainOutput.score.sentimento} max={2} color="#f7c948" />
                    <ScoreBar label="Contexto BTC" value={brainOutput.score.btc} max={2} color="#ab47bc" />
                    {/* Confiança */}
                    <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: "10px", marginTop: "4px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "3px" }}>
                        <span style={{ fontSize: "11px", color: "#8b949e" }}>Confiança da Decisão</span>
                        <span style={{ fontSize: "11px", fontWeight: 700, color: decisaoColor }}>{brainOutput.confianca}%</span>
                      </div>
                      <div style={{ height: "6px", borderRadius: "3px", background: "#21262d", overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${brainOutput.confianca}%`, background: `linear-gradient(90deg, ${decisaoColor}90, ${decisaoColor})`, borderRadius: "3px", transition: "width 0.6s ease" }} />
                      </div>
                    </div>
                  </div>

                  {/* Data Summary */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "16px" }}>
                    {[
                      { label: "Moeda", value: brainOutput.moeda },
                      { label: "Tendência", value: brainOutput.tendencia },
                      { label: "BTC", value: brainOutput.contextoBTC.split("|")[0].trim() },
                      { label: "Sentimento", value: brainOutput.sentimento.split("(")[0].trim() },
                    ].map((item) => (
                      <div key={item.label} style={{ padding: "10px", background: "#161b22", borderRadius: "8px", border: `1px solid ${BORDER}` }}>
                        <p style={{ margin: 0, fontSize: "9px", color: "#6e7681", textTransform: "uppercase" }}>{item.label}</p>
                        <p style={{ margin: 0, fontSize: "12px", fontWeight: 600, color: "#c9d1d9" }}>{item.value}</p>
                      </div>
                    ))}
                  </div>

                  {/* Confluências */}
                  {brainOutput.confluencias.length > 0 && (
                    <div style={{ marginBottom: "12px" }}>
                      <p style={{ margin: "0 0 8px", fontSize: "10px", fontWeight: 700, color: "#26a69a", textTransform: "uppercase" }}>✅ Confluências ({brainOutput.confluencias.length})</p>
                      <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                        {brainOutput.confluencias.map((c, i) => (
                          <div key={i} style={{ display: "flex", gap: "8px", alignItems: "flex-start", padding: "6px 8px", background: "#26a69a10", borderRadius: "6px", border: "1px solid #26a69a20" }}>
                            <CheckCircle2 size={11} color="#26a69a" style={{ flexShrink: 0, marginTop: "2px" }} />
                            <span style={{ fontSize: "11px", color: "#8b949e", lineHeight: 1.4 }}>{c}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Alertas */}
                  {brainOutput.alertas.length > 0 && (
                    <div style={{ marginBottom: "12px" }}>
                      <p style={{ margin: "0 0 8px", fontSize: "10px", fontWeight: 700, color: "#f7c948", textTransform: "uppercase" }}>⚠️ Alertas ({brainOutput.alertas.length})</p>
                      <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                        {brainOutput.alertas.map((a, i) => (
                          <div key={i} style={{ display: "flex", gap: "8px", alignItems: "flex-start", padding: "6px 8px", background: "#f7c94810", borderRadius: "6px", border: "1px solid #f7c94820" }}>
                            <AlertTriangle size={11} color="#f7c948" style={{ flexShrink: 0, marginTop: "2px" }} />
                            <span style={{ fontSize: "11px", color: "#8b949e", lineHeight: 1.4 }}>{a}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Justificativa */}
                  <div style={{ padding: "12px", background: "#161b22", borderRadius: "8px", border: `1px solid ${BORDER}` }}>
                    <p style={{ margin: "0 0 6px", fontSize: "10px", fontWeight: 700, color: "#6e7681", textTransform: "uppercase" }}>Justificativa</p>
                    <p style={{ margin: 0, fontSize: "12px", color: "#8b949e", lineHeight: 1.6 }}>{brainOutput.justificativa}</p>
                  </div>

                  {brainOutput.imageIncluida && (
                    <div style={{ marginTop: "8px", padding: "8px 12px", background: "#1f6feb10", borderRadius: "6px", border: "1px solid #1f6feb30" }}>
                      <span style={{ fontSize: "10px", color: "#4a90e2" }}>📸 Score inclui análise de imagem</span>
                    </div>
                  )}
                </>
              ) : (
                <div style={{ textAlign: "center", padding: "40px 0", color: "#6e7681" }}>
                  <Brain size={32} style={{ marginBottom: "12px", opacity: 0.4 }} />
                  <p style={{ fontSize: "13px" }}>Clique em "Atualizar" para iniciar análise</p>
                </div>
              )}
            </div>
          )}

          {/* ── TAB: IMAGEM ──────────────────────────────────────────────── */}
          {activeTab === "imagem" && (
            <div style={{ padding: "16px" }}>
              <div style={{ padding: "12px", background: "#f7c94810", borderRadius: "8px", border: "1px solid #f7c94830", marginBottom: "16px" }}>
                <p style={{ margin: 0, fontSize: "11px", color: "#f7c948", fontWeight: 600 }}>📸 Padrão Unificado de Análise</p>
                <p style={{ margin: "4px 0 0", fontSize: "11px", color: "#8b949e", lineHeight: 1.5 }}>
                  A imagem é convertida nos mesmos parâmetros da análise técnica: tendência, força, suporte/resistência, rompimento e volume. Não é um módulo separado — é outra entrada do mesmo cérebro.
                </p>
              </div>

              {/* Upload */}
              <div
                onClick={() => fileInputRef.current?.click()}
                style={{
                  border: `2px dashed ${imagePreview ? "#1f6feb" : BORDER}`,
                  borderRadius: "10px", padding: "24px",
                  display: "flex", flexDirection: "column", alignItems: "center",
                  cursor: "pointer", marginBottom: "12px",
                  background: imagePreview ? "#1f6feb08" : "transparent",
                  transition: "all 0.2s",
                }}
              >
                {imagePreview ? (
                  <img src={imagePreview} alt="Preview" style={{ maxHeight: "160px", borderRadius: "6px", objectFit: "contain" }} />
                ) : (
                  <>
                    <Upload size={28} color="#4a90e2" style={{ marginBottom: "8px" }} />
                    <p style={{ margin: 0, fontSize: "12px", color: "#8b949e" }}>Clique para enviar screenshot</p>
                    <p style={{ margin: "4px 0 0", fontSize: "10px", color: "#6e7681" }}>Gráfico, notícia, print — qualquer imagem de mercado</p>
                  </>
                )}
              </div>
              <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageUpload} style={{ display: "none" }} />

              {/* Text description */}
              <div style={{ marginBottom: "12px" }}>
                <p style={{ margin: "0 0 6px", fontSize: "11px", color: "#8b949e" }}>Descreva o que vê na imagem (ou o contexto gráfico):</p>
                <textarea
                  value={imageDescription}
                  onChange={(e) => setImageDescription(e.target.value)}
                  placeholder="Ex: gráfico em alta, rompimento de resistência com volume, RSI neutro..."
                  rows={4}
                  style={{
                    width: "100%", background: "#161b22", border: `1px solid ${BORDER}`,
                    borderRadius: "8px", padding: "10px", color: "#c9d1d9", fontSize: "12px",
                    resize: "vertical", outline: "none", fontFamily: "inherit", boxSizing: "border-box",
                  }}
                />
              </div>

              <button
                onClick={analyzeImage}
                disabled={(!imagePreview && !imageDescription.trim()) || isProcessingImage}
                style={{
                  width: "100%", padding: "12px", borderRadius: "8px",
                  background: isProcessingImage ? "#21262d" : "linear-gradient(135deg, #1f6feb, #7c3aed)",
                  border: "none", cursor: "pointer", color: "#fff",
                  fontSize: "13px", fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
                }}
              >
                {isProcessingImage ? <><Loader2 size={16} style={{ animation: "spin 0.8s linear infinite" }} /> Processando...</> : <><Brain size={16} /> Analisar com Cérebro IA</>}
              </button>

              {/* Local Pipeline Info */}
              <div style={{ marginBottom: "12px", padding: "12px", background: "#26a69a10", borderRadius: "8px", border: "1px solid #26a69a30" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <span style={{ fontSize: "11px", fontWeight: 600, color: "#26a69a" }}>
                    ⚡ Pipeline 100% Local — Zero dependências externas
                  </span>
                </div>
                <p style={{ margin: "4px 0 0", fontSize: "10px", color: "#8b949e" }}>
                  Canvas API → Análise de pixels → Heurísticas visuais → Score unificado
                </p>
              </div>

              {/* Progress indicator */}
              {isProcessingImage && imageProgress && (
                <div style={{ marginBottom: "12px", padding: "10px 12px", background: "#1f6feb10", borderRadius: "8px", border: "1px solid #1f6feb30", display: "flex", gap: "8px", alignItems: "center" }}>
                  <Loader2 size={13} color="#4a90e2" style={{ animation: "spin 0.8s linear infinite", flexShrink: 0 }} />
                  <span style={{ fontSize: "11px", color: "#4a90e2" }}>{imageProgress}</span>
                </div>
              )}

              {/* Error */}
              {imageError && (
                <div style={{ marginBottom: "12px", padding: "10px 12px", background: "#ef535010", borderRadius: "8px", border: "1px solid #ef535030", display: "flex", gap: "8px", alignItems: "flex-start" }}>
                  <AlertTriangle size={13} color="#ef5350" style={{ flexShrink: 0, marginTop: "1px" }} />
                  <span style={{ fontSize: "11px", color: "#ef5350" }}>{imageError}</span>
                </div>
              )}

              {imageAnalysis && (
                <div style={{ marginTop: "16px" }}>
                  {/* Resultado unificado */}
                  <div style={{ padding: "14px", background: "#161b22", borderRadius: "8px", border: `1px solid ${BORDER}`, marginBottom: "8px" }}>
                    <p style={{ margin: "0 0 10px", fontSize: "10px", fontWeight: 700, color: "#4a90e2" }}>
                      RESULTADO — PADRÃO UNIFICADO DE ANÁLISE
                    </p>
                    {[
                      { label: "Tendência", value: imageAnalysis.tendencia },
                      { label: "Força", value: imageAnalysis.forca },
                      { label: "Rompimento", value: imageAnalysis.rompimento },
                      { label: "Volume", value: imageAnalysis.volumeCarater },
                      { label: "Confiança", value: `${imageAnalysis.confiancaLeitura}%` },
                    ].map((item) => (
                      <div key={item.label} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: `1px solid ${BORDER}` }}>
                        <span style={{ fontSize: "11px", color: "#6e7681" }}>{item.label}</span>
                        <span style={{ fontSize: "11px", fontWeight: 600, color: "#c9d1d9" }}>{item.value}</span>
                      </div>
                    ))}
                    <p style={{ margin: "8px 0 0", fontSize: "10px", color: "#8b949e", fontStyle: "italic" }}>{imageAnalysis.contextoGeral}</p>
                  </div>

                  {/* Detalhes do pipeline local */}
                  {analysisDetail && (
                    <div style={{ padding: "12px", background: "#161b22", borderRadius: "8px", border: `1px solid ${BORDER}` }}>
                      <p style={{ margin: "0 0 8px", fontSize: "10px", fontWeight: 700, color: "#6e7681" }}>DETALHES DO PIPELINE LOCAL</p>
                      {[
                        { label: "Tipo detectado", value: analysisDetail.type },
                        { label: "Sentimento (OCR)", value: analysisDetail.sentiment },
                        { label: "Breakout visual", value: analysisDetail.breakout ? "Sim ✓" : "Não" },
                        { label: "Volatilidade", value: analysisDetail.volatility },
                        { label: "Score local", value: `${analysisDetail.score}/10` },
                        { label: "Decisão local", value: analysisDetail.decision },
                      ].map((item) => (
                        <div key={item.label} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", borderBottom: `1px solid ${BORDER}` }}>
                          <span style={{ fontSize: "10px", color: "#6e7681" }}>{item.label}</span>
                          <span style={{ fontSize: "10px", fontWeight: 600, color: "#8b949e" }}>{item.value}</span>
                        </div>
                      ))}
                      {analysisDetail.keywords?.length > 0 && (
                        <div style={{ marginTop: "6px", display: "flex", flexWrap: "wrap", gap: "4px" }}>
                          {analysisDetail.keywords.slice(0, 8).map((kw: string) => (
                            <span key={kw} style={{ fontSize: "9px", padding: "2px 6px", borderRadius: "10px", background: "#21262d", color: "#8b949e", border: `1px solid ${BORDER}` }}>{kw}</span>
                          ))}
                        </div>
                      )}
                      {analysisDetail.ocrText && (
                        <div style={{ marginTop: "8px", padding: "6px 8px", background: "#0d1117", borderRadius: "6px" }}>
                          <p style={{ margin: 0, fontSize: "9px", color: "#6e7681", fontFamily: "monospace", lineHeight: 1.6 }}>
                            {analysisDetail.ocrText.substring(0, 200)}{analysisDetail.ocrText.length > 200 ? "..." : ""}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── TAB: CHAT ────────────────────────────────────────────────── */}
          {activeTab === "chat" && (
            <div style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 180px)" }}>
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
              <div style={{ padding: "12px 16px", borderTop: `1px solid ${BORDER}`, background: "#161b22" }}>
                <form onSubmit={handleSendChat} style={{ display: "flex", gap: "8px" }}>
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Pergunte ao Cérebro IA..."
                    style={{ flex: 1, background: "#0d1117", border: `1px solid ${BORDER}`, borderRadius: "8px", padding: "10px 14px", color: "#c9d1d9", fontSize: "12px", outline: "none" }}
                  />
                  <button type="submit" disabled={!chatInput.trim() || isTyping} style={{ width: "38px", height: "38px", borderRadius: "8px", background: "#1f6feb", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Send size={15} color="#fff" />
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* ── TAB: NOTÍCIAS ────────────────────────────────────────────── */}
          {activeTab === "noticias" && (
            <div style={{ padding: "16px" }}>
              {news.length === 0 ? (
                <div style={{ textAlign: "center", padding: "40px 0", color: "#6e7681" }}>
                  <Newspaper size={32} style={{ marginBottom: "12px", opacity: 0.4 }} />
                  <p style={{ fontSize: "13px" }}>Carregando notícias...</p>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  {news.slice(0, 15).map((item) => {
                    const sc = item.sentiment === "BULLISH" ? "#26a69a" : item.sentiment === "BEARISH" ? "#ef5350" : "#8b949e";
                    return (
                      <a key={item.id} href={item.url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
                        <div style={{ padding: "12px", background: "#161b22", borderRadius: "8px", border: `1px solid ${BORDER}`, borderLeft: `3px solid ${sc}`, cursor: "pointer", transition: "border-color 0.15s" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "4px" }}>
                            <span style={{ fontSize: "9px", fontWeight: 700, color: sc, textTransform: "uppercase" }}>{item.sentiment}</span>
                            <span style={{ fontSize: "9px", color: "#6e7681" }}>Score: {item.impactScore}/10</span>
                          </div>
                          <p style={{ margin: 0, fontSize: "12px", color: "#c9d1d9", lineHeight: 1.4, fontWeight: 500 }}>{item.title}</p>
                          <p style={{ margin: "4px 0 0", fontSize: "10px", color: "#6e7681" }}>{item.sourceName} · {item.impactCategory}</p>
                        </div>
                      </a>
                    );
                  })}
                </div>
              )}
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
