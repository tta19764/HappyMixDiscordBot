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
  if (process.env.SHOTS) await tab.waitForTimeout(400);
  await shot(tab, 'event-mine', true);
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

test('a souvenir changes the items and the augments, and taking it away brings the usual ones back', async ({
  page: tab,
}) => {
  await signIn(tab);
  await tab.addInitScript(([key, kept]) => localStorage.getItem(key) ?? localStorage.setItem(key, kept), [
    'happymix.cosmic-chaos',
    JSON.stringify({ part: 'mine', hero: 'sniper', level: 'high' }),
  ] as const);
  await tab.goto(page);
  const items = tab.getByRole('list', { name: 'What to look for next', exact: true }).getByRole('listitem');
  const augments = tab.getByRole('list', { name: 'Augments to look for', exact: true }).getByRole('listitem');
  await tab.getByRole('button', { name: 'Show all: 6' }).click();
  await expect(items).toHaveCount(6);
  await expect(items.filter({ hasText: "Aghanim's Scepter" })).toHaveCount(0);

  const add = async (name: string) => {
    await tab.getByRole('button', { name: 'Add a souvenir' }).click();
    await tab.getByRole('dialog').getByRole('searchbox').fill(name);
    await tab.getByRole('dialog').getByRole('button', { name }).click();
  };
  await add('Training Scope');
  await expect(items).toHaveCount(6);
  await expect(items.filter({ hasText: "Aghanim's Scepter" })).toContainText(
    /\d+% of winners with Training Scope, usually \d+%/,
  );
  await expect(tab.getByText(/Winners with it more often have: .*Aghanim/)).toBeVisible();
  await expect(augments.first()).toContainText('Training Scope: strength of the effect');
  expect(await fits(tab)).toBe(true);
  await shot(tab, 'event-souvenir-build');
  await tab.getByRole('button', { name: 'I have it: Training Scope: strength of the effect' }).click();
  await expect(augments.filter({ hasText: 'Training Scope: strength' })).toHaveCount(0);

  await tab.reload();
  await expect(tab.getByText(/Winners with it more often have: .*Aghanim/)).toBeVisible();
  await tab.getByRole('button', { name: 'Take Training Scope away', exact: true }).click();
  await tab.getByRole('button', { name: 'Show all: 6' }).click();
  await expect(items.filter({ hasText: "Aghanim's Scepter" })).toHaveCount(0);
});

test('souvenirs, skills, augments and upgrades of a hero', async ({ page: tab }) => {
  await signIn(tab);
  // A run that was kept when these were parts of their own.
  await tab.addInitScript(([key, kept]) => localStorage.getItem(key) ?? localStorage.setItem(key, kept), [
    'happymix.cosmic-chaos',
    JSON.stringify({ part: 'cogs', hero: 'axe', level: 'high', points: [4, 0, 0, 0, 0, 0, 0, 1] }),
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

  // The steps that were marked one by one are now the number of points.
  const points = tab.getByRole('textbox', { name: 'Your bonus points' });
  await expect(points).toHaveValue('7');
  const ways = list('Best bonuses for your points');
  await expect(ways).toHaveCount(8);
  await tab.getByRole('button', { name: 'One point more' }).click();
  await expect(points).toHaveValue('8');
  await points.fill('45');
  await expect(tab.getByText(/more points? adds?:/)).toBeVisible();
  await expect(ways.filter({ hasText: 'Power' })).toContainText('main attribute');
  expect(await fits(tab)).toBe(true);
  await points.scrollIntoViewIfNeeded();
  await shot(tab, 'event-bonuses');
  await tab.reload();
  await expect(points).toHaveValue('45');
  await points.fill('999');
  await expect(points).toHaveValue('146');
  await expect(tab.getByText('You have enough points for everything.')).toBeVisible();
  await expect(ways.first().getByRole('img', { name: '8 of 8' })).toBeVisible();
  await points.fill('');
  await expect(ways.first().getByRole('img', { name: '0 of 8' })).toBeVisible();
});

test('an item shows what it is built of and what it goes into, with a way back', async ({ page: tab }) => {
  await signIn(tab);
  await tab.goto(page);
  await tab.getByRole('button', { name: 'Items', exact: true }).click();
  const antiques = tab.getByRole('list', { name: 'Antiques' });
  await expect(antiques.getByRole('button', { name: /Treads of Ermacor/ })).toBeVisible();
  expect(await fits(tab)).toBe(true);
  await shot(tab, 'event-items');
  await tab.getByRole('button', { name: 'Parts', exact: true }).click();
  await expect(antiques).toHaveCount(0);
  await tab.getByRole('button', { name: 'All', exact: true }).click();
  await tab.getByRole('searchbox', { name: 'Find an item' }).fill('ring of prot');
  await tab.getByRole('button', { name: /Ring of Protection/ }).click();

  const sheet = tab.getByRole('dialog');
  const into = sheet.getByRole('list', { name: 'Goes into' }).getByRole('button');
  const pelt = into.filter({ hasText: 'Pelt of the Old Wolf' });
  await expect(pelt).toContainText('Also needs: Wind Lace, Talisman of Evasion');
  await expect(pelt).toContainText('Later: Elven Tunic');
  if (process.env.SHOTS) await tab.waitForTimeout(400);
  await shot(tab, 'event-item');
  await pelt.click();
  await expect(sheet.getByRole('heading', { name: 'Pelt of the Old Wolf' })).toBeVisible();
  await expect(sheet.getByRole('list', { name: 'Built of' })).toContainText('Ring of Protection');
  await into.filter({ hasText: 'Elven Tunic' }).click();
  await expect(sheet.getByText('Nothing more is built of it.')).toBeVisible();
  await expect(sheet.getByRole('list', { name: 'Built of' })).toContainText('Recipe');
  await sheet.getByRole('button', { name: 'I have it: Elven Tunic' }).click();
  await expect(sheet.getByText('+60 attack speed')).toBeVisible();
  await shot(tab, 'event-antique');
  await sheet.getByRole('button', { name: 'Back' }).click();
  await expect(sheet.getByRole('heading', { name: 'Pelt of the Old Wolf' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toHaveCount(0);

  // The parts in "My hero" open the same window.
  await tab.getByRole('button', { name: 'My hero', exact: true }).click();
  await expect(tab.getByRole('list', { name: 'What you have: Items' })).toContainText('Elven Tunic');
  if (process.env.SHOTS) await tab.waitForTimeout(400);
  await shot(tab, 'event-mine', true);
  await tab
    .getByRole('list', { name: 'What to look for next' })
    .getByRole('button', { name: /^About/ })
    .first()
    .click();
  await expect(sheet.getByRole('heading', { name: 'Built of' })).toBeVisible();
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
