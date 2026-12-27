import { expect, test } from '@playwright/test';
import { app, fits, groupHref, saved, shot, signIn } from './helpers';

test('games are found, marked and removed, and a removal can be undone', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/my-games`);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'My games' })).toBeVisible();
  await page.getByLabel('Find a game').fill('terraria');
  await expect(main.getByRole('heading', { level: 2 })).toHaveCount(1);
  const marks = main.getByRole('group', { name: 'Do you want to play Terraria?' });
  await marks.getByRole('button', { name: 'Want' }).click();
  await expect(marks.getByRole('button', { name: 'Want' })).toHaveAttribute('aria-pressed', 'true');
  await main.getByRole('button', { name: 'Remove Terraria from the list' }).click();
  await expect(main.getByRole('heading', { name: 'Terraria' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(main.getByRole('heading', { name: 'Terraria' })).toBeVisible();
  await expect(main.getByText('141 h played')).toBeVisible();
  await saved(page, '/mark', () => marks.getByRole('button', { name: 'Maybe' }).click());
  await expect(marks.getByRole('button', { name: 'Maybe' })).toHaveAttribute('aria-pressed', 'true');
  expect(await fits(page)).toBe(true);
});

test('a game stays in its place when it is marked, until the order is chosen again', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/my-games`);
  const main = page.getByRole('main');
  const names = main.locator('li h2');
  await expect(names.first()).toBeVisible();
  const before = await names.allTextContents();
  const marks = main.locator('li', { has: page.getByRole('heading', { name: before[0] ?? '', exact: true }) });
  await saved(page, '/mark', () => marks.getByRole('button', { name: 'No', exact: true }).click());
  await expect(marks.getByRole('button', { name: 'No', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(await names.allTextContents()).toEqual(before);
  await page.reload();
  await expect(names.first()).toBeVisible();
  await expect(names.first()).not.toHaveText(before[0] ?? '');
  await saved(page, '/mark', () => marks.getByRole('button', { name: 'Want' }).click());
  await expect(marks.getByRole('button', { name: 'Want' })).toHaveAttribute('aria-pressed', 'true');
});

test('a game can be added by its name', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/my-games`);
  const name = `Chess ${Date.now()}`;
  await page.getByRole('button', { name: 'Add a game' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('searchbox').fill(name);
  await sheet.getByRole('button', { name: `Use “${name}” as typed` }).click();
  await expect(page.getByText(`${name} is on your list.`)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByLabel('Find a game').fill(name);
  await page.getByRole('button', { name: `Remove ${name} from the list` }).click();
  // Said only once the server has done it.
  await expect(page.getByText(`${name} is off your list.`)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('main').getByRole('heading', { name: 'Dota 2' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('heading', { name })).toHaveCount(0);
});

test('what one plays can be hidden and shown again', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/my-games/play`);
  const main = page.getByRole('main');
  await expect(main.getByText('Time in games')).toBeVisible();
  const show = main.getByRole('switch', { name: /Show what I play/ });
  // Each change is waited for: the answer to the first one could pass for the second's.
  await saved(page, '/me/play', () => show.click());
  await expect(show).not.toBeChecked();
  await expect(main.getByRole('switch', { name: /From Steam/ })).toBeDisabled();
  await saved(page, '/me/play', () => show.click());
  await expect(show).toBeChecked();
  expect(await fits(page)).toBe(true);
});

test('the sign-in with Steam says how it went, once', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/my-games/accounts?steam=taken`);
  await expect(page.getByText('Another Discord account has verified')).toBeVisible();
  await expect(page).toHaveURL(/my-games\/accounts$/);
  await expect(page.getByRole('main').getByRole('link', { name: 'Sign in with Steam' })).toHaveAttribute(
    'href',
    /\/steam\/signin\?app=true$/,
  );
  expect(await fits(page)).toBe(true);
});

test('own Counter-Strike 2 stats and a group’s are split by season', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/my-games/stats?season=9`);
  const main = page.getByRole('main');
  const season = main.getByRole('combobox', { name: 'FACEIT season' });
  // An address with a season opens the game that has them.
  await expect(season).toHaveValue('9');
  await expect(main.getByText('Against season 8').first()).toBeVisible();
  await shot(page, 'season-my', true);
  expect(await fits(page)).toBe(true);

  await page.goto(`${await groupHref(page, 'CS Friday stack')}/stats`);
  await expect(season).toBeVisible();
  await expect(main.getByRole('button', { name: '7 days' })).toHaveCount(0);
  await season.selectOption('9');
  await expect(main.getByText('Against season 8').first()).toBeVisible();
  await expect(main.getByText('Average game')).toHaveCount(0);
  await shot(page, 'season-group', true);
  await page.getByRole('link', { name: 'Overview' }).click();
  await page.getByRole('link', { name: 'Stats', exact: true }).click();
  await expect(season).toHaveValue('9');
  expect(await fits(page)).toBe(true);
  await season.selectOption('all');
  await expect(main.getByRole('button', { name: '7 days' })).toBeVisible();
});

test('own stats show a card and the latest matches', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/my-games/stats`);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'League of Legends' }).click();
  await expect(main.getByText('Top champions').first()).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Latest matches' })).toBeVisible();
  await main.locator('details').first().click();
  await expect(main.getByText('Your side').first()).toBeVisible();
  expect(await fits(page)).toBe(true);
});
