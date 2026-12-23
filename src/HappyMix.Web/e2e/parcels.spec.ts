import { expect, test } from '@playwright/test';
import { app, fits, shot, signIn } from './helpers';

test('parcels are listed, added, renamed and removed', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/parcels`);
  const main = page.getByRole('main');
  const ready = main.getByRole('article', { name: 'Gift for Anna' });
  await expect(ready.getByText('Ready to pick up')).toBeVisible();
  await expect(main.getByRole('article', { name: 'New keyboard' }).getByText('₴868.56')).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'parcels', true);

  await main.getByLabel('Tracking number').fill('123');
  await main.getByRole('button', { name: 'Add a parcel' }).click();
  await expect(page.getByText(/14 digits/)).toBeVisible();
  const number = `204507${Date.now().toString().slice(-7)}2`;
  await main.getByLabel('Tracking number').fill(number);
  await main.getByLabel('Name (optional)').fill('Test parcel');
  await main.getByRole('button', { name: 'Add a parcel' }).click();
  const added = main.getByRole('article', { name: 'Test parcel', exact: true });
  await expect(added).toBeVisible();
  // Without a phone it says what is missing.
  await expect(added.getByText(/Add the phone on the parcel/)).toBeVisible();
  await added.getByRole('button', { name: 'Add a phone' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Name (optional)').fill('Renamed parcel');
  await sheet.getByLabel('Phone on the parcel (optional)').fill('050 123 45 67');
  await sheet.getByRole('button', { name: 'Save' }).click();
  const renamed = main.getByRole('article', { name: 'Renamed parcel' });
  await expect(renamed.getByText('₴868.56')).toBeVisible();

  await renamed.getByRole('button', { name: /^Actions/ }).click();
  await page.getByRole('menuitem', { name: 'Remove' }).click();
  await expect(renamed).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(renamed).toBeVisible();
  await renamed.getByRole('button', { name: /^Actions/ }).click();
  await page.getByRole('menuitem', { name: 'Remove' }).click();
  await expect(renamed).toHaveCount(0);
});

test('a phone and a key bring more, and both can be taken back', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/parcels/details`);
  const main = page.getByRole('main');
  await expect(main.getByText('How much you see')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await shot(page, 'parcels-details', true);
  await main.getByLabel('Phone number').fill('0501234567');
  await main.getByRole('button', { name: 'Save the phone' }).click();
  await expect(main.getByText('Saved: +380 •• ••• 45 67')).toBeVisible();
  await main.getByRole('button', { name: 'Forget the phone' }).click();
  await expect(main.getByText(/^Saved:/)).toHaveCount(0);

  await main.getByLabel('API key').fill('0'.repeat(32));
  await main.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByText(/didn’t take this key/)).toBeVisible();
  await main.getByLabel('API key').fill('a'.repeat(32));
  await main.getByRole('button', { name: 'Connect' }).click();
  await expect(main.getByText(/Your key works/)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await main.getByRole('link', { name: /^On the way/ }).click();
  await expect(main.getByText('Found by your key').first()).toBeVisible();
  await page.goto(`${app}/parcels/details`);
  await main.getByRole('button', { name: 'Remove the key' }).click();
  await expect(main.getByText(/Your key works/)).toHaveCount(0);
});

test('messages can be chosen and tried', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/parcels/messages`);
  const main = page.getByRole('main');
  const moving = main.getByRole('switch', { name: /on the way or with the courier/ });
  const before = await moving.isChecked();
  // The switch changes at once; reloading before the save is done would cancel it.
  const saved = page.waitForResponse((answer) => answer.url().endsWith('/parcels/messages') && answer.ok());
  await moving.click();
  await expect(moving).toBeChecked({ checked: !before });
  await saved;
  await main.getByRole('button', { name: 'Send me a test message' }).click();
  // The phone run may come less than a minute after the desktop one.
  await expect(page.getByText(/^Sent\. Look in|sent less than a minute ago/)).toBeVisible();
  await page.reload();
  await expect(moving).toBeChecked({ checked: !before });
  expect(await fits(page)).toBe(true);
  await shot(page, 'parcels-messages', true);
});
