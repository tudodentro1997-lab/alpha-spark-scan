import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MobileBottomNav } from "./MobileBottomNav";

vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key === "home" ? "Início" : key }) }));

describe("MobileBottomNav", () => {
  it("exposes the five decision-first destinations with touch targets", () => {
    const onTabChange = vi.fn();
    render(<MobileBottomNav activeTab="overview" onTabChange={onTabChange} />);

    expect(screen.getByRole("button", { name: "Início" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sinais" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Radar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Operações" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Perfil" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Radar" }));
    expect(onTabChange).toHaveBeenCalledWith("nexus");
  });

  it("uses a filled active destination for the home presentations", () => {
    const { rerender } = render(<MobileBottomNav activeTab="overview" onTabChange={vi.fn()} visualMode="macro" />);
    expect(screen.getByRole("button", { name: "Início" })).toHaveClass("bg-white");
    rerender(<MobileBottomNav activeTab="overview" onTabChange={vi.fn()} visualMode="feed" />);
    expect(screen.getByRole("button", { name: "Início" })).toHaveClass("bg-[linear-gradient(180deg,#FFE39A,#E7BB59)]");
  });
});
