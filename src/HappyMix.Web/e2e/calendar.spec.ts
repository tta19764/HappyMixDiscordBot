import { expect, test } from '@playwright/test';
import { app, fits, shot, signIn } from './helpers';

const names = ['Oleh', 'Kateryna'];

test('the month shows celebrations with an explanation, birthdays and vacations', async ({ page }) => {
  await signIn(page);
  await page.clock.setFixedTime(new Date('2027-05-10T12:00:00Z'));
  await page.goto(`${app}/calendar`);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'May 2027' })).toBeVisible();
  const month = main.getByRole('region', { name: 'Month' });
  await expect(month.getByText('Vyshyvanka Day', { exact: true })).toBeVisible();
  await expect(month.getByText(/always on the third Thursday/i)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'calendar-month', true);
  // One day of it.
  await main.getByRole('button', { name: /^\w+ 2 May/ }).click();
  const day = main.getByRole('region', { name: /^\w+ 2 May/ });
  await expect(day.getByText('Easter', { exact: true })).toBeVisible();
  await expect(main.getByText(/always on the third Thursday/i)).toHaveCount(0);
  await main.getByRole('button', { name: 'Show the whole month' }).click();
  await main.getByRole('button', { name: 'Next month' }).click();
  await expect(main.getByRole('heading', { name: 'June 2027' })).toBeVisible();
  await expect(month.getByText('Constitution Day', { exact: true })).toBeVisible();
  await main.getByRole('button', { name: 'Today' }).click();
  await expect(main.getByRole('heading', { name: 'May 2027' })).toBeVisible();
});

test('a celebration is added, changed, turned off and removed', async ({ page }, info) => {
  await signIn(page);
  const name = `Party ${names[info.project.name === 'phone' ? 1 : 0]} ${Date.now()}`;
  await page.goto(`${app}/calendar/celebrations`);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Add a celebration' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Name').fill(name);
  await sheet.getByLabel('Date').fill('2027-03-02');
  await sheet.getByLabel('Short explanation (optional)').fill('We meet at Max’s.');
  await shot(page, 'calendar-add');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await main.getByLabel('Find a celebration').fill(name);
  const row = main.getByRole('listitem').filter({ hasText: name });
  await expect(row.getByText('We meet at Max’s.')).toBeVisible();
  await expect(row.getByText('2 Mar', { exact: true })).toBeVisible();

  await row.getByRole('button', { name: /^Actions/ }).click();
  await page.getByRole('menuitem', { name: 'Change' }).click();
  await sheet.getByLabel('Every year').uncheck();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(row.getByText('2 Mar 2027')).toBeVisible();

  await row.getByRole('checkbox').click();
  await expect(row.getByText('Off', { exact: true })).toBeVisible();
  await row.getByRole('checkbox').click();
  await expect(row.getByText('Off', { exact: true })).toHaveCount(0);
  await row.getByRole('button', { name: /^Actions/ }).click();
  await page.getByRole('menuitem', { name: 'Remove' }).click();
  await expect(row).toHaveCount(0);
  await main.getByLabel('Find a celebration').fill('');
  await expect(main.getByText('Christmas', { exact: true })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'calendar-celebrations');
});

test('members add their own vacations and can’t turn celebrations off', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/calendar/vacations`);
  const main = page.getByRole('main');
  await expect(main.getByText(/Carpathians/)).toBeVisible();
  await expect(main.getByRole('button', { name: 'Actions for Max Bondar' })).toHaveCount(0);
  await main.getByRole('button', { name: 'Add my vacation' }).click();
  const sheet = page.getByRole('dialog');
  const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  await sheet.getByLabel('First day').fill(day(40));
  await sheet.getByLabel('Last day').fill(day(39));
  await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled();
  await sheet.getByLabel('Last day').fill(day(50));
  await sheet.getByLabel('Note (optional)').fill('Lisbon');
  await sheet.getByRole('button', { name: 'Save' }).click();
  const row = main.getByRole('listitem').filter({ hasText: 'Lisbon' });
  await expect(row).toHaveCount(1);
  expect(await fits(page)).toBe(true);
  await shot(page, 'calendar-vacations', true);
  await row.getByRole('button', { name: /^Actions/ }).click();
  await page.getByRole('menuitem', { name: 'Remove' }).click();
  await expect(row).toHaveCount(0);

  await page.goto(`${app}/calendar/celebrations`);
  await expect(main.getByText('Christmas', { exact: true })).toBeVisible();
  await expect(main.getByRole('checkbox')).toHaveCount(0);
});
