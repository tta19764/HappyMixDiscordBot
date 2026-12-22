import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { expect, test } from 'vitest';
import { renew } from './renew';

test('a change made during the first load is shown', async () => {
  const cache = new QueryClient();
  const queryKey = ['votes'];
  let saved = 'old';
  let answer = () => {};
  let loads = 0;
  const observer = new QueryObserver(cache, {
    queryKey,
    queryFn: async () => {
      const read = saved;
      if (++loads === 1) await new Promise<void>((resolve) => (answer = resolve));
      return read;
    },
  });
  const stop = observer.subscribe(() => {});
  saved = 'new';
  const done = renew(cache, queryKey);
  answer();
  await done;
  expect(cache.getQueryData(queryKey)).toBe('new');
  expect(loads).toBe(2);
  stop();
});
