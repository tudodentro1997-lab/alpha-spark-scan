import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AndrosSignalCard } from "./SignalExperience";
import type { AutoSignalFeedItem } from "@/lib/exchange-hub-api";

const signal: AutoSignalFeedItem = {
  id: "signal-1",
  symbol: "BTC/USDT",
  market: "spot",
  direction: "LONG",
  directionLabel: "LONG",
  stage: "SETUP",
  readyToTrade: false,
  signalTier: "HIGH_CONFIDENCE",
  signalTierLabel: "Alta confiança",
  score: 78,
  setup: "PULLBACK_LONG",
  timeframe: "15m",
  entry: 64200,
  entryLow: 64200,
  entryHigh: 64450,
  stopLoss: 63700,
  takeProfit1: 65400,
  takeProfit2: null,
  takeProfit3: null,
  riskReward: 2.4,
  invalidation: "Perder o suporte invalida a leitura.",
  reason: "Aguardando BOS e volume",
  detectedAt: "2026-08-05T12:00:00.000Z",
};

describe("AndrosSignalCard", () => {
  it("prioriza a decisão simples e revela Pro sob demanda", () => {
    render(<AndrosSignalCard signal={signal} isAdmin={false} mode="SIMPLE" />);

    expect(screen.getByText("AGUARDAR")).toBeInTheDocument();
    expect(screen.getAllByText("Entrada").length).toBeGreaterThan(0);
    expect(screen.queryByText("Evidências técnicas")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /ver detalhes técnicos/i }));
    expect(screen.getByText("Evidências técnicas")).toBeInTheDocument();
    expect(screen.getByText("SETUP")).toBeInTheDocument();
  });

  it("abre já no modo Pro sem alterar o plano financeiro", () => {
    render(<AndrosSignalCard signal={signal} isAdmin={false} mode="PRO" />);

    expect(screen.getByText("Modo Pro")).toBeInTheDocument();
    expect(screen.getAllByText(/\$64,200\.00/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/\$63,700\.00/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/\$65,400\.00/).length).toBeGreaterThan(0);
  });
});
