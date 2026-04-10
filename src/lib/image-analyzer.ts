// ============================================================
// IMAGE ANALYZER — 100% Local, Zero API externa
// Stack: Canvas API (preprocessing) + Tesseract.js (OCR) + Heurísticas visuais
//
// Pipeline:
//   Image Input
//   → Preprocessing (Canvas: resize + contraste + grayscale)
//   → OCR (tesseract.js: extração de texto)
//   → Visual Heuristic Analysis (pixel data: tendência, volume, volatilidade)
//   → Feature Extraction + Normalization
//   → Score + Decisão
// ============================================================

import type { ImageReading } from "./trading-brain";

// ─── Keywords de Notícias ────────────────────────────────────────────────────

const BEARISH_KEYWORDS = [
  "war", "attack", "conflict", "ban", "hack", "crash", "collapse",
  "crisis", "liquidation", "stolen", "exploit", "breach", "dump",
  "invasion", "lawsuit", "default", "decline", "sell", "bearish",
  "fear", "drop", "plunge", "recession", "inflation", "fomc rate hike",
  "regulation", "fine", "penalty", "fraud", "scam",
  "guerra", "ataque", "crise", "proibição", "queda", "regulação",
];

const BULLISH_KEYWORDS = [
  "etf", "approval", "adoption", "institutional", "partnership",
  "blackrock", "fidelity", "bullish", "rally", "surge", "pump",
  "breakout", "halving", "upgrade", "launch", "buy", "accumulate",
  "integration", "mainstream", "record", "ath", "all time high",
  "aprovação", "adoção", "parceria", "alta", "rompimento",
];

const HIGH_IMPACT_KEYWORDS = [
  "war", "fed", "fomc", "inflation", "ban", "sec", "etf", "hack",
  "crash", "collapse", "halving", "blackrock", "regulation",
  "guerra", "crise", "inflação", "regulação",
];

// ─── Tipos ──────────────────────────────────────────────────────────────────

export interface AnalysisResult {
  type: "chart" | "news" | "social" | "unknown";
  trend: "bullish" | "bearish" | "neutral";
  breakout: boolean;
  volume: "low" | "medium" | "high";
  volatility: "low" | "medium" | "high";
  sentiment: "bullish" | "bearish" | "neutral";
  confidence: number; // 0–1
  score: number;      // 0–10
  decision: "NO TRADE" | "AGUARDAR" | "ENTRAR" | "ENTRADA FORTE";
  ocrText: string;
  keywords: string[];
  contextoGeral: string;
}

// ─── 1. PREPROCESSING com Canvas API ─────────────────────────────────────────

async function loadImageFromBase64(base64: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = base64;
  });
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function preprocessImage(img: HTMLImageElement): HTMLCanvasElement {
  // Resize para 1024px largura (mantém proporção)
  const targetWidth = 1024;
  const scale = targetWidth / img.width;
  const targetHeight = Math.round(img.height * scale);

  const canvas = createCanvas(targetWidth, targetHeight);
  const ctx = canvas.getContext("2d")!;

  // Desenha imagem redimensionada
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  // Lê pixels
  const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
  const data = imageData.data;

  // Grayscale + Aumento de contraste
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    // Grayscale (luminância ponderada)
    const gray = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    // Contrast enhancement: stretch para 0-255
    const enhanced = Math.min(255, Math.max(0, (gray - 128) * 1.4 + 128));
    data[i] = enhanced;
    data[i + 1] = enhanced;
    data[i + 2] = enhanced;
    // data[i+3] = alpha (mantém)
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

function canvasToBase64(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL("image/png");
}

// ─── 2. OCR com Tesseract.js ──────────────────────────────────────────────────

async function extractTextOCR(imageBase64: string): Promise<{ rawText: string; keywords: string[] }> {
  try {
    // Importação dinâmica — compatível com tesseract.js v4 e v5
    const tesseractModule: any = await import("tesseract.js");
    // Tesseract.js pode exportar como default ou named (v4 vs v5)
    const recognize: Function | undefined =
      tesseractModule.recognize ?? tesseractModule.default?.recognize;

    if (typeof recognize !== "function") {
      console.warn("tesseract.js: função recognize não encontrada");
      return { rawText: "", keywords: [] };
    }

    // Promise com timeout de 30s para evitar travamento
    const result = await Promise.race([
      recognize(imageBase64, "eng+por", { logger: () => {} }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("OCR timeout")), 30_000)
      ),
    ]);

    const rawText = (result as any)?.data?.text || "";

    // Extrai keywords relevantes
    const lower = rawText.toLowerCase();
    const found: string[] = [];
    for (const kw of [...BEARISH_KEYWORDS, ...BULLISH_KEYWORDS, ...HIGH_IMPACT_KEYWORDS]) {
      if (lower.includes(kw) && !found.includes(kw)) {
        found.push(kw);
      }
    }

    return { rawText, keywords: found };
  } catch (err) {
    console.warn("OCR error (não crítico):", err);
    return { rawText: "", keywords: [] }; // OCR falhou mas análise visual continua
  }
}

// ─── 3. ANÁLISE VISUAL HEURÍSTICA ────────────────────────────────────────────

interface VisualFeatures {
  trend: "bullish" | "bearish" | "neutral";
  breakout: boolean;
  volume: "low" | "medium" | "high";
  volatility: "low" | "medium" | "high";
  dominantColor: "green" | "red" | "neutral";
}

function analyzeVisualFeatures(canvas: HTMLCanvasElement): VisualFeatures {
  const ctx = canvas.getContext("2d")!;
  const { width, height } = canvas;
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  // Divide canvas em zonas: esquerda/direita para tendência, baixo para volume
  const slices = 8;
  const sliceWidth = Math.floor(width / slices);
  const chartHeight = Math.floor(height * 0.8); // top 80% = área do gráfico
  const volumeStart = Math.floor(height * 0.8); // bottom 20% = volume

  // Coleta brilho médio por slice horizontal
  const sliceBrightness: number[] = [];
  for (let s = 0; s < slices; s++) {
    let total = 0, count = 0;
    const xStart = s * sliceWidth;
    const xEnd = Math.min(xStart + sliceWidth, width);
    for (let x = xStart; x < xEnd; x++) {
      for (let y = 0; y < chartHeight; y++) {
        const idx = (y * width + x) * 4;
        total += (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
        count++;
      }
    }
    sliceBrightness.push(count > 0 ? total / count : 128);
  }

  // ── Tendência: compara metade esquerda vs direita ──
  const leftAvg = sliceBrightness.slice(0, 4).reduce((a, b) => a + b, 0) / 4;
  const rightAvg = sliceBrightness.slice(4).reduce((a, b) => a + b, 0) / 4;
  const delta = rightAvg - leftAvg;

  let trend: "bullish" | "bearish" | "neutral";
  if (delta > 8) trend = "bullish";       // direita mais clara = preço subindo
  else if (delta < -8) trend = "bearish"; // direita mais escura = preço caindo
  else trend = "neutral";

  // ── Breakout: verifica se a parte direita superior é muito clara ──
  let topRightBrightness = 0, topRightCount = 0;
  const xStart = Math.floor(width * 0.75);
  const yEnd = Math.floor(height * 0.25);
  for (let x = xStart; x < width; x++) {
    for (let y = 0; y < yEnd; y++) {
      const idx = (y * width + x) * 4;
      topRightBrightness += (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
      topRightCount++;
    }
  }
  const topRightAvg = topRightCount > 0 ? topRightBrightness / topRightCount : 0;
  const breakout = trend === "bullish" && topRightAvg > 200; // região clara no topo direito

  // ── Volume: analisa variação de brilho na zona de volume ──
  let volBrightness: number[] = [];
  for (let x = 0; x < width; x += Math.floor(width / 20)) {
    let total = 0, count = 0;
    for (let y = volumeStart; y < height; y++) {
      const idx = (y * width + x) * 4;
      total += (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
      count++;
    }
    if (count > 0) volBrightness.push(total / count);
  }

  const avgVolBrightness = volBrightness.reduce((a, b) => a + b, 0) / Math.max(volBrightness.length, 1);
  let volume: "low" | "medium" | "high";
  if (avgVolBrightness > 160) volume = "high";
  else if (avgVolBrightness > 100) volume = "medium";
  else volume = "low";

  // ── Volatilidade: variância do brilho entre slices ──
  const mean = sliceBrightness.reduce((a, b) => a + b, 0) / sliceBrightness.length;
  const variance = sliceBrightness.reduce((s, v) => s + (v - mean) ** 2, 0) / sliceBrightness.length;
  let volatility: "low" | "medium" | "high";
  if (variance > 400) volatility = "high";
  else if (variance > 100) volatility = "medium";
  else volatility = "low";

  // ── Cor dominante (para gráficos coloridos) ──
  // Analisa pixels originais (antes do grayscale) — usa canvas separado
  let dominantColor: "green" | "red" | "neutral" = "neutral";
  // Heurística simples: se tendência for clara, usa ela como proxy da cor
  if (trend === "bullish") dominantColor = "green";
  else if (trend === "bearish") dominantColor = "red";

  return { trend, breakout, volume, volatility, dominantColor };
}

// ─── 4. DETECÇÃO DE TIPO DE IMAGEM ───────────────────────────────────────────

function detectImageType(
  keywords: string[],
  rawText: string
): "chart" | "news" | "social" | "unknown" {
  const lower = rawText.toLowerCase();

  // Padrões de gráfico
  const chartPatterns = ["ohlc", "candlestick", "ema", "rsi", "macd", "volume", "usdt", "btc/", "eth/", "open", "close", "high", "low"];
  for (const p of chartPatterns) {
    if (lower.includes(p)) return "chart";
  }

  // Padrões de notícia
  const newsPatterns = ["reported", "according", "announced", "reuters", "bloomberg", "coindesk", "cointelegraph", "breaking", "exclusive"];
  for (const p of newsPatterns) {
    if (lower.includes(p)) return "news";
  }

  // Padrões de redes sociais
  const socialPatterns = ["twitter", "telegram", "retweet", "reply", "like", "follow", "thread", "🚀", "💎", "🔥"];
  for (const p of socialPatterns) {
    if (lower.includes(p)) return "social";
  }

  // Se tem muitas keywords de mercado → provavelmente notícia ou chart
  if (keywords.length >= 3) return "news";

  return "unknown";
}

// ─── 5. ANÁLISE DE SENTIMENTO DE TEXTO ───────────────────────────────────────

function analyzeSentiment(keywords: string[], rawText: string): "bullish" | "bearish" | "neutral" {
  let bullScore = 0, bearScore = 0;
  const lower = rawText.toLowerCase();

  for (const kw of BULLISH_KEYWORDS) {
    if (lower.includes(kw)) bullScore += 2;
  }
  for (const kw of BEARISH_KEYWORDS) {
    if (lower.includes(kw)) bearScore += 2;
  }
  // Keywords de alto impacto pesam mais
  for (const kw of HIGH_IMPACT_KEYWORDS) {
    if (lower.includes(kw)) {
      if (BEARISH_KEYWORDS.includes(kw)) bearScore += 2;
      else if (BULLISH_KEYWORDS.includes(kw)) bullScore += 2;
    }
  }

  if (bullScore > bearScore + 2) return "bullish";
  if (bearScore > bullScore + 2) return "bearish";
  return "neutral";
}

// ─── 6. MOTOR DE SCORE LOCAL ──────────────────────────────────────────────────

function calcScore(features: VisualFeatures, sentiment: "bullish" | "bearish" | "neutral", textKeywords: string[]): number {
  let score = 0;

  // Tendência
  if (features.trend !== "neutral") score += 2;

  // Breakout
  if (features.breakout) score += 3;

  // Volume
  if (features.volume === "high") score += 2;
  else if (features.volume === "medium") score += 1;

  // Sentimento/notícias
  if (sentiment !== "neutral") score += 1;

  // Keywords de alto impacto
  const hasHighImpact = textKeywords.some((k) => HIGH_IMPACT_KEYWORDS.includes(k));
  if (hasHighImpact) score += 1;

  // Volatilidade alta = risco (penalidade leve)
  if (features.volatility === "high") score -= 0.5;

  return Math.max(0, Math.min(10, Math.round(score * 10) / 10));
}

function scoreToDecision(score: number): "NO TRADE" | "AGUARDAR" | "ENTRAR" | "ENTRADA FORTE" {
  if (score <= 4) return "NO TRADE";
  if (score <= 6) return "AGUARDAR";
  if (score <= 8) return "ENTRAR";
  return "ENTRADA FORTE";
}

function calcConfidence(features: VisualFeatures, ocrText: string, imageType: string): number {
  let conf = 0.5;
  if (ocrText.length > 100) conf += 0.15; // OCR com muito texto = mais dados
  if (features.trend !== "neutral") conf += 0.1;
  if (features.breakout) conf += 0.1;
  if (imageType === "chart") conf += 0.1;
  if (features.volume !== "low") conf += 0.05;
  return Math.min(0.95, conf);
}

// ─── 7. FUNÇÃO PRINCIPAL ──────────────────────────────────────────────────────

export async function analyzeImageLocally(
  imageBase64: string,
  onProgress?: (step: string) => void
): Promise<AnalysisResult> {
  try {
    // Step 1: Load + Preprocess
    onProgress?.("Pré-processando imagem...");
    const img = await loadImageFromBase64(imageBase64);
    const processedCanvas = preprocessImage(img);
    const processedBase64 = canvasToBase64(processedCanvas);

    // Step 2: OCR
    onProgress?.("Extraindo texto (OCR)...");
    const { rawText, keywords } = await extractTextOCR(processedBase64);

    // Step 3: Visual Heuristic Analysis
    onProgress?.("Analisando padrões visuais...");
    const features = analyzeVisualFeatures(processedCanvas);

    // Step 4: Image type detection
    const imageType = detectImageType(keywords, rawText);

    // Step 5: Sentiment from OCR text
    const sentiment = analyzeSentiment(keywords, rawText);

    // Step 6: Score + Decision
    const score = calcScore(features, sentiment, keywords);
    const decision = scoreToDecision(score);
    const confidence = calcConfidence(features, rawText, imageType);

    // Step 7: Build context summary
    const contextParts: string[] = [];
    if (imageType !== "unknown") contextParts.push(`Tipo: ${imageType}`);
    if (features.trend !== "neutral") contextParts.push(`Tendência visual: ${features.trend}`);
    if (features.breakout) contextParts.push("Breakout detectado");
    if (sentiment !== "neutral") contextParts.push(`Sentimento textual: ${sentiment}`);
    if (keywords.length > 0) contextParts.push(`Keywords: ${keywords.slice(0, 5).join(", ")}`);
    const contextoGeral = contextParts.join(" | ") || "Análise local concluída";

    return {
      type: imageType,
      trend: features.trend,
      breakout: features.breakout,
      volume: features.volume,
      volatility: features.volatility,
      sentiment,
      confidence,
      score,
      decision,
      ocrText: rawText.substring(0, 500), // trunca para exibição
      keywords,
      contextoGeral,
    };
  } catch (err: any) {
    throw new Error(`Análise local falhou: ${err?.message || "Erro desconhecido"}`);
  }
}

// ─── 8. Converter AnalysisResult → ImageReading (padrão do Brain) ─────────────

export function analysisResultToImageReading(result: AnalysisResult): ImageReading {
  return {
    tendencia: result.trend === "bullish" ? "Alta" : result.trend === "bearish" ? "Baixa" : "Lateral",
    forca:
      result.score >= 8 ? "Forte"
      : result.score >= 5 ? "Moderada"
      : "Fraca",
    suporte: null,
    resistencia: null,
    rompimento: result.breakout ? (result.trend === "bullish" ? "Alta" : "Baixa") : "Indefinido",
    volumeCarater:
      result.volume === "high" ? "Crescente"
      : result.volume === "low" ? "Decrescente"
      : "Neutro",
    contextoGeral: result.contextoGeral,
    source: "image",
    confiancaLeitura: Math.round(result.confidence * 100),
  };
}

// ─── Análise somente por texto (sem imagem) ──────────────────────────────────

export function analyzeImageByText(description: string): ImageReading {
  const desc = description.toLowerCase();
  return {
    tendencia:
      desc.includes("alta") || desc.includes("subindo") || desc.includes("bullish") || desc.includes("rompimento de alta")
        ? "Alta"
        : desc.includes("baixa") || desc.includes("caindo") || desc.includes("bearish")
        ? "Baixa"
        : "Lateral",
    forca:
      desc.includes("forte") || desc.includes("explosivo") || desc.includes("grande volume")
        ? "Forte"
        : desc.includes("fraco") || desc.includes("devagar") || desc.includes("lento")
        ? "Fraca"
        : "Moderada",
    suporte: null,
    resistencia: null,
    rompimento:
      desc.includes("rompimento de alta") ? "Alta"
      : desc.includes("rompimento de baixa") ? "Baixa"
      : desc.includes("rejeição") || desc.includes("rejeicao") || desc.includes("pavio") ? "Rejeição"
      : "Indefinido",
    volumeCarater:
      desc.includes("volume crescente") || desc.includes("volume alto") || desc.includes("muito volume") ? "Crescente"
      : desc.includes("volume baixo") || desc.includes("sem volume") ? "Decrescente"
      : "Neutro",
    contextoGeral: description || "Descrição textual do usuário",
    source: "text",
    confiancaLeitura: 55,
  };
}
