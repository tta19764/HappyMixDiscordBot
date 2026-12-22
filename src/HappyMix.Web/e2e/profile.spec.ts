import { expect, test } from '@playwright/test';
import { app, fits, people, server, signIn } from './helpers';

// Anna’s page: not the person who usually looks at the preview.
test('a member sets their birthday, and others see the day without the year', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/me`);
  await expect(page.getByRole('heading', { level: 1, name: 'Anna Shevchenko' })).toBeVisible();
  await page.getByRole('button', { name: 'Add my birthday' }).click();
  const sheet = page.getByRole('dialog', { name: 'My birthday' });
  await sheet.getByLabel('Month').selectOption('2');
  await sheet.getByLabel('Day').selectOption('29');
  await sheet.getByLabel('Year (optional)').fill('1996');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('29 February 1996')).toBeVisible();

  await signIn(page);
  await page.goto(`${app}/people/${people.anna}`);
  await expect(page.getByText('29 February')).toBeVisible();
  await expect(page.getByText('1996')).toHaveCount(0);
  await expect(page.getByText('My activity')).toHaveCount(0);
  expect(await fits(page)).toBe(true);

  await signIn(page, 'anna');
  await page.goto(`${app}/me`);
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('button', { name: 'Add my birthday' })).toBeVisible();
});

test('birthday messages are chosen by pressing, and one’s own time can be added', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/me`);
  const box = page.getByRole('group', { name: 'Tell me about others’ birthdays' });
  const week = box.getByRole('button', { name: '7 days before' });
  await week.click();
  await expect(week).toHaveAttribute('aria-pressed', 'true');
  await box.getByLabel('Another number of days before').fill('5');
  await box.getByRole('button', { name: 'Add' }).click();
  const own = box.getByRole('button', { name: '5 days before' });
  await expect(own).toHaveAttribute('aria-pressed', 'true');
  await page.waitForLoadState('networkidle');
  // The page shows a choice before it is saved, so the server is asked.
  await expect
    .poll(async () => {
      const profile = await page.request.get(`/api/v1/servers/${server}/members/${people.anna}/profile`);
      return (await profile.json()).mine.birthdayAlerts;
    })
    .toContain(5);
  await page.reload();
  await expect(week).toHaveAttribute('aria-pressed', 'true');
  await own.click();
  await expect(own).toHaveCount(0);
  await week.click();
  await expect(week).toHaveAttribute('aria-pressed', 'false');
  await page.waitForLoadState('networkidle');
});

test('the period of one’s own activity can be changed', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/me`);
  const part = page.getByRole('region', { name: 'My activity' });
  await expect(part.getByRole('heading', { name: 'Where I am most' })).toBeVisible();
  await part.getByText('7 days', { exact: true }).click();
  await expect(part.getByRole('group', { name: 'Messages' }).getByRole('button')).toHaveCount(7);
  expect(await fits(page)).toBe(true);
});

test('a title of a group goes to one’s own watchlist', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/me/watchlist`);
  const offer = page.getByRole('button', { name: /^Add: / }).first();
  const title = ((await offer.getAttribute('aria-label')) ?? '').slice('Add: '.length);
  await offer.click();
  await expect(page.getByRole('button', { name: `Add: ${title}` })).toHaveCount(0);
  await page.getByText('Planned', { exact: true }).first().click();
  await page.getByRole('button', { name: `Edit ${title}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('button', { name: `Add: ${title}` })).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test('a link for another account is shown once and can be cancelled', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/me/accounts`);
  await page.getByRole('button', { name: 'Make a link' }).click();
  const address = page.getByLabel('Link for the other account');
  await expect(address).toHaveValue(/\/links\/\d+\/approve\/[0-9a-f-]{36}\?t=.+/);
  await page.getByRole('button', { name: 'Cancel it' }).first().click();
  await expect(address).toHaveCount(0);
  await expect(page.getByText('The link no longer works.')).toBeVisible();
  if (test.info().project.name === 'desktop')
    await expect(page.locator('nav [aria-current="page"]').filter({ hasText: 'Profile' })).toHaveCount(0);
  expect(await fits(page)).toBe(true);
});
