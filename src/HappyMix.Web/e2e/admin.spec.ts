import { expect, test } from '@playwright/test';
import { app, fits, people, shot, signIn } from './helpers';

test('a job says what it does, gets another interval and is undone', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/developer`);
  const job = page.locator('details').filter({ hasText: 'Clip links' });
  await job.locator('summary').click();
  await expect(job.getByText('Checks each clip about once a day')).toBeVisible();
  const field = job.getByRole('textbox', { name: /^Time between runs/ });
  const before = await field.inputValue();
  await field.fill('0');
  await expect(job.getByRole('button', { name: 'Save' })).toBeDisabled();
  await field.fill(String(Number(before) - 1));
  await job.getByRole('button', { name: 'Save' }).click();
  await expect(job.getByText('Changed', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(field).toHaveValue(before);
  await expect(job.getByText('Changed', { exact: true })).toHaveCount(0);
  await job.getByRole('button', { name: /^Run now/ }).click();
  await expect(page.getByText('Started: Clip links.')).toBeVisible();
});

test('queues and limits open to a short explanation', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/developer`);
  await page.getByRole('link', { name: 'Queues' }).click();
  await page.locator('summary').filter({ hasText: 'Item prices' }).click();
  await expect(page.getByText('Prices of skins and items come from the Steam market.')).toBeVisible();
  await page.getByRole('link', { name: 'Limits' }).click();
  await page.locator('summary').filter({ hasText: 'Dota 2 questions a day' }).click();
  await expect(page.getByText('OpenDota gives 2,000 free questions a day.')).toBeVisible();
});

test('the bot’s own settings are saved and undone', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/settings`);
  await page.getByRole('link', { name: /^Bot settings/ }).click();
  const field = page.getByRole('textbox', { name: 'Keep logs for' });
  const before = await field.inputValue();
  await field.fill(before === '20' ? '21' : '20');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('You have unsaved changes.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(field).toHaveValue(before);
});

test('one member’s page shows what is kept, and makes them a regular', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/settings/members/${people.anna}`);
  await expect(page.getByRole('heading', { name: 'Anna Shevchenko' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Reading of stats' })).toBeVisible();
  await page.getByRole('button', { name: 'Make a regular' }).click();
  await expect(page.getByRole('button', { name: 'Not a regular' })).toBeVisible();
  await page.goto(`${app}/membership/regulars`);
  await page.getByRole('button', { name: 'Not a regular · Anna Shevchenko' }).click();
  await expect(page.getByText('No regulars yet')).toBeVisible();
});

test('logs are filtered and open to their details', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/logs`);
  await page.getByLabel('When').selectOption('all');
  await page.getByRole('searchbox', { name: 'Search' }).fill('CreateEventCommand');
  const line = page.locator('details').filter({ hasText: 'CreateEventCommand' }).first();
  await line.locator('summary').click();
  await expect(line.getByText('HappyMix.Application.Logging.CommandLoggingBehavior')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search' }).fill('nothing says this');
  await expect(page.getByText('Nothing here')).toBeVisible();
  const href = await page.getByRole('link', { name: 'Download as a file' }).getAttribute('href');
  expect(href).toContain('text=nothing+says+this');
  expect((await page.request.get(href ?? '')).headers()['content-type']).toContain('text/csv');
});

test('activity is charted, sorted, and quiet channels ask before they are deleted', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/activity`);
  await page.getByRole('group', { name: 'Messages' }).getByRole('button').last().focus();
  await expect(page.getByText(/ · people: \d+/).first()).toBeVisible();
  await page.getByRole('link', { name: 'Members', exact: true }).last().click();
  await page.getByRole('searchbox', { name: 'Find by name' }).fill('anna');
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1);
  await page.getByRole('link', { name: 'Clean up' }).click();
  await page.getByRole('checkbox', { name: /^penalties/ }).check();
  await page.getByRole('button', { name: 'Delete 1 channel' }).click();
  await expect(page.getByRole('dialog')).toContainText('This can’t be undone.');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('checkbox', { name: /^penalties/ })).toBeChecked();
});

test('linking two accounts shows what changes first', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/account-links`);
  await page.getByRole('button', { name: 'Link two accounts' }).click();
  await page.getByRole('combobox', { name: /^Main account/ }).selectOption({ label: 'Anna Shevchenko' });
  await page.getByRole('combobox', { name: /^Other account/ }).selectOption({ label: 'Max Bondar' });
  await page.getByRole('button', { name: 'See what changes' }).click();
  await expect(page.getByText('Nothing is deleted without asking you.')).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('combobox', { name: /^Main account/ })).toHaveValue(people.anna);
});

test('the admin pages fit the screen in Ukrainian, and members don’t get them', async ({ page }) => {
  await signIn(page, 'oleh', 'uk');
  for (const path of [
    'activity',
    'activity/cleanup',
    'membership/guests',
    'account-links',
    'logs',
    'developer',
    `settings/members/${people.oleh}`,
  ]) {
    await page.goto(`${app}/${path}`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.waitForLoadState('networkidle');
    expect(await fits(page), path).toBe(true);
  }
  await signIn(page, 'anna');
  for (const path of ['logs', 'activity', 'membership', 'account-links', 'bot/jobs'])
    expect((await page.request.get(`/api/v1/servers/900000000000000001/${path}`)).status(), path).toBe(403);
  await signIn(page);
});

test('both clean-up lists are the same height', async ({ page, isMobile }) => {
  test.skip(isMobile, 'one below the other');
  await page.setViewportSize({ width: 1500, height: 900 });
  await signIn(page);
  await page.goto(`${app}/activity/cleanup`);
  const card = (name: string) =>
    page.getByRole('heading', { name, exact: true }).locator('xpath=ancestor::*[contains(@class,"rounded-card")][1]');
  await expect(card('Quiet channels')).toBeVisible();
  // The page slides in when it opens.
  await page
    .locator('.page-enter')
    .evaluate((element) => Promise.all(element.getAnimations().map((one) => one.finished)));
  const [members, channels] = await Promise.all([
    card('Inactive members').boundingBox(),
    card('Quiet channels').boundingBox(),
  ]);
  expect(channels?.height).toBe(members?.height);
  expect(channels?.y).toBe(members?.y);
  await shot(page, 'cleanup');
});

test('the account stays at the bottom of the screen on a low window', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have a bar instead');
  await page.setViewportSize({ width: 1280, height: 520 });
  await signIn(page);
  await page.goto(`${app}/leaderboard`);
  const menu = page.getByRole('navigation', { name: 'Menu' });
  const account = menu.getByRole('button', { name: 'Account' });
  await expect(account).toBeInViewport({ ratio: 1 });
  // The row grows a little when the coins load, so its lower edge is what stays.
  const gap = async () => {
    const box = await account.boundingBox();
    return box ? 520 - box.y - box.height : Number.NaN;
  };
  expect(await gap()).toBeLessThan(24);
  await menu.getByRole('link', { name: 'Help' }).scrollIntoViewIfNeeded();
  await page.mouse.move(900, 300);
  await page.mouse.wheel(0, 2000);
  await expect(account).toBeInViewport({ ratio: 1 });
  expect(await gap()).toBeLessThan(24);
  await shot(page, 'sidebar');
});

test('a group opened in the side menu scrolls until all its links are seen', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have a bar instead');
  await page.setViewportSize({ width: 1280, height: 720 });
  await signIn(page);
  await page.goto(`${app}/leaderboard`);
  const menu = page.getByRole('navigation', { name: 'Menu' });
  const admin = menu.getByRole('button', { name: 'Admin' });
  const links = admin.locator('xpath=..').getByRole('link');
  await admin.click();
  await expect(admin).toBeInViewport({ ratio: 1 });
  await expect(links.first()).toBeInViewport({ ratio: 1 });
  await expect(links.last()).toBeInViewport({ ratio: 1 });
  await shot(page, 'sidebar-group');
  // Too tall for the menu: it starts at its name.
  await admin.click();
  await page.setViewportSize({ width: 1280, height: 420 });
  await admin.click();
  await expect(links.first()).toBeInViewport({ ratio: 1 });
  await expect(admin).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
