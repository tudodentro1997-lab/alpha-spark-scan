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

    expect(onAnalyzeAsset).toHaveBeenCalledWith("XRP");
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
});
