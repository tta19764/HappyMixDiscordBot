import { expect, test } from '@playwright/test';
import { app, fits, signIn } from './helpers';

test('everyone on the server is listed, and a member opens as a mini profile', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/people`);
  await expect(page.getByRole('heading', { level: 1, name: 'Members' })).toBeVisible();
  await page.getByLabel('Find a member').fill('anna');
  const tile = page.getByRole('main').getByRole('button', { name: /Anna Shevchenko/ });
  await expect(tile).toHaveCount(1);
  await expect(tile).toContainText(/Last 30 days: |Quiet in the last 30 days/);
  await tile.click();
  await expect(page.getByRole('dialog').getByText('Anna Shevchenko', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByLabel('Find a member').fill('nobody has this name');
  await expect(page.getByText('Nobody matches')).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test('the tabs of Members have their own addresses', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/people/games`);
  await page.getByRole('button', { name: 'All games' }).click();
  await expect(page.getByRole('main').getByRole('heading', { name: 'Stardew Valley' })).toBeVisible();
  await page.getByLabel('Find a game').fill('no such game');
  await expect(page.getByText('No games match')).toBeVisible();
  await page.goto(`${app}/people/birthdays`);
  await expect(
    page
      .getByRole('main')
      .getByRole('button', { name: /in \d+ days/i })
      .first(),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
  await page.goto(`${app}/people`);
  await page.getByRole('main').getByRole('link', { name: 'Availability' }).click();
  await expect(page).toHaveURL(/people\/availability$/);
  await expect(
    page
      .getByRole('main')
      .getByRole('button', { name: /usual time in voice/ })
      .first(),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test('the leaderboard shows the chosen category and period, also from its address', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/leaderboard`);
  const leaders = page.getByRole('group', { name: 'Leaders' }).getByRole('button');
  await expect(leaders).toHaveCount(4);
  await expect(leaders.first()).toHaveAttribute('aria-pressed', 'true');
  await leaders.nth(1).click();
  await expect(page).toHaveURL(/board=messages/);
  await page.getByRole('button', { name: 'All time' }).click();
  await expect(page).toHaveURL(/period=all/);
  await page.reload();
  await expect(leaders.nth(1)).toHaveAttribute('aria-pressed', 'true');
  expect(await fits(page)).toBe(true);
});
