import { describe, expect, it } from "vitest";
import { isNativeGoogleCredentialUnavailable, isSocialPasswordLoginError } from "./auth-login-flow";

describe("auth login flow helpers", () => {
  it("identifies accounts that need a password setup flow", () => {
    expect(isSocialPasswordLoginError(new Error("Este usuário usa login social."))).toBe(true);
    expect(isSocialPasswordLoginError(new Error("Credenciais inválidas."))).toBe(false);
  });

  it("identifies the Android Credential Manager no-credential failure", () => {
    expect(isNativeGoogleCredentialUnavailable(new Error("No credentials available"))).toBe(true);
    expect(isNativeGoogleCredentialUnavailable(new Error("The user cancelled the sign-in"))).toBe(false);
  });
});
