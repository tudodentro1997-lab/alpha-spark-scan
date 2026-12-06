import { describe, expect, it } from "vitest";
import {
  classifyRadarReasons,
  getRadarMovementPresentation,
  getRadarStatusLabel,
  humanizeRadarReason,
} from "./radar-presentation";

describe("radar presentation", () => {
  it("humaniza códigos conhecidos e mantém desconhecidos legíveis", () => {
    expect(humanizeRadarReason("TRADE_QUALITY_POOR")).toBe("Qualidade da operação ainda baixa.");
    expect(humanizeRadarReason("bullish_divergence_against_short")).toBe("Divergência de alta contrariando o cenário de queda.");
    expect(humanizeRadarReason("forming_candlestick_contra_trend: Hammer")).toBe("Padrão de candle contrário ao movimento principal: Hammer.");
    expect(humanizeRadarReason("NEW_INTERNAL_REASON")).toBe("New internal reason.");
  });

  it("separa evidências de blockers sem transformar código desconhecido em blocker", () => {
    const result = classifyRadarReasons({
      reasons: ["volatility_squeeze", "TRADE_QUALITY_POOR", "future_unknown_reason"],
    });

    expect(result.evidence).toEqual(["volatility_squeeze", "future_unknown_reason"]);
    expect(result.blockers).toEqual(["TRADE_QUALITY_POOR"]);
  });

  it("prioriza campos históricos separados quando o backend os fornece", () => {
    const result = classifyRadarReasons({
      reasons: ["volatility_squeeze", "TRADE_QUALITY_POOR"],
      evidence: ["volatility_squeeze"],
      blockers: ["TRADE_QUALITY_POOR"],
    });

    expect(result.evidence).toEqual(["volatility_squeeze"]);
    expect(result.blockers).toEqual(["TRADE_QUALITY_POOR"]);
  });

  it("não infere blockers quando a captura histórica não foi disponibilizada", () => {
    const result = classifyRadarReasons({
      reasons: ["TRADE_QUALITY_POOR", "volatility_squeeze"],
      blockers: [],
      inferBlockers: false,
    });

    expect(result.evidence).toEqual(["TRADE_QUALITY_POOR", "volatility_squeeze"]);
    expect(result.blockers).toEqual([]);
  });

  it.each([
    ["LONG", 5, "positive", "Movimento alinhado ao cenário LONG"],
    ["LONG", -5, "warning", "Movimento contrário ao cenário LONG"],
    ["SHORT", -5, "positive", "Movimento alinhado ao cenário SHORT"],
    ["SHORT", 5, "warning", "Movimento contrário ao cenário SHORT"],
  ])("contextualiza movimento %s %s%%", (direction, raw, tone, label) => {
    const result = getRadarMovementPresentation({
      direction,
      rawPriceChangePct: raw,
      contextualMovePct: direction === "SHORT" ? -raw : raw,
    });

    expect(result.tone).toBe(tone);
    expect(result.alignmentLabel).toBe(label);
    expect(result.value).toContain("5,00%");
  });

  it("traduz estados reais do Radar sem criar uma máquina paralela", () => {
    expect(getRadarStatusLabel("WATCHING")).toBe("Em observação");
    expect(getRadarStatusLabel("SCOUT_READY")).toBe("Próxima de confirmação");
    expect(getRadarStatusLabel("INVALIDATED")).toBe("Cenário invalidado");
    expect(getRadarStatusLabel("UNMAPPED_STATE")).toBe("Registro do Radar");
  });

  it("não transforma variação ausente em movimento zero", () => {
    for (const value of [null, undefined, Number.NaN]) {
      const result = getRadarMovementPresentation({ rawPriceChangePct: value });
      expect(result.hasValue).toBe(false);
      expect(result.value).toBe("—");
    }
    expect(getRadarMovementPresentation({ rawPriceChangePct: 0 }).hasValue).toBe(true);
  });
});
