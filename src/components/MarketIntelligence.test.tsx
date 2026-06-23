import React from "react";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { MarketIntelligence } from "./MarketIntelligence";
import { fetchMarketIntelligence } from "../lib/exchange-hub-api";

// Mock the Auth Context
vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    user: { activeSegment: "crypto" },
    isAdmin: false,
    refreshProfile: vi.fn()
  })
}));

// Mock the Hub API
vi.mock("../lib/exchange-hub-api", () => ({
  fetchMarketIntelligence: vi.fn()
}));

// Mock sonner
vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn()
  }
}));

describe("MarketIntelligence Component - Regras de Exibição do Frontend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("não deve renderizar cards não aplicáveis do frontend baseando-se no aplicableBlocks", async () => {
    const mockData = {
      symbol: "BTC/USDT",
      marketType: "crypto",
      finalScore: 90,
      finalBias: "bullish",
      confidenceLevel: "high",
      applicableBlocks: ["aiSummary", "finalScore", "finalBias", "technicalAnalysis", "riskAnalysis"],
      technicalAnalysis: { score: 95, summary: "Alta forte" },
      riskAnalysis: { summary: "Risco alto derivativos" },
      aiSummary: "Resumo de bitcoin",
      warnings: [],
      unavailableData: []
    };

    (fetchMarketIntelligence as any).mockResolvedValue(mockData);

    render(<MarketIntelligence />);

    // Localizar input e botão de análise
    const input = screen.getByPlaceholderText(/Símbolo/i);
    fireEvent.change(input, { target: { value: "BTC/USDT" } });
    
    const button = screen.getByRole("button", { name: /ANALISAR ATIVO/i });
    
    await act(async () => {
      fireEvent.click(button);
    });

    // Validar que os cards contidos no applicableBlocks aparecem na tela
    expect(screen.getByText("Conclusão & Resumo de IA")).toBeInTheDocument();
    expect(screen.getByText("Leitura Técnica")).toBeInTheDocument();
    expect(screen.getByText("Matriz de Risco")).toBeInTheDocument();

    // Validar que os cards omitidos NÃO são renderizados pelo frontend
    expect(screen.queryByText("Dividendos & Rendimentos")).not.toBeInTheDocument();
    expect(screen.queryByText("Valuation Tradicional")).not.toBeInTheDocument();
    expect(screen.queryByText("Análise de Fundamentos")).not.toBeInTheDocument();
  });
});
