import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startPollingLoop } from "./polling";
describe("bounded polling", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it("does not overlap slow requests", async () => {
    let finish!: () => void;
    const task = vi.fn(() => new Promise<void>(r => { finish = r; }));
    const stop = startPollingLoop(task, 10000, () => false);
    await vi.advanceTimersByTimeAsync(60000);
    expect(task).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(10000);
    expect(task).toHaveBeenCalledTimes(2);
    stop(); finish();
  });
  it("pauses hidden panels and resumes without a catch-up burst", async () => {
    let paused = true;
    const task = vi.fn(async () => true);
    const stop = startPollingLoop(task, 10000, () => paused);
    await vi.advanceTimersByTimeAsync(60000);
    expect(task).not.toHaveBeenCalled();
    paused = false;
    await vi.advanceTimersByTimeAsync(10000);
    expect(task).toHaveBeenCalledTimes(1); stop();
  });
  it("backs off after failures and resets after recovery", async () => {
    const task = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const stop = startPollingLoop(task, 10000, () => false);
    await vi.advanceTimersByTimeAsync(19999); expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1); expect(task).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10000); expect(task).toHaveBeenCalledTimes(3); stop();
  });
  it("stops scheduling when disposed during an in-flight request", async () => {
    let finish!: () => void;
    const task = vi.fn(() => new Promise<void>(r => { finish = r; }));
    const stop = startPollingLoop(task, 10000, () => false);
    stop(); finish(); await vi.advanceTimersByTimeAsync(60000);
    expect(task).toHaveBeenCalledTimes(1);
  });
});
