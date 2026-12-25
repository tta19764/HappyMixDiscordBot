import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { pack, unpack } from '../src/kept';

const filled = () => {
  const queries = new QueryClient();
  queries.setQueryData(['server', '1', 'people'], new Map([['7', { id: '7', name: 'Ann' }]]));
  queries.setQueryData(['server', '1', 'groups', 'list'], { groups: ['a'] });
  queries.setQueryData(['server', '1', 'logs', 'x'], ['secret line']);
  queries.setQueryData(['push'], { on: true });
  return queries;
};
const opened = (text: string, version = '5', now = Date.now()) => {
  const queries = new QueryClient();
  unpack(queries, text, version, now);
  return queries;
};

describe('what the app keeps while it is closed', () => {
  it('shows the last screens at once and asks for the present state', () => {
    const queries = opened(pack(filled(), '5'));
    expect(queries.getQueryData<Map<string, unknown>>(['server', '1', 'people'])?.get('7')).toEqual({
      id: '7',
      name: 'Ann',
    });
    expect(queries.getQueryData(['server', '1', 'groups', 'list'])).toEqual({ groups: ['a'] });
    for (const query of queries.getQueryCache().getAll()) expect(query.isStaleByTime(Infinity)).toBe(true);
  });

  it('leaves out logs and what belongs to this phone', () => {
    const queries = opened(pack(filled(), '5'));
    expect(queries.getQueryCache().getAll()).toHaveLength(2);
  });

  it('starts empty after an update and after a week', () => {
    const text = pack(filled(), '5');
    expect(opened(text, '6').getQueryCache().getAll()).toEqual([]);
    expect(
      opened(text, '5', Date.now() + 8 * 86_400_000)
        .getQueryCache()
        .getAll(),
    ).toEqual([]);
  });

  it('keeps the newest answers when there are too many', () => {
    const queries = new QueryClient();
    queries.setQueryData(['server', '1', 'old'], 'x'.repeat(900_000), { updatedAt: 1 });
    queries.setQueryData(['server', '1', 'new'], 'y'.repeat(900_000), { updatedAt: 2 });
    expect(
      opened(pack(queries, '5'))
        .getQueryCache()
        .getAll()
        .map((query) => query.queryKey[2]),
    ).toEqual(['new']);
  });
});
