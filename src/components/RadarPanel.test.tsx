import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RadarPanel } from "./RadarPanel";

vi.mock("@/lib/exchange-hub-api", () => ({
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init),
  getApiBaseUrl: () => "http://localhost/api",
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

describe("RadarPanel", () => {
  beforeEach(() => {
    global.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        return { ok: true, text: async () => "{}" } as Response;
      }

      return {
        ok: true,
        text: async () => JSON.stringify(radarPayload),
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
});
