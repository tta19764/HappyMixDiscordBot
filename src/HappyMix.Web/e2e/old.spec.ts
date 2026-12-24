import { expect, test } from '@playwright/test';
import { app, fits, server, shot, signIn } from './helpers';

test('old pages lead to the ones that replaced them', async ({ page }) => {
  await signIn(page);
  for (const [old, now] of [
    [`/home/${server}`, app],
    [`/coins/${server}?tab=shop`, `${app}/coins/shop`],
    [`/games/${server}#stats`, `${app}/my-games/stats`],
    [`/newcomers/${server}`, `${app}/membership`],
    [`/info?guildId=${server}#feature-events`, `${app}/help`],
    ['/info', `${app}/help`],
    ['/', app],
  ] as const) {
    await page.goto(old);
    await expect(page).toHaveURL((url) => url.pathname.replace(/\/$/, '') === now);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
});

test('an old link still works after signing in', async ({ page }) => {
  await page.goto(`/votes/${server}`);
  // The preview signs in on its own start page.
  await page.getByRole('button', { name: /^Anna/ }).click();
  await expect(page).toHaveURL(`${app}/votes`);
});

test('the sign-in page works in three languages', async ({ page }) => {
  await page.goto('/login?signedOut=true&returnUrl=%2Fvotes%2F1');
  await expect(page.getByRole('status')).toBeVisible();
  await expect(page.locator('input[name=returnUrl]').first()).toHaveValue('/votes/1');
  await page.getByRole('button', { name: 'Українська' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
  await expect(page.getByRole('button', { name: 'Українська' })).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('button', { name: 'English' })).not.toHaveCSS('font-weight', '600');
  await page.waitForTimeout(process.env.SHOTS ? 400 : 0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/login-${test.info().project.name}.png` });
});

test('an address that doesn’t exist says so', async ({ page }) => {
  for (const address of ['/nope', '/phone/nope']) {
    expect((await page.goto(address))?.status(), address).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This page doesn’t exist');
  }
  await shot(page, 'not-found');
  expect(await fits(page)).toBe(true);
  await signIn(page, 'oleh', 'uk');
  await page.goto('/nope');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Такої сторінки немає');
  await signIn(page);
  for (const address of ['/app/nope', `${app}/nope`]) {
    await page.goto(address);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This page doesn’t exist');
    await page.getByRole('link', { name: 'Back to Home' }).click();
    await expect(page).toHaveURL((url) => url.pathname.replace(/\/$/, '') === app);
  }
});

test('members are told that a page is for administrators', async ({ page }) => {
  await signIn(page, 'anna');
  for (const path of ['settings', 'settings/members', 'logs', 'roles', 'activity/cleanup', 'developer']) {
    await page.goto(`${app}/${path}`);
    await expect(page.getByRole('heading', { level: 1 }), path).toHaveText('This page isn’t for you');
  }
  await shot(page, 'refused');
  expect(await fits(page)).toBe(true);
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await expect(page).toHaveURL((url) => url.pathname.replace(/\/$/, '') === app);
});
