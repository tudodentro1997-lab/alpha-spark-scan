export type ExchangePlatform = "binance" | "bybit" | "okx";

export interface AssetDictionaryEntry {
  id: string; // Unique internal ID, e.g., "polygon"
  name: string; // Friendly name
  primaryExchange: ExchangePlatform; // Definitive source of truth for base signals
  targetMarket: "spot" | "futures"; // Standard operational market target
  minVolumeRequired24h: number; // Volume threshold for quality checks (USD)
  tickers: {
    binance?: string;
    bybit?: string;
    okx?: string;
  };
  legacyTickers: string[]; // Known deprecated or alias names (e.g. MATIC)
}

export const ASSET_DICTIONARY: Record<string, AssetDictionaryEntry> = {
  polygon: {
    id: "polygon",
    name: "Polygon",
    primaryExchange: "binance",
    targetMarket: "futures",
    minVolumeRequired24h: 15_000_000,
    tickers: {
      binance: "POLUSDT",
      bybit: "POLUSDT",
      okx: "POL-USDT"
    },
    legacyTickers: ["MATIC", "MATICUSDT", "POL"]
  },
  bitcoin: {
    id: "bitcoin",
    name: "Bitcoin",
    primaryExchange: "binance",
    targetMarket: "futures",
    minVolumeRequired24h: 500_000_000,
    tickers: {
      binance: "BTCUSDT",
      bybit: "BTCUSDT",
      okx: "BTC-USDT"
    },
    legacyTickers: ["BTC", "XBT"]
  },
  ethereum: {
    id: "ethereum",
    name: "Ethereum",
    primaryExchange: "binance",
    targetMarket: "futures",
    minVolumeRequired24h: 200_000_000,
    tickers: {
      binance: "ETHUSDT",
      bybit: "ETHUSDT",
      okx: "ETH-USDT"
    },
    legacyTickers: ["ETH"]
  },
  solana: {
    id: "solana",
    name: "Solana",
    primaryExchange: "binance",
    targetMarket: "futures",
    minVolumeRequired24h: 100_000_000,
    tickers: {
      binance: "SOLUSDT",
      bybit: "SOLUSDT",
      okx: "SOL-USDT"
    },
    legacyTickers: ["SOL"]
  }
};

export interface NormalizedResult {
  internalId: string;
  name: string;
  targetTicker: string;
  primaryExchange: ExchangePlatform;
  targetMarket: "spot" | "futures";
  minVolumeRequired24h: number;
  normalizationNote?: string;
  isFallback?: boolean;
}

/**
 * Normalizes a raw user query or API payload into a strict internal standard asset.
 */
export function normalizeAsset(query: string, preferredExchange: ExchangePlatform = "binance"): NormalizedResult {
  const q = query.trim().toUpperCase();

  for (const key in ASSET_DICTIONARY) {
    const entry = ASSET_DICTIONARY[key];
    
    // Check if query exactly matches known target tickers or legacy names
    const allKnown = [
      entry.tickers.binance, entry.tickers.bybit, entry.tickers.okx,
      ...entry.legacyTickers
    ].map(t => t?.toUpperCase());

    if (allKnown.includes(q)) {
      // It's a matched asset
      const isLegacy = entry.legacyTickers.map(t => t.toUpperCase()).includes(q);
      const target = entry.tickers[preferredExchange] || entry.tickers.binance || q;
      
      let note: string | undefined = undefined;
      // Triggers if the user explicitly typed a known legacy (Like MATIC -> POL)
      if (isLegacy && q !== entry.tickers[preferredExchange]?.toUpperCase()) {
        note = `Este ativo foi atualizado (ex: ${q} → ${target.replace('USDT','')}). Estamos usando a versão atual padronizada pela Camada de Normalização para garantir dados precisos.`;
      }

      return {
        internalId: entry.id,
        name: entry.name,
        targetTicker: target,
        primaryExchange: entry.primaryExchange,
        targetMarket: entry.targetMarket,
        minVolumeRequired24h: entry.minVolumeRequired24h,
        normalizationNote: note
      };
    }
  }

  // Fallback: If not dynamically strictly mapped, we pass it through
  // assuming a standard USDT trailing format for basic interoperability
  // PRIORITY: Try futures first for unknown symbols (most new coins only exist in futures)
  let formatTicker = q;
  if (!formatTicker.endsWith("USDT") && preferredExchange === "binance") {
    formatTicker += "USDT";
  }
  
  // Check if this looks like a futures-only symbol (not in spot dictionary)
  // For unknown symbols, default to futures since most new coins are futures-only
  const isUnknownSymbol = !ASSET_DICTIONARY[formatTicker.replace("USDT", "").toLowerCase()];
  const defaultMarket = isUnknownSymbol ? "futures" : "spot";
  
  return {
    internalId: formatTicker.toLowerCase(),
    name: formatTicker.replace(/-/g, '').replace('USDT', ''),
    targetTicker: formatTicker,
    primaryExchange: preferredExchange,
    targetMarket: defaultMarket,
    minVolumeRequired24h: 5_000_000, // 5M minimo fallback geral
    isFallback: true
  };
}
