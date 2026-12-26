import { expect, test } from '@playwright/test';
import { app, fits, shot, signIn } from './helpers';

test('a streak is marked day by day', async ({ page }, info) => {
  // Each browser size has a person of its own.
  await signIn(page, info.project.name === 'phone' ? 'anna' : undefined);
  await page.goto(`${app}/streaks`);
  const card = page.getByRole('main').getByRole('listitem').filter({ hasText: 'TikTok' }).first();
  await expect(card.getByText('49 days in a row')).toBeVisible();
  await expect(card.getByText('From 18:00 · Every hour · Private message in Discord')).toBeVisible();
  await expect(card.getByRole('img', { name: /: done$/ })).toHaveCount(5);
  await expect(page.getByText('Reminders are off')).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'streaks', true);

  // The page shows it at once; a reload before the answer would cancel the change.
  const saved = page.waitForResponse(
    (answer) => answer.request().method() === 'PUT' && answer.url().includes('/streaks/'),
  );
  await card.getByRole('button', { name: 'Mark today as done' }).click();
  await expect(card.getByText('50 days in a row')).toBeVisible();
  await saved;
  await page.reload();
  const done = card.getByRole('button', { name: 'Done today' });
  await expect(done).toHaveAttribute('aria-pressed', 'true');
  await done.click();
  await expect(card.getByText('49 days in a row')).toBeVisible();

  // Without yesterday nothing is left of it.
  await card.getByRole('button', { name: /: done$/ }).click();
  await expect(card.getByText('0 days in a row')).toBeVisible();
  await card
    .getByRole('button', { name: /: not done$/ })
    .first()
    .click();
  await expect(card.getByText('49 days in a row')).toBeVisible();
});

test('a streak is added with its own reminders, changed and removed', async ({ page }, info) => {
  await signIn(page, 'max');
  await page.goto(`${app}/streaks`);
  const main = page.getByRole('main');
  const name = `Reading ${info.project.name} ${Date.now()}`;
  await main.getByRole('button', { name: 'Add a streak' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled();
  await sheet.getByLabel('What').fill(name);
  await sheet.getByLabel('Days in a row, without today').fill('7');
  await sheet.getByLabel('First reminder').fill('20:15');
  await sheet.getByLabel('Again, until it’s done').selectOption('Every 30 minutes');
  await sheet.getByLabel('Where').selectOption({ index: 2 });
  await expect(sheet.getByText('Everyone in the channel sees it', { exact: false })).toBeVisible();
  await shot(page, 'streak-add');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);

  const card = main.getByRole('listitem').filter({ hasText: name }).first();
  await expect(card.getByText('7 days in a row')).toBeVisible();
  await expect(card.getByText(/^From 20:15 · Every 30 minutes · #/)).toBeVisible();
  await card.getByRole('button', { name: `Change the streak: ${name}` }).click();
  await sheet.getByRole('switch', { name: 'Remind me' }).uncheck();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(card.getByText('Reminders are off')).toBeVisible();

  await card.getByRole('button', { name: `Change the streak: ${name}` }).click();
  await sheet.getByRole('button', { name: 'Remove the streak' }).click();
  await sheet.getByRole('button', { name: 'Remove the streak' }).click();
  await expect(main.getByText(name)).toHaveCount(0);
});
