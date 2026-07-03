import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  assertNoAbsoluteLanguage,
  collectAllDisplayStrings,
  ValidationMapCard,
} from "./ValidationMapCard";

const baseValidationMap = {
  symbol: "BTCUSDT",
  currentDecision: {
    message: "Aguardar confirmacao antes de considerar entrada.",
    mainReason: "Preco perto de zona decisiva, sem gatilho fechado.",
    missingConfirmations: ["Fechamento acima da resistencia", "Volume acima da media"],
  },
  marketContext: {
    trend1D: "LONG",
    trend4H: "RANGE",
    trend1H: "PULLBACK",
    volumeState: "NORMAL",
    volatilityState: "CONTROLLED",
    structureQuality: "MEDIUM",
    notes: ["Contexto ainda exige candle fechado."],
  },
  longScenario: {
    enabled: true,
    scenarioQuality: "MEDIUM",
    title: "Reteste comprador",
    activationCondition: "Validar somente se houver reteste com fechamento comprador.",
    confirmationRules: ["Candle fechar acima da zona", "Volume confirmar retomada"],
    warnings: ["Entrada fica ruim se perseguir candle esticado."],
    invalidationCondition: "Perde validade abaixo do fundo do pullback.",
    stopLoss: 63200,
    targets: { tp1: 64600, tp2: 65300 },
    riskReward: { tp1: 1.6, tp2: 2.4 },
  },
  shortScenario: {
    enabled: false,
    scenarioQuality: "INVALID",
    rejectedBecause: ["Venda bloqueada por proximidade de suporte."],
  },
};

describe("ValidationMapCard", () => {
  it("renders NO_TRADE with only the fallback message", () => {
    render(
      <ValidationMapCard
        validationMap={null}
        analysisStatus="NO_TRADE"
        fallbackMessage="Candles insuficientes para montar estrutura operacional."
      />,
    );

    expect(screen.getByText("Mapa de Validacao Andros")).toBeInTheDocument();
    expect(screen.getByText("Sem estrutura suficiente")).toBeInTheDocument();
    expect(screen.getByText("Candles insuficientes para montar estrutura operacional.")).toBeInTheDocument();
    expect(screen.queryByText("Cenario LONG")).not.toBeInTheDocument();
  });

  it("renders active scenario details and readable rejection reasons", () => {
    render(<ValidationMapCard validationMap={baseValidationMap} analysisStatus="SETUP_FORMING" />);

    expect(screen.getByText("Setup em formacao")).toBeInTheDocument();
    expect(screen.getByText("Cenario LONG")).toBeInTheDocument();
    expect(screen.getByText("Reteste comprador")).toBeInTheDocument();
    expect(screen.getByText(/Venda bloqueada por proximidade de suporte/)).toBeInTheDocument();
    expect(screen.getByText("TP1")).toBeInTheDocument();
    expect(screen.getByText("Stop")).toBeInTheDocument();
  });

  it("renders both scenarios with a decision-zone banner when both are valid", () => {
    const map = {
      ...baseValidationMap,
      shortScenario: {
        ...baseValidationMap.longScenario,
        title: "Reteste vendedor",
        enabled: true,
        scenarioQuality: "MEDIUM",
      },
    };

    render(<ValidationMapCard validationMap={map} analysisStatus="SETUP_FORMING" />);

    expect(screen.getByText("Ativo em zona de decisao - ambos os cenarios sao tecnicamente possiveis.")).toBeInTheDocument();
    expect(screen.getByText("Cenario LONG")).toBeInTheDocument();
    expect(screen.getByText("Cenario SHORT")).toBeInTheDocument();
  });

  it("does not show stop and targets for WEAK scenarios", () => {
    const map = {
      ...baseValidationMap,
      longScenario: {
        ...baseValidationMap.longScenario,
        scenarioQuality: "WEAK",
      },
    };

    render(<ValidationMapCard validationMap={map} analysisStatus="SETUP_FORMING" />);

    expect(screen.getByText("Fraco")).toBeInTheDocument();
    expect(screen.queryByText("TP1")).not.toBeInTheDocument();
    expect(screen.queryByText("Stop")).not.toBeInTheDocument();
  });

  it("collects every renderable text used by the language safety test", () => {
    expect(collectAllDisplayStrings(baseValidationMap)).toEqual(
      expect.arrayContaining([
        "Aguardar confirmacao antes de considerar entrada.",
        "Reteste comprador",
        "Volume confirmar retomada",
        "Venda bloqueada por proximidade de suporte.",
      ]),
    );
  });

  it("blocks absolute language in test/CI without runtime enforcement", () => {
    const unsafeMap = {
      ...baseValidationMap,
      currentDecision: {
        ...baseValidationMap.currentDecision,
        message: "BTC vai subir se tocar na zona.",
      },
    };

    expect(() => assertNoAbsoluteLanguage(unsafeMap)).toThrow(/Linguagem absoluta detectada/);
    expect(() => assertNoAbsoluteLanguage(baseValidationMap)).not.toThrow();
  });
});
