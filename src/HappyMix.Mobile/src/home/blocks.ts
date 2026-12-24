/** The blocks of Home; the member puts them in order. */
export const blocks = [
  'yours',
  'needs',
  'happening',
  'next',
  'groups',
  'week',
  'voice',
  'soundpad',
  'free',
  'clips',
] as const;
export type Block = (typeof blocks)[number];
export const isBlock = (key: string): key is Block => blocks.some((block) => block === key);
