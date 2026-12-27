import { expect, test } from '@playwright/test';
import { app, fits, shot, signIn } from './helpers';

const page = `${app}/games/dota-2/event`;

test.beforeEach(async ({ page: tab }) => {
  // The guide goes away after the event, but its test stays.
  await tab.clock.setFixedTime(new Date('2026-12-27T12:00:00Z'));
});

test('the guide tells about the event and remembers the stages of a run', async ({ page: tab }) => {
  await signIn(tab);
  await tab.goto(`${app}/games/dota-2`);
  await tab.getByRole('link', { name: 'Event guide' }).click();
  await expect(tab.getByRole('heading', { name: 'Dark Carnival: Cosmic Chaos' })).toBeVisible();
  await expect(tab.getByText('On now')).toBeVisible();
  await expect(tab.getByText('Get backstage')).toBeVisible();
  expect(await fits(tab)).toBe(true);
  await shot(tab, 'event-about');

  await tab.getByRole('button', { name: 'Stages', exact: true }).click();
  await expect(tab.getByRole('heading', { name: 'Stage 1-1' })).toBeVisible();
  await tab.getByRole('button', { name: "There's Bubble Brewing" }).click();
  await expect(tab.getByText('Kill the ones who shoot first')).toBeVisible();
  await tab.getByRole('button', { name: 'Stage passed', exact: true }).click();
  await expect(tab.getByRole('heading', { name: 'Stage 1-2' })).toBeVisible();
  await expect(tab.getByText('1 of 15 stages')).toBeVisible();
  expect(await fits(tab)).toBe(true);
  await shot(tab, 'event-stages');

  await tab.reload();
  await expect(tab.getByText('1 of 15 stages')).toBeVisible();
  await tab.getByRole('searchbox', { name: 'Find an arena, an enemy or a boss' }).fill('gaoler');
  await tab.getByRole('button', { name: /Jailhouse Croak/ }).click();
  await expect(tab.getByRole('heading', { name: 'Stage 3-2' })).toBeVisible();
  await tab.getByRole('button', { name: 'New run' }).click();
  await expect(tab.getByText('1 of 15 stages')).toHaveCount(0);
});

test('a hero’s build, its price and what is bought', async ({ page: tab }) => {
  await signIn(tab);
  await tab.goto(page);
  await tab.getByRole('button', { name: 'Item builds' }).click();
  await tab.getByRole('searchbox', { name: 'Find a hero or an item' }).fill('snip');
  await tab.getByRole('button', { name: 'Sniper' }).click();
  await expect(tab.getByRole('heading', { name: 'Sniper' })).toBeVisible();
  await tab.getByRole('button', { name: 'Puppet King' }).click();
  const treads = tab.getByRole('listitem').filter({ hasText: 'Like Power Treads' });
  await expect(treads).toContainText('5,400');
  await treads.getByRole('button', { name: 'Bought: Treads of Ermacor' }).click();
  await expect(treads.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  expect(await fits(tab)).toBe(true);
  await shot(tab, 'event-builds');
  await tab.reload();
  await expect(treads.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  await tab.getByRole('searchbox', { name: 'Find a hero or an item' }).fill('nobody');
  await expect(tab.getByText('No heroes fit')).toBeVisible();
});

test('the tab doubts old facts and then goes away by itself', async ({ page: tab }) => {
  await signIn(tab, 'max', 'uk');
  await tab.clock.setFixedTime(new Date('2027-03-01T12:00:00Z'));
  await tab.goto(page);
  await expect(tab.getByText('Можливо, скінчилася')).toBeVisible();
  expect(await fits(tab)).toBe(true);
  await tab.clock.setFixedTime(new Date('2027-08-01T12:00:00Z'));
  await tab.goto(`${app}/games/dota-2`);
  await expect(tab.getByRole('heading', { name: 'Dota 2', level: 1 })).toBeVisible();
  await expect(tab.getByRole('link', { name: 'Гайд події' })).toHaveCount(0);
});
