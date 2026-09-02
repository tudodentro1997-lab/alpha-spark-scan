// ============================================================
// TRADING BRAIN — Motor central de decisão unificada
// Combina: técnica, volume, sentimento/notícias e contexto BTC
// ============================================================

import type { CryptoAsset } from "./crypto-data";
import type { NewsItem } from "./news-api";

// ─── Types ────────────────────────────────────────────────────────────────────

export type DecisaoFinal = "ENTRAR LONG" | "ENTRAR SHORT" | "AGUARDAR" | "NÃO ENTRAR";

export interface BTCContext {
  preco: number;
  variacao24h: number;
  tendencia: "Alta" | "Baixa" | "Lateral";
  forca: "Forte" | "Moderada" | "Fraca";
  rsi: number;
  emaAlinhada: boolean; // EMA14 > EMA200
}

export interface ImageReading {
  tendencia: "Alta" | "Baixa" | "Lateral";
  forca: "Forte" | "Moderada" | "Fraca";
  suporte: number | null;
  resistencia: number | null;
  rompimento: "Alta" | "Baixa" | "Rejeição" | "Indefinido";
  volumeCarater: "Crescente" | "Decrescente" | "Neutro";
  contextoGeral: string;
  source: "image" | "text";
  confiancaLeitura: number; // 0-100
}

export interface BrainInput {
  asset: CryptoAsset;
  news: NewsItem[];
  btcContext: BTCContext | null;
  imageAnalysis?: ImageReading;
  timeframe: string;
}

export interface BrainScore {
  tecnica: number;    // 0–4
  volume: number;     // 0–2
  sentimento: number; // 0–2
  btc: number;        // 0–2
  total: number;      // 0–10
}

export interface BrainOutput {
  moeda: string;
  tendencia: string;
  contextoBTC: string;
  sentimento: string;
  score: BrainScore;
  decisao: DecisaoFinal;
  justificativa: string;
  confluencias: string[];
  alertas: string[];
  confianca: number; // 0–100
  timestamp: number;
  imageIncluida: boolean;
}

// ─── Scoring: Técnica (0–4) ───────────────────────────────────────────────────

function scoreTecnica(asset: CryptoAsset): { score: number; confluencias: string[]; alertas: string[] } {
  let score = 0;
  const confluencias: string[] = [];
  const alertas: string[] = [];

  // RSI (0–1.5)
  const rsi = asset.rsi;
  if (rsi > 50 && rsi < 70) {
    score += 1.5;
    confluencias.push(`RSI ${rsi.toFixed(0)} — força compradora sem sobrecompra`);
  } else if (rsi < 50 && rsi > 30) {
    score += 1.5;
    confluencias.push(`RSI ${rsi.toFixed(0)} — pressão vendedora sem sobrevenda extrema`);
  } else if (rsi >= 70) {
    score += 0.5;
    alertas.push(`RSI ${rsi.toFixed(0)} — zona de sobrecompra, risco de reversão`);
  } else if (rsi <= 30) {
    score += 0.5;
    alertas.push(`RSI ${rsi.toFixed(0)} — zona de sobrevenda, possível bounce mas sem confirmação`);
  } else {
    score += 0.8;
    alertas.push(`RSI ${rsi.toFixed(0)} — zona neutra, sem definição clara`);
  }

  // MACD (0–1)
  if (asset.macdSignal === "Altista") {
    score += 1;
    confluencias.push("MACD positivo — cruzamento altista confirmado");
  } else if (asset.macdSignal === "Baixista") {
    score += 1;
    confluencias.push("MACD negativo — cruzamento baixista confirmado");
  } else {
    score += 0.3;
    alertas.push("MACD neutro — sem cruzamento direcional claro");
  }

  // Estrutura do mercado (0–1)
  const trend = asset.marketScenario.trend;
  if (trend === "Alta") {
    score += 1;
    confluencias.push("Tendência de alta — topos e fundos ascendentes");
  } else if (trend === "Baixa") {
    score += 1;
    confluencias.push("Tendência de baixa — topos e fundos descendentes");
  } else {
    score += 0.2;
    alertas.push("Mercado lateral — sem tendência definida, baixo potencial direcional");
  }

  // Timeframe consensus (0–0.5)
  const weekly = asset.timeframeConsensus.weekly;
  const daily = asset.timeframeConsensus.daily;
  if ((weekly === "Long" && daily === "Long") || (weekly === "Short" && daily === "Short")) {
    score += 0.5;
    confluencias.push(`Consenso macro: ${weekly} no semanal e ${daily} no diário`);
  }

  // Manipulação (penalidade)
  if (asset.manipulationDetection?.manipulationDetected) {
    score -= 0.5;
    alertas.push(`⚠️ ${asset.manipulationDetection.type} detectada — score técnico penalizado`);
  }

  return { score: Math.max(0, Math.min(4, score)), confluencias, alertas };
}

// ─── Scoring: Volume (0–2) ────────────────────────────────────────────────────

function scoreVolume(asset: CryptoAsset): { score: number; confluencias: string[]; alertas: string[] } {
  let score = 0;
  const confluencias: string[] = [];
  const alertas: string[] = [];

  // OBV
  if (asset.obv === "Crescente") {
    score += 1;
    confluencias.push("OBV crescente — volume confirma direção do movimento");
  } else if (asset.obv === "Decrescente") {
    score += 0.5;
    alertas.push("OBV decrescente — pressão de saída de capital");
  } else {
    score += 0.3;
    alertas.push("OBV estável — volume sem confirmar tendência");
  }

  // Volume absoluto 24h vs médio (estimativa)
  const vol24h = asset.volume24h;
  if (vol24h > 500_000_000) {
    score += 1;
    confluencias.push(`Volume 24h alto: $${(vol24h / 1e9).toFixed(1)}B — liquidez institucional`);
  } else if (vol24h > 100_000_000) {
    score += 0.7;
    confluencias.push(`Volume 24h moderado: $${(vol24h / 1e6).toFixed(0)}M`);
  } else {
    score += 0.2;
    alertas.push(`Volume 24h baixo: $${(vol24h / 1e6).toFixed(0)}M — movimento pode ser fraco`);
  }

  return { score: Math.min(2, score), confluencias, alertas };
}

// ─── Scoring: Sentimento/Notícias (0–2) ──────────────────────────────────────

function scoreSentimento(
  asset: CryptoAsset,
  news: NewsItem[]
): { score: number; sentimentoLabel: string; confluencias: string[]; alertas: string[] } {
  let score = 0;
  const confluencias: string[] = [];
  const alertas: string[] = [];

  if (!news || news.length === 0) {
    return { score: 1, sentimentoLabel: "NEUTRO (sem notícias)", confluencias, alertas };
  }

  // Filtra notícias relevantes (alto impacto)
  const highImpact = news.filter((n) => n.impactScore >= 6);
  const bullish = highImpact.filter((n) => n.sentiment === "BULLISH");
  const bearish = highImpact.filter((n) => n.sentiment === "BEARISH");

  let sentimentoLabel = "NEUTRO";

  if (bullish.length > bearish.length + 1) {
    const ratio = bullish.length / Math.max(highImpact.length, 1);
    score = Math.min(2, 1 + ratio);
    sentimentoLabel = `BULLISH (${bullish.length}/${highImpact.length} notícias positivas)`;
    confluencias.push(`${bullish.length} notícias bullish de alto impacto`);
    if (bullish[0]) confluencias.push(`Destaque: "${bullish[0].title.substring(0, 60)}..."`);
  } else if (bearish.length > bullish.length + 1) {
    const ratio = bearish.length / Math.max(highImpact.length, 1);
    score = Math.min(2, 1 + ratio);
    sentimentoLabel = `BEARISH (${bearish.length}/${highImpact.length} notícias negativas)`;
    alertas.push(`${bearish.length} notícias bearish de alto impacto`);
    if (bearish[0]) alertas.push(`Destaque: "${bearish[0].title.substring(0, 60)}..."`);
  } else {
    score = 1;
    sentimentoLabel = "MISTO — notícias sem consenso";
    alertas.push("Sentimento de notícias misto — não confirma nem invalida o trade");
  }

  // Alerta crítico (score >= 9)
  const criticalAlert = news.find((n) => n.alert?.level === "CRITICAL");
  if (criticalAlert) {
    score -= 0.5;
    alertas.push(`🚨 ALERTA CRÍTICO: ${criticalAlert.title.substring(0, 80)}`);
  }

  return { score: Math.max(0, Math.min(2, score)), sentimentoLabel, confluencias, alertas };
}

// ─── Scoring: Contexto BTC (0–2) ─────────────────────────────────────────────

function scoreBTC(
  asset: CryptoAsset,
  btc: BTCContext | null
): { score: number; contextoBTCLabel: string; confluencias: string[]; alertas: string[] } {
  const confluencias: string[] = [];
  const alertas: string[] = [];

  if (!btc) {
    return { score: 1, contextoBTCLabel: "Sem dados BTC", confluencias, alertas };
  }

  let score = 0;
  const assetSinal = asset.signal;

  // Alinhamento BTC com sinal do ativo
  const btcAltista = btc.tendencia === "Alta";
  const btcBaixista = btc.tendencia === "Baixa";
  const assetLong = assetSinal === "Long";
  const assetShort = assetSinal === "Short";

  if ((btcAltista && assetLong) || (btcBaixista && assetShort)) {
    score += 1.5;
    confluencias.push(`BTC ${btc.tendencia} — alinhado com sinal ${assetSinal} do ativo`);
  } else if (btc.tendencia === "Lateral") {
    score += 0.8;
    alertas.push("BTC em lateralização — impacto macro neutro");
  } else {
    score += 0.2;
    alertas.push(`BTC ${btc.tendencia} em CONFLITO com sinal ${assetSinal} — risco elevado`);
  }

  // Força BTC
  if (btc.forca === "Forte") {
    score += 0.5;
    confluencias.push(`BTC com força ${btc.forca} — mercado macro favorável`);
  } else if (btc.forca === "Fraca") {
    alertas.push("BTC com força fraca — cuidado com movimentos de altcoins");
  }

  const contextoBTCLabel = `${btc.tendencia} / ${btc.forca} | RSI ${btc.rsi.toFixed(0)} | ${btc.variacao24h >= 0 ? "+" : ""}${btc.variacao24h.toFixed(2)}%`;

  return { score: Math.min(2, score), contextoBTCLabel, confluencias, alertas };
}

// ─── Ajuste por Análise de Imagem ─────────────────────────────────────────────

function ajustarComImagem(
  baseScore: BrainScore,
  image: ImageReading,
  asset: CryptoAsset
): { scoreAjustado: BrainScore; confluencias: string[]; alertas: string[] } {
  const confluencias: string[] = [];
  const alertas: string[] = [];
  let deltaScore = 0;

  const assetLong = asset.signal === "Long";
  const assetShort = asset.signal === "Short";

  // Tendência da imagem confirma/conflita com sinal
  if ((image.tendencia === "Alta" && assetLong) || (image.tendencia === "Baixa" && assetShort)) {
    deltaScore += 0.5;
    confluencias.push(`📸 Imagem confirma tendência de ${image.tendencia} — alinhada com sinal ${asset.signal}`);
  } else if ((image.tendencia === "Alta" && assetShort) || (image.tendencia === "Baixa" && assetLong)) {
    deltaScore -= 0.5;
    alertas.push(`📸 Imagem mostra ${image.tendencia} mas sinal é ${asset.signal} — DIVERGÊNCIA`);
  } else {
    alertas.push("📸 Imagem mostra lateralização — sem confirmação direcional");
  }

  // Força da imagem
  if (image.forca === "Forte") {
    deltaScore += 0.3;
    confluencias.push(`📸 Movimento forte visível na imagem`);
  } else if (image.forca === "Fraca") {
    deltaScore -= 0.2;
    alertas.push("📸 Força fraca visível na imagem — pulso sem convicção");
  }

  // Rompimento vs Rejeição
  if (image.rompimento === "Alta" && assetLong) {
    deltaScore += 0.3;
    confluencias.push("📸 Rompimento de alta visível na imagem");
  } else if (image.rompimento === "Baixa" && assetShort) {
    deltaScore += 0.3;
    confluencias.push("📸 Rompimento de baixa visível na imagem");
  } else if (image.rompimento === "Rejeição") {
    alertas.push("📸 Rejeição visível na imagem — possível inversão de estrutura");
    deltaScore -= 0.3;
  }

  // Fórmula: o delta é aplicado proporcionalmente ao score técnico (imagem = outra entrada do mesmo sistema)
  const pesoImagem = (image.confiancaLeitura / 100) * deltaScore;

  const novoTotal = Math.max(0, Math.min(10, baseScore.total + pesoImagem));
  const diferenca = novoTotal - baseScore.total;
  confluencias.push(`📸 Ajuste de score por imagem: ${diferenca >= 0 ? "+" : ""}${diferenca.toFixed(1)} pont.`);

  return {
    scoreAjustado: { ...baseScore, total: novoTotal },
    confluencias,
    alertas,
  };
}

// ─── Decisão Final ────────────────────────────────────────────────────────────

function calcDecisao(
  score: number,
  asset: CryptoAsset,
  btc: BTCContext | null
): DecisaoFinal {
  // Manipulação detectada → NÃO ENTRAR
  if (asset.manipulationDetection?.manipulationDetected && asset.manipulationDetection.probability >= 65) {
    return "NÃO ENTRAR";
  }

  // Mercado lateral → AGUARDAR
  if (asset.marketScenario.trend === "Lateral" && score < 7) {
    return "AGUARDAR";
  }

  // Conflito BTC severo → penalização
  const btcConflita =
    btc &&
    ((btc.tendencia === "Baixa" && asset.signal === "Long") ||
      (btc.tendencia === "Alta" && asset.signal === "Short"));

  const scoreEfetivo = btcConflita ? score - 1 : score;

  if (scoreEfetivo < 4) return "NÃO ENTRAR";
  if (scoreEfetivo < 6) return "AGUARDAR";

  if (asset.signal === "Long") return "ENTRAR LONG";
  if (asset.signal === "Short") return "ENTRAR SHORT";
  return "AGUARDAR";
}

function calcConfianca(score: number, decisao: DecisaoFinal): number {
  if (decisao === "NÃO ENTRAR") return Math.max(0, (4 - score) * 20);
  if (decisao === "AGUARDAR") return 40 + (score - 4) * 15;
  return Math.min(98, 50 + score * 5);
}

// ─── Main: runBrain ───────────────────────────────────────────────────────────

export function runBrain(input: BrainInput): BrainOutput {
  const { asset, news, btcContext, imageAnalysis, timeframe } = input;

  // Score por categoria
  const tec = scoreTecnica(asset);
  const vol = scoreVolume(asset);
  const sent = scoreSentimento(asset, news);
  const btcScore = scoreBTC(asset, btcContext);

  let baseScore: BrainScore = {
    tecnica: tec.score,
    volume: vol.score,
    sentimento: sent.score,
    btc: btcScore.score,
    total: parseFloat(
      (tec.score + vol.score + sent.score + btcScore.score).toFixed(2)
    ),
  };

  // Confluências e alertas agregados
  let confluencias: string[] = [
    ...tec.confluencias,
    ...vol.confluencias,
    ...sent.confluencias,
    ...btcScore.confluencias,
  ];
  let alertas: string[] = [
    ...tec.alertas,
    ...vol.alertas,
    ...sent.alertas,
    ...btcScore.alertas,
  ];

  // Ajuste por imagem (se houver)
  let imageIncluida = false;
  if (imageAnalysis) {
    imageIncluida = true;
    const imgAjuste = ajustarComImagem(baseScore, imageAnalysis, asset);
    baseScore = imgAjuste.scoreAjustado;
    confluencias = [...confluencias, ...imgAjuste.confluencias];
    alertas = [...alertas, ...imgAjuste.alertas];
  }

  const decisao = calcDecisao(baseScore.total, asset, btcContext);
  const confianca = calcConfianca(baseScore.total, decisao);

  // Justificativa automática
  const justificativa = buildJustificativa(asset, baseScore, decisao, sent.sentimentoLabel, btcScore.contextoBTCLabel, confluencias, alertas);

  return {
    moeda: `${asset.symbol}/USDT`,
    tendencia: asset.marketScenario.trend,
    contextoBTC: btcScore.contextoBTCLabel,
    sentimento: sent.sentimentoLabel,
    score: baseScore,
    decisao,
    justificativa,
    confluencias,
    alertas,
    confianca,
    timestamp: Date.now(),
    imageIncluida,
  };
}

function buildJustificativa(
  asset: CryptoAsset,
  score: BrainScore,
  decisao: DecisaoFinal,
  sentimento: string,
  btcCtx: string,
  confluencias: string[],
  alertas: string[]
): string {
  const parts: string[] = [];

  if (decisao === "ENTRAR LONG" || decisao === "ENTRAR SHORT") {
    const direcao = decisao === "ENTRAR LONG" ? "alta" : "baixa";
    parts.push(
      `Score total de ${score.total.toFixed(1)}/10 confirma operação de ${direcao} em ${asset.symbol}.`
    );
    if (confluencias.length > 0) {
      parts.push(`Principais confluências: ${confluencias.slice(0, 3).join("; ")}.`);
    }
  } else if (decisao === "AGUARDAR") {
    parts.push(
      `Score de ${score.total.toFixed(1)}/10 está abaixo do limiar mínimo (6.0) para entrada com segurança.`
    );
    if (alertas.length > 0) {
      parts.push(`Principais riscos: ${alertas.slice(0, 2).join("; ")}.`);
    }
    parts.push("Aguardar confirmação adicional antes de operar.");
  } else {
    parts.push(
      `Score de ${score.total.toFixed(1)}/10 abaixo do mínimo aceitável. Múltiplos alertas impedem entrada segura.`
    );
    if (alertas.length > 0) {
      parts.push(`Riscos: ${alertas.slice(0, 3).join("; ")}.`);
    }
  }

  parts.push(`BTC: ${btcCtx}. Sentimento: ${sentimento}.`);

  return parts.join(" ");
}
