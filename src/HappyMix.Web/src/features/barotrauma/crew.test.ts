import { expect, it } from 'vitest';
import type { CrewJob, CrewPage, CrewRolesPage } from '@/api/generated';
import { crewFor, everyWish, jobs, picked, planned, playersOf, rolesInput, wishesOf, withJobs } from './crew';

const person = (userId: string, ...mine: CrewJob[]) => ({ userId, jobs: mine });

it('keeps the order in which jobs were picked, and no more than allowed', () => {
  expect(picked([], 'engineer', 3)).toEqual(['engineer']);
  expect(picked(['engineer', 'captain'], 'mechanic', 3)).toEqual(['engineer', 'captain', 'mechanic']);
  expect(picked(['engineer', 'captain', 'mechanic'], 'assistant', 3)).toBeNull();
  expect(picked(['engineer', 'captain'], 'engineer', 3)).toEqual(['captain']);
});

it('shows a choice at once, in the place where the person was', () => {
  const page: CrewPage = { jobs: [], people: [person('1', 'captain'), person('2', 'engineer')], mine: [], mostJobs: 3 };
  expect(withJobs('1', ['mechanic'])(page).people).toEqual([person('1', 'mechanic'), person('2', 'engineer')]);
  expect(withJobs('3', ['mechanic'])(page).people.at(-1)).toEqual(person('3', 'mechanic'));
  expect(withJobs('1', [])(page)).toMatchObject({ mine: [], people: [person('2', 'engineer')] });
});

it('tells who plays a job and who can stand in', () => {
  const people = [person('1', 'captain', 'engineer'), person('2', 'engineer')];
  expect(playersOf(people, 'engineer')).toEqual({ first: ['2'], spare: ['1'] });
});

it('fills as many posts as it can, and then goes by what people like', () => {
  const two = crewFor([person('1', 'captain'), person('2', 'captain', 'engineer')]);
  expect(two.missing).toEqual(['mechanic', 'securityOfficer', 'medicalDoctor']);
  expect(two.crew.find(({ job }) => job === 'engineer')?.people).toEqual(['2']);
  // The first two have to move for everybody to fit.
  const chain = crewFor([
    person('1', 'captain', 'engineer'),
    person('2', 'captain', 'mechanic'),
    person('3', 'captain'),
    person('4', 'medicalDoctor', 'securityOfficer'),
    person('5', 'medicalDoctor'),
  ]);
  expect(chain.missing).toEqual([]);
  // Nobody has to leave a job they like when that fills nothing.
  const same = crewFor([person('1', 'captain', 'assistant'), person('2', 'captain', 'assistant')]);
  expect(same.crew.find(({ job }) => job === 'captain')?.people).toEqual(['1', '2']);
  expect(crewFor([]).missing).toHaveLength(5);
});

it('is quick for a big crew', () => {
  const people = Array.from({ length: 200 }, (_, at) => person(`${at}`, ...jobs.slice(at % 4, (at % 4) + 3)));
  expect(crewFor(people).missing).toEqual([]);
});

const page: CrewRolesPage = {
  canManage: true,
  jobs: jobs.map((job) => ({
    job,
    roleId: job === 'captain' ? '10' : null,
    made: job === 'captain',
    color: '#ffffff',
  })),
  choices: ['10', '11'].map((id) => ({ id, name: `Role ${id}`, color: null, channels: 0, people: 0 })),
};

it('says what saving roles would do', () => {
  const start = wishesOf(page, (job) => job);
  expect(planned(page, start)).toMatchObject({ changed: false, wrong: false });
  const swapped = { ...start, captain: { role: '11', name: '' }, engineer: { role: 'new', name: ' Sparks ' } };
  expect(planned(page, swapped)).toEqual({
    changed: true,
    make: ['Sparks'],
    use: ['Role 11'],
    stop: ['Role 10'],
    canDelete: true,
    wrong: false,
  });
  expect(rolesInput(swapped, true).jobs.slice(0, 3)).toEqual([
    { job: 'captain', roleId: '11', newName: null },
    { job: 'engineer', roleId: null, newName: 'Sparks' },
    { job: 'mechanic', roleId: null, newName: null },
  ]);
  // Moved to another job, a role isn't dropped; for two jobs at once it can't be.
  expect(planned(page, { ...start, captain: start.engineer, engineer: start.captain }).stop).toEqual([]);
  expect(planned(page, { ...start, engineer: start.captain }).wrong).toBe(true);
  expect(planned(page, { ...start, engineer: { role: 'new', name: ' ' } }).wrong).toBe(true);
});

it('makes roles only for the jobs without one', () => {
  const all = everyWish(
    wishesOf(page, (job) => job),
    'new',
    page,
  );
  expect(all.captain.role).toBe('10');
  expect(planned(page, all).make).toHaveLength(5);
  expect(planned(page, everyWish(all, 'off', page))).toMatchObject({ make: [], stop: ['Role 10'] });
});
