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
  await expect(tab.getByRole('heading', { name: 'What to spend Cogs on' })).toBeVisible();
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

test('what to look for next changes with what is bought', async ({ page: tab }) => {
  await signIn(tab);
  await tab.goto(page);
  await tab.getByRole('button', { name: 'My hero', exact: true }).click();
  await tab.getByRole('button', { name: 'Another hero' }).click();
  const sheet = tab.getByRole('dialog');
  await sheet.getByRole('searchbox').fill('nobody');
  await expect(sheet.getByText('No heroes fit')).toBeVisible();
  await sheet.getByRole('searchbox').fill('snip');
  await sheet.getByRole('button', { name: 'Sniper' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(tab.getByRole('heading', { name: 'Sniper' })).toBeVisible();
  await tab.getByRole('button', { name: 'Puppet King' }).click();

  const next = tab.getByRole('list', { name: 'What to look for next' }).getByRole('listitem');
  const own = tab.getByRole('list', { name: 'What you have: Items' });
  await expect(next).toHaveCount(3);
  await expect(next.first()).toContainText('Treads of Ermacor');
  await expect(next.first()).toContainText('5,400');
  expect(await fits(tab)).toBe(true);
  await shot(tab, 'event-mine');
  // Power Treads go into it, so it costs only the rest; the other boots are not needed any more.
  await tab.getByRole('button', { name: 'Another item' }).click();
  await sheet.getByRole('searchbox').fill('power');
  await sheet.getByRole('button', { name: 'Power Treads' }).click();
  await expect(next.first()).toContainText('4,000');
  await expect(next.first()).toContainText('You have Power Treads');
  await next.first().getByRole('button', { name: 'I have it: Treads of Ermacor' }).click();
  await expect(next.first()).not.toContainText('Treads of Ermacor');
  await expect(own.getByRole('listitem')).toHaveText(['Treads of Ermacor']);
  await tab.reload();
  await expect(own.getByRole('listitem')).toHaveText(['Treads of Ermacor']);
  await tab.getByRole('button', { name: 'Take Treads of Ermacor away' }).click();
  await expect(next.first()).toContainText('4,000');
});

test('souvenirs, skills, augments and upgrades of a hero', async ({ page: tab }) => {
  await signIn(tab);
  // A run that was kept when these were parts of their own.
  await tab.addInitScript(([key, kept]) => localStorage.getItem(key) ?? localStorage.setItem(key, kept), [
    'happymix.cosmic-chaos',
    JSON.stringify({ part: 'cogs', hero: 'axe', level: 'high' }),
  ] as const);
  await tab.goto(page);
  await expect(tab.getByRole('heading', { name: 'Axe' })).toBeVisible();
  const list = (name: string) => tab.getByRole('list', { name, exact: true }).getByRole('listitem');

  await expect(list('Souvenirs to look for').first()).toContainText('Raging Rotor');
  await tab.getByRole('button', { name: 'I have it: Raging Rotor' }).click();
  await expect(list('Souvenirs to look for').first()).not.toContainText('Raging Rotor');
  await tab.getByRole('button', { name: 'Add a souvenir' }).click();
  await tab.getByRole('dialog').getByRole('searchbox').fill('pebble');
  await tab.getByRole('dialog').getByRole('button', { name: 'Old Pebble' }).click();
  await expect(list('What you have: Souvenirs')).toHaveCount(2);

  await tab.getByRole('button', { name: /^3\. / }).click();
  await expect(tab.getByRole('button', { name: /^2\. / })).toHaveAttribute('aria-pressed', 'true');
  await expect(tab.getByRole('button', { name: /^4\. / })).toHaveAttribute('aria-pressed', 'false');

  const augment = list('Augments to look for').first();
  const name = (await augment.locator('strong').textContent()) ?? '';
  await augment.getByRole('button').click();
  await expect(augment).not.toContainText(name);

  const upgrade = list('Upgrades to take next').first();
  const step = (await upgrade.locator('p').first().textContent()) ?? '';
  await upgrade.getByRole('button').click();
  await expect(tab.getByText('Marked:')).toBeVisible();
  await expect(tab.getByRole('button', { name: `I have it: ${step}`, exact: true })).toHaveCount(0);
  await tab.getByText('All upgrades').click();
  await tab.getByRole('button', { name: 'Resources, Step 8: +1 life at the start and room for one more' }).click();
  await expect(tab.getByRole('button', { name: /^Resources, Step 1:/ })).toHaveAttribute('aria-pressed', 'true');
  expect(await fits(tab)).toBe(true);
  await shot(tab, 'event-upgrades');
  await tab.getByRole('button', { name: 'Take all back' }).click();
  await expect(tab.getByText('Marked:')).toHaveCount(0);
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
  await tab.getByRole('button', { name: 'Heroes I have', exact: true }).click();
  await tab.getByRole('dialog').getByRole('searchbox').fill('marci');
  await tab.getByRole('dialog').getByRole('button', { name: 'Marci' }).click();
  await expect(tab.getByRole('dialog').getByText('Opened')).toBeVisible();
  await tab.getByRole('button', { name: 'Close' }).click();
  await tab.getByLabel('Only heroes I have').check();
  await expect(picks.first()).toBeVisible();
  expect(await fits(tab)).toBe(true);
  await shot(tab, 'event-team');

  await tab.getByRole('button', { name: 'Souvenirs', exact: true }).click();
  await tab.getByRole('button', { name: 'Legion Commander' }).click();
  await tab.getByRole('dialog').getByRole('searchbox').fill('axe');
  await tab.getByRole('dialog').getByRole('button', { name: 'Axe' }).click();
  await tab.getByRole('searchbox', { name: 'Find a souvenir or what it does' }).fill('rotor');
  await tab.getByRole('button', { name: 'I have it: Raging Rotor' }).click();
  await expect(tab.getByRole('button', { name: 'I have it: Raging Rotor' })).toHaveAttribute('aria-pressed', 'true');
  await tab.getByRole('searchbox').fill('');
  expect(await fits(tab)).toBe(true);
  await shot(tab, 'event-souvenirs');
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
