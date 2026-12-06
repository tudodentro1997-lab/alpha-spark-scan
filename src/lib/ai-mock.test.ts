import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ASSET } from "./crypto-data";
import { simulateAIResponse } from "./ai-mock";

describe("public AI performance answers", () => {
  afterEach(() => vi.useRealTimers());

  it("does not present preliminary backtest metrics as a success rate", async () => {
    vi.useFakeTimers();
    const responsePromise = simulateAIResponse("Qual a chance de acerto?", {
      ...DEFAULT_ASSET,
      symbol: "BTCUSDT",
      signal: "Aguardar",
      backtestStats: {
        available: true,
        trusted: false,
        period: "Backtest real salvo",
        totalSignals: 30,
        closedSignals: 30,
        winRate: 90,
        profitFactor: 4,
        alphaEliteWinRate: null,
      },
    });

    await vi.runAllTimersAsync();
    const response = await responsePromise;

    expect(response).toContain("Nenhum indicador ou pontuação");
    expect(response).not.toContain("90%");
    expect(response).not.toContain("fator de lucro");
    expect(response).not.toContain("N/D");
  });
});
