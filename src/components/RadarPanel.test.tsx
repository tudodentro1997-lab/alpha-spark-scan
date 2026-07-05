import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RadarPanel } from "./RadarPanel";

vi.mock("@/lib/exchange-hub-api", () => ({
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init),
  getApiBaseUrl: () => "http://localhost/api",
}));

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    user: {
      uid: "test-user-id",
      email: "test@example.com",
      plan: "pro",
      creditBalance: 100,
      autoSignalsEnabled: true,
      alphaRadarEnabled: true
    },
    refreshProfile: vi.fn(async () => {})
  })
}));

const radarPayload = {
  assets: [
    {
      _id: "radar-xrp",
      symbol: "XRP/USDT:USDT",
      base: "XRP",
      signal: "LONG",
      reason: "Aguardando confluencia matematica",
      score100: 79,
      genericScore: 31,
      routeScore: 79,
      firstDetectedAt: new Date("2026-05-24T14:10:00.000Z").toISOString(),
      firstDetectedPrice: 2.418,
      firstDetectedScore: 56,
      firstDetectedRoute: "SQUEEZE",
      lastObservedPrice: 2.45,
      timeframe: "15m",
      watcherState: "WAIT_BREAK",
      alphaScore: 7.9,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      createdAt: new Date(Date.now() - 60_000).toISOString(),
    },
  ],
};

const scoutFormationPayload = {
  assets: [
    {
      _id: "radar-btc",
      symbol: "BTC/USDT:USDT",
      base: "BTC",
      signal: "LONG",
      reason: "SCOUT_CANDIDATE_WATCH",
      score100: 82,
      routeScore: 84,
      firstDetectedPrice: 100,
      lastObservedPrice: 101,
      timeframe: "15m",
      watcherState: "SCOUT_CANDIDATE",
      createdAt: new Date(Date.now() - 60_000).toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      executionPlan: {
        state: "SCOUT_CANDIDATE",
        direction: "LONG",
        entryTimingPresentation: {
          tag: "EARLY_CONTINUATION_SCOUT",
          label: "Scout inicial",
          radarTone: "amber",
          shouldHighlight: true,
          nextAction: "Movimento nascendo.",
        },
        route: {
          key: "TREND",
          watchFor: "pullback saudavel, retomada da direcao e volume",
        },
        levels: {
          currentPrice: 101,
          keyLevel: 100.8,
          invalidation: 98.5,
          entry: 101,
          stopLoss: 98,
          takeProfit1: 106,
        },
        checks: {
          rr: 1.67,
          rrOk: true,
          volumeConfirmed: false,
        },
        reasons: ["WAIT_VOLUME"],
      },
    },
  ],
};

const preMovementAgentsPayload = {
  assets: [
    {
      _id: "radar-btc-premove",
      symbol: "BTC/USDT:USDT",
      base: "BTC",
      signal: "LONG",
      reason: "Preco aproximando resistencia relevante",
      score100: 66,
      routeScore: 66,
      firstDetectedPrice: 65000,
      lastObservedPrice: 66200,
      keyLevel: 66500,
      invalidation: 64800,
      timeframe: "15m",
      watcherState: "WATCHING",
      alphaScore: 6.6,
      createdAt: new Date(Date.now() - 60_000).toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      data: {
        nexusAgentsShadow: {
          mode: "shadow",
          operational: false,
          final: {
            finalStatus: "WATCHING",
            finalDirection: "LONG",
            finalConfidence: 64,
            winningThesis: "Preco aproximando resistencia relevante; Radar observa possivel rompimento antes da confirmacao.",
            mergedAgents: ["BreakoutRetestAgent", "VolumeConfirmationAgent"],
            warnings: ["WAIT_CLOSED_BREAKOUT", "WAIT_RETEST_BEFORE_ENTRY"],
          },
          outputs: [
            {
              agent: "BreakoutRetestAgent",
              status: "WATCHING",
              direction: "LONG",
              phase: "pre_breakout",
              pattern: "breakout_retest",
              triggerPrice: 66500,
              invalidationPrice: 64800,
              reason: "Preco aproximando resistencia relevante; Radar observa possivel rompimento antes da confirmacao.",
              warnings: ["WAIT_CLOSED_BREAKOUT", "WAIT_RETEST_BEFORE_ENTRY"],
            },
          ],
        },
      },
    },
  ],
};

describe("RadarPanel", () => {
  let activePayload: any = radarPayload;

  beforeEach(() => {
    activePayload = radarPayload;
    global.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        return { ok: true, text: async () => "{}" } as Response;
      }

      return {
        ok: true,
        text: async () => JSON.stringify(activePayload),
      } as Response;
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("starts manual analysis when a radar asset card is clicked", async () => {
    const onAnalyzeAsset = vi.fn();

    render(<RadarPanel onAnalyzeAsset={onAnalyzeAsset} />);

    const symbol = await screen.findByText("XRP");
    const card = symbol.closest('[role="button"]');
    expect(card).not.toBeNull();

    fireEvent.click(card as HTMLElement);

    expect(onAnalyzeAsset).toHaveBeenCalledWith("XRP", {
      source: "radar",
      timeframe: "15m",
    });
  });

  it("does not start manual analysis when cancel is clicked", async () => {
    const onAnalyzeAsset = vi.fn();

    render(<RadarPanel onAnalyzeAsset={onAnalyzeAsset} />);

    await screen.findByText("XRP");
    fireEvent.click(screen.getByRole("button", { name: /cancelar/i }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "http://localhost/api/radar/XRP%2FUSDT%3AUSDT",
        { method: "DELETE", headers: { "Bypass-Tunnel-Reminder": "true" } }
      );
    });
    expect(onAnalyzeAsset).not.toHaveBeenCalled();
  });

  it("shows where the opportunity was first detected and separates route score", async () => {
    render(<RadarPanel />);

    await screen.findByText("XRP");

    expect(screen.getByText("Tese inicial:")).toBeInTheDocument();
    expect(screen.getByText("2.4180")).toBeInTheDocument();
    expect(screen.getByText("Tese 79% | leitura geral 31%")).toBeInTheDocument();
    expect(screen.getByText("Compressao antes da explosao")).toBeInTheDocument();
    expect(screen.getByText("Pre-explosao em vigilancia")).toBeInTheDocument();
    expect(screen.getByText("+1.32%")).toBeInTheDocument();
  });

  it("explains the complete plan and makes clear that a scout in formation is not an entry", async () => {
    activePayload = scoutFormationPayload;

    render(<RadarPanel />);

    await screen.findByText("BTC");

    expect(screen.getByText("Plano para um trade bom")).toBeInTheDocument();
    expect(screen.getByText("Ainda nao entrar")).toBeInTheDocument();
    expect(screen.getByText("Aguardar micro gatilho")).toBeInTheDocument();
    expect(screen.queryByText("Scout inicial")).not.toBeInTheDocument();
    expect(screen.getByText("Scout em formacao")).toBeInTheDocument();
    expect(screen.getByText(/Entrada planejada em 101\.00/)).toBeInTheDocument();
    expect(screen.getByText(/Stop tecnico em 98\.000/)).toBeInTheDocument();
    expect(screen.getByText(/Primeira saida em 106\.00/)).toBeInTheDocument();
    expect(screen.getByText(/Confirmar pullback saudavel, retomada da direcao e volume/)).toBeInTheDocument();
  });

  it("explains Radar pre-movement confirmation price and invalidation", async () => {
    activePayload = preMovementAgentsPayload;

    render(<RadarPanel />);

    await screen.findByText("BTC");

    expect(screen.getByText("Radar de pre-movimento")).toBeInTheDocument();
    expect(screen.getByText("Possivel movimento de alta ainda nao confirmado")).toBeInTheDocument();
    expect(screen.getByText(/Confirma melhor se fechar acima de 66\.500/)).toBeInTheDocument();
    expect(screen.getByText(/Falha se perder 64\.800/)).toBeInTheDocument();
    expect(screen.getByText(/aguardar fechamento rompendo o nivel/)).toBeInTheDocument();
  });

  it("separates a scout ready for reduced entry from a scout still in formation", async () => {
    const asset = scoutFormationPayload.assets[0];
    activePayload = {
      assets: [{
        ...asset,
        watcherState: "SCOUT_READY",
        executionPlan: {
          ...asset.executionPlan,
          state: "SCOUT_READY",
          scoutReady: true,
          positionSizeMultiplier: 0.3,
        },
      }],
    };

    render(<RadarPanel />);

    await screen.findByText("BTC");

    expect(screen.getAllByText("Scout pronto")).toHaveLength(2);
    expect(screen.getByText("Scout pronto: entrada pequena")).toBeInTheDocument();
    expect(screen.getByText("Entrada pequena: 30%")).toBeInTheDocument();
    expect(screen.queryByText("Ainda nao entrar")).not.toBeInTheDocument();
  });

  it("separates long, short, volume and confirmed trend rankings", async () => {
    const baseAsset = {
      reason: "Monitorando estrutura",
      score100: 70,
      alphaScore: 7,
      timeframe: "15m",
      watcherState: "WATCHING",
      createdAt: new Date(Date.now() - 60_000).toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };
    activePayload = {
      assets: [
        {
          ...baseAsset,
          _id: "radar-long-trend",
          symbol: "SOL/USDT:USDT",
          base: "SOL",
          signal: "LONG",
          volume24h: 2_000_000,
          executionPlan: { direction: "LONG", route: { key: "TREND" } },
        },
        {
          ...baseAsset,
          _id: "radar-short",
          symbol: "DOGE/USDT:USDT",
          base: "DOGE",
          signal: "LONG",
          volume24h: 8_000_000,
          executionPlan: { direction: "SHORT", route: { key: "REVERSAL" } },
        },
        {
          ...baseAsset,
          _id: "radar-long-volume",
          symbol: "ETH/USDT:USDT",
          base: "ETH",
          signal: "LONG",
          volume24h: 20_000_000,
          executionPlan: { direction: "LONG", route: { key: "BREAKOUT" } },
        },
      ],
    };

    render(<RadarPanel />);

    await screen.findByText("SOL");
    expect(screen.queryByText("DOGE")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Melhores Short/i }));
    expect(await screen.findByText("DOGE")).toBeInTheDocument();
    expect(screen.queryByText("SOL")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Maior volume/i }));
    const volumeCards = screen.getAllByRole("button", { name: /Analisar grafico de/i });
    expect(volumeCards.map((card) => card.getAttribute("aria-label"))).toEqual([
      "Analisar grafico de ETH",
      "Analisar grafico de DOGE",
      "Analisar grafico de SOL",
    ]);
    expect(screen.getByText(/Volume alto, sozinho, nao confirma entrada/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Tendencia forte/i }));
    expect(await screen.findByText("SOL")).toBeInTheDocument();
    expect(screen.queryByText("ETH")).not.toBeInTheDocument();
  });
});
