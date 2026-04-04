export type Signal = "Long" | "Short" | "Aguardar";
export type RiskLevel = "Baixo" | "Médio" | "Alto";

export interface Indicator {
  name: string;
  value: string;
  signal: Signal;
  description: string;
}

export interface PatternDetected {
  name: string;
  type: "reversal" | "continuation";
  direction: Signal;
  confidence: number;
  description: string;
}

export interface CryptoAsset {
  symbol: string;
  name: string;
  price: number;
  change24h: number;
  potentialMove: number;
  signal: Signal;
  signalReason: string;
  riskLevel: RiskLevel;
  volume24h: number;
  marketCap: number;
  sparklineData: number[];
  indicators: Indicator[];
  patterns: PatternDetected[];
  supports: number[];
  resistances: number[];
  rsi: number;
  macdSignal: string;
  adx: number;
  bollingerPosition: string;
  obv: string;
  timeframeConsensus: {
    weekly: Signal;
    daily: Signal;
    h4: Signal;
    h1: Signal;
  };
  chartAnalysis?: string;
  entryPrice?: number;
  takeProfit1?: number;
  takeProfit2?: number;
  takeProfit3?: number;
  stopLoss?: number;
}

function generateSparkline(base: number, trend: "up" | "down" | "flat", points = 24): number[] {
  const data: number[] = [];
  let current = base;
  for (let i = 0; i < points; i++) {
    const noise = (Math.random() - 0.5) * base * 0.02;
    const trendFactor = trend === "up" ? base * 0.003 : trend === "down" ? -base * 0.003 : 0;
    current += trendFactor + noise;
    data.push(Math.max(current, base * 0.9));
  }
  return data;
}

export const mockCryptoAssets: CryptoAsset[] = [
  {
    symbol: "BTC",
    name: "Bitcoin",
    price: 67842.50,
    change24h: 2.34,
    potentialMove: 4.2,
    signal: "Long",
    signalReason: "Cruzamento EMA 14/50 altista + RSI saindo de sobrevenda com volume crescente. Padrão de bandeira de alta confirmado no diário.",
    riskLevel: "Médio",
    volume24h: 28_500_000_000,
    marketCap: 1_334_000_000_000,
    sparklineData: generateSparkline(67000, "up"),
    rsi: 58,
    macdSignal: "Cruzamento altista",
    adx: 32,
    bollingerPosition: "Banda média → superior",
    obv: "Crescente",
    supports: [65200, 63800, 61500],
    resistances: [69500, 71200, 73800],
    timeframeConsensus: { weekly: "Long", daily: "Long", h4: "Long", h1: "Aguardar" },
    indicators: [
      { name: "EMA 14/50", value: "Cruzamento altista", signal: "Long", description: "A EMA de 14 períodos cruzou acima da EMA de 50, indicando momentum de alta no curto prazo." },
      { name: "RSI (14)", value: "58.3", signal: "Long", description: "RSI em zona neutra-altista, saindo de região de sobrevenda com momentum crescente." },
      { name: "MACD", value: "Cruzamento altista", signal: "Long", description: "Linha MACD cruzou acima da linha de sinal, histograma positivo crescente." },
      { name: "ADX", value: "32", signal: "Long", description: "ADX acima de 25 indica tendência com força moderada." },
      { name: "Bollinger Bands", value: "Expansão", signal: "Long", description: "Preço rompendo banda superior após compressão, sinalizando início de tendência." },
      { name: "OBV", value: "Crescente", signal: "Long", description: "Volume acumulado crescente confirma pressão compradora." },
    ],
    patterns: [
      { name: "Bandeira de Alta", type: "continuation", direction: "Long", confidence: 78, description: "Consolidação em canal descendente após impulso altista. Rompimento superior com volume confirma continuação." },
      { name: "Fundo Duplo", type: "reversal", direction: "Long", confidence: 65, description: "Dois toques em suporte de $65.200 com divergência altista no RSI." },
    ],
  },
  {
    symbol: "ETH",
    name: "Ethereum",
    price: 3542.18,
    change24h: 3.12,
    potentialMove: 5.8,
    signal: "Long",
    signalReason: "Rompimento de triângulo ascendente com volume 2.3x acima da média. EMAs alinhadas em tendência altista.",
    riskLevel: "Médio",
    volume24h: 15_200_000_000,
    marketCap: 425_000_000_000,
    sparklineData: generateSparkline(3400, "up"),
    rsi: 62,
    macdSignal: "Altista forte",
    adx: 38,
    bollingerPosition: "Acima da banda superior",
    obv: "Forte crescimento",
    supports: [3380, 3200, 3050],
    resistances: [3650, 3800, 4000],
    timeframeConsensus: { weekly: "Long", daily: "Long", h4: "Long", h1: "Long" },
    indicators: [
      { name: "EMA Stack", value: "Todas alinhadas altista", signal: "Long", description: "EMAs 14, 24, 50, 100 e 200 em perfeito alinhamento altista." },
      { name: "RSI (14)", value: "62.1", signal: "Long", description: "RSI em zona altista sem sobrecompra." },
      { name: "MACD", value: "Histograma crescente", signal: "Long", description: "Divergência positiva forte no MACD." },
      { name: "ADX", value: "38", signal: "Long", description: "Tendência forte confirmada." },
      { name: "Volume", value: "2.3x média", signal: "Long", description: "Volume significativamente acima da média, validando o movimento." },
    ],
    patterns: [
      { name: "Triângulo Ascendente", type: "continuation", direction: "Long", confidence: 82, description: "Rompimento confirmado com volume forte. Alvo projetado em $3,800." },
    ],
  },
  {
    symbol: "SOL",
    name: "Solana",
    price: 148.73,
    change24h: -1.24,
    potentialMove: 3.5,
    signal: "Aguardar",
    signalReason: "Consolidação em triângulo simétrico. Aguardar rompimento direcional com confirmação de volume para definir entrada.",
    riskLevel: "Alto",
    volume24h: 3_800_000_000,
    marketCap: 64_500_000_000,
    sparklineData: generateSparkline(150, "flat"),
    rsi: 48,
    macdSignal: "Neutro",
    adx: 18,
    bollingerPosition: "Banda média",
    obv: "Estável",
    supports: [142, 135, 128],
    resistances: [155, 162, 170],
    timeframeConsensus: { weekly: "Long", daily: "Aguardar", h4: "Aguardar", h1: "Short" },
    indicators: [
      { name: "EMA 14/50", value: "Convergência", signal: "Aguardar", description: "EMAs se aproximando, sem cruzamento claro." },
      { name: "RSI (14)", value: "48.2", signal: "Aguardar", description: "RSI em zona neutra sem direção definida." },
      { name: "MACD", value: "Próximo de zero", signal: "Aguardar", description: "Histograma oscilando perto da linha zero." },
      { name: "ADX", value: "18", signal: "Aguardar", description: "ADX abaixo de 20, sem tendência definida." },
    ],
    patterns: [
      { name: "Triângulo Simétrico", type: "continuation", direction: "Aguardar", confidence: 60, description: "Compressão de preço com volume decrescente. Direção indefinida até rompimento." },
    ],
  },
  {
    symbol: "XRP",
    name: "Ripple",
    price: 0.5234,
    change24h: -2.87,
    potentialMove: 3.1,
    signal: "Short",
    signalReason: "Padrão Ombro-Cabeça-Ombro confirmado com rompimento da linha de pescoço. Volume crescente na queda e EMAs cruzando para baixo.",
    riskLevel: "Alto",
    volume24h: 1_200_000_000,
    marketCap: 28_500_000_000,
    sparklineData: generateSparkline(0.54, "down"),
    rsi: 35,
    macdSignal: "Baixista",
    adx: 28,
    bollingerPosition: "Banda inferior",
    obv: "Decrescente",
    supports: [0.50, 0.48, 0.45],
    resistances: [0.55, 0.58, 0.62],
    timeframeConsensus: { weekly: "Aguardar", daily: "Short", h4: "Short", h1: "Short" },
    indicators: [
      { name: "EMA 14/50", value: "Cruzamento baixista", signal: "Short", description: "EMA 14 cruzou abaixo da EMA 50." },
      { name: "RSI (14)", value: "35.1", signal: "Short", description: "RSI em zona de sobrevenda, mas sem divergência altista." },
      { name: "MACD", value: "Histograma negativo", signal: "Short", description: "MACD em território negativo crescente." },
      { name: "OBV", value: "Decrescente", signal: "Short", description: "Volume vendedor dominante." },
    ],
    patterns: [
      { name: "Ombro-Cabeça-Ombro", type: "reversal", direction: "Short", confidence: 75, description: "Padrão clássico de reversão confirmado com rompimento de neckline." },
    ],
  },
  {
    symbol: "ADA",
    name: "Cardano",
    price: 0.4521,
    change24h: 1.45,
    potentialMove: 2.8,
    signal: "Long",
    signalReason: "Canal de alta preservado com bouncing no suporte dinâmico (EMA 50). RSI recuperando de 40 com divergência altista.",
    riskLevel: "Baixo",
    volume24h: 580_000_000,
    marketCap: 15_800_000_000,
    sparklineData: generateSparkline(0.44, "up"),
    rsi: 52,
    macdSignal: "Cruzamento iminente",
    adx: 24,
    bollingerPosition: "Banda média",
    obv: "Crescente leve",
    supports: [0.43, 0.40, 0.38],
    resistances: [0.47, 0.50, 0.55],
    timeframeConsensus: { weekly: "Long", daily: "Long", h4: "Aguardar", h1: "Long" },
    indicators: [
      { name: "EMA 50", value: "Suporte dinâmico", signal: "Long", description: "Preço respeitando EMA 50 como suporte." },
      { name: "RSI (14)", value: "52.4", signal: "Long", description: "RSI com divergência altista." },
      { name: "Bollinger", value: "Compressão", signal: "Long", description: "Bandas apertando, possível explosão de volatilidade." },
    ],
    patterns: [
      { name: "Canal de Alta", type: "continuation", direction: "Long", confidence: 70, description: "Preço oscilando dentro de canal ascendente bem definido." },
    ],
  },
  {
    symbol: "AVAX",
    name: "Avalanche",
    price: 35.67,
    change24h: -0.45,
    potentialMove: 4.5,
    signal: "Aguardar",
    signalReason: "Preço testando resistência em $36.50 com volume abaixo da média. Aguardar confirmação de rompimento ou rejeição.",
    riskLevel: "Médio",
    volume24h: 420_000_000,
    marketCap: 13_200_000_000,
    sparklineData: generateSparkline(35.5, "flat"),
    rsi: 55,
    macdSignal: "Neutro positivo",
    adx: 21,
    bollingerPosition: "Banda superior",
    obv: "Estável",
    supports: [34, 32, 30],
    resistances: [36.5, 38, 42],
    timeframeConsensus: { weekly: "Long", daily: "Aguardar", h4: "Long", h1: "Aguardar" },
    indicators: [
      { name: "EMA 14", value: "Acima do preço", signal: "Aguardar", description: "Preço abaixo da EMA 14 de curto prazo." },
      { name: "RSI (14)", value: "55", signal: "Long", description: "RSI levemente altista." },
      { name: "ADX", value: "21", signal: "Aguardar", description: "Tendência fraca." },
    ],
    patterns: [
      { name: "Resistência Horizontal", type: "reversal", direction: "Aguardar", confidence: 55, description: "Testando resistência de $36.50 pela terceira vez." },
    ],
  },
];

export interface MarketSentiment {
  fearGreedIndex: number;
  fearGreedLabel: string;
  btcDominance: number;
  totalMarketCap: number;
  total24hVolume: number;
  topGainers: number;
  topLosers: number;
  longShortRatio: number;
}

export const mockSentiment: MarketSentiment = {
  fearGreedIndex: 62,
  fearGreedLabel: "Ganância",
  btcDominance: 52.3,
  totalMarketCap: 2_420_000_000_000,
  total24hVolume: 98_500_000_000,
  topGainers: 156,
  topLosers: 94,
  longShortRatio: 1.24,
};

export function formatCurrency(value: number): string {
  if (value >= 1_000_000_000_000) return `$${(value / 1_000_000_000_000).toFixed(2)}T`;
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1) return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `$${value.toFixed(4)}`;
}

export function formatCompact(value: number): string {
  if (value >= 1_000_000_000_000) return `${(value / 1_000_000_000_000).toFixed(1)}T`;
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  return value.toLocaleString();
}

export function getSignalColor(signal: Signal): string {
  switch (signal) {
    case "Long": return "text-success";
    case "Short": return "text-destructive";
    case "Aguardar": return "text-warning";
  }
}

export function getSignalBgClass(signal: Signal): string {
  switch (signal) {
    case "Long": return "gradient-bg-long";
    case "Short": return "gradient-bg-short";
    case "Aguardar": return "gradient-bg-wait";
  }
}
