import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import type { PhasmoMap, PlanFloor } from '@/api/generated';
import { counted, draw, findMaps, floorsOf, mainFloor, marksOf, place, placeStairs, traitsOf, wayOf } from './plan';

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
  expect(view).toEqual({ x: -0.15, y: -0.15, width: 3.3, height: 2.3 });
  expect(stairs).toMatchObject([
    { path: 'M1 1L2 1L2 2L1 2Z', steps: 'M1.33 1v1M1.67 1v1', inside: { x: 1, y: 1, width: 1, height: 1 }, open: true },
  ]);
});

test('stairs are inside the walls, unless they are outside', () => {
  const rows = ['A==B', 'C==C'];
  const house = draw({ level: 1, rows, rooms: { A: 'Hall', B: 'Bath', C: 'Kitchen' }, area: null });
  expect(house.stairs).toHaveLength(1);
  expect(house.walls).toBe('M0 0L4 0L4 2L0 2Z');
  const camp = draw({ level: 1, rows: ['A=B'], rooms: { A: 'Picnic Area', B: 'Pier' }, area: null });
  expect(camp.walls).toBe('');
  expect(camp.stairs).toHaveLength(1);
});

test('a stairwell looks like stairs and holds nothing that its sign would hide', () => {
  const stairwells = maps.flatMap(({ id, plans, layouts }) =>
    plans.flatMap((plan) => draw(plan).stairs.flatMap(({ room }) => (room ? [{ id, room, layouts }] : []))),
  );
  expect(stairwells).toHaveLength(7);
  for (const { room, layouts } of stairwells)
    for (const part of layouts) expect(marksOf(part, room, ['fuse', 'exit', 'hiding', 'cursed'])).toEqual([]);
});

test('steps lie across the way, also around a corner', () => {
  const floor: PlanFloor = { level: 1, rows: ['A=', 'A=', '=='], rooms: { A: 'Hall' }, area: null };
  const [flight] = draw(floor).stairs;
  expect(flight?.steps.match(/h1/g)).toHaveLength(8);
  expect(flight?.steps.match(/v1/g)).toHaveLength(2);
});

test('stairs say where they go when the floors leave no doubt', () => {
  const ways = (id: string) => Object.fromEntries(map(id).plans.map((plan) => [plan.level, wayOf(map(id), plan)]));
  expect(ways('tanglewood')).toEqual({ 0: 'up', 1: 'down' });
  expect(ways('edgefield')).toEqual({ 0: 'up', 1: 'both', 2: 'down' });
});

test('the sign and the name of stairs stay inside of them', () => {
  for (const { plans } of maps)
    for (const plan of plans)
      for (const flight of draw(plan).stairs)
        for (const unit of [16, 30, 60]) {
          const { x, y, size, lines } = placeStairs(flight, 'Лестница вверх', unit);
          const { inside } = flight;
          expect(x).toBeGreaterThanOrEqual(inside.x * unit);
          expect(y).toBeGreaterThanOrEqual(inside.y * unit);
          expect(x + size).toBeLessThanOrEqual((inside.x + inside.width) * unit);
          for (const line of lines) expect(line.y).toBeLessThan((inside.y + inside.height) * unit);
        }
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
