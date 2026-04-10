// ============================================================
// IMAGE ANALYZER — 100% Local, Zero dependências externas
// Stack: Canvas API (preprocessing) + Heurísticas visuais
//        Sem tesseract.js — funciona em qualquer ambiente
// ============================================================

import type { ImageReading } from "./trading-brain";

// ─── Keywords para busca em texto descritivo ─────────────────────────────────

const BEARISH_KEYWORDS = [
  "guerra", "ban", "crash", "crise", "queda", "baixa", "bearish",
  "fear", "drop", "decline", "ban", "hack", "collapse", "liquidation",
  "regulação", "multa", "fraude", "scam", "golpe",
];

const BULLISH_KEYWORDS = [
  "etf", "aprovação", "alta", "rompimento", "bullish", "rally", "pump",
  "institutional", "adoção", "parceria", "halving", "launch", "buy",
  "accumulate", "breakout", "ath", "record", "surge",
];

const HIGH_IMPACT_KEYWORDS = [
  "fed", "fomc", "inflação", "ban", "sec", "etf", "hack",
  "crash", "halving", "blackrock", "regulação",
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

// ─── 1. Carrega imagem de base64 ─────────────────────────────────────────────

async function loadImage(base64: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Falha ao carregar imagem"));
    img.src = base64;
  });
}

// ─── 2. Pré-processa com Canvas (resize + grayscale + contraste) ──────────────

function preprocessImage(img: HTMLImageElement): HTMLCanvasElement {
  const targetWidth = 800;
  const scale = targetWidth / img.width;
  const targetHeight = Math.round(img.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d")!;

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
  const data = imageData.data;

  // Grayscale + contraste
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const gray = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    const enhanced = Math.min(255, Math.max(0, (gray - 128) * 1.4 + 128));
    data[i] = enhanced;
    data[i + 1] = enhanced;
    data[i + 2] = enhanced;
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

// ─── 3. Análise visual por pixels ────────────────────────────────────────────

interface VisualFeatures {
  trend: "bullish" | "bearish" | "neutral";
  breakout: boolean;
  volume: "low" | "medium" | "high";
  volatility: "low" | "medium" | "high";
}

function analyzePixels(canvas: HTMLCanvasElement): VisualFeatures {
  const ctx = canvas.getContext("2d")!;
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;

  const slices = 8;
  const sliceWidth = Math.floor(width / slices);
  const chartH = Math.floor(height * 0.8);
  const volStart = Math.floor(height * 0.8);

  // Brilho médio por slice horizontal
  const sliceBrightness: number[] = [];
  for (let s = 0; s < slices; s++) {
    let total = 0, count = 0;
    const xS = s * sliceWidth;
    const xE = Math.min(xS + sliceWidth, width);
    for (let x = xS; x < xE; x++) {
      for (let y = 0; y < chartH; y++) {
        const idx = (y * width + x) * 4;
        total += (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
        count++;
      }
    }
    sliceBrightness.push(count > 0 ? total / count : 128);
  }

  // Tendência: esquerda vs direita
  const leftAvg = sliceBrightness.slice(0, 4).reduce((a, b) => a + b, 0) / 4;
  const rightAvg = sliceBrightness.slice(4).reduce((a, b) => a + b, 0) / 4;
  const delta = rightAvg - leftAvg;
  const trend: "bullish" | "bearish" | "neutral" =
    delta > 8 ? "bullish" : delta < -8 ? "bearish" : "neutral";

  // Breakout: zona superior direita muito clara
  let topRightSum = 0, topRightCount = 0;
  const xStart = Math.floor(width * 0.75);
  const yEnd = Math.floor(height * 0.25);
  for (let x = xStart; x < width; x++) {
    for (let y = 0; y < yEnd; y++) {
      const idx = (y * width + x) * 4;
      topRightSum += (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
      topRightCount++;
    }
  }
  const topRightAvg = topRightCount > 0 ? topRightSum / topRightCount : 0;
  const breakout = trend === "bullish" && topRightAvg > 190;

  // Volume: zona inferior
  const volSamples: number[] = [];
  for (let x = 0; x < width; x += Math.max(1, Math.floor(width / 20))) {
    let total = 0, count = 0;
    for (let y = volStart; y < height; y++) {
      const idx = (y * width + x) * 4;
      total += (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
      count++;
    }
    if (count > 0) volSamples.push(total / count);
  }
  const avgVol = volSamples.reduce((a, b) => a + b, 0) / Math.max(volSamples.length, 1);
  const volume: "low" | "medium" | "high" =
    avgVol > 160 ? "high" : avgVol > 100 ? "medium" : "low";

  // Volatilidade: variância entre slices
  const mean = sliceBrightness.reduce((a, b) => a + b, 0) / sliceBrightness.length;
  const variance = sliceBrightness.reduce((s, v) => s + (v - mean) ** 2, 0) / sliceBrightness.length;
  const volatility: "low" | "medium" | "high" =
    variance > 400 ? "high" : variance > 100 ? "medium" : "low";

  return { trend, breakout, volume, volatility };
}

// ─── 4. Score ────────────────────────────────────────────────────────────────

function calcScore(features: VisualFeatures, sentiment: "bullish" | "bearish" | "neutral"): number {
  let score = 0;
  if (features.trend !== "neutral") score += 2;
  if (features.breakout) score += 3;
  if (features.volume === "high") score += 2;
  else if (features.volume === "medium") score += 1;
  if (sentiment !== "neutral") score += 1;
  if (features.volatility === "high") score -= 0.5;
  return Math.max(0, Math.min(10, Math.round(score * 10) / 10));
}

function scoreToDecision(score: number): "NO TRADE" | "AGUARDAR" | "ENTRAR" | "ENTRADA FORTE" {
  if (score <= 4) return "NO TRADE";
  if (score <= 6) return "AGUARDAR";
  if (score <= 8) return "ENTRAR";
  return "ENTRADA FORTE";
}

// ─── 5. Análise de sentimento por texto ──────────────────────────────────────

function analyzeSentimentByText(text: string): "bullish" | "bearish" | "neutral" {
  const lower = text.toLowerCase();
  let bull = 0, bear = 0;
  for (const kw of BULLISH_KEYWORDS) if (lower.includes(kw)) bull++;
  for (const kw of BEARISH_KEYWORDS) if (lower.includes(kw)) bear++;
  if (bull > bear + 1) return "bullish";
  if (bear > bull + 1) return "bearish";
  return "neutral";
}

function extractKeywords(text: string): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  for (const kw of [...BEARISH_KEYWORDS, ...BULLISH_KEYWORDS, ...HIGH_IMPACT_KEYWORDS]) {
    if (lower.includes(kw) && !found.includes(kw)) found.push(kw);
  }
  return found;
}

// ─── 6. Função principal ─────────────────────────────────────────────────────

export async function analyzeImageLocally(
  imageBase64: string,
  onProgress?: (step: string) => void
): Promise<AnalysisResult> {
  // Step 1: Carrega e pré-processa
  onProgress?.("Pré-processando imagem...");
  const img = await loadImage(imageBase64);
  const canvas = preprocessImage(img);

  // Step 2: Análise visual
  onProgress?.("Analisando padrões visuais...");
  const features = analyzePixels(canvas);

  // Step 3: Score
  onProgress?.("Calculando score...");
  const sentiment = features.trend === "bullish" ? "bullish" : features.trend === "bearish" ? "bearish" : "neutral";
  const score = calcScore(features, sentiment);
  const decision = scoreToDecision(score);
  const confidence = Math.min(0.85,
    0.4 + (features.trend !== "neutral" ? 0.15 : 0) + (features.breakout ? 0.15 : 0) + (features.volume !== "low" ? 0.1 : 0)
  );

  const contextParts: string[] = [];
  if (features.trend !== "neutral") contextParts.push(`Tendência visual: ${features.trend}`);
  if (features.breakout) contextParts.push("Possível breakout detectado");
  if (features.volume !== "low") contextParts.push(`Volume: ${features.volume}`);
  contextParts.push(`Volatilidade: ${features.volatility}`);
  const contextoGeral = contextParts.join(" | ") || "Análise visual concluída";

  return {
    type: "chart",
    trend: features.trend,
    breakout: features.breakout,
    volume: features.volume,
    volatility: features.volatility,
    sentiment,
    confidence,
    score,
    decision,
    ocrText: "",
    keywords: [],
    contextoGeral,
  };
}

// ─── 7. Converter AnalysisResult → ImageReading ──────────────────────────────

export function analysisResultToImageReading(result: AnalysisResult): ImageReading {
  return {
    tendencia: result.trend === "bullish" ? "Alta" : result.trend === "bearish" ? "Baixa" : "Lateral",
    forca:
      result.score >= 8 ? "Forte"
      : result.score >= 5 ? "Moderada"
      : "Fraca",
    suporte: null,
    resistencia: null,
    rompimento: result.breakout
      ? (result.trend === "bullish" ? "Alta" : "Baixa")
      : "Indefinido",
    volumeCarater:
      result.volume === "high" ? "Crescente"
      : result.volume === "low" ? "Decrescente"
      : "Neutro",
    contextoGeral: result.contextoGeral,
    source: "image",
    confiancaLeitura: Math.round(result.confidence * 100),
  };
}

// ─── 8. Análise somente por texto ────────────────────────────────────────────

export function analyzeImageByText(description: string): ImageReading {
  const desc = description.toLowerCase();
  const sentiment = analyzeSentimentByText(description);
  const keywords = extractKeywords(description);

  return {
    tendencia:
      desc.includes("alta") || desc.includes("subindo") || desc.includes("bullish") ? "Alta"
      : desc.includes("baixa") || desc.includes("caindo") || desc.includes("bearish") ? "Baixa"
      : "Lateral",
    forca:
      desc.includes("forte") || desc.includes("explosivo") || desc.includes("grande volume") ? "Forte"
      : desc.includes("fraco") || desc.includes("devagar") ? "Fraca"
      : "Moderada",
    suporte: null,
    resistencia: null,
    rompimento:
      desc.includes("rompimento de alta") ? "Alta"
      : desc.includes("rompimento de baixa") ? "Baixa"
      : desc.includes("rejeição") || desc.includes("pavio") ? "Rejeição"
      : "Indefinido",
    volumeCarater:
      desc.includes("volume crescente") || desc.includes("volume alto") ? "Crescente"
      : desc.includes("volume baixo") || desc.includes("sem volume") ? "Decrescente"
      : "Neutro",
    contextoGeral: description || "Descrição textual do usuário",
    source: "text",
    confiancaLeitura: keywords.length > 2 ? 65 : 50,
  };
}
