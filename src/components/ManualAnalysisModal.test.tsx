import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ManualAnalysisModal } from "./ManualAnalysisModal";

describe("ManualAnalysisModal", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("labels progress as illustrative and completes from the real data state", async () => {
    const onComplete = vi.fn();

    render(
      <ManualAnalysisModal
        isOpen
        symbol="BTC"
        isDataLoaded
        speed="fast"
        onComplete={onComplete}
      />
    );

    expect(screen.getByText(/progresso ilustrativo/i)).toBeInTheDocument();
    expect(screen.getByText("PRONTOS")).toBeInTheDocument();
    expect(screen.queryByText(/confian/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/op\/s/i)).not.toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });

    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
