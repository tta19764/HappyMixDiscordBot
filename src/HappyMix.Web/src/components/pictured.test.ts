import { expect, test } from 'vitest';
import { brandOf, mapOf, roleOf, votesOnMaps } from './pictured';

test('a map has one picture, however a service writes it', () => {
  expect(['Dust II', 'Dust2', 'de_dust2', 'Dust 2'].map(mapOf)).toEqual(['dust2', 'dust2', 'dust2', 'dust2']);
  expect([mapOf('Mirage'), mapOf('Office'), mapOf(null)]).toEqual(['mirage', undefined, undefined]);
});

test('only a vote with several maps is about maps', () => {
  expect(votesOnMaps([{ label: 'Mirage' }, { label: 'Nuke' }, { label: 'Other' }])).toBe(true);
  expect(votesOnMaps([{ label: 'Train' }, { label: 'Bus' }])).toBe(false);
});

test('a service is known by its name and its address', () => {
  expect(brandOf('https://www.twitch.tv/navi')).toBe('twitch');
  expect(brandOf('https://youtu.be/abc')).toBe('youtube');
  expect(brandOf('https://player.kick.com/a')).toBe('kick');
  expect(brandOf('TikTok with Max')).toBe('tiktok');
  // A word inside another one, or in the path, isn't the service.
  expect(brandOf('Kickboxing')).toBeUndefined();
  expect(brandOf('https://example.com/twitch')).toBeUndefined();
});

test('a role has the picture of its game', () => {
  expect([roleOf('4'), roleOf('safe'), roleOf('MIDDLE'), roleOf('coach'), roleOf(null)]).toEqual([
    'pos4',
    'pos1',
    'middle',
    undefined,
    undefined,
  ]);
});
