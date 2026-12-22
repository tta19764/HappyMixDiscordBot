import { expect, test } from '@playwright/test';
import { app, fits, server, signIn } from './helpers';

test('the latest news are filtered by kind and game', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/news`);
  const main = page.getByRole('main');
  const posts = main.locator('a[target=_blank]');
  await expect(posts.first()).toBeVisible();
  const all = await posts.count();
  await main.getByRole('group', { name: 'Kind of news' }).getByRole('button', { name: 'Articles' }).click();
  await expect(posts.first()).toContainText('Counter-Strike 2');
  expect(await posts.count()).toBeLessThan(all);
  await main.getByRole('combobox', { name: 'Game' }).selectOption('Phasmophobia');
  await expect(main.getByText('No news here')).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test('a game is added, followed, changed and deleted', async ({ page, isMobile }) => {
  test.skip(isMobile, 'both would add the same game');
  const headers = await signIn(page);
  // Left over from a run that was stopped.
  await page.request.delete(`/api/v1/servers/${server}/news/413150`, { headers });
  await page.goto(`${app}/news/games`);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Add a game' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('searchbox').fill('https://store.steampowered.com/app/413150/Stardew_Valley/');
  await sheet.getByRole('button', { name: 'Stardew Valley' }).click();
  await sheet.getByRole('button', { name: 'Add a game' }).click();
  const card = main.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Stardew Valley' }) });
  // Whoever adds a game follows it.
  await card.getByRole('button', { name: 'Following' }).click();
  await expect(card.getByText('Nobody follows it yet')).toBeVisible();
  await card.getByRole('button', { name: 'Manage Stardew Valley' }).click();
  await page.getByRole('menuitem', { name: 'Choose what to post' }).click();
  await sheet.getByRole('checkbox', { name: /Articles/ }).check();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(card.getByText('Articles')).toBeVisible();
  await card.getByRole('button', { name: 'Manage Stardew Valley' }).click();
  await page.getByRole('menuitem', { name: 'Delete channel and role' }).click();
  await sheet.getByRole('button', { name: 'Delete channel and role' }).click();
  await expect(card).toHaveCount(0);
});
