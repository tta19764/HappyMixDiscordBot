import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import type { PhasmoMap, PlanFloor } from '@/api/generated';
import { counted, draw, findMaps, floorsOf, mainFloor, marksOf, place, traitsOf } from './plan';

const maps: PhasmoMap[] = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../../HappyMix.Application/Phasmophobia/maps.en.json'), 'utf8'),
);
const map = (id: string) => maps.find((item) => item.id === id) as PhasmoMap;
const layout = (id: string, part = 0) => map(id).layouts[part] as PhasmoMap['layouts'][number];

test('rooms get their outline and the largest rectangle inside', () => {
  const floor: PlanFloor = { level: 1, rows: ['AAB', 'A=B'], rooms: { A: 'Hall', B: 'Bath' }, area: null };
  const { rooms, view, stairs } = draw(floor);
  expect(rooms[0]).toMatchObject({ path: 'M0 0L2 0L2 1L1 1L1 2L0 2Z', open: true });
  expect(rooms[1]).toMatchObject({ path: 'M2 0L3 0L3 2L2 2Z', inside: { x: 2, y: 0, width: 1, height: 2 } });
  expect(view).toEqual({ x: 0, y: 0, width: 3, height: 2 });
  expect(stairs).toBe('M1 1.25h1M1 1.75h1');
});

test('a room around another one has a hole', () => {
  const [ring] = draw({ level: 1, rows: ['AAA', 'ABA', 'AAA'], rooms: { A: 'Ring', B: 'Core' }, area: null }).rooms;
  expect(ring?.path.match(/M/g)).toHaveLength(2);
});

test('a restricted version shows only its part of the plan', () => {
  const second = layout('prison', 2);
  const floors = floorsOf(map('prison'), second);
  expect(floors.map(({ level }) => level)).toEqual([2, 1]);
  const upper = draw(floors[0] as PlanFloor, second.open);
  expect(upper.rooms.find(({ name }) => name === 'A Block Top Left')?.open).toBe(false);
  expect(upper.view.x).toBeGreaterThan(0);
  expect(floorsOf(map('prison'), layout('prison', 1))).toHaveLength(1);
  expect(mainFloor(map('maple-lodge'), layout('maple-lodge'))?.area).toBeUndefined();
});

test('marks and names stay inside every room of every map', () => {
  for (const { plans, layouts } of maps)
    for (const plan of plans)
      for (const room of draw(plan).rooms)
        for (const unit of [11, 24, 60]) {
          const marks = marksOf(layouts[0] as PhasmoMap['layouts'][number], room.name, [
            'fuse',
            'exit',
            'hiding',
            'cursed',
          ]);
          const placed = place(room, marks, unit);
          expect(placed.marks).toHaveLength(marks.length);
          const { x, y, width, height } = room.inside;
          for (const line of placed.lines) {
            expect(line.y).toBeGreaterThan(y * unit);
            expect(line.y).toBeLessThan((y + height) * unit);
          }
          if (unit > 11)
            for (const mark of placed.marks) {
              expect(mark.x).toBeGreaterThanOrEqual(x * unit);
              expect(mark.x + mark.width).toBeLessThanOrEqual((x + width) * unit);
              expect(mark.y + mark.size).toBeLessThanOrEqual((y + height) * unit);
            }
        }
});

test('a name shows once the room is large enough', () => {
  const kitchen = draw(map('tanglewood').plans[0] as PlanFloor).rooms.find(({ name }) => name === 'Kitchen');
  if (!kitchen) throw new Error('No kitchen');
  expect(place(kitchen, [], 8).lines).toHaveLength(0);
  expect(place(kitchen, [], 30).lines.map(({ text }) => text)).toEqual(['Kitchen']);
});

test('rooms know what is special about them', () => {
  expect(traitsOf(map('grafton'), layout('grafton'), 'Attic')).toEqual(['Ph_Room_Dim', 'Ph_Room_Unheated']);
  expect(counted(['Hall', 'Bath', 'Hall'])).toEqual([
    { room: 'Hall', count: 2 },
    { room: 'Bath', count: 1 },
  ]);
});

test('maps are found by name, room and any size they can have', () => {
  const ids = (text: string, size = '') => findMaps(maps, text, size).map(({ id }) => id);
  expect(ids('grafton')).toEqual(['grafton']);
  expect(ids('morgue')).toEqual(['sunny-meadows']);
  expect(ids('', 'large')).toEqual(['brownstone', 'sunny-meadows']);
  expect(ids('', 'small')).toContain('prison');
});
