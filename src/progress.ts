export function runProgress(ms: number, onProgress: (value: number) => void, alive: () => boolean) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const duration = reduced ? 200 : ms;
  const started = performance.now();

  return new Promise<void>((resolve) => {
    const step = (now: number) => {
      if (!alive()) {
        resolve();
        return;
      }
      const t = Math.min(1, (now - started) / duration);
      const eased = 1 - (1 - t) ** 3;
      onProgress(Math.round(eased * 100));
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}
