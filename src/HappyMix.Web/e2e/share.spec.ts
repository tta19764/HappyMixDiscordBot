import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { app, fits, server, shot, signIn } from './helpers';

test('a profile is posted and its link opens without signing in', async ({ page, browser }) => {
  const headers = await signIn(page, 'anna');
  const url = `/api/v1/servers/${server}/me/share`;
  await page.request.delete(url, { headers });
  await page.request.put(`/api/v1/servers/${server}/card/picture`, { headers, data: readFileSync('e2e/moving.gif') });
  const guests = await browser.newContext();
  const guest = await guests.newPage();
  try {
    await page.goto(`${app}/me`);
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Share my profile' });
    const preview = sheet.getByRole('region', { name: 'How others see it' });
    await expect(preview).toContainText('Anna Shevchenko');
    await expect(preview).toContainText('Dota 2');
    await sheet.getByRole('switch', { name: 'Your ranks in games' }).click();
    await expect(preview.getByRole('region', { name: 'Ranks in games' })).toHaveCount(0);
    await sheet.getByRole('switch', { name: 'Your ranks in games' }).click();
    await expect(sheet.getByText('There is no link yet')).toBeVisible();
    await shot(page, 'share');
    expect(await fits(page)).toBe(true);
    await sheet.getByRole('button', { name: 'general', exact: true }).click();
    await sheet.getByRole('button', { name: 'Post in #general' }).click();
    await expect(page.getByText('Posted in #general.')).toBeVisible();
    await expect(sheet).toHaveCount(0);

    // Posting made the link.
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    const link = await sheet.getByRole('textbox', { name: 'Link', exact: true }).inputValue();
    expect(link).toMatch(/\/p\/[\w-]{22}$/);
    const answer = await guest.goto(link);
    expect(answer?.status()).toBe(200);
    await expect(guest.getByRole('heading', { name: 'Anna Shevchenko' })).toBeVisible();
    await expect(guest).toHaveTitle(/Anna Shevchenko · /);
    await expect(guest.locator('main img[src*="/api/v1/shared/"]').last()).toBeVisible();
    await expect(guest.getByRole('region', { name: 'Ranks in games' })).toContainText('Dota 2');
    // A guest has nowhere to go from here.
    await expect(guest.getByRole('link')).toHaveCount(0);
    expect(await fits(guest)).toBe(true);
    await shot(guest, 'guest');

    // What is switched off is gone for guests at once.
    const saved = page.waitForResponse((response) => response.url().endsWith('/me/share') && response.ok());
    await sheet.getByRole('switch', { name: 'Your ranks in games' }).click();
    await saved;
    await guest.reload();
    await expect(guest.getByRole('heading', { name: 'Anna Shevchenko' })).toBeVisible();
    await expect(guest.getByRole('region', { name: 'Ranks in games' })).toHaveCount(0);

    // A member of the server can go on to the whole profile.
    const own = await page.context().newPage();
    await own.goto(link);
    await own.getByRole('link', { name: 'Open in HappyMix' }).click();
    await expect(own).toHaveURL(new RegExp(`${app}/`));
    await own.close();

    await sheet.getByRole('button', { name: 'Turn off' }).click();
    await page.getByRole('dialog', { name: 'Turn off the link?' }).getByRole('button', { name: 'Turn off' }).click();
    await expect(sheet.getByText('There is no link yet')).toBeVisible();
    expect((await guest.reload())?.status()).toBe(404);
    await expect(guest.getByRole('heading', { name: 'This link doesn’t work any more' })).toBeVisible();
  } finally {
    await guests.close();
    await page.request.delete(url, { headers });
    await page.request.delete(`/api/v1/servers/${server}/card/picture`, { headers });
  }
});
