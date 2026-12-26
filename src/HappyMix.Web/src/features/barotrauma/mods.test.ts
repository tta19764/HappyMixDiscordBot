import { expect, it } from 'vitest';
import type { ModRow, ModsPage } from '@/api/generated';
import {
  addedText,
  compared,
  everything,
  idsInFile,
  inOrder,
  isFiltered,
  moved,
  readiness,
  shownMods,
  sizeText,
  withOwned,
  withVote,
} from './mods';

const mod = (id: string, more: Partial<ModRow> = {}): ModRow => ({
  id,
  title: `Mod ${id}`,
  about: '',
  picture: null,
  author: null,
  authorId: null,
  size: 1024,
  updatedAt: null,
  tags: [],
  needs: [],
  gone: false,
  addedBy: '1',
  for: [],
  against: [],
  owners: [],
  notes: [],
  canRemove: true,
  ...more,
});
const page: ModsPage = {
  lists: [],
  mods: [
    mod('100001', { owners: ['1', '2'], tags: ['Submarine'] }),
    mod('100002', { owners: ['2'], against: ['3'], author: 'Regalis' }),
    mod('100003', { owners: ['1', '2', '3'] }),
  ],
  people: ['1', '2', '3'],
  collection: null,
  me: '1',
  mostMods: 200,
};
const ids = (mods: ModRow[]) => mods.map(({ id }) => id);
const t = ((key: string, ...values: unknown[]) => [key, ...values].join(' ')) as never;

it('shows what someone is missing', () => {
  expect(ids(shownMods(page, everything))).toHaveLength(3);
  expect(ids(shownMods(page, { ...everything, show: 'mine' }))).toEqual(['100002']);
  expect(ids(shownMods(page, { ...everything, show: 'others' }))).toEqual(['100001', '100002']);
  expect(ids(shownMods(page, { ...everything, show: 'against' }))).toEqual(['100002']);
  expect(ids(shownMods(page, { ...everything, person: '3' }))).toEqual(['100001', '100002']);
  expect(ids(shownMods(page, { ...everything, find: ' submarine mod' }))).toEqual(['100001']);
  expect(ids(shownMods(page, { ...everything, find: 'REGALIS' }))).toEqual(['100002']);
  expect(isFiltered(everything)).toBe(false);
  expect(isFiltered({ ...everything, person: '3' })).toBe(true);
  expect(readiness(page)).toEqual([
    { id: '2', missing: 0 },
    { id: '1', missing: 1 },
    { id: '3', missing: 2 },
  ]);
});

it('reads the game’s own files', () => {
  const settings = `<package path="C:/Users/me/AppData/Local/Daedalic Entertainment GmbH/Barotrauma/WorkshopMods/Installed/100001/filelist.xml" />
    <package path="LocalMods/Mine/filelist.xml" /><package path="x\\WorkshopMods\\Installed\\100009\\filelist.xml" />`;
  expect(idsInFile(settings)).toEqual(['100001', '100009']);
  expect(idsInFile('<mods name="1"><Vanilla /><Workshop name="A 123456789" id="100003" /></mods>')).toEqual(['100003']);
  expect(compared(page, ['100001', '100009'])).toEqual({ have: ['100001'], haveNot: ['100002', '100003'] });
});

it('changes the page before the server answers', () => {
  const voted = withVote('100002', true)(page);
  expect(voted.mods[1]?.for).toEqual(['1']);
  expect(withVote('100002', false)(voted).mods[1]).toMatchObject({ for: [], against: ['3', '1'] });
  expect(withVote('100002', null)(voted).mods[1]?.for).toEqual([]);
  const owned = withOwned(['100001', '100002'], ['100003'])(page);
  expect(owned.mods.map(({ owners }) => owners.includes('1'))).toEqual([true, true, false]);
  expect(owned.mods[0]?.owners).toHaveLength(2);
  expect(moved(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
  expect(ids(inOrder(['100003', '100001', '100002'])(page).mods)).toEqual(['100003', '100001', '100002']);
});

it('says how big it is and what was added', () => {
  const size = (bytes: number) => sizeText(t, bytes, String);
  expect(size(140241)).toBe('Baro_SizeKb 137');
  expect(size(201959356)).toBe('Baro_SizeMb 193');
  expect(size(5 * 1024 * 1024)).toBe('Baro_SizeMb 5');
  expect(size(3.44 * 1024 ** 3)).toBe('Baro_SizeGb 3.4');
  expect(addedText(t, { added: 2, already: 0, wrong: 1, left: 0 })).toBe('Baro_ModAdded 2 · Baro_ModWrong 1');
});
