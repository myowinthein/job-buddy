// WXT replaces this with the configured server origin, including test ports.
declare const __DEV_SERVER_ORIGIN__: string;

const SERVER_CHECK_INTERVAL = 2000;
const SERVER_CHECK_MAX_INTERVAL = 30_000;
const SERVER_CHECK_TIMEOUT = 1500;
const SERVER_STATUS_MESSAGE = 'JB_DEV_SERVER_AVAILABLE';

export function registerDevelopmentServerAvailability(): void {
  if (typeof __DEV_SERVER_ORIGIN__ !== 'string') return;
  const url = new URL('/@vite/client', __DEV_SERVER_ORIGIN__.replace(/^ws/, 'http')).href;
  let pending: Promise<boolean> | undefined;
  let available = false;
  let nextCheckAt = 0;
  let retryInterval = SERVER_CHECK_INTERVAL;
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.action !== SERVER_STATUS_MESSAGE || sender.id !== chrome.runtime.id) return;
    // Share results across tabs, including staggered requests after a failed check.
    // Only this worker contacts localhost; job pages never make network probes.
    if (!pending && Date.now() >= nextCheckAt) {
      pending = fetch(url, {
        method: 'HEAD',
        cache: 'no-store',
        signal: AbortSignal.timeout(SERVER_CHECK_TIMEOUT),
      })
        .then((response) => response.ok)
        .catch(() => false)
        .then((next) => {
          available = next;
          nextCheckAt = Date.now() + (next ? SERVER_CHECK_INTERVAL : retryInterval);
          retryInterval = next
            ? SERVER_CHECK_INTERVAL
            : Math.min(retryInterval * 2, SERVER_CHECK_MAX_INTERVAL);
          return next;
        })
        .finally(() => {
          pending = undefined;
        });
    }
    void (pending ?? Promise.resolve(available)).then(respond);
    return true;
  });
}

export function watchDevelopmentServer(onChange: (available: boolean) => void): () => void {
  let stopped = false;
  let checking = false;
  let available = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  const check = async () => {
    if (stopped || checking || document.visibilityState !== 'visible') return;
    checking = true;
    let next = false;
    try {
      next = (await chrome.runtime.sendMessage({ action: SERVER_STATUS_MESSAGE })) === true;
    } catch {
      // Worker shutdown and extension reload both hide stale development controls.
    } finally {
      checking = false;
    }
    if (stopped || next === available) return;
    available = next;
    onChange(next);
  };
  const visibility = () => {
    clearInterval(timer);
    timer = undefined;
    if (stopped || document.visibilityState !== 'visible') return;
    void check();
    timer = setInterval(() => void check(), SERVER_CHECK_INTERVAL);
  };
  document.addEventListener('visibilitychange', visibility);
  visibility();
  return () => {
    stopped = true;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', visibility);
  };
}
