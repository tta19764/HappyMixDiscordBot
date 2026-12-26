import { expect, test } from '@playwright/test';
import { app, fits, saved, shot, signIn } from './helpers';

test('a crew is put together for Barotrauma', async ({ page }) => {
  await signIn(page, 'max');
  await page.goto(`${app}/games/barotrauma/crew`);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'Barotrauma' })).toBeVisible();
  const status = main.getByRole('status').last();
  // The captain can also guard the ship, but not both at once.
  await expect(status).toHaveText('Missing: Security Officer');
  await saved(page, '/crew/me', () => main.getByRole('button', { name: 'Pick Security Officer' }).click());
  await expect(status).toHaveText('Every post is filled. Dive!');
  expect(await fits(page)).toBe(true);
  await page.waitForTimeout(700);
  await shot(page, 'crew', true);
  // Without the doctor the post stays empty, though the assistant could do it: then the assistant does.
  await main.getByRole('button', { name: /^Anna/ }).click();
  await expect(status).toHaveText('Every post is filled. Dive!');
  await saved(page, '/crew/me', () => main.getByRole('button', { name: /^Security Officer: your choice/ }).click());
  await expect(status).toHaveText('Missing: Security Officer');
});

test('jobs move, and hold still for those who ask for it', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/games/barotrauma/crew`);
  const sweep = page.locator('.look-own-spin').first();
  await expect(sweep).toBeAttached();
  const name = () => sweep.evaluate((it) => getComputedStyle(it).animationName);
  expect(await name()).toBe('look-turn');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await name()).toBe('none');
});

test('an administrator sees which roles will be made, and only then makes them', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/games/barotrauma/crew`);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Roles in Discord' }).click();
  const sheet = page.getByRole('dialog');
  const save = sheet.getByRole('button', { name: 'Save' });
  await expect(sheet.getByText('Nothing changes.')).toBeVisible();
  await expect(save).toBeDisabled();
  await sheet.getByLabel('Role for Captain').selectOption('Make a new role');
  await expect(sheet.getByText('New roles without any rights: Captain')).toBeVisible();
  await shot(page, 'crew-roles');
  await saved(page, '/crew/roles', () => save.click());
  await expect(sheet).toBeHidden();

  // The captain has it now, in its own dress.
  await page.goto(`${app}/games/barotrauma/crew`);
  await main.getByRole('button', { name: 'Roles in Discord' }).click();
  await sheet.getByLabel('Role for Captain').selectOption('No role');
  await sheet.getByLabel('Also delete the roles HappyMix made that are no longer given').check();
  await saved(page, '/crew/roles', () => save.click());
  await expect(sheet).toBeHidden();
});
