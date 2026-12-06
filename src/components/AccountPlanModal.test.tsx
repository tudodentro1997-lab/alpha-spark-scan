import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getWallet: vi.fn(),
  useAuth: vi.fn(),
}));

vi.mock("@/lib/auth-api", () => ({ authApi: { getWallet: mocks.getWallet } }));
vi.mock("@/context/AuthContext", () => ({ useAuth: mocks.useAuth }));
vi.mock("@/components/PersonalNexusSetup", () => ({
  PersonalNexusHistory: () => null,
  PersonalNexusSetup: () => null,
}));

import { AccountPlanModal } from "./AccountPlanModal";

describe("AccountPlanModal logout", () => {
  const logout = vi.fn();
  const onClose = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getWallet.mockResolvedValue({
      plan: "free",
      balance: { total: 0, dailyCredits: 0, monthlyCredits: 0, purchasedCredits: 0 },
      featureCosts: {},
      transactions: [],
    });
    mocks.useAuth.mockReturnValue({ user: { email: "fixture@example.test" }, isAuthenticated: true, isAdmin: false, refreshProfile: vi.fn(), logout });
    logout.mockResolvedValue(undefined);
  });

  it("shows an account logout action and closes the profile after starting the existing logout flow", async () => {
    render(<AccountPlanModal open onClose={onClose} onOpenPricing={vi.fn()} />);

    const logoutButton = await screen.findByRole("button", { name: "Sair da conta" });
    fireEvent.click(logoutButton);
    fireEvent.click(logoutButton);

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps logout visible while the account balance is loading", async () => {
    mocks.getWallet.mockReturnValue(new Promise(() => {}));
    render(<AccountPlanModal open onClose={onClose} onOpenPricing={vi.fn()} />);

    await screen.findByText("Carregando sua conta");
    expect(screen.getByRole("button", { name: "Sair da conta" })).toBeInTheDocument();
  });

  it("does not show logout when no authenticated session exists", async () => {
    mocks.useAuth.mockReturnValue({ user: null, isAuthenticated: false, isAdmin: false, refreshProfile: vi.fn(), logout });
    render(<AccountPlanModal open onClose={onClose} onOpenPricing={vi.fn()} />);

    await screen.findByText("Plano atual");
    expect(screen.queryByRole("button", { name: "Sair da conta" })).not.toBeInTheDocument();
  });
});
