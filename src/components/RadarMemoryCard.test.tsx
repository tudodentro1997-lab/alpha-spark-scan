import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RadarMemoryCard } from "./RadarMemoryCard";

const baseContext = {
  available: true,
  found: true,
  detectedBeforeSearch: true,
  status: { raw: "WATCHING", isActive: true },
};

afterEach(() => cleanup());

describe("RadarMemoryCard", () => {
  it("mostra teaser para quem não tem detalhe e abre o upgrade oficial", () => {
    const onOpenPricing = vi.fn();
    render(
      <RadarMemoryCard
        context={{
          ...baseContext,
          visibility: { detailed: false },
          teaser: {
            firstDetection: {
              detectedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
              price: 1.794,
              direction: "SHORT",
              directionAuthority: "RADAR_OBSERVATION",
              timeframe: "15m",
            },
            current: {
              price: 1.733,
              rawPriceChangePct: -3.4,
              contextualMovePct: 3.4,
              contextualMovement: "FAVORABLE",
            },
            primaryReason: "volatility_squeeze",
            evidenceCount: 6,
            premiumDetailsAvailable: true,
          },
        }}
        onOpenPricing={onOpenPricing}
      />,
    );

    expect(screen.getByText("O Andros viu este movimento antes da sua busca")).toBeInTheDocument();
    expect(screen.getByText("Movimento alinhado ao cenário SHORT")).toBeInTheDocument();
    expect(screen.getByText("Observação direcional do Radar — entrada ainda não estava liberada.")).toBeInTheDocument();
    expect(screen.getByText("Compressão de volatilidade.")).toBeInTheDocument();
    expect(screen.getByText("+5 evidências disponíveis no Radar PRO")).toBeInTheDocument();
    expect(screen.getByText("Na Análise Manual, você escolhe a moeda. No Radar PRO, o Andros procura as moedas para você.")).toBeInTheDocument();
    expect(screen.queryByText("Qualidade da operação ainda baixa.")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Desbloquear Radar PRO" }));
    expect(onOpenPricing).toHaveBeenCalledTimes(1);
  });

  it("mostra detalhe PRO com evidências e blockers separados e navega ao Radar", () => {
    const onOpenRadar = vi.fn();
    render(
      <RadarMemoryCard
        context={{
          ...baseContext,
          visibility: { detailed: true },
          firstDetection: {
            detectedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
            price: 100,
            direction: "LONG",
            timeframe: "15m",
            source: "NEXUS_RADAR_DETECTION",
            evidence: ["volatility_squeeze"],
            blockers: ["missing_directional_order_block"],
            blockersAvailable: true,
            evidenceCount: 1,
          },
          current: {
            price: 105,
            rawPriceChangePct: 5,
            contextualMovePct: 5,
            contextualMovement: "FAVORABLE",
          },
          integrity: { sameDirection: true },
        }}
        onOpenRadar={onOpenRadar}
      />,
    );

    expect(screen.getByText("O que chamou a atenção do Andros")).toBeInTheDocument();
    expect(screen.getByText("Compressão de volatilidade.")).toBeInTheDocument();
    expect(screen.getByText("Confirmação direcional ainda incompleta.")).toBeInTheDocument();
    expect(screen.getByText("Movimento alinhado ao cenário LONG")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver histórico no Radar" })).toBeInTheDocument();
    expect(screen.queryByText("Desbloquear Radar PRO")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ver histórico no Radar" }));
    expect(onOpenRadar).toHaveBeenCalledTimes(1);
  });

  it("não renderiza quando a detecção aconteceu durante ou depois da pesquisa", () => {
    const { container } = render(
      <RadarMemoryCard
        context={{
          ...baseContext,
          detectedBeforeSearch: false,
          visibility: { detailed: false },
          teaser: { firstDetection: { detectedAt: new Date().toISOString() } },
        }}
      />,
    );

    expect(container.firstChild).toBeNull();
  });

  it("continua estável quando o histórico não tem evidências nem blockers", () => {
    render(
      <RadarMemoryCard
        context={{
          ...baseContext,
          visibility: { detailed: true },
          firstDetection: {
            detectedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
            price: 100,
            direction: "LONG",
            timeframe: "15m",
            reasons: [],
            evidence: [],
            blockers: [],
            blockersAvailable: false,
            evidenceCount: 0,
          },
          current: { price: 100, rawPriceChangePct: 0, contextualMovePct: 0, contextualMovement: "FLAT" },
        }}
      />,
    );

    expect(screen.getByText("Nenhuma evidência separada foi persistida nesta detecção.")).toBeInTheDocument();
    expect(screen.getByText("Blockers separados não foram persistidos nesta detecção.")).toBeInTheDocument();
  });
});
