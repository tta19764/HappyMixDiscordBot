import { expect, test } from '@playwright/test';
import { app, fits, server, signIn } from './helpers';

const api = `/api/v1/servers/${server}`;

test('Help says what each page is for and lists the Discord commands', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(app);
  if (test.info().project.name === 'phone') await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('link', { name: 'Help', exact: true }).click();
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Start here' })).toBeVisible();
  // Anna isn't an administrator.
  await expect(main.getByRole('link', { name: /^Leaderboard/ })).toBeVisible();
  await expect(main.getByRole('link', { name: /^Logs/ })).toHaveCount(0);
  expect(await fits(page)).toBe(true);

  await main.getByRole('link', { name: 'Discord commands' }).click();
  await main.getByPlaceholder('Find a command').fill('/group inv');
  const command = main.getByText('/group invite', { exact: true });
  await command.click();
  await expect(main.locator('details[open]').getByText('Required').first()).toBeVisible();
  await expect(main.getByText('/help', { exact: true })).toHaveCount(0);
  await main.getByPlaceholder('Find a command').fill('nothing like this');
  await expect(main.getByText('No such command')).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test('an event gets its own channel and goes back to its group', async ({ page }) => {
  const headers = await signIn(page);
  const events: { eventId: string; groupName: string | null }[] = await (
    await page.request.get(`${api}/events`)
  ).json();
  const event = events.find((item) => item.groupName);
  test.skip(!event, 'No event of a group in the sample data');
  const address = `${api}/events/${event?.eventId}/notifications`;
  await page.request.delete(address, { headers });
  await page.goto(`${app}/events/${event?.eventId}`);
  await page.getByRole('button', { name: 'Posts in Discord' }).click();
  const sheet = page.getByRole('dialog', { name: 'Posts in Discord' });
  await sheet.getByText('Its own', { exact: true }).click();
  const channel = sheet.getByRole('combobox', { name: /^Channel/ });
  const name = await channel.locator('option').nth(2).textContent();
  await channel.selectOption({ label: name ?? '' });
  await expect.poll(async () => (await (await page.request.get(address)).json()).state.posts.enabled).toBe(true);
  await sheet.getByText('Same as the group', { exact: true }).click();
  await expect.poll(async () => (await (await page.request.get(address)).json()).state.own).toBe(false);
  await expect(channel).toHaveCount(0);
  expect(await fits(page)).toBe(true);
});

test('a link is approved by the other account only', async ({ page }) => {
  const headers = await signIn(page, 'anna');
  const made = await (await page.request.post(`${api}/me/accounts/requests`, { headers })).json();
  const address = `/links/${server}/approve/${made.id}?t=${encodeURIComponent(made.token)}`;
  await page.goto(address);
  await expect(page.getByRole('heading', { name: 'Sign in as your other account' })).toBeVisible();

  await signIn(page, 'oleh');
  await page.goto(address);
  await expect(page).toHaveURL(new RegExp(`/me/accounts/approve/${made.id}`));
  await expect(page.getByRole('button', { name: 'Link the accounts' })).toBeVisible();
  expect(await fits(page)).toBe(true);
  // Linking would change the sample people for the other tests.
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(`${app}/me/accounts`);

  await page.goto(address.replace(/\?.*/, '?t=wrong'));
  await expect(page.getByRole('heading', { name: 'This link can’t be used' })).toBeVisible();
  await page.request.delete(`${api}/me/accounts/requests/${made.id}`, {
    headers: await signIn(page, 'anna'),
  });
});

test('signing out leads to a sign-in page that knows the way back', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/help`);
  if (test.info().project.name === 'phone') await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('button', { name: 'Your account and settings', exact: true }).filter({ visible: true }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to HappyMix' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('signed out');
  await page.goto(`/login?returnUrl=${encodeURIComponent(`${app}/help`)}`);
  await expect(page.locator('form[action="/login"] input[name=returnUrl]')).toHaveValue(`${app}/help`);
  await page.getByRole('button', { name: 'Українська' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
  expect(await fits(page)).toBe(true);
});
