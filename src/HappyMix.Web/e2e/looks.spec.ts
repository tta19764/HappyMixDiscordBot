import { expect, test } from '@playwright/test';
import { app, fits, people, server, shot, signIn } from './helpers';

test('a look is tried on, put on for free by an administrator and taken off', async ({ page, isMobile }) => {
  test.skip(isMobile, 'both would change the same look');
  await signIn(page);
  await page.goto(`${app}/coins/looks`);
  const main = page.getByRole('main');
  const tile = main.getByRole('button', { name: /^Stitched/ });
  await tile.click();
  const preview = main.getByRole('region', { name: 'How others see you' });
  await expect(preview.locator('.look-on-stitch').first()).toBeVisible();
  const bar = main.getByRole('region', { name: 'Stitched' });
  // An earlier run may have left it.
  const free = bar.getByRole('button', { name: 'Put it on for free' });
  const again = bar.getByRole('button', { name: 'Put on' });
  await free.or(again).first().click();
  await expect(tile).toContainText('Worn');
  await expect(page.locator('aside, nav').locator('.look-on-stitch').first()).toBeAttached();
  await bar.getByRole('button', { name: 'Take off' }).click();
  await expect(tile).toContainText('Yours');
  expect(await fits(page)).toBe(true);
});

test('several looks are put on and taken off together', async ({ page, isMobile }) => {
  test.skip(isMobile, 'both would change the same looks');
  await signIn(page);
  await page.goto(`${app}/coins/looks`);
  const main = page.getByRole('main');
  const tiles = ['Laurel', 'Moon', 'Ocean'].map((name) => main.getByRole('button', { name: new RegExp(`^${name}`) }));
  const pressAll = async () => {
    for (const tile of tiles) await tile.click();
  };
  await pressAll();
  const bar = main.getByRole('region', { name: '3 looks' });
  await bar.getByRole('button', { name: 'Put on all' }).click();
  for (const tile of tiles) await expect(tile).toContainText('Worn');
  await expect(bar).toHaveCount(0);
  await pressAll();
  await bar.getByRole('button', { name: 'Take off all' }).click();
  for (const tile of tiles) await expect(tile).toContainText('Yours');
});

test('a member sees what a look costs and is asked nothing for trying', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/coins/looks`);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: /^Snow\b/ }).click();
  await expect(main.getByRole('button', { name: 'Rent for 100 coins' })).toBeVisible();
  await expect(main.locator('.look-effect.look-effect-snow').first()).toBeAttached();
  expect(await fits(page)).toBe(true);
  await main.getByRole('button', { name: /^Snow\b/ }).click();
  await expect(main.getByRole('button', { name: 'Rent for 100 coins' })).toHaveCount(0);
});

test('an administrator gives a present and takes it back', async ({ page, isMobile }) => {
  test.skip(isMobile, 'one present is enough');
  const headers = await signIn(page);
  const looks = `/api/v1/servers/${server}/looks`;
  // Left over from a run that was stopped.
  const { presents } = await (await page.request.get(`${looks}/manage`)).json();
  for (const { id, userId, lookId } of presents)
    if (userId === people.anna && lookId === 'badge-gem')
      await page.request.delete(`${looks}/presents/${id}`, { headers });
  await page.goto(`${app}/settings#cfg-coins`);
  const coins = page.getByRole('region', { name: 'Coins' });
  await coins.getByRole('button', { name: 'Give a present' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('combobox').selectOption('badge-gem');
  await sheet.getByRole('button', { name: /Anna/ }).click();
  await sheet.getByRole('button', { name: 'Give to Anna Shevchenko' }).click();
  const row = coins.getByRole('listitem').filter({ hasText: 'Anna Shevchenko' }).filter({ hasText: 'Gem' });
  await expect(row).toBeVisible();
  await page.goto(`${app}/people`);
  await expect(page.getByTitle('Gem').first()).toBeVisible();
  await page.goto(`${app}/settings#cfg-coins`);
  await row.getByRole('button', { name: 'Take back' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Take back' }).click();
  await expect(row).toHaveCount(0);
});

test('with reduced motion looks stand still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);
  await page.goto(`${app}/coins/looks`);
  const spectrum = page.locator('.look-on-spectrum .look-turn').first();
  await expect(spectrum).toBeAttached();
  expect(await spectrum.evaluate((element) => getComputedStyle(element).animationName)).toBe('none');
});

test('a look that is earned shows how far one is and can’t be rented', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/coins/looks`);
  const earned = page.getByRole('region', { name: 'Earned looks' });
  await expect(earned.getByRole('button')).toHaveCount(10);
  const early = earned.getByRole('button', { name: /^Falling coins/ });
  await expect(early).toContainText(/\d+ of 10,000/);
  await early.click();
  const bar = page.getByRole('region', { name: 'Falling coins', exact: true });
  await expect(bar.getByText('Not earned yet')).toBeVisible();
  await expect(bar.getByRole('button', { name: /^(Rent|Put)/ })).toHaveCount(0);
  await expect(page.locator('.look-effect-coins').first()).toBeAttached();
  await earned.getByRole('button', { name: /^Champion/ }).click();
  await earned.scrollIntoViewIfNeeded();
  await shot(page, 'earned', true);
  expect(await fits(page)).toBe(true);
});

test('an administrator changes what it takes to earn a look', async ({ page, isMobile }) => {
  test.skip(isMobile, 'both would change the same goal');
  await signIn(page);
  await page.goto(`${app}/settings#cfg-coins`);
  const coins = page.getByRole('region', { name: 'Coins' });
  await coins.getByText('Looks to earn', { exact: true }).click();
  const goal = coins.getByRole('textbox', { name: 'Goal of Dice' });
  await expect(goal).toHaveAttribute('placeholder', '10');
  await goal.fill('12');
  await goal.blur();
  await expect(page.getByText(/Dice/).last()).toBeVisible();
  await expect
    .poll(async () => {
      const { looks } = await (await page.request.get(`/api/v1/servers/${server}/looks/manage`)).json();
      return looks.find(({ id }: { id: string }) => id === 'badge-dice').goal;
    })
    .toBe(12);
  await shot(page, 'goals');
  await goal.fill('');
  await goal.blur();
});
