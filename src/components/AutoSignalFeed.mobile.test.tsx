import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutoSignalFeed } from "./AutoSignalFeed";

const { fetchAutoSignalFeed } = vi.hoisted(() => ({
  fetchAutoSignalFeed: vi.fn(),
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
  authApi: { toggleAutoSignals: vi.fn(), unlockSignal: vi.fn() },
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
  });

  afterEach(() => cleanup());

  it("renders Simple first, expands Pro, and persists the preference", async () => {
    fetchAutoSignalFeed.mockResolvedValue(feed);
    const { unmount } = render(<AutoSignalFeed market="spot" isAdmin={false} isAuthenticated />);
    await waitFor(() => expect(screen.getByText("BTC/USDT")).toBeInTheDocument());
    expect(screen.queryByText("Evidências técnicas")).not.toBeInTheDocument();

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
    expect(screen.getByText("Carregando último ciclo do Autoscan...")).toBeInTheDocument();
    resolveFeed?.({ ...feed, signals: [], watchlist: [], tierCounts: { elite: 0, highConfidence: 0, aggressiveRadar: 0 } });
    await waitFor(() => expect(screen.getByText(/Nenhuma entrada Elite/)).toBeInTheDocument());

    cleanup();
    fetchAutoSignalFeed.mockRejectedValue(new Error("Falha de rede"));
    render(<AutoSignalFeed market="spot" isAdmin={false} isAuthenticated />);
    await waitFor(() => expect(screen.getByText("Falha de rede")).toBeInTheDocument());
  });
});
