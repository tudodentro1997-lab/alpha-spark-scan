import { afterEach, describe, expect, it, vi } from "vitest";
import {
  beginAuthDiagnosticAttempt,
  getAuthDiagnosticCode,
  recordAuthDiagnostic,
  sanitizeAuthDiagnosticCode,
} from "./auth-diagnostics";

describe("opt-in Google auth diagnostics", () => {
  const originalUrl = window.location.href;

  afterEach(() => {
    window.history.replaceState({}, "", originalUrl);
    vi.restoreAllMocks();
  });

  it("stays silent unless the diagnostic query flag is enabled", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const attemptId = beginAuthDiagnosticAttempt("web");

    expect(attemptId).toBeNull();
    expect(info).not.toHaveBeenCalled();
  });

  it("correlates stages while logging only allowlisted codes and transport metadata", () => {
    window.history.replaceState({}, "", "/login?androsAuthDiag=1");
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const attemptId = beginAuthDiagnosticAttempt("web");

    recordAuthDiagnostic(attemptId, "google_post_response", {
      status: 503,
      code: "AUTH_PROVIDER_UNAVAILABLE",
      requestId: "req-12345678",
    });
    recordAuthDiagnostic(attemptId, "auth_me_response", { status: 200 });

    expect(attemptId).toBeTruthy();
    expect(info).toHaveBeenCalledTimes(3);
    expect(info.mock.calls[1][1]).toEqual(expect.objectContaining({
      attemptId,
      stage: "google_post_response",
      status: 503,
      code: "AUTH_PROVIDER_UNAVAILABLE",
      requestId: "req-12345678",
    }));
    expect(info.mock.calls[2][1]).toEqual(expect.objectContaining({
      attemptId,
      stage: "auth_me_response",
      status: 200,
    }));
    expect(JSON.stringify(info.mock.calls)).not.toMatch(/token|email|secret|password/i);
  });

  it("reduces unknown error values to a safe code", () => {
    expect(sanitizeAuthDiagnosticCode("private@example.com")).toBe("OTHER");
    expect(getAuthDiagnosticCode({ code: "auth/unauthorized-domain", message: "private@example.com" }))
      .toBe("auth/unauthorized-domain");
  });
});
