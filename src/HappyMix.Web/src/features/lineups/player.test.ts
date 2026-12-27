import { expect, test, vi } from 'vitest';
import { shownAt, talk } from './player';

test('a video goes to its moment once it has started, and gets its sound once it plays', () => {
  const [tell, at] = [vi.fn(), vi.fn()];
  const player = talk(41, tell, at);
  player.hear('[tea-sdk]ready');
  player.hear(null);
  expect(tell).not.toHaveBeenCalled();
  player.hear({ type: 'onPlayerReady' });
  expect(tell).toHaveBeenLastCalledWith('seekTo', 41);
  player.hear({ type: 'onStateChange', value: 1 });
  player.hear({ type: 'onStateChange', value: 1 });
  expect(tell.mock.calls).toEqual([['seekTo', 41], ['unMute']]);
  player.hear({ type: 'onCurrentTime', value: { currentTime: 41.6, duration: 78 } });
  player.hear({ type: 'onCurrentTime' });
  expect(at.mock.calls).toEqual([[41]]);
});

test('a moment chosen before the start is gone to at the start', () => {
  const tell = vi.fn();
  const player = talk(null, tell, () => {});
  expect(player.go(12)).toBe(false);
  player.hear({ type: 'onPlayerReady' });
  expect(player.go(30)).toBe(true);
  expect(tell.mock.calls).toEqual([['seekTo', 12], ['seekTo', 30], ['play']]);
});

test('the lineup shown is the last one that has started', () => {
  const lineups = [{ startsAt: 4 }, { startsAt: 41 }, { startsAt: null }];
  expect([undefined, 0, 4, 40, 70].map((now) => shownAt(lineups, now)?.startsAt)).toEqual([
    undefined,
    undefined,
    4,
    4,
    41,
  ]);
});
