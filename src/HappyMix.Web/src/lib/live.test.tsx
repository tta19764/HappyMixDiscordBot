import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useLive } from './live';
import { renew } from './renew';

vi.mock('./renew', () => ({ renew: vi.fn() }));

let source: EventTarget;
class Stream extends EventTarget {
  constructor() {
    super();
    source = this;
  }
  close() {}
}
const tell = (type: string, data: string) => source.dispatchEvent(new MessageEvent(type, { data }));

const cache = new QueryClient();
const parts = () => vi.mocked(renew).mock.calls.map(([, key]) => key.slice(-1)[0]);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('EventSource', Stream);
  renderHook(() => useLive('1'), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={cache}>{children}</QueryClientProvider>
    ),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.mocked(renew).mockClear();
});

it('loads a part once when several messages name it', () => {
  tell('refresh', 'soundpad');
  tell('refresh', 'soundpad');
  tell('refresh', 'something new');
  vi.advanceTimersByTime(50);
  expect(parts()).toEqual(['soundpad', 'soundpad']);
  expect(renew).toHaveBeenCalledTimes(2);
});

it('waits while a change of one’s own is on its way', () => {
  const sending = vi.spyOn(cache, 'isMutating').mockReturnValue(1);
  tell('refresh', 'news');
  vi.advanceTimersByTime(1000);
  expect(renew).not.toHaveBeenCalled();
  sending.mockReturnValue(0);
  vi.advanceTimersByTime(200);
  expect(parts()).toEqual(['news']);
  sending.mockRestore();
});

it('loads everything again after it was cut off', () => {
  tell('hello', 'v1');
  vi.advanceTimersByTime(50);
  expect(renew).not.toHaveBeenCalled();
  tell('hello', 'v1');
  vi.advanceTimersByTime(50);
  expect(renew).toHaveBeenCalledTimes(1);
});
