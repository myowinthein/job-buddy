// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  registerDevelopmentServerAvailability,
  watchDevelopmentServer,
} from './serverAvailability';

const addListener = vi.fn();
const sendMessage = vi.fn();
const fetchMock = vi.fn<typeof fetch>();
const stops: (() => void)[] = [];
type Listener = (
  message: { action: string },
  sender: chrome.runtime.MessageSender,
  respond: (available: boolean) => void,
) => true | undefined;

function requestAvailability() {
  const listener = addListener.mock.calls[0][0] as Listener;
  return new Promise<boolean>((resolve) => {
    listener({ action: 'JB_DEV_SERVER_AVAILABLE' }, { id: 'dev-job-buddy' }, resolve);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  vi.resetAllMocks();
  vi.stubGlobal('__DEV_SERVER_ORIGIN__', 'ws://127.0.0.1:5173');
  vi.stubGlobal('chrome', {
    runtime: { id: 'dev-job-buddy', onMessage: { addListener }, sendMessage },
  });
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockResolvedValue(new Response(null, { status: 503 }));
  sendMessage.mockResolvedValue(false);
});

afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('background availability checks', () => {
  it('shares concurrent and staggered tab checks, then detects a stopped server', async () => {
    let finish!: (response: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    registerDevelopmentServerAvailability();
    const first = requestAvailability();
    const second = requestAvailability();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:5173/@vite/client',
      expect.objectContaining({ method: 'HEAD' }),
    );
    finish(new Response(null, { status: 200 }));
    expect(await Promise.all([first, second])).toEqual([true, true]);

    await vi.advanceTimersByTimeAsync(1000);
    expect(await requestAvailability()).toBe(true);
    expect(fetchMock).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1000);
    expect(await requestAvailability()).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('backs off failed checks across tabs, caps retries and resets after recovery', async () => {
    registerDevelopmentServerAvailability();
    fetchMock.mockRejectedValueOnce(new TypeError('Connection refused'));
    expect(await requestAvailability()).toBe(false);
    let attempts = 1;
    for (const interval of [2000, 4000, 8000, 16_000, 30_000, 30_000]) {
      await vi.advanceTimersByTimeAsync(interval - 1);
      expect(await requestAvailability()).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(attempts);
      await vi.advanceTimersByTimeAsync(1);
      expect(await requestAvailability()).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(++attempts);
    }

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await requestAvailability()).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(++attempts);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await requestAvailability()).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(++attempts);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await requestAvailability()).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(++attempts);
  });

  it('does not let another extension trigger a localhost probe', () => {
    registerDevelopmentServerAvailability();
    const respond = vi.fn();
    const listener = addListener.mock.calls[0][0] as Listener;
    expect(
      listener({ action: 'JB_DEV_SERVER_AVAILABLE' }, { id: 'another-extension' }, respond),
    ).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(respond).not.toHaveBeenCalled();
  });

  it('registers no probe outside a WXT development build', () => {
    vi.stubGlobal('__DEV_SERVER_ORIGIN__', undefined);
    registerDevelopmentServerAvailability();
    expect(addListener).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('page visibility and cleanup', () => {
  it('pauses hidden pages and updates Quick Fill availability when visible again', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const onChange = vi.fn();
    const stop = watchDevelopmentServer(onChange);
    stops.push(stop);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sendMessage).not.toHaveBeenCalled();

    sendMessage.mockResolvedValue(true);
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(sendMessage).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenLastCalledWith(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(sendMessage).toHaveBeenCalledTimes(2);

    visibility.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sendMessage).toHaveBeenCalledTimes(2);
    sendMessage.mockResolvedValue(false);
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(sendMessage).toHaveBeenCalledTimes(3);
    expect(onChange).toHaveBeenLastCalledWith(false);
    stop();
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sendMessage).toHaveBeenCalledTimes(3);
  });

  it('ignores an in-flight response after its page watcher is disposed', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    let finish!: (available: boolean) => void;
    sendMessage.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const onChange = vi.fn();
    const stop = watchDevelopmentServer(onChange);
    stops.push(stop);
    stop();
    finish(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onChange).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenCalledOnce();
  });
});
