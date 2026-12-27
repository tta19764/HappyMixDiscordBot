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
  await tab.getByRole('button', { name: 'Builds', exact: true }).click();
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

test('the best pick for the teammates, then the hero’s souvenirs', async ({ page: tab }) => {
  await signIn(tab);
  await tab.goto(page);
  await tab.getByRole('button', { name: 'Team', exact: true }).click();
  const picks = tab.getByRole('list', { name: 'Who to take' }).getByRole('listitem');
  await expect(picks).toHaveCount(6);
  for (const name of ['Axe', 'Sniper', 'Dazzle']) await tab.getByRole('button', { name, exact: true }).click();
  await expect(tab.getByText('The team has a front line, attacks and spells.')).toBeVisible();
  await expect(picks.first()).toContainText('with Axe:');
  await expect(tab.getByRole('button', { name: 'Lina', exact: true })).toBeDisabled();
  await tab.getByRole('button', { name: 'Take Sniper away' }).click();
  await expect(tab.getByText('The team has nobody for: Attacks')).toBeVisible();
  await tab.getByLabel('Only heroes I have').check();
  await expect(picks.first()).toBeVisible();
  expect(await fits(tab)).toBe(true);
  await shot(tab, 'event-team');

  await tab.getByRole('button', { name: 'Souvenirs', exact: true }).click();
  await tab.getByLabel('Whose souvenirs').selectOption('axe');
  await tab.getByRole('searchbox', { name: 'Find a souvenir or what it does' }).fill('rotor');
  await tab.getByRole('button', { name: 'I have it: Raging Rotor' }).click();
  await expect(tab.getByRole('button', { name: 'I have it: Raging Rotor' })).toHaveAttribute('aria-pressed', 'true');
  await tab.getByRole('searchbox').fill('');
  expect(await fits(tab)).toBe(true);
  await shot(tab, 'event-souvenirs');
});

test('Cogs become upgrades, and those change the hero', async ({ page: tab }) => {
  await signIn(tab);
  await tab.goto(page);
  await tab.getByRole('button', { name: 'Cogs', exact: true }).click();
  await tab.getByRole('combobox', { name: /^Hero/ }).selectOption('axe');
  await tab.getByLabel('Cogs I have spent or can spend on points').fill('290');
  await expect(tab.getByText('Enough for 10 points')).toBeVisible();
  await tab.getByRole('button', { name: 'Spend like players of Axe' }).click();
  await expect(tab.getByText('10 points · 290 Cogs')).toBeVisible();
  await tab.getByRole('button', { name: 'Take all back' }).click();
  await tab.getByRole('button', { name: 'Resources, Step 8: +1 life at the start and room for one more' }).click();
  await expect(tab.getByText('This plan needs')).toBeVisible();
  await tab.getByRole('button', { name: 'I have it: Axe' }).click();
  expect(await fits(tab)).toBe(true);
  await shot(tab, 'event-cogs');

  await tab.getByRole('button', { name: 'My hero', exact: true }).click();
  const line = (name: string) => tab.locator('dl > div').filter({ has: tab.getByText(name, { exact: true }) });
  await expect(line('Health')).toContainText('709+9');
  await expect(line('Lives at the start')).toContainText('4+2');
  await tab.getByLabel('Add a souvenir').selectOption('old_pebble');
  await tab.getByRole('button', { name: 'More: Old Pebble' }).click();
  await expect(line('Damage of a hit')).toContainText('78+20');
  await tab.getByLabel('Another item').selectOption('dc_giants_ring');
  await expect(line('Strength')).toContainText('65+40');
  await tab.reload();
  await expect(line('Strength')).toContainText('65+40');
  expect(await fits(tab)).toBe(true);
  await shot(tab, 'event-mine');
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
