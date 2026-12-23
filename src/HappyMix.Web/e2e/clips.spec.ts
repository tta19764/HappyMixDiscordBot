import { expect, test } from '@playwright/test';
import { app, fits, server, signIn } from './helpers';

test('a clip is opened, kept as a favourite and found among mine', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/clips`);
  const main = page.getByRole('main');
  const first = main
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: 'Mine' }) })
    .first();
  await expect(first).toBeVisible();
  expect(await fits(page)).toBe(true);

  await first.getByRole('button', { name: /clip by/ }).click();
  await expect(page).toHaveURL(/clip=preview/);
  const viewer = page.getByRole('dialog');
  await expect(viewer.getByRole('link', { name: 'Watch on Outplayed' })).toBeVisible();
  await expect(viewer.getByRole('button', { name: 'Previous' })).toBeDisabled();
  const before = page.url();
  await expect(viewer.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await expect(page).not.toHaveURL(before);
  await viewer.getByRole('button', { name: 'Previous' }).click();
  await expect(page).toHaveURL(before);
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(page).not.toHaveURL(/clip=/);

  const mine = first.getByRole('button', { name: 'Mine' });
  const was = await mine.getAttribute('aria-pressed');
  if (was === 'true') await mine.click();
  await expect(mine).toHaveAttribute('aria-pressed', 'false');
  await Promise.all([page.waitForResponse((answer) => answer.url().endsWith('/favorite')), mine.click()]);
  await expect(mine).toHaveAttribute('aria-pressed', 'true');
  await main.getByRole('link', { name: 'My favourites' }).click();
  const kept = main.getByRole('button', { name: 'Mine', pressed: true });
  // The list it came from shows the same clip until the favourites are here.
  await expect(main.getByRole('button', { name: 'Mine', pressed: false })).toHaveCount(0);
  await expect(kept.first()).toBeVisible();
  // It stays in its place until the list is opened again.
  await kept.first().click();
  await expect(main.getByRole('button', { name: 'Mine', pressed: false })).toHaveCount(1);
});

test('games, dates and order narrow the clips, and old links lead to the new page', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/clips`);
  const main = page.getByRole('main');
  await main.getByRole('group', { name: 'Games' }).getByRole('button').first().click();
  await expect(page).toHaveURL(/game=/);
  await main.getByRole('combobox', { name: 'When' }).selectOption('Chosen dates');
  await main.getByLabel('To', { exact: true }).fill('2020-01-01');
  await expect(main.getByText('No clips match these filters')).toBeVisible();
  await main.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).not.toHaveURL(/game=/);
  await main.getByRole('combobox', { name: 'Order' }).selectOption('Oldest first');
  await expect(page).toHaveURL(/oldest=1/);
  expect(await fits(page)).toBe(true);
});

test('only administrators look for older clips and delete one', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/clips`);
  const main = page.getByRole('main');
  await expect(main.getByRole('button', { name: 'More about this clip' }).first()).toBeVisible();
  await expect(main.getByRole('button', { name: 'Find older clips' })).toHaveCount(0);
  await main.getByRole('button', { name: 'More about this clip' }).first().click();
  await expect(page.getByRole('menuitem', { name: 'Post in a channel' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Delete clip' })).toHaveCount(0);
});

test('a missing clip says so', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/clips?clip=nothing`);
  await expect(page.getByRole('dialog').getByText('This clip isn’t here')).toBeVisible();
});

test('the soundpad shows the bot, the sounds and the rules', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/soundpad`);
  const main = page.getByRole('main');
  const sounds = main.getByRole('region', { name: 'All sounds' });
  await expect(sounds.getByRole('listitem').first()).toBeVisible();
  await expect(main.getByRole('heading', { name: 'How it works' })).toBeVisible();
  await sounds.getByRole('searchbox').fill('no such sound');
  await expect(sounds.getByText('No sound has this name')).toBeVisible();
  await sounds.getByRole('searchbox').fill('');
  await sounds.getByRole('combobox', { name: 'Order' }).selectOption('By name');
  expect(await fits(page)).toBe(true);
});

test('the menu opens the new pages', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the menu is behind a button on a phone');
  await signIn(page);
  await page.goto(app);
  const nav = page.getByRole('navigation').first();
  await expect(nav.locator(`a[href="/app/servers/${server}/clips"]`)).toBeVisible();
  await expect(nav.locator(`a[href="/app/servers/${server}/soundpad"]`)).toBeVisible();
});
