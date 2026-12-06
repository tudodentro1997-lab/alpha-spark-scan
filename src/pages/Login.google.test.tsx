import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loginWithGoogle: vi.fn(),
  navigate: vi.fn(),
  toast: vi.fn(),
  useAuth: vi.fn(),
}));

vi.mock("@/context/AuthContext", () => ({ useAuth: mocks.useAuth }));
vi.mock("react-router-dom", async importOriginal => ({
  ...(await importOriginal<typeof import("react-router-dom")>()),
  useNavigate: () => mocks.navigate,
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock("@/components/TechWorldMap", () => ({ TechWorldMap: () => null }));

import Login from "./Login";

describe("web Google login page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loginWithGoogle.mockResolvedValue(undefined);
    mocks.useAuth.mockReturnValue({
      loginWithEmail: vi.fn(),
      registerWithEmail: vi.fn(),
      verifyEmailCode: vi.fn(),
      loginWithGoogle: mocks.loginWithGoogle,
      isAuthenticated: false,
    });
  });

  it("starts Google login and navigates only after the auth flow succeeds", async () => {
    render(<Login />);
    fireEvent.click(screen.getByRole("button", { name: /Continuar com Google/i }));

    await waitFor(() => expect(mocks.loginWithGoogle).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/"));
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Sucesso!" }));
  });

  it("shows the authorized-domain error and stays on login when OAuth is rejected", async () => {
    mocks.loginWithGoogle.mockRejectedValueOnce(new Error("Este endereço ainda não está autorizado para login Google."));
    render(<Login />);
    fireEvent.click(screen.getByRole("button", { name: /Continuar com Google/i }));

    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({
      variant: "destructive",
      title: "Erro no Google",
      description: expect.stringMatching(/endereço ainda não está autorizado/i),
    })));
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("shows a sanitized backend failure and does not navigate", async () => {
    mocks.loginWithGoogle.mockRejectedValueOnce(new Error("Login Google conectado, mas não foi possível autenticar no servidor. Tente novamente."));
    render(<Login />);
    fireEvent.click(screen.getByRole("button", { name: /Continuar com Google/i }));

    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({
      variant: "destructive",
      title: "Erro no Google",
      description: expect.stringMatching(/não foi possível autenticar no servidor/i),
    })));
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
});
