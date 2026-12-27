import type { Lineup } from '@/api/generated';

/** Where TikTok's player comes from, and so where its messages do. */
export const tikTok = 'https://www.tiktok.com';

/** Whether the video can go to a moment by itself. Instagram's player can't, and an unknown video has none. */
export const jumps = ({ provider, embedUrl }: Lineup) => provider === 'tikTok' && embedUrl !== null;

/** The player's address; one that starts by itself is muted until it is told otherwise. */
export const playerUrl = (embedUrl: string, starts: boolean) =>
  starts ? embedUrl.replace('autoplay=0', 'autoplay=1') : embedUrl;

/** What the player understands. */
export const order = (type: string, value?: number) => ({ type, value, 'x-tiktok-player': true });

/**
 * Talks with TikTok's player (https://developers.tiktok.com/doc/embed-player). It says which second it is at and goes to
 * another one when told, but only after the video has started; sound can be turned on only once it plays.
 */
export function talk(
  /** Where to go as soon as the video has started. */
  first: number | null,
  tell: (type: string, value?: number) => void,
  at: (second: number) => void,
) {
  let wanted = first;
  let ready = false;
  let loud = false;
  return {
    ready: () => ready,
    hear(data: unknown) {
      const { type, value } = (data ?? {}) as { type?: string; value?: unknown };
      if (type === 'onPlayerReady') {
        ready = true;
        if (wanted !== null) tell('seekTo', wanted);
      }
      if (type === 'onStateChange' && value === 1 && !loud) {
        loud = true;
        tell('unMute');
      }
      const second = (value as { currentTime?: number } | undefined)?.currentTime;
      if (type === 'onCurrentTime' && Number.isFinite(second)) at(Math.floor(second as number));
    },
    /** False when the video has to be started first; it goes there then. */
    go(second: number) {
      if (!ready) {
        wanted = second;
        return false;
      }
      tell('seekTo', second);
      tell('play');
      return true;
    },
  };
}

/** The lineup the video shows at a second. */
export const shownAt = <Item extends Pick<Lineup, 'startsAt'>>(lineups: Item[], now: number | undefined) =>
  now === undefined ? undefined : lineups.findLast(({ startsAt }) => startsAt !== null && startsAt <= now);

/** What saves a lineup with another time and changes nothing else. */
export const timed = ({ map, side, kind, landing, throwFrom }: Lineup, startsAt: number) => ({
  map,
  side,
  kind,
  landing: landing ?? '',
  throwFrom,
  startsAt,
});
