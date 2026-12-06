import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutoSignalFeed } from "./AutoSignalFeed";

const { fetchAutoSignalFeed, toggleAutoSignals } = vi.hoisted(() => ({
  fetchAutoSignalFeed: vi.fn(),
  toggleAutoSignals: vi.fn(),
}));

vi.mock("@/lib/exchange-hub-api", () => ({
  fetchAutoSignalFeed,
  fetchNexusRadarDetection: vi.fn(),
}));

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    user: { email: "trader@example.com", plano: "pro", autoSignalsEnabled: true, creditBalance: 50 },
    refreshProfile: vi.fn(async () => undefined),
  }),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/lib/auth-api", () => ({
  authApi: { toggleAutoSignals, unlockSignal: vi.fn() },
}));

const feed = {
  market: "spot",
  mode: "safe",
  intervalMinutes: 15,
  status: "ACTIVE",
  refreshing: false,
  generatedAt: "2026-08-05T12:00:00.000Z",
  nextRunAt: "2026-08-05T12:15:00.000Z",
  analyzed: 1,
  routeSize: 1,
  universe: 10,
  candidates: 1,
  published: 1,
  watching: 1,
  signals: [{
    id: "signal-1", symbol: "BTC/USDT", market: "spot", direction: "LONG", directionLabel: "LONG", stage: "SETUP", readyToTrade: false,
    score: 78, setup: "PULLBACK_LONG", timeframe: "15m", entry: 64200, entryLow: 64200, entryHigh: 64450, stopLoss: 63700, takeProfit1: 65400,
    takeProfit2: null, takeProfit3: null, riskReward: 2.4, invalidation: "Perder suporte", reason: "Aguardando BOS", detectedAt: "2026-08-05T12:00:00.000Z",
  }],
  watchlist: [],
  tierCounts: { elite: 0, highConfidence: 1, aggressiveRadar: 0 },
};

describe("AutoSignalFeed mobile experience", () => {
  beforeEach(() => {
    localStorage.clear();
    fetchAutoSignalFeed.mockReset();
    toggleAutoSignals.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => cleanup());

  it("renders Simple first, expands Pro, and persists the preference", async () => {
    fetchAutoSignalFeed.mockResolvedValue(feed);
    const { unmount } = render(<AutoSignalFeed market="spot" isAdmin={false} isAuthenticated />);
    await waitFor(() => expect(screen.getByText("BTC/USDT")).toBeInTheDocument());
    expect(screen.queryByText("Evidências técnicas")).not.toBeInTheDocument();

    const settingsSummary = document.querySelector(".andros-auto-config > summary");
    expect(settingsSummary).not.toBeNull();
    fireEvent.click(settingsSummary!);
    fireEvent.click(screen.getByRole("button", { name: "Pro" }));
    expect(localStorage.getItem("andros_signal_presentation_mode_v1")).toBe('"PRO"');
    unmount();

    render(<AutoSignalFeed market="spot" isAdmin={false} isAuthenticated />);
    await waitFor(() => expect(screen.getByText("Modo Pro")).toBeInTheDocument());
  });

  it("covers loading, error and empty states", async () => {
    let resolveFeed: ((value: unknown) => void) | undefined;
    fetchAutoSignalFeed.mockImplementation(() => new Promise((resolve) => { resolveFeed = resolve; }));
    render(<AutoSignalFeed market="spot" isAdmin={false} isAuthenticated />);
    expect(screen.getByText("Carregando último ciclo")).toBeInTheDocument();
    resolveFeed?.({ ...feed, signals: [], watchlist: [], tierCounts: { elite: 0, highConfidence: 0, aggressiveRadar: 0 } });
    await waitFor(() => expect(screen.getByText("Nenhuma entrada validada neste ciclo.")).toBeInTheDocument());

    cleanup();
    fetchAutoSignalFeed.mockRejectedValue(new Error("Falha de rede"));
    render(<AutoSignalFeed market="spot" isAdmin={false} isAuthenticated />);
    await waitFor(() => expect(screen.getByText("Falha de rede")).toBeInTheDocument());
  });

  it.each([
    ['DATABASE_WRITE_FAILED', 'Registro do ciclo incompleto; os dados podem estar desatualizados.'],
    ['SCANNER_FAILED', 'A última varredura falhou; resultados anteriores não devem ser tratados como atuais.'],
    ['DATA_IDENTITY_MISMATCH', 'A identidade dos dados não corresponde ao mercado solicitado.'],
  ])('warns about %s without turning a setup into execution', async (status, warning) => {
    fetchAutoSignalFeed.mockResolvedValue({ ...feed, status });
    render(<AutoSignalFeed market="spot" isAdmin={false} isAuthenticated />);
    expect(await screen.findByText(warning)).toBeInTheDocument();
    expect(screen.getByText('AGUARDANDO CONFIRMAÇÃO')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /executar/i })).not.toBeInTheDocument();
  });

  it("separa sinais ativos, observação e histórico sem criar registros encerrados", async () => {
    fetchAutoSignalFeed.mockResolvedValue({ ...feed, watchlist: [{ ...feed.signals[0], id: "watch-1", symbol: "ETH/USDT" }] });
    render(<AutoSignalFeed market="spot" isAdmin={false} isAuthenticated />);

    expect(await screen.findByText("BTC/USDT")).toBeInTheDocument();
    expect(document.querySelector('[aria-label="Resumo do monitoramento"]')?.lastElementChild).toHaveTextContent("Prioritários1");
    fireEvent.click(screen.getByRole("tab", { name: /Em Observação/ }));
    expect(await screen.findByText("ETH/USDT")).toBeInTheDocument();
    expect(screen.queryByText("BTC/USDT")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Histórico/ }));
    expect(screen.getByText("Sem histórico recente")).toBeInTheDocument();
    expect(screen.getByText(/não como operações encerradas/)).toBeInTheDocument();
  });

  it('informa revalidação mesmo quando o plano está protegido', async () => {
    fetchAutoSignalFeed.mockResolvedValue({ ...feed, signals: [], watchlist: [{ ...feed.signals[0], id: 'revalidate-1',
      readyToTrade: false, revalidationRequired: true, isLocked: true }] });
    render(<AutoSignalFeed market="spot" isAdmin={false} isAuthenticated />);
    await screen.findByText('Nenhuma entrada validada neste ciclo.');
    fireEvent.click(screen.getByRole('tab', { name: /Em Observação/ }));
    expect(await screen.findByText('É necessária uma nova análise antes de agir.')).toBeInTheDocument();
  });

  it("mostra o estado vazio operacional pedido quando não há sinais nem setups", async () => {
    fetchAutoSignalFeed.mockResolvedValue({ ...feed, signals: [], watchlist: [] });
    render(<AutoSignalFeed market="spot" isAdmin={false} isAuthenticated />);
    expect(await screen.findByText("Nenhuma entrada validada neste ciclo.")).toBeInTheDocument();
  });

  it("mantém a chave conectada ao endpoint existente de ativação", async () => {
    fetchAutoSignalFeed.mockResolvedValue(feed);
    render(<AutoSignalFeed market="spot" isAdmin={false} isAuthenticated />);

    fireEvent.click(await screen.findByRole("switch", { name: "Desativar sinais automáticos" }));
    await waitFor(() => expect(toggleAutoSignals).toHaveBeenCalledWith(false));
  });
});
