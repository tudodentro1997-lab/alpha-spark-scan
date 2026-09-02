// ============================================================
// IMAGE ANALYZER — 100% Local, Zero dependências externas
// Stack: Canvas API (preprocessing) + Heurísticas visuais
//        Sem tesseract.js — funciona em qualquer ambiente
// ============================================================

import type { ImageReading } from "./trading-brain";

// ─── Keywords para busca em texto descritivo ─────────────────────────────────

const BEARISH_KEYWORDS = [
  "guerra", "ban", "crash", "crise", "queda", "baixa", "bearish",
  "fear", "drop", "decline", "hack", "collapse", "liquidation",
  "regulação", "multa", "fraude", "scam", "golpe", "short",
  "venda", "pressão vendedora", "distribuição", "topos", "resistência forte",
  "divergência bearish", "death cross", "downtrend", "fundo descendente",
];

const BULLISH_KEYWORDS = [
  "etf", "aprovação", "alta", "rompimento", "bullish", "rally", "pump",
  "institutional", "adoção", "parceria", "halving", "launch", "buy",
  "accumulate", "breakout", "ath", "record", "surge", "long",
  "compra", "volume crescente", "acumulação", "suporte forte", "golden cross",
  "uptrend", "fundo ascendente", "topo ascendente", "momentum bullish",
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
  // Campos enriquecidos extraídos do texto
  rsi?: number;
  macd?: string;
  ema?: string;
  suporte?: number | null;
  resistencia?: number | null;
  timeframe?: string;
  pattern?: string;
  symbol?: string;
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

// ─── 6. Extração rica de indicadores do texto ────────────────────────────────

export interface RichTextExtraction {
  symbol: string | null;
  timeframe: string | null;
  rsi: number | null;
  macdSignal: "Altista" | "Baixista" | "Neutro";
  trend: "Alta" | "Baixa" | "Lateral";
  forca: "Forte" | "Moderada" | "Fraca";
  volume: "Crescente" | "Decrescente" | "Neutro";
  rompimento: "Alta" | "Baixa" | "Rejeição" | "Indefinido";
  suporte: number | null;
  resistencia: number | null;
  pattern: string | null;
  emaStatus: "Alinhada Alta" | "Alinhada Baixa" | "Cruzando" | "Desalinhada";
  bollingerPos: "Topo" | "Fundo" | "Meio" | "Indefinido";
  obv: "Crescente" | "Decrescente" | "Estável";
  setupName: string;
  keywords: string[];
  confidence: number; // 0–100
  contextoGeral: string;
}

export function extractRichFromText(description: string): RichTextExtraction {
  const desc = description.toLowerCase();

  // ── Símbolo / moeda ──────────────────────────────────────────────────────
  const symbolMatch = description.match(/\b(BTC|ETH|SOL|BNB|XRP|ADA|AVAX|DOGE|MATIC|POL|DOT|LINK|UNI|AAVE|SUI|APT|OP|ARB|INJ|TIA|SEI|PEPE|WIF|BONK|NOT|TON|LTC|BCH|ATOM|NEAR|ALGO)\b/i);
  const symbol = symbolMatch ? symbolMatch[1].toUpperCase() : null;

  // ── Timeframe ────────────────────────────────────────────────────────────
  const tfMatch = description.match(/\b(1m|3m|5m|15m|30m|1h|2h|4h|6h|8h|12h|1d|diário|daily|semanal|weekly|mensal|monthly)\b/i);
  const timeframe = tfMatch ? tfMatch[1] : null;

  // ── RSI ──────────────────────────────────────────────────────────────────
  let rsi: number | null = null;
  const rsiMatch = description.match(/rsi\s*[:\s=]?\s*(\d{1,3}(?:[.,]\d{1,2})?)/i);
  if (rsiMatch) {
    rsi = parseFloat(rsiMatch[1].replace(",", "."));
  } else if (desc.includes("sobrecompra") || desc.includes("overbought")) {
    rsi = 72;
  } else if (desc.includes("sobrevenda") || desc.includes("oversold")) {
    rsi = 28;
  } else if (desc.includes("rsi alto") || desc.includes("rsi forte")) {
    rsi = 65;
  } else if (desc.includes("rsi baixo") || desc.includes("rsi fraco")) {
    rsi = 38;
  } else if (desc.includes("rsi neutro") || desc.includes("rsi 50")) {
    rsi = 50;
  }

  // ── MACD ─────────────────────────────────────────────────────────────────
  let macdSignal: "Altista" | "Baixista" | "Neutro" = "Neutro";
  if (desc.includes("macd altista") || desc.includes("macd bullish") || desc.includes("macd cruzando alta") || desc.includes("golden cross") || desc.includes("macd positivo") || desc.includes("macd acima")) {
    macdSignal = "Altista";
  } else if (desc.includes("macd baixista") || desc.includes("macd bearish") || desc.includes("macd cruzando baixa") || desc.includes("death cross") || desc.includes("macd negativo") || desc.includes("macd abaixo")) {
    macdSignal = "Baixista";
  } else if (desc.includes("macd")) {
    // genérico — tenta inferir pela tendência
    macdSignal = desc.includes("alta") || desc.includes("bullish") ? "Altista" : desc.includes("baixa") ? "Baixista" : "Neutro";
  }

  // ── Tendência ────────────────────────────────────────────────────────────
  let trend: "Alta" | "Baixa" | "Lateral" = "Lateral";
  const bullCount = BULLISH_KEYWORDS.filter(k => desc.includes(k)).length;
  const bearCount = BEARISH_KEYWORDS.filter(k => desc.includes(k)).length;

  if (desc.includes("tendência de alta") || desc.includes("uptrend") || desc.includes("topo ascendente") || desc.includes("fundo ascendente")) {
    trend = "Alta";
  } else if (desc.includes("tendência de baixa") || desc.includes("downtrend") || desc.includes("topo descendente") || desc.includes("fundo descendente")) {
    trend = "Baixa";
  } else if (desc.includes("lateral") || desc.includes("range") || desc.includes("consolidação") || desc.includes("acumulação lateral")) {
    trend = "Lateral";
  } else if (bullCount > bearCount + 1) {
    trend = "Alta";
  } else if (bearCount > bullCount + 1) {
    trend = "Baixa";
  }

  // ── Força ────────────────────────────────────────────────────────────────
  let forca: "Forte" | "Moderada" | "Fraca" = "Moderada";
  if (desc.includes("forte") || desc.includes("explosivo") || desc.includes("alto volume") || desc.includes("grande volume") || desc.includes("impulso forte")) {
    forca = "Forte";
  } else if (desc.includes("fraco") || desc.includes("devagar") || desc.includes("sem força") || desc.includes("volume baixo") || desc.includes("sem volume")) {
    forca = "Fraca";
  }

  // ── Volume ───────────────────────────────────────────────────────────────
  let volume: "Crescente" | "Decrescente" | "Neutro" = "Neutro";
  if (desc.includes("volume crescente") || desc.includes("volume alto") || desc.includes("volume aumentando") || desc.includes("obv crescente") || desc.includes("high volume")) {
    volume = "Crescente";
  } else if (desc.includes("volume baixo") || desc.includes("sem volume") || desc.includes("volume caindo") || desc.includes("volume decrescente") || desc.includes("low volume")) {
    volume = "Decrescente";
  }

  // ── OBV ──────────────────────────────────────────────────────────────────
  let obv: "Crescente" | "Decrescente" | "Estável" = "Estável";
  if (desc.includes("obv crescente") || desc.includes("obv subindo") || desc.includes("volume confirmando")) {
    obv = "Crescente";
  } else if (desc.includes("obv decrescente") || desc.includes("obv caindo") || desc.includes("divergência de volume")) {
    obv = "Decrescente";
  } else {
    obv = volume === "Crescente" ? "Crescente" : volume === "Decrescente" ? "Decrescente" : "Estável";
  }

  // ── Rompimento ───────────────────────────────────────────────────────────
  let rompimento: "Alta" | "Baixa" | "Rejeição" | "Indefinido" = "Indefinido";
  if (desc.includes("rompimento de alta") || desc.includes("breakout de alta") || desc.includes("rompeu resistência") || desc.includes("rompeu para cima")) {
    rompimento = "Alta";
  } else if (desc.includes("rompimento de baixa") || desc.includes("breakdown") || desc.includes("rompeu suporte") || desc.includes("rompeu para baixo")) {
    rompimento = "Baixa";
  } else if (desc.includes("rejeição") || desc.includes("pavio") || desc.includes("fakeout") || desc.includes("falso rompimento")) {
    rompimento = "Rejeição";
  } else if (desc.includes("rompimento") || desc.includes("breakout")) {
    rompimento = trend === "Alta" ? "Alta" : trend === "Baixa" ? "Baixa" : "Indefinido";
  }

  // ── Suporte e Resistência ──────────────────────────────────────────────
  let suporte: number | null = null;
  let resistencia: number | null = null;

  const supMatch = description.match(/suporte\s*(?:em|:)?\s*\$?\s*([\d,.]+)/i);
  if (supMatch) suporte = parseFloat(supMatch[1].replace(/,/g, "").replace(".", "."));

  const resMatch = description.match(/resist[eê]ncia\s*(?:em|:)?\s*\$?\s*([\d,.]+)/i);
  if (resMatch) resistencia = parseFloat(resMatch[1].replace(/,/g, "").replace(".", "."));

  // ── Padrões de candlestick / formações ──────────────────────────────────
  let pattern: string | null = null;
  const patterns = [
    { key: "engolfo", name: "Engolfo" },
    { key: "martelo", name: "Martelo / Hammer" },
    { key: "shooting star", name: "Shooting Star" },
    { key: "doji", name: "Doji" },
    { key: "pin bar", name: "Pin Bar" },
    { key: "inside bar", name: "Inside Bar" },
    { key: "double top", name: "Double Top" },
    { key: "double bottom", name: "Double Bottom" },
    { key: "head and shoulder", name: "Head & Shoulders" },
    { key: "triângulo", name: "Triângulo" },
    { key: "cunha", name: "Cunha" },
    { key: "bull flag", name: "Bull Flag" },
    { key: "bear flag", name: "Bear Flag" },
    { key: "canal de alta", name: "Canal de Alta" },
    { key: "canal de baixa", name: "Canal de Baixa" },
    { key: "fvg", name: "Fair Value Gap (FVG)" },
    { key: "order block", name: "Order Block" },
    { key: "liquidity sweep", name: "Liquidity Sweep" },
    { key: "bos", name: "Break of Structure (BOS)" },
    { key: "choch", name: "Change of Character (CHoCH)" },
    { key: "fibonacci", name: "Retração Fibonacci" },
    { key: "vwap", name: "VWAP" },
  ];
  for (const p of patterns) {
    if (desc.includes(p.key)) { pattern = p.name; break; }
  }

  // ── EMAs ─────────────────────────────────────────────────────────────────
  let emaStatus: "Alinhada Alta" | "Alinhada Baixa" | "Cruzando" | "Desalinhada" = "Desalinhada";
  if (desc.includes("ema alinhada") || desc.includes("emas alinhadas") || (desc.includes("ema") && trend === "Alta")) {
    emaStatus = "Alinhada Alta";
  } else if (desc.includes("ema baixista") || (desc.includes("ema") && trend === "Baixa")) {
    emaStatus = "Alinhada Baixa";
  } else if (desc.includes("cruzamento de ema") || desc.includes("golden cross") || desc.includes("death cross")) {
    emaStatus = "Cruzando";
  }

  // ── Bollinger ────────────────────────────────────────────────────────────
  let bollingerPos: "Topo" | "Fundo" | "Meio" | "Indefinido" = "Indefinido";
  if (desc.includes("banda superior") || desc.includes("bollinger topo") || desc.includes("topo da banda")) {
    bollingerPos = "Topo";
  } else if (desc.includes("banda inferior") || desc.includes("bollinger fundo") || desc.includes("fundo da banda")) {
    bollingerPos = "Fundo";
  } else if (desc.includes("banda do meio") || desc.includes("bollinger neutro")) {
    bollingerPos = "Meio";
  }

  // ── Setup ────────────────────────────────────────────────────────────────
  let setupName = "Análise por Imagem";
  if (pattern) setupName = pattern;
  else if (rompimento !== "Indefinido") setupName = `Rompimento de ${rompimento}`;
  else if (trend !== "Lateral") setupName = `Tendência de ${trend}`;

  // ── Keywords ──────────────────────────────────────────────────────────────
  const keywords = extractKeywords(description);

  // ── Confiança baseada na riqueza do texto ──────────────────────────────
  let confidence = 40; // base
  if (symbol) confidence += 10;
  if (rsi !== null) confidence += 10;
  if (macdSignal !== "Neutro") confidence += 8;
  if (pattern) confidence += 7;
  if (suporte || resistencia) confidence += 5;
  if (volume !== "Neutro") confidence += 5;
  if (rompimento !== "Indefinido") confidence += 5;
  if (timeframe) confidence += 5;
  if (keywords.length > 2) confidence += 5;
  confidence = Math.min(90, confidence);

  // ── Contexto geral ───────────────────────────────────────────────────────
  const ctxParts: string[] = [];
  if (symbol) ctxParts.push(`Ativo: ${symbol}`);
  if (timeframe) ctxParts.push(`Timeframe: ${timeframe}`);
  ctxParts.push(`Tendência: ${trend} (${forca})`);
  if (rsi) ctxParts.push(`RSI: ${rsi}`);
  if (macdSignal !== "Neutro") ctxParts.push(`MACD: ${macdSignal}`);
  if (rompimento !== "Indefinido") ctxParts.push(`Rompimento: ${rompimento}`);
  if (pattern) ctxParts.push(`Padrão: ${pattern}`);

  return {
    symbol,
    timeframe,
    rsi,
    macdSignal,
    trend,
    forca,
    volume,
    rompimento,
    suporte,
    resistencia,
    pattern,
    emaStatus,
    bollingerPos,
    obv,
    setupName,
    keywords,
    confidence,
    contextoGeral: ctxParts.join(" | ") || description.substring(0, 120),
  };
}

// ─── 7. Função principal ─────────────────────────────────────────────────────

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

// ─── 8. Converter AnalysisResult → ImageReading ──────────────────────────────

export function analysisResultToImageReading(result: AnalysisResult): ImageReading {
  return {
    tendencia: result.trend === "bullish" ? "Alta" : result.trend === "bearish" ? "Baixa" : "Lateral",
    forca:
      result.score >= 8 ? "Forte"
      : result.score >= 5 ? "Moderada"
      : "Fraca",
    suporte: result.suporte ?? null,
    resistencia: result.resistencia ?? null,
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

// ─── 9. Análise por texto → ImageReading completo ────────────────────────────

export function analyzeImageByText(description: string): ImageReading {
  const rich = extractRichFromText(description);

  return {
    tendencia: rich.trend,
    forca: rich.forca,
    suporte: rich.suporte,
    resistencia: rich.resistencia,
    rompimento: rich.rompimento,
    volumeCarater: rich.volume,
    contextoGeral: rich.contextoGeral,
    source: "text",
    confiancaLeitura: rich.confidence,
  };
}

// ─── 10. Extrai dados ricos para uso no Brain completo ───────────────────────

export { extractRichFromText as extractRichImageData };
