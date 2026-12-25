import { expect, type Page, test } from '@playwright/test';
import { app, fits, people, shot, signIn } from './helpers';

const lobby = '900000000000003001';
const cs = '900000000000003002';

const move = async (page: Page, userId: string, channelId?: string) => {
  const answer = await page.request.post('/preview/voice', { form: { userId, ...(channelId && { channelId }) } });
  expect(answer.ok()).toBe(true);
};

test('someone who comes to voice shows on an open page', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone shows only how many there are');
  await signIn(page);
  const live = page.waitForResponse((one) => one.url().includes('/live/'));
  await page.goto(app);
  await live;
  const voice = page.getByRole('region', { name: 'In voice now' });
  await expect(voice.getByRole('button', { name: /Max Bondar/ })).toBeVisible();
  try {
    await move(page, people.max);
    await expect(voice.getByRole('button', { name: /Max Bondar/ })).toHaveCount(0, { timeout: 6000 });
    // Two changes right after each other: the last one counts.
    await move(page, people.max, lobby);
    await move(page, people.max, cs);
    await expect(voice.getByRole('button', { name: /Max Bondar/ })).toBeVisible({ timeout: 6000 });
  } finally {
    await move(page, people.max, cs);
  }
});

test('sounds that others play show in the queue and in what was played', async ({ page, browser, isMobile }) => {
  test.skip(isMobile, 'both would use the same soundpad');
  await signIn(page);
  const live = page.waitForResponse((one) => one.url().includes('/live/'));
  await page.goto(`${app}/soundpad`);
  await live;
  const recent = page.getByRole('region', { name: 'Played lately' });
  await expect(recent).toBeVisible();

  const context = await browser.newContext();
  const other = await context.newPage();
  let headers = await signIn(other, 'anna');
  const pad = '/api/v1/servers/900000000000000001/soundpad';
  const { sounds, step } = await (await other.request.get(pad)).json();
  const [first, second] = sounds.filter((sound: { price: number }) => sound.price <= 5);
  const post = async (path: string) => {
    const answer = await other.request.post(`${pad}/${path}`, { headers });
    expect(answer.ok(), await answer.text()).toBe(true);
  };
  // Another test may have called it already.
  if (step === 'call') await post('call');
  // One person has to wait between sounds, two people don't.
  await post(`sounds/${first.id}/play`);
  headers = await signIn(other, 'max');
  await post(`sounds/${second.id}/play`);
  // The sound that plays moves.
  const now = page.locator('li[aria-current]');
  await expect(now).toContainText('Playing now');
  await expect(now.locator('.sound-bounce')).toHaveCount(1);
  const queue = page.getByRole('region', { name: 'Up next' });
  await expect(queue.getByText(second.name)).toBeVisible({ timeout: 3000 });
  await shot(page, 'soundpad-queue', true);
  expect(await fits(page)).toBe(true);
  await expect(recent.getByRole('listitem').first()).toContainText(second.name);
  await expect(recent.getByRole('listitem').first()).toContainText('Max Bondar');
  await expect(queue).toHaveCount(0, { timeout: 10_000 });
  await expect(now).toHaveCount(0, { timeout: 10_000 });
  await context.close();
});

test('looks move where people are shown', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await signIn(page);
  await page.goto(`${app}/people`);
  const moving = page.getByRole('main').locator('.look-move').first();
  await expect(moving).toBeAttached();
  expect(await moving.evaluate((element) => getComputedStyle(element).animationPlayState)).toContain('running');
  await shot(page, 'members-looks', true);
});

test('what takes long shows that it is on its way', async ({ page }) => {
  await signIn(page);
  await page.route('**/leaderboard*', async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  await page.goto(`${app}/leaderboard`);
  await expect(page.locator('[data-scene="leaderboard"]').first()).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Loading' })).toBeAttached();
  await shot(page, 'loading');
  await expect(page.locator('main [role=status] [data-scene]')).toHaveCount(0);
});

test('the bell is on every page', async ({ page }) => {
  await signIn(page);
  for (const path of ['', '/people', '/settings', '/coins']) {
    await page.goto(`${app}${path}`);
    const bell = page.getByRole('button', { name: /^Notices/ }).filter({ visible: true });
    await expect(bell).toHaveCount(1);
  }
  await page
    .getByRole('button', { name: /^Notices/ })
    .filter({ visible: true })
    .click();
  await expect(page.getByRole('dialog', { name: 'Notices' })).toBeVisible();
  await shot(page, 'bell');
  expect(await fits(page)).toBe(true);
});
