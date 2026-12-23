import { expect, it, vi } from 'vitest';

vi.mock('expo/fetch', () => ({ fetch: vi.fn() }));
vi.mock('react-native', () => ({ AppState: {} }));

const { createReader } = await import('../src/live');

it('reads events that arrive in pieces and skips pings', () => {
  const events: unknown[] = [];
  const read = createReader((event) => events.push(event));
  read('retry: 3000\nevent: hello\nda');
  read('ta: v1\n\n: ping\n\nevent: refresh\ndata: polls\n');
  expect(events).toEqual([{ event: 'hello', data: 'v1' }]);
  read('\n');
  expect(events[1]).toEqual({ event: 'refresh', data: 'polls' });
});
