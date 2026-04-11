import React, { createContext, useContext, useState, useCallback, useEffect } from "react";

const translations = {
  pt: {
    app_name: "Alpha Spark Scan",
    app_subtitle: "Análise Técnica Avançada",
    market_connected: "Conectado",
    ai_active: "IA Ativa",
    ai_brain_active: "Cérebro IA Ativo",
    defensive_mode: "Modo Defensivo Ativo",
    overview: "Mercado Macro",
    signals: "Sinais",
    analysis: "Análise",
    ico_analysis: "ICOs",
    news: "Notícias",
    market_sentiment: "Sentimento Macro",
    fear_greed: "Medo & Ganância",
    btc_dominance: "Dominância BTC",
    volume_24h: "Volume 24h",
    market_cap: "Market Cap Global",
    long_short: "Long/Short Ratio",
    funding_rate: "Funding Rate Médio",
    open_interest: "Open Interest Global",
    volatility: "Volatilidade",
    macro_trend: "Tendência Macro",
    top_movers: "Principais Movimentações",
    correlation_btc: "Correlação BTC",
    rsi: "RSI",
    macd: "MACD",
    ai_scan: "IA Scan",
    auto_scan: "Varredura Automática",
    auto_scan_desc: "Varre as principais criptos e identifica oportunidades com potencial ≥2%.",
    scanning: "Analisando...",
    scan_button: "Escanear Mercado",
    manual_search: "Pesquisa Manual",
    manual_search_desc: "Analise uma moeda específica com indicadores técnicos detalhados.",
    search_placeholder: "BTC, ETH, SOL...",
    opportunities_detected: "Oportunidades Detectadas",
    confirmed: "Confirmados",
    pre_movement: "Pré-Movimento",
    ready_to_analyze: "Pronto para analisar",
    ready_desc: "Use a varredura automática ou pesquise uma moeda específica.",
    simple: "Simples",
    pro: "Pro",
    smart_summary: "Resumo Inteligente",
    longs_dominate: "Compradores dominam",
    shorts_dominate: "Vendedores dominam",
    greed: "Ganância",
    extreme_greed: "Ganância Extrema",
    fear: "Medo",
    extreme_fear: "Medo Extremo",
    neutral: "Neutro",
    high: "Alta",
    low: "Baixa",
    stable: "Estável",
    moderate_correction_risk: "Risco moderado de correção",
    low_correction_risk: "Risco baixo de correção",
    high_correction_risk: "Alto risco de correção",
    slight_uptrend: "Mercado com leve tendência de alta",
    slight_downtrend: "Mercado com tendência de baixa",
    sideways: "Mercado lateral",
    strong_uptrend: "Mercado em forte tendência de alta",
    assets: "ativos",
    no_opportunities: "Nenhuma oportunidade forte detectada no momento.",
    upgrade: "Upgrade",
    logout: "Sair",
    settings: "Configurações",
    language: "Idioma",
    liquidity_map: "Mapa de Liquidez",
    market_analysis: "Análise de Mercado",
  },
  en: {
    app_name: "Alpha Spark Scan",
    app_subtitle: "Advanced Technical Analysis",
    market_connected: "Connected",
    ai_active: "AI Active",
    ai_brain_active: "AI Brain Active",
    defensive_mode: "Defensive Mode Active",
    overview: "Overview",
    signals: "Signals",
    analysis: "Analysis",
    ico_analysis: "ICOs",
    news: "News",
    market_sentiment: "Market Sentiment",
    fear_greed: "Fear & Greed",
    btc_dominance: "BTC Dominance",
    volume_24h: "Volume 24h",
    market_cap: "Market Cap",
    long_short: "Long/Short",
    funding_rate: "Funding Rate",
    open_interest: "Open Interest",
    volatility: "Volatility",
    rsi: "RSI",
    macd: "MACD",
    ai_scan: "AI Scan",
    auto_scan: "Auto Scan",
    auto_scan_desc: "Scans top cryptos and identifies opportunities with ≥2% potential.",
    scanning: "Scanning...",
    scan_button: "Scan Market",
    manual_search: "Manual Search",
    manual_search_desc: "Analyze a specific coin with detailed technical indicators.",
    search_placeholder: "BTC, ETH, SOL...",
    opportunities_detected: "Opportunities Detected",
    confirmed: "Confirmed",
    pre_movement: "Pre-Movement",
    ready_to_analyze: "Ready to analyze",
    ready_desc: "Use auto scan or search for a specific coin.",
    simple: "Simple",
    pro: "Pro",
    smart_summary: "Smart Summary",
    longs_dominate: "Longs dominate",
    shorts_dominate: "Shorts dominate",
    greed: "Greed",
    extreme_greed: "Extreme Greed",
    fear: "Fear",
    extreme_fear: "Extreme Fear",
    neutral: "Neutral",
    high: "High",
    low: "Low",
    stable: "Stable",
    moderate_correction_risk: "Moderate correction risk",
    low_correction_risk: "Low correction risk",
    high_correction_risk: "High correction risk",
    slight_uptrend: "Market with slight uptrend",
    slight_downtrend: "Market trending down",
    sideways: "Sideways market",
    strong_uptrend: "Market in strong uptrend",
    assets: "assets",
    no_opportunities: "No strong opportunities detected at this time.",
    upgrade: "Upgrade",
    logout: "Logout",
    settings: "Settings",
    language: "Language",
    liquidity_map: "Liquidity Map",
    market_analysis: "Market Analysis",
  },
  es: {
    app_name: "Alpha Spark Scan",
    app_subtitle: "Análisis Técnico Avanzado",
    market_connected: "Conectado",
    ai_active: "IA Activa",
    ai_brain_active: "Cerebro IA Activo",
    defensive_mode: "Modo Defensivo Activo",
    overview: "Visión General",
    signals: "Señales",
    analysis: "Análisis",
    ico_analysis: "ICOs",
    news: "Noticias",
    market_sentiment: "Sentimiento del Mercado",
    fear_greed: "Miedo y Codicia",
    btc_dominance: "Dominancia BTC",
    volume_24h: "Volumen 24h",
    market_cap: "Capitalización",
    long_short: "Long/Short",
    funding_rate: "Tasa de Financiamiento",
    open_interest: "Interés Abierto",
    volatility: "Volatilidad",
    rsi: "RSI",
    macd: "MACD",
    ai_scan: "IA Scan",
    auto_scan: "Escaneo Automático",
    auto_scan_desc: "Escanea las principales criptos e identifica oportunidades con potencial ≥2%.",
    scanning: "Escaneando...",
    scan_button: "Escanear Mercado",
    manual_search: "Búsqueda Manual",
    manual_search_desc: "Analiza una moneda específica con indicadores técnicos detallados.",
    search_placeholder: "BTC, ETH, SOL...",
    opportunities_detected: "Oportunidades Detectadas",
    confirmed: "Confirmados",
    pre_movement: "Pre-Movimiento",
    ready_to_analyze: "Listo para analizar",
    ready_desc: "Usa el escaneo automático o busca una moneda específica.",
    simple: "Simple",
    pro: "Pro",
    smart_summary: "Resumen Inteligente",
    longs_dominate: "Compradores dominan",
    shorts_dominate: "Vendedores dominan",
    greed: "Codicia",
    extreme_greed: "Codicia Extrema",
    fear: "Miedo",
    extreme_fear: "Miedo Extremo",
    neutral: "Neutro",
    high: "Alta",
    low: "Baja",
    stable: "Estable",
    moderate_correction_risk: "Riesgo moderado de corrección",
    low_correction_risk: "Riesgo bajo de corrección",
    high_correction_risk: "Alto riesgo de corrección",
    slight_uptrend: "Mercado con leve tendencia alcista",
    slight_downtrend: "Mercado con tendencia bajista",
    sideways: "Mercado lateral",
    strong_uptrend: "Mercado en fuerte tendencia alcista",
    assets: "activos",
    no_opportunities: "No se detectaron oportunidades fuertes en este momento.",
    upgrade: "Upgrade",
    logout: "Salir",
    settings: "Configuración",
    language: "Idioma",
    liquidity_map: "Mapa de Liquidez",
    market_analysis: "Análisis de Mercado",
  },
} as const;

export type Locale = keyof typeof translations;
export type TranslationKey = keyof typeof translations["pt"];

interface I18nContextType {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (key: TranslationKey) => string;
}

const I18nContext = createContext<I18nContextType>({
  locale: "pt",
  setLocale: () => {},
  t: (key) => key,
});

function detectLocale(): Locale {
  const saved = localStorage.getItem("app_locale") as Locale | null;
  if (saved && translations[saved]) return saved;
  const browserLang = navigator.language.slice(0, 2);
  if (browserLang === "es") return "es";
  if (browserLang === "en") return "en";
  return "pt";
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(detectLocale);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    localStorage.setItem("app_locale", l);
  }, []);

  const t = useCallback((key: TranslationKey): string => {
    return translations[locale][key] || translations["pt"][key] || key;
  }, [locale]);

  return (
    <I18nContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}

export const LOCALE_LABELS: Record<Locale, string> = {
  pt: "Português",
  en: "English",
  es: "Español",
};
