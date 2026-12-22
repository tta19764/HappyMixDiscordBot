import { expect, test } from '@playwright/test';
import { app, fits, signIn } from './helpers';

test('my coins tell the balance, how to earn and the history', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/coins`);
  const main = page.getByRole('main');
  await expect(main.getByText('You have')).toBeVisible();
  await expect(main.getByRole('heading', { name: 'How to earn' })).toBeVisible();
  await expect(main.getByText('Activity').first()).toBeVisible();
  expect(await fits(page)).toBe(true);
  await main.getByRole('link', { name: 'Leaderboard' }).click();
  await expect(page).toHaveURL(/coins\/board$/);
  await main.getByRole('button', { name: 'Has the most' }).click();
  await expect(main.getByRole('listitem').first()).toContainText('1');
  expect(await fits(page)).toBe(true);
});

test('an administrator gives a penalty, and the member sees it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'one penalty is enough');
  await signIn(page);
  await page.goto(`${app}/coins/penalties`);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Give a penalty' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Coins to take').fill('3');
  const reason = `Test ${Date.now()}`;
  await sheet.getByLabel('Reason').fill(reason);
  await sheet.getByRole('button', { name: /Anna/ }).click();
  await sheet.getByRole('button', { name: 'Take coins from Anna Shevchenko' }).click();
  await expect(main.getByText(reason)).toBeVisible();

  await signIn(page, 'anna');
  await page.goto(`${app}/coins/penalties`);
  // Not an administrator: the tab isn't there and one's own coins open.
  await expect(main.getByRole('link', { name: 'Penalties' })).toHaveCount(0);
  await expect(main.getByText(reason)).toBeVisible();
  await main.getByRole('button', { name: 'Appeal' }).first().click();
  await expect(page.getByRole('dialog').getByText(/you pay it again/)).toBeVisible();
});

test('the shop tells the price and for how long the coins last', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/coins/shop`);
  const main = page.getByRole('main');
  await expect(main.getByText(/an hour/).first()).toBeVisible();
  await expect(main.getByRole('button', { name: /^(Rent for|Stop renting)/ }).first()).toBeVisible();
  expect(await fits(page)).toBe(true);
  await main.getByRole('link', { name: 'My bets' }).click();
  await expect(main.getByRole('link', { name: 'Open Esports' })).toBeVisible();
});
