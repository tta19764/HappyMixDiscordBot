import type { UseQueryOptions } from '@tanstack/react-query';
import type { FC } from 'react';
import type { ServerQueries } from '@/api/queries';
import { ClipsBlock, FreeBlock, GroupsBlock, NextBlock, VoiceBlock, WeekBlock } from './blocks';
import { HappeningBlock } from './HappeningBlock';
import { NeedsBlock } from './NeedsBlock';
import { listNeeds } from './needs';
import { SoundpadBlock } from './SoundpadBlock';
import { availableItems } from './words';
import { YoursStrip } from './YoursStrip';

export interface BlockProps<T> {
  data: T;
  hidden: ReadonlySet<string>;
}

interface Block {
  /** Across the page, or in the wide or narrow column. */
  area: 'full' | 'main' | 'side';
  // biome-ignore lint/suspicious/noExplicitAny: "block" below checks that a block's query and component agree.
  query: (queries: ServerQueries) => UseQueryOptions<any, Error, any, any>;
  // biome-ignore lint/suspicious/noExplicitAny: as above.
  isEmpty: (data: any, hidden: ReadonlySet<string>) => boolean;
  // biome-ignore lint/suspicious/noExplicitAny: as above.
  Component: FC<BlockProps<any>>;
  /** The height to keep while it loads. */
  height: string;
}

type HomeQuery = {
  [Key in Exclude<keyof ServerQueries, 'key'>]: ServerQueries[Key] extends (...args: never) => unknown ? never : Key;
}[Exclude<keyof ServerQueries, 'key'>];

const block = <
  K extends HomeQuery,
  T = Awaited<ReturnType<Extract<ServerQueries[K]['queryFn'], (...args: never) => unknown>>>,
>(
  area: Block['area'],
  query: K,
  height: string,
  Component: FC<BlockProps<T>>,
  isEmpty: (data: T, hidden: ReadonlySet<string>) => boolean,
): Block => ({ area, query: (queries) => queries[query] as never, isEmpty, Component, height });

/** Every block of Home. A block with nothing to show isn't shown. */
export const blocks: Record<string, Block> = {
  yours: block('full', 'yours', 'h-26', YoursStrip, (data, hidden) =>
    availableItems(data).every((item) => hidden.has(`yours:${item}`)),
  ),
  needs: block('full', 'needs', 'h-58', NeedsBlock, (data) => listNeeds(data).length === 0),
  happening: block(
    'full',
    'happening',
    'h-46',
    HappeningBlock,
    (data) => data.live.length + data.episodes.length + data.titles.length + data.birthdays.length === 0,
  ),
  next: block('main', 'next', 'h-65', NextBlock, (data) => data.events.length + data.matches.length === 0),
  groups: block('main', 'groups', 'h-31', GroupsBlock, () => false),
  week: block('main', 'week', 'h-41', WeekBlock, (data) => data.length === 0),
  voice: block('side', 'voice', 'h-31', VoiceBlock, (data) => data.length === 0),
  soundpad: block('side', 'soundpad', 'h-60', SoundpadBlock, (data) => data.sounds.length === 0),
  free: block('side', 'free', 'h-57', FreeBlock, (data) => data.people.length === 0),
  clips: block('full', 'clips', 'h-51', ClipsBlock, (data) => data.length === 0),
};
