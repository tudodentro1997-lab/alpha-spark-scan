import { describe, expect, it } from "vitest";
import { getUserFacingChecklistStatus, getUserFacingDecisionReason, getUserFacingErrorMessage, getUserFacingIcoVerdict, getUserFacingPublicText, getUserFacingStageLabel } from "./public-messages";

describe("public-facing messages", () => {
  it("hides programming exceptions, transport details, status codes, and stacks", () => {
    const fallback = "Não foi possível concluir agora. Tente novamente.";
    expect(getUserFacingErrorMessage(new Error("TypeError: Cannot read properties of undefined (reading 'map')\n    at CoinDetailView"), fallback)).toBe(fallback);
    expect(getUserFacingErrorMessage("Failed to fetch", fallback)).toBe(fallback);
    expect(getUserFacingErrorMessage("HTTP 502 from https://api.example.test", fallback)).toBe(fallback);
    expect(getUserFacingErrorMessage("Request failed with status code 500", fallback)).toBe(fallback);
    expect(getUserFacingErrorMessage("auth/invalid-credential", fallback)).toBe(fallback);
    expect(getUserFacingErrorMessage("Invalid response from /api/internal/debug", fallback)).toBe(fallback);
    expect(getUserFacingErrorMessage("DATABASE_UNAVAILABLE", fallback)).toBe(fallback);
  });

  it("preserves short, actionable business messages", () => {
    expect(getUserFacingErrorMessage(new Error("Créditos insuficientes para liberar esta oportunidade."), "Tente novamente.")).toBe("Créditos insuficientes para liberar esta oportunidade.");
  });

  it("keeps internal codes, scores, JSON, and transport details out of public content", () => {
    const fallback = "Descrição indisponível. Consulte as fontes do projeto.";
    expect(getUserFacingPublicText("DADOS_INCOMPLETOS", fallback)).toBe(fallback);
    expect(getUserFacingPublicText('{"score": 91, "confidenceScore": 87}', fallback)).toBe(fallback);
    expect(getUserFacingPublicText("score=87% HTTP 502", fallback)).toBe(fallback);
    expect(getUserFacingPublicText("Chance de lucro 87%", fallback)).toBe(fallback);
    expect(getUserFacingPublicText("confidence 8/10", fallback)).toBe(fallback);
    expect(getUserFacingPublicText("Projeto de infraestrutura para pagamentos digitais.", fallback)).toBe("Projeto de infraestrutura para pagamentos digitais.");
  });

  it("translates known decision reasons and hides unknown internal codes", () => {
    expect(getUserFacingDecisionReason("ENTRY_TOO_LATE_WAIT_PULLBACK", "Aguardar confirmação.")).toContain("pullback");
    expect(getUserFacingDecisionReason("INTERNAL_PIPELINE_STAGE_500", "Aguardar confirmação.")).toBe("Aguardar confirmação.");
    expect(getUserFacingDecisionReason("", "Aguardar confirmação.")).toBe("Aguardar confirmação.");
  });

  it("translates radar states instead of exposing enum names", () => {
    expect(getUserFacingStageLabel("PRE_MOVEMENT")).toBe("Movimento em observação");
    expect(getUserFacingStageLabel("SCOUT_READY")).toBe("Gatilho inicial identificado");
    expect(getUserFacingStageLabel("INTERNAL_STATE_V4", "Em observação")).toBe("Em observação");
  });

  it("translates screenshot checklist values into readable, cautious labels", () => {
    expect(getUserFacingChecklistStatus("sim")).toBe("Identificado no print");
    expect(getUserFacingChecklistStatus("NO")).toBe("Não identificado no print");
    expect(getUserFacingChecklistStatus("INTERNAL_STATE")).toBe("Não foi possível confirmar");
  });

  it("replaces promotional ICO verdicts with cautious research language", () => {
    expect(getUserFacingIcoVerdict("ENTRAR FORTE")).toBe("Aguardar validação");
    expect(getUserFacingIcoVerdict("GEMA DETECTADA")).toBe("Projeto em análise");
    expect(getUserFacingIcoVerdict("POTENCIAL - VALIDAR")).toBe("Pesquisa adicional");
    expect(getUserFacingIcoVerdict("INTERNAL_VERDICT_V4")).toContain("Análise inconclusiva");
  });
});
