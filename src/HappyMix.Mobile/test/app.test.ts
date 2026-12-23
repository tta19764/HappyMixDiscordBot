import { describe, expect, it } from 'vitest';
import { createFormat } from '../src/format';
import { readSite, toBase64Url } from '../src/site';
import { createText, pluralForm } from '../src/text';

describe('the site address', () => {
  it.each([
    ['happymix.example.com', 'https://happymix.example.com'],
    [' https://happymix.example.com/app/servers/1 ', 'https://happymix.example.com'],
    ['http://10.0.2.2:5190', 'http://10.0.2.2:5190'],
  ])('reads %s', (typed, site) => expect(readSite(typed)).toBe(site));

  it.each([
    '',
    'http://happymix.example.com',
    'ftp://happymix.example.com',
    'https://me:secret@example.com',
    'https://',
  ])('refuses %s', (typed) => expect(readSite(typed)).toBeNull());
});

it('writes base64 for addresses', () => expect(toBase64Url('a+b/c==')).toBe('a-b_c'));

describe('texts', () => {
  it('has the same plural forms as Intl', () => {
    for (const language of ['en', 'uk', 'ru'] as const) {
      const rules = new Intl.PluralRules(language);
      for (let count = 0; count <= 125; count++)
        expect([language, count, pluralForm(language, count)]).toEqual([language, count, rules.select(count)]);
    }
  });

  it('fills in values', () => {
    expect(createText('en')('Ev_GoingOf', 2, 5)).toBe('2 of 5 going');
    expect(createText('en').count('Next_PeopleGoing', 3)).toBe('3 going');
  });
});

it('shows days and times in the time zone of the server', () => {
  const format = createFormat(createText('en'), 'Europe/Kyiv');
  const now = new Date('2026-12-23T21:30:00Z');
  expect(format.time('2026-12-23T22:05:00Z')).toBe('00:05');
  expect(format.day('2026-12-23T22:05:00Z', now)).toBe('Tomorrow');
  expect(format.dateOf('2026-12-23T22:05:00Z')).toBe('2026-12-24');
  expect(format.hourNow(now)).toBe(23);
});
