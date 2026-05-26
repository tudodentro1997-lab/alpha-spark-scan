// @ts-nocheck
import { authFetch, getApiBaseUrl } from "./exchange-hub-api";

export type PersonalNexusRiskConfig = {
  riskPerTradePct: number;
  maxDailyLossPct: number;
  maxWeeklyLossPct: number;
  maxConcurrentTrades: number;
  maxTradesPerDay: number;
  allowScout: boolean;
};

export type PersonalNexusDashboard = {
  phase: string;
  credentialStorageReady: boolean;
  realExecutionAvailable: boolean;
  statusNote: string;
  settings: {
    enabled: boolean;
    mode: "PAPER";
    realExecutionEnabled: false;
    tradingProfile: "CONSERVATIVE" | "MODERATE" | "OPPORTUNITY";
    riskConfig: PersonalNexusRiskConfig;
  };
  account: null | {
    id: string;
    exchangeId: string;
    label: string;
    marketType: string;
    hasCredentials: boolean;
    connectionStatus: "PENDING" | "CONNECTED" | "ERROR" | "DISCONNECTED";
    permissionsVerified: boolean;
    verificationMessage: string;
    lastError?: string;
  };
  activity: { openTrades: number; closedTrades: number };
};

async function nexusRequest(path: string, init: RequestInit = {}) {
  const response = await authFetch(`${getApiBaseUrl()}/nexus/me${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init.headers || {})
    }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    throw new Error(payload.message || "Falha ao consultar Meu Nexus.");
  }
  return payload.data;
}

export const fetchPersonalNexusDashboard = () => nexusRequest("/status");

export const updatePersonalNexusSettings = (settings: Record<string, unknown>) => (
  nexusRequest("/settings", { method: "PATCH", body: JSON.stringify(settings) })
);

export const savePersonalBinanceCredentials = (apiKey: string, apiSecret: string) => (
  nexusRequest("/exchanges/binance", {
    method: "POST",
    body: JSON.stringify({ apiKey, apiSecret })
  })
);

export const testPersonalBinanceConnection = () => (
  nexusRequest("/exchanges/binance/test", { method: "POST" })
);

export const removePersonalBinanceConnection = () => (
  nexusRequest("/exchanges/binance", { method: "DELETE" })
);

export const fetchPersonalNexusTrades = () => nexusRequest("/trades?limit=50");
