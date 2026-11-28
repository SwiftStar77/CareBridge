/**
 * Background-Tab-Resilient Web Worker Ticker
 * Uses an inline Blob Web Worker so Chrome does not throttle the 4-second
 * due-dose check and continuous chime pulse when the user switches tabs.
 * Falls back gracefully to setInterval in environments without Worker/Blob URLs.
 */

export function createWorkerTicker(
  intervalMs: number,
  onTick: () => void
): () => void {
  if (
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    try {
      const workerCode = `
        let timer = null;
        self.onmessage = function(e) {
          if (e.data && e.data.type === 'START') {
            if (timer !== null) clearInterval(timer);
            timer = setInterval(function() { self.postMessage('TICK'); }, e.data.intervalMs);
          } else if (e.data && e.data.type === 'STOP') {
            if (timer !== null) clearInterval(timer);
            timer = null;
          }
        };
      `;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      const blobUrl = URL.createObjectURL(blob);
      const worker = new Worker(blobUrl);

      worker.onmessage = () => {
        onTick();
      };
      worker.postMessage({ type: 'START', intervalMs });

      return () => {
        try {
          worker.postMessage({ type: 'STOP' });
          worker.terminate();
          URL.revokeObjectURL(blobUrl);
        } catch {
          // Ignore cleanup errors
        }
      };
    } catch {
      // Fall through to setInterval fallback
    }
  }

  const id = setInterval(onTick, intervalMs);
  return () => {
    clearInterval(id);
  };
}
