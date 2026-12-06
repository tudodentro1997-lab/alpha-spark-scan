import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

const fixtureNow = Date.now();
const radarPayload = {
  assets: [
    {
      _id: "radar-xrp",
      exchange: "binance",
      marketType: "futures",
      opportunityId: "op-xrp",
      initialThesis: { snapshotId: "first-xrp", direction: "LONG", priceSource: "CLOSED_ANALYSIS_CANDLE", priceAsOf: fixtureNow - 120_000, priceTimeframe: "15m" },
      movementObservation: {
        opportunityId: "op-xrp", detectionSnapshotId: "first-xrp", snapshotId: "snapshot-1",
        identity: { exchange: "binance", marketType: "futures", symbol: "XRP/USDT:USDT", timeframe: "15m" },
        status: "MOVEMENT_FAVORABLE", operational: false, confirmation: "NOT_EVALUATED", entryStatus: "NOT_EVALUATED",
        lastClosedPrice: 2.45, lastClosedAt: Date.now() - 30_000, validUntil: Date.now() + 60_000, priceChangePct: 1.32,
        baselinePriceAsOf: fixtureNow - 120_000, baselinePriceTimeframe: "15m",
      },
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

function spotRadarAsset() {
  const original = radarPayload.assets[0];
  return { ...original, symbol: 'XRP/USDT', marketType: 'spot', movementObservation: {
    ...original.movementObservation, identity: { ...original.movementObservation.identity, symbol: 'XRP/USDT', marketType: 'spot' },
  } };
}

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
  let activePayload: { assets: unknown[] } = radarPayload;

  it('separa timing avancado de confirmacao tecnica ainda pendente', async () => {
    const initial = preMovementAgentsPayload.assets[0];
    activePayload = { assets: [{
      ...initial,
      data: { nexusAgentsShadow: { ...initial.data.nexusAgentsShadow,
        final: { ...initial.data.nexusAgentsShadow.final, finalStatus: 'PRE_MOVEMENT' } } },
      executionPlan: { state: 'WATCHING', direction: 'LONG',
        entryTiming: { phase: 'CONTINUATION_EXTENDED' } },
    }] };
    render(<RadarPanel />);
    await screen.findByText('BTC');
    expect(screen.getByText('Continuacao esticada')).toBeInTheDocument();
    expect(screen.getByText('Hipotese de alta; confirmacao tecnica pendente')).toBeInTheDocument();
    expect(screen.getByText('Confirmação em observação')).toBeInTheDocument();
    expect(screen.queryByText('Radar de pre-movimento')).not.toBeInTheDocument();
    expect(screen.queryByText('Movimento inicial em observação')).not.toBeInTheDocument();
    expect(screen.queryByText(/Radar observa possivel rompimento antes da confirmacao/)).not.toBeInTheDocument();
  });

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

  it('does not expose administrative monitoring to non-admin users', async () => {
    render(<RadarPanel />);
    await screen.findByText('Monitoramento de teses');
    expect(screen.queryByLabelText('Monitoramento administrativo')).toBeNull();
  });

  it('shows an observational diagnostic returned by the radar response', async () => {
    activePayload = { ...radarPayload, assets: radarPayload.assets.map(asset => ({ ...asset,
      experimentalPlanDiagnostic:{ experimental:true, operational:false, executionPermission:'NOT_EVALUATED', status:'NO_PLAN' } })) };
    render(<RadarPanel />);
    expect(await screen.findByText('Sem plano direcional')).toBeInTheDocument();
    expect(screen.getByText(/Nao autoriza entrada/)).toBeInTheDocument();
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
      marketType: "futures",
    });
  });

  it("preserves the Radar market when opening the manual analysis", async () => {
    activePayload = {
      assets: [{ ...radarPayload.assets[0], _id: "radar-spot", base: "BTC", symbol: "BTC/USDT", marketType: "spot" }],
    };
    const onAnalyzeAsset = vi.fn();

    render(<RadarPanel onAnalyzeAsset={onAnalyzeAsset} />);
    const symbol = await screen.findByText("BTC");
    fireEvent.click(symbol.closest('[role="button"]') as HTMLElement);

    expect(onAnalyzeAsset).toHaveBeenCalledWith("BTC", {
      source: "radar",
      timeframe: "15m",
      marketType: "spot",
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

  it("shows detection history without presenting scores as probabilities", async () => {
    render(<RadarPanel />);

    await screen.findByText("XRP");

    expect(screen.getByText("Tese inicial:")).toBeInTheDocument();
    expect(screen.getByText("2.4180")).toBeInTheDocument();
    expect(screen.queryByText(/Tese 79%|leitura geral 31%/)).not.toBeInTheDocument();
    expect(screen.getAllByText("Compressão em observação").length).toBeGreaterThan(0);
    expect(screen.getByText("+1.32%")).toBeInTheDocument();
    expect(screen.getByText('Desde a detecção')).toBeInTheDocument();
    expect(screen.getByText(/Não mostra quanto o preço andou antes da detecção/)).toBeInTheDocument();
    expect(screen.getByText(/Fechamento 15m em .*nao confirma entrada/)).toBeInTheDocument();
  });

  it('nao apresenta hipotese antecipada como inicio comprovado', async () => {
    activePayload = { assets: [{ ...radarPayload.assets[0], firstDetectedRoute: 'EARLY_EXPANSION',
      executionPlan: { state: 'WATCHING', route: { key: 'EARLY_EXPANSION' } } }] };
    render(<RadarPanel />);
    await screen.findByText('XRP');
    expect(screen.queryByText('Movimento nascendo')).not.toBeInTheDocument();
    expect(screen.getByText(/Não mostra quanto o preço andou antes da detecção/)).toBeInTheDocument();
  });

  it.each(['valid', 'expired', 'wrong-identity', 'operational', 'future', 'wrong-opportunity'])(
    'mostra estágio apenas com evidencia observacional valida: %s', async (kind) => {
      const asset = radarPayload.assets[0];
      const observation = { status: 'AVAILABLE', stage: 'EXTENDED_TREND', opportunityId: asset.opportunityId,
        identity: { exchange: asset.exchange, marketType: asset.marketType, symbol: asset.symbol },
        operational: false, executionPermission: 'NOT_EVALUATED', technicalConfirmation: 'NOT_EVALUATED',
        entryCondition: 'NOT_EVALUATED', decisionAt: Date.now() - 1000, validUntil: Date.now() + 60000,
        snapshotHash: 'a'.repeat(64) };
      if (kind === 'expired') observation.validUntil = Date.now() - 1;
      if (kind === 'wrong-identity') observation.identity.symbol = 'BTC/USDT';
      if (kind === 'operational') observation.operational = true;
      if (kind === 'future') observation.decisionAt = Date.now() + 60000;
      if (kind === 'wrong-opportunity') observation.opportunityId = 'outra';
      activePayload = { assets: [{ ...asset, stageObservation: observation }] };
      render(<RadarPanel />);
      await screen.findByText('XRP');
      expect(screen.getByText(kind === 'valid' ? /possível movimento esticado/ : /indeterminado/)).toBeInTheDocument();
      expect(screen.getByText(/Não confirma entrada nem prevê resultado/)).toBeInTheDocument();
    }
  );

  it("explains the complete plan and makes clear that a scout in formation is not an entry", async () => {
    activePayload = scoutFormationPayload;

    render(<RadarPanel />);

    await screen.findByText("BTC");

    expect(screen.getByText("Veredito Andros")).toBeInTheDocument();
    expect(screen.getByText("Ainda nao entrar")).toBeInTheDocument();
    expect(screen.queryByText("Scout inicial")).not.toBeInTheDocument();
    expect(screen.getByText("Oportunidade em avaliação")).toBeInTheDocument();
    expect(screen.queryByText("Exposição reduzida")).not.toBeInTheDocument();
    expect(screen.getByText(/Entrada planejada em 101\.0000/)).toBeInTheDocument();
    expect(screen.getByText(/Stop tecnico em 98\.0000/)).toBeInTheDocument();
    expect(screen.getByText(/Primeira saida em 106\.0000/)).toBeInTheDocument();
    expect(screen.getByText(/Confirmar pullback saudavel, retomada da direcao e volume/i)).toBeInTheDocument();
  });

  it("does not call an unverified shadow hypothesis an early movement", async () => {
    activePayload = preMovementAgentsPayload;

    render(<RadarPanel />);

    await screen.findByText("BTC");

    expect(screen.queryByText("Radar de pre-movimento")).not.toBeInTheDocument();
    expect(screen.queryByText("Movimento inicial em observação")).not.toBeInTheDocument();
    expect(screen.getByText("Hipotese de alta; confirmacao tecnica pendente")).toBeInTheDocument();
    expect(screen.getByText(/Confirma melhor se fechar acima de 66,500\.00/)).toBeInTheDocument();
    expect(screen.getByText(/Falha se perder 64,800\.00/)).toBeInTheDocument();
    expect(screen.getByText(/aguardar fechamento rompendo o nivel/)).toBeInTheDocument();
  });

  it.each(['expired', 'wrong-identity', 'missing-baseline', 'future-candle'])('hides an invalid movement snapshot: %s', async (kind) => {
    const original = spotRadarAsset();
    const observation = { ...original.movementObservation, identity: { ...original.movementObservation.identity } };
    if (kind === 'expired') observation.validUntil = Date.now() - 1;
    if (kind === 'wrong-identity') observation.identity.symbol = 'ETH/USDT';
    if (kind === 'future-candle') observation.lastClosedAt = Date.now() + 60_000;
    activePayload = { assets: [{ ...original, movementObservation: observation,
      initialThesis: kind === 'missing-baseline' ? null : original.initialThesis }] };
    render(<RadarPanel />);
    await screen.findByText('XRP');
    expect(screen.queryByText('+1.32%')).not.toBeInTheDocument();
    expect(screen.queryByText(/Fechamento 15m em .*nao confirma entrada/)).not.toBeInTheDocument();
  });

  it('apresenta gatilho tecnico como observacao, sem declarar entrada', async () => {
    const original = spotRadarAsset();
    activePayload = { assets: [{ ...original, triggerObservation: {
      status: 'TECHNICAL_TRIGGER_OBSERVED', opportunityId: original.opportunityId, detectionSnapshotId: 'first-xrp',
      movementSnapshotId: 'snapshot-1', identity: original.movementObservation.identity, direction: 'LONG',
      triggerTimeframe: '5m', triggerClosedAt: Date.now() - 20_000, validUntil: Date.now() + 30_000,
      mode: 'SCOUT', operational: false, entryStatus: 'NOT_EVALUATED',
    } }] };
    render(<RadarPanel />);
    await screen.findByText('Gatilho técnico observado');
    expect(screen.getByText(/A entrada, o stop e os alvos ainda precisam ser verificados/)).toBeInTheDocument();
    expect(screen.queryByText('Oportunidade para entrar')).not.toBeInTheDocument();
  });

  it('retira o gatilho ao expirar sem aguardar o proximo polling', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const original = spotRadarAsset();
      activePayload = { assets: [{ ...original, triggerObservation: {
        status: 'TECHNICAL_TRIGGER_OBSERVED', opportunityId: original.opportunityId, detectionSnapshotId: 'first-xrp',
        movementSnapshotId: 'snapshot-1', identity: original.movementObservation.identity, direction: 'LONG',
        triggerTimeframe: '5m', triggerClosedAt: Date.now() - 20_000, validUntil: Date.now() + 1000,
        mode: 'FULL', operational: false, entryStatus: 'NOT_EVALUATED',
      } }] };
      render(<RadarPanel />);
      await screen.findByText('Gatilho técnico observado');
      act(() => { vi.advanceTimersByTime(1500); });
      expect(screen.queryByText('Gatilho técnico observado')).not.toBeInTheDocument();
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  });

  it('mostra cotacao observada apenas ate expirar, sem afirmar entrada', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const original = spotRadarAsset();
      const now = Date.now();
      activePayload = { assets: [{ ...original, triggerObservation: {
        status: 'TECHNICAL_TRIGGER_OBSERVED', opportunityId: original.opportunityId, detectionSnapshotId: 'first-xrp',
        movementSnapshotId: 'snapshot-1', identity: original.movementObservation.identity, direction: 'LONG',
        triggerTimeframe: '5m', triggerClosedAt: now - 20_000, validUntil: now + 30_000,
        mode: 'FULL', operational: false, entryStatus: 'NOT_EVALUATED', quote: {
          status: 'QUOTE_OBSERVED', opportunityId: original.opportunityId, detectionSnapshotId: 'first-xrp',
          movementSnapshotId: 'snapshot-1', identity: original.movementObservation.identity,
          bid: 2.44, ask: 2.45, eventAt: now - 500, receivedAt: now - 100,
          validUntil: now + 1000, operational: false, entryStatus: 'NOT_EVALUATED',
        },
        planDiagnostic: { status: 'DIAGNOSTIC_AVAILABLE', opportunityId: original.opportunityId,
          detectionSnapshotId: 'first-xrp', movementSnapshotId: 'snapshot-1', identity: original.movementObservation.identity,
          direction: 'LONG', mode: 'FULL', quoteEventAt: now - 500, validUntil: now + 1000, ask: 2.45,
          plannedEntry: 2.45, stop: 2.30, target: 2.70, entryZone: { bottom: 2.40, top: 2.50 },
          riskRewardAtAsk: 1.67, operational: false, entryStatus: 'NOT_EVALUATED', feesIncluded: false, slippageIncluded: false },
      } }] };
      render(<RadarPanel />);
      await screen.findByText(/Oferta de venda observada: 2\.4500/);
      expect(screen.getByText(/A cotação pode mudar imediatamente/)).toBeInTheDocument();
      expect(screen.getByText(/RR bruto no ask observado: 1\.67/)).toBeInTheDocument();
      act(() => { vi.advanceTimersByTime(1500); });
      expect(screen.queryByText(/Oferta de venda observada/)).not.toBeInTheDocument();
      expect(screen.queryByText(/RR bruto no ask observado/)).not.toBeInTheDocument();
      expect(screen.getByText(/Cotação indisponível ou vencida/)).toBeInTheDocument();
      expect(screen.getByText('Gatilho técnico observado')).toBeInTheDocument();
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  });

  it('ignora cotacao de outro ativo mesmo se o gatilho for valido', async () => {
    const original = spotRadarAsset();
    const now = Date.now();
    activePayload = { assets: [{ ...original, triggerObservation: {
      status: 'TECHNICAL_TRIGGER_OBSERVED', opportunityId: original.opportunityId, detectionSnapshotId: 'first-xrp',
      movementSnapshotId: 'snapshot-1', identity: original.movementObservation.identity, direction: 'LONG',
      triggerTimeframe: '5m', triggerClosedAt: now - 20_000, validUntil: now + 30_000,
      mode: 'FULL', operational: false, entryStatus: 'NOT_EVALUATED', quote: {
        status: 'QUOTE_OBSERVED', opportunityId: original.opportunityId, detectionSnapshotId: 'first-xrp',
        movementSnapshotId: 'snapshot-1', identity: { ...original.movementObservation.identity, symbol: 'ETH/USDT' },
        bid: 2.44, ask: 2.45, eventAt: now - 500, receivedAt: now - 100,
        validUntil: now + 1000, operational: false, entryStatus: 'NOT_EVALUATED',
      },
    } }] };
    render(<RadarPanel />);
    await screen.findByText('Gatilho técnico observado');
    expect(screen.queryByText(/Oferta de venda observada/)).not.toBeInTheDocument();
    expect(screen.getByText(/Cotação indisponível ou vencida/)).toBeInTheDocument();
  });

  it('reavalia validade ao retornar para a aba mesmo se o timer atrasar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const original = spotRadarAsset();
      const now = Date.now();
      activePayload = { assets: [{ ...original, triggerObservation: {
        status: 'TECHNICAL_TRIGGER_OBSERVED', opportunityId: original.opportunityId, detectionSnapshotId: 'first-xrp',
        movementSnapshotId: 'snapshot-1', identity: original.movementObservation.identity, direction: 'LONG',
        triggerTimeframe: '5m', triggerClosedAt: now - 20_000, validUntil: now + 1000,
        mode: 'FULL', operational: false, entryStatus: 'NOT_EVALUATED',
      } }] };
      render(<RadarPanel />);
      await screen.findByText('Gatilho técnico observado');
      vi.setSystemTime(now + 2000);
      fireEvent(document, new Event('visibilitychange'));
      expect(screen.queryByText('Gatilho técnico observado')).not.toBeInTheDocument();
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  });

  it.each(['expired', 'other-snapshot', 'other-direction', 'operational', 'future-market', 'older-trigger', 'overextended-validity'])('nao mostra gatilho invalido: %s', async (kind) => {
    const original = spotRadarAsset();
    const trigger = { status: 'TECHNICAL_TRIGGER_OBSERVED', opportunityId: original.opportunityId,
      detectionSnapshotId: 'first-xrp', movementSnapshotId: 'snapshot-1', identity: original.movementObservation.identity,
      direction: 'LONG', triggerTimeframe: '5m', triggerClosedAt: Date.now() - 20_000, validUntil: Date.now() + 30_000,
      mode: 'FULL', operational: false, entryStatus: 'NOT_EVALUATED' };
    if (kind === 'expired') trigger.validUntil = Date.now() - 1;
    if (kind === 'other-snapshot') trigger.movementSnapshotId = 'outro';
    if (kind === 'other-direction') trigger.direction = 'SHORT';
    if (kind === 'operational') trigger.operational = true;
    if (kind === 'older-trigger') trigger.triggerClosedAt = original.movementObservation.lastClosedAt - 1;
    if (kind === 'overextended-validity') trigger.validUntil = Date.now() + 24 * 60 * 60_000;
    if (kind === 'future-market') original.marketType = 'futures';
    activePayload = { assets: [{ ...original, triggerObservation: trigger }] };
    render(<RadarPanel />);
    await screen.findByText('XRP');
    expect(screen.queryByText('Gatilho técnico observado')).not.toBeInTheDocument();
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

    expect(screen.getAllByText("Confirmação inicial").length).toBeGreaterThan(0);
    expect(screen.getByText("Confirmação inicial; não é uma entrada completa")).toBeInTheDocument();
    expect(screen.getAllByText("Aguardar confirmação").length).toBeGreaterThan(0);
    expect(screen.queryByText("Exposição reduzida")).not.toBeInTheDocument();
    expect(screen.queryByText(/Scout pronto|Entrada pequena: 30%/)).not.toBeInTheDocument();
    expect(screen.queryByText("Ainda nao entrar")).not.toBeInTheDocument();
  });

  it('nao sugere exposicao quando scout e candidato mas decisao oficial bloqueia', async () => {
    const asset = scoutFormationPayload.assets[0];
    activePayload = { assets: [{ ...asset, watcherState: 'SCOUT_READY', data: { decisionAuthority: {
      officialDecisionStatus: 'BLOCKED', officialDecisionExecutable: false, effectiveExecutionAuthorization: 'NOT_EVALUATED'
    } }, executionPlan: { ...asset.executionPlan, state: 'SCOUT_READY', scoutReady: true, positionSizeMultiplier: 0.3 } }] };
    render(<RadarPanel />);
    await screen.findByText('BTC');
    expect(screen.queryByText(/Considere apenas exposição reduzida/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Exposição reduzida$/i)).not.toBeInTheDocument();
    expect(screen.getByText('Timing da entrada · horizonte específico não informado')).toBeInTheDocument();
    expect(screen.getByText(/Tipo de setup:/)).toBeInTheDocument();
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

    fireEvent.click(screen.getByRole("tab", { name: /Vendas em observação/i }));
    expect(await screen.findByText("DOGE")).toBeInTheDocument();
    expect(screen.queryByText("SOL")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Maior volume/i }));
    const volumeCards = screen.getAllByRole("button", { name: /Analisar gráfico de/i });
    expect(volumeCards.map((card) => card.getAttribute("aria-label"))).toEqual([
      "Analisar gráfico de ETH",
      "Analisar gráfico de DOGE",
      "Analisar gráfico de SOL",
    ]);
    expect(screen.getByText(/Volume alto, sozinho, nao confirma entrada/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Tendencia forte/i }));
    expect(await screen.findByText("SOL")).toBeInTheDocument();
    expect(screen.queryByText("ETH")).not.toBeInTheDocument();
  });
});
