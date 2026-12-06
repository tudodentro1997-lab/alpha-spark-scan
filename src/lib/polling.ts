export function startPollingLoop(
  task: () => Promise<boolean | void>,
  intervalMs: number,
  isPaused: () => boolean = () => document.hidden,
) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let delay = intervalMs;
  const run = async () => {
    if (stopped) return;
    if (!isPaused()) {
      try { delay = await task() === false ? Math.min(delay * 2, 60000) : intervalMs; }
      catch { delay = Math.min(delay * 2, 60000); }
    }
    if (!stopped) timer = setTimeout(run, delay);
  };
  void run();
  return () => { stopped = true; if (timer) clearTimeout(timer); };
}
