import { expect, test } from '@playwright/test';
import { app, fits, signIn } from './helpers';

test('a match of the week takes a bet', async ({ page, isMobile }) => {
  test.skip(isMobile, 'one bet is enough');
  await signIn(page);
  await page.goto(`${app}/esports`);
  const main = page.getByRole('main');
  await expect(main.getByRole('region', { name: 'Playing now' })).toContainText('Natus Vincere');
  await main.getByRole('button', { name: 'Bet' }).first().click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: /Team Vitality/ }).click();
  await sheet.getByRole('button', { name: '10', exact: true }).click();
  await expect(sheet.getByText(/^If Team Vitality win, you get \d+ coins? back/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Bet 10 coins on Team Vitality' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(main.getByText(/^You bet \d+ coins/).first()).toBeVisible();
});

test('a team has its record, maps and the playoffs it is in', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/esports/cs2/teams`);
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'Natus Vincere' }).click();
  await expect(main.getByRole('heading', { name: 'Maps played' })).toBeVisible();
  await expect(main.getByRole('region', { name: 'Recent results' }).getByRole('listitem').first()).toBeVisible();
  expect(await fits(page)).toBe(true);
  const now = main.getByRole('region', { name: 'Now in BLAST Major 2026' });
  await expect(now.getByRole('article')).toHaveCount(8);
});

test('a tournament shows its groups and whole playoffs', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/esports/cs2/playoffs`);
  const main = page.getByRole('main');
  await expect(main.getByRole('article')).toHaveCount(8);
  await expect(main.getByRole('region', { name: 'Group A' }).getByRole('row')).toHaveCount(5);
  expect(await fits(page)).toBe(true);
  await main.getByRole('group', { name: 'Game' }).getByRole('button', { name: 'Dota 2' }).click();
  const group = main.getByRole('region', { name: 'Group stage' });
  await expect(group.getByRole('row', { name: /Tundra/ })).toBeVisible();
  expect(await fits(page)).toBe(true);
});
