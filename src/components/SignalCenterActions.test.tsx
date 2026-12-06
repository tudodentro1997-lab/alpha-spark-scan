import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SignalCenterActions } from "./SignalCenterActions";

describe("SignalCenterActions", () => {
  it("opens one existing analysis panel at a time and does not keep scan selected", () => {
    const onScan = vi.fn();
    render(
      <SignalCenterActions
        isScanning={false}
        onScan={onScan}
        manualPanel={<form role="form" aria-label="Busca manual">Busca manual existente</form>}
        printPanel={<section aria-label="Upload de print">Upload existente</section>}
      />,
    );

    expect(screen.getByRole("button", { name: /varredura de mercado/i })).toHaveClass("is-featured");
    expect(screen.getByRole("button", { name: /varredura de mercado/i })).not.toHaveAttribute("aria-expanded");
    fireEvent.click(screen.getByRole("button", { name: /análise manual/i }));
    expect(screen.getByRole("button", { name: /varredura de mercado/i })).not.toHaveClass("is-featured");
    expect(screen.getByText("Busca manual existente")).toBeVisible();
    expect(screen.getByRole("button", { name: /análise manual/i })).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(screen.getByRole("button", { name: /análise por print/i }));
    expect(screen.getByRole("form", { name: "Busca manual", hidden: true })).not.toBeVisible();
    expect(screen.getByRole("region", { name: "Upload de print" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: /varredura de mercado/i }));
    expect(onScan).toHaveBeenCalledOnce();
    expect(screen.getByRole("region", { name: "Upload de print" })).toBeVisible();
    expect(screen.getByRole("button", { name: /varredura de mercado/i })).not.toHaveAttribute("aria-expanded");
  });

  it("prevents duplicate scan requests while the real scan is running", () => {
    const onScan = vi.fn();
    render(
      <SignalCenterActions
        isScanning
        onScan={onScan}
        manualPanel={<div />}
        printPanel={<div />}
      />,
    );

    expect(screen.getByRole("button", { name: /varredura em andamento/i })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /varredura em andamento/i }));
    expect(onScan).not.toHaveBeenCalled();
  });
});
