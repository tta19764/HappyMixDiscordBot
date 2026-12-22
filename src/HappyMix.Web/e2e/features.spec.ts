import { expect, test } from '@playwright/test';
import { app, fits, signIn } from './helpers';

test('every game opens from the games page', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/games`);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Dota 2',
    'Counter-Strike 2',
    'League of Legends',
    'Phasmophobia',
  ]);
  // Posting the meta is for administrators.
  await expect(page.getByRole('link', { name: 'Posting in Discord' })).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  await page.getByRole('link', { name: 'Champion mastery' }).click();
  await expect(page.getByRole('heading', { name: 'League of Legends', level: 1 })).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test('the server’s stats and the hero meta', async ({ page }) => {
  await signIn(page, 'oleh');
  await page.goto(`${app}/games/dota-2`);
  await expect(page.getByRole('heading', { name: 'Latest matches' })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await page.getByRole('link', { name: 'Hero meta' }).click();
  const heroes = page.getByRole('main').getByRole('listitem').filter({ hasText: 'games' });
  await expect(heroes.first()).toBeVisible();
  await page.getByRole('searchbox', { name: 'Find a hero' }).fill('no such hero');
  await expect(page.getByText('No heroes fit')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Find a hero' }).fill('');
  await page.getByRole('button', { name: '1 · Carry' }).click();
  await expect(page.getByRole('button', { name: '1 · Carry' })).toHaveAttribute('aria-pressed', 'true');
  await expect(heroes.first()).toBeVisible();
  expect(await fits(page)).toBe(true);
  await page.getByRole('link', { name: 'Posting in Discord' }).click();
  await page.getByRole('button', { name: /^Every day/ }).click();
  await expect(page.getByRole('combobox', { name: 'Not before' })).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test('evidence leaves the ghosts that fit', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/games/phasmophobia`);
  await page.getByRole('button', { name: 'Ghost Orb: Found' }).click();
  await page.getByRole('button', { name: 'Ghost Writing: Found' }).click();
  await page.getByRole('button', { name: 'Freezing Temperatures: Found' }).click();
  await expect(page.getByRole('status')).toContainText('Still possible: 1 of');
  await expect(page.getByRole('heading', { name: 'Revenant' })).toBeVisible();
  await page.getByRole('button', { name: 'Cross out Revenant' }).click();
  await expect(page.getByText('No ghost fits', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Bring back' }).click();
  await page.getByRole('button', { name: 'Details: Revenant' }).click();
  await expect(page.getByRole('dialog').getByText('Strength')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Start over' }).click();
  await expect(page.getByRole('heading', { name: 'Banshee' })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await page.getByRole('link', { name: 'Maps' }).click();
  await expect(page.getByRole('heading', { name: 'Cursed possessions' })).toBeVisible();
  expect(await fits(page)).toBe(true);
});
