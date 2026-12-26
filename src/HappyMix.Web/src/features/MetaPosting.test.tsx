import { screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import type { MetaPostsPage } from '@/api/generated';
import { serverQueries } from '@/api/queries';
import { renderInServer } from '@/test/render';
import { MetaPosting } from './MetaPosting';

const page: MetaPostsPage = {
  posts: {
    schedule: 'weekly',
    channelId: '5',
    day: 'sunday',
    hour: 18,
    count: 5,
    rank: 'all',
    patch: 'current',
    sort: 'winRate',
    minPickRate: 0,
  },
  lastPostedAt: null,
  byRole: false,
  channels: [{ id: '5', name: 'dota' }],
  counts: [3, 5],
  minPickRates: [0, 1],
};

test('posts once a week on any day, Sunday too', async () => {
  await renderInServer(<MetaPosting />, (queries) => queries.setQueryData(serverQueries('1').metaPosts.queryKey, page));
  const day = screen.getByRole('combobox', { name: 'Day' });
  expect(day).toHaveDisplayValue('Sunday');
  expect(within(day).getAllByRole('option')).toHaveLength(7);
  expect(within(day).getAllByRole('option')[0]).toHaveTextContent('Monday');
});
