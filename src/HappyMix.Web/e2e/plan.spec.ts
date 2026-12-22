import { expect, type Page, test } from '@playwright/test';

const server = '900000000000000001';
const people = { oleh: '900000000000000101', anna: '900000000000000102' };
const app = `/app/servers/${server}`;

async function signIn(page: Page, user: keyof typeof people = 'oleh', language = 'en') {
  await page.request.post('/preview/signin', { form: { userId: people[user] } });
  const session = await (await page.request.get('/api/v1/session')).json();
  const headers = { RequestVerificationToken: session.csrfToken };
  await page.request.put('/api/v1/session/language', { headers, data: { language } });
  return headers;
}

/** The page never scrolls sideways. */
const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

test('an event is created in three steps, confirmed and cancelled', async ({ page }) => {
  await signIn(page);
  const title = `Test ${Date.now()}`;
  await page.goto(`${app}/events`);
  await page.getByRole('link', { name: 'New event' }).click();
  await page.getByRole('button', { name: 'CS Friday stack' }).click();
  expect(await fits(page)).toBe(true);
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText(/of \d+ free the whole time/)).toBeVisible();
  await page.getByLabel('From').fill('23:15');
  await page.getByLabel('To', { exact: true }).fill('01:00');
  await expect(page.getByText('It ends on the next day.')).toBeVisible();
  // Tomorrow, so that the time isn't over whenever this runs.
  await page.getByRole('group', { name: 'Days' }).getByRole('button').nth(1).click();
  await page.getByRole('button', { name: 'Every week' }).click();
  expect(await fits(page)).toBe(true);
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Title').fill(title);
  await page.getByRole('button', { name: /^Create and invite/ }).click();

  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(page.getByText(/23:15–01:00/)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await page.getByRole('button', { name: /^Confirm with 1 of/ }).click();
  await expect(page.getByText('This date is confirmed.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel…' }).click();
  await page.getByRole('button', { name: 'Cancel all dates' }).click();
  await expect(page.getByText('All dates cancelled.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Confirm/ })).toHaveCount(0);
});

test('a vote is started, answered with one click, taken back and ended', async ({ page }) => {
  await signIn(page);
  const question = `Test ${Date.now()}?`;
  await page.goto(`${app}/votes`);
  await page.getByRole('button', { name: 'Start a vote' }).first().click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: 'Start the vote' })).toBeDisabled();
  await sheet.getByLabel('Question').fill(question);
  await sheet.getByLabel('Option 1').fill('Red');
  await sheet.getByLabel('Option 2').fill('Blue');
  await sheet.getByLabel('Who votes').selectOption('everyone');
  await sheet.getByRole('button', { name: 'Start the vote' }).click();
  const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: question }) });
  const blue = card.getByRole('button', { name: /Blue/ });
  await blue.click();
  await expect(blue).toHaveAttribute('aria-pressed', 'true');
  await expect(blue).toContainText('1');
  await expect(page.getByText('You voted for “Blue”.')).toBeVisible();
  await blue.click();
  await expect(blue).toHaveAttribute('aria-pressed', 'false');
  expect(await fits(page)).toBe(true);
  await card.getByRole('button', { name: 'End now' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'End now' }).click();
  await expect(page.getByRole('heading', { name: question })).toHaveCount(0);
  await page.getByRole('button', { name: 'Results' }).click();
  await expect(page.getByText(question)).toBeVisible();
});

test('exact times are typed for a day and copied', async ({ page }) => {
  const headers = await signIn(page, 'anna');
  const url = `/api/v1/servers/${server}/availability/week`;
  const before = await (await page.request.get(url)).json();
  await page.goto(`${app}/availability`);
  await page.getByRole('button', { name: 'Edit the times: Monday' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  while ((await sheet.getByRole('button', { name: 'Remove' }).count()) > 0)
    await sheet.getByRole('button', { name: 'Remove' }).first().click();
  await sheet.getByRole('button', { name: 'Add hours' }).click();
  await sheet.getByLabel('From').fill('18:30');
  await sheet.getByLabel('To', { exact: true }).fill('00:00');
  await sheet.getByRole('button', { name: 'Maybe' }).click();
  await sheet.getByRole('button', { name: 'Wed' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('18:30–24', { exact: true })).toHaveCount(2);
  await expect(page.getByText('Saved.')).toBeVisible();
  expect(await fits(page)).toBe(true);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await (await page.request.get(url)).json()).days).toEqual(before.days);
  await page.request.put(url, { headers, data: { days: before.days } });
});

test('one date changes without the usual week, and everyone sees it', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/availability`);
  await page.getByRole('button', { name: 'This week' }).click();
  const last = page.getByRole('button', { name: /^Edit the times/ }).last();
  const name = (await last.getAttribute('aria-label')) ?? '';
  await last.click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Add hours' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  // Sample members have other changed dates too.
  const changed = page.getByText('Changed', { exact: true });
  await expect(page.getByRole('button', { name: /^Edit the times/ }).last()).not.toHaveAccessibleName(name);
  const count = await changed.count();
  await page.getByRole('button', { name: `Back to the usual day: ${name.split(': ')[1]}` }).click();
  await expect(changed).toHaveCount(count - 1);
  await page.getByRole('button', { name: 'Everyone' }).click();
  await expect(page.getByRole('heading', { name: /free|hours/ })).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test('links from before the move still open their page', async ({ page }) => {
  await signIn(page);
  await page.goto(app);
  await page.getByRole('link', { name: 'Calendar' }).first().click();
  await expect(page).toHaveURL(`${app}/events`);
});

test.describe('on a computer', () => {
  test.skip(({ isMobile }) => isMobile);

  test('hours are painted with the mouse and undone', async ({ page }) => {
    await signIn(page, 'anna');
    await page.goto(`${app}/availability`);
    const row = page.getByRole('button', { name: 'Edit the times: Sunday' }).locator('xpath=../div').first();
    const box = await row.boundingBox();
    if (!box) throw new Error('no row');
    const before = await row.innerText();
    const x = (hour: number) => box.x + (box.width * (hour + 0.5)) / 24;
    const saved = page.waitForResponse(
      (response) => response.url().endsWith('/availability/week') && response.request().method() === 'PUT',
    );
    await page.mouse.move(x(9), box.y + 10);
    await page.mouse.down();
    await page.mouse.move(x(11), box.y + 10, { steps: 4 });
    await page.mouse.up();
    await saved;
    await expect(row).toContainText('09:00–12:00: Free');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(row).toHaveText(before);
  });

  test('an answer can be changed and undone', async ({ page }) => {
    const headers = await signIn(page, 'anna');
    const events = await (await page.request.get(`/api/v1/servers/${server}/events`)).json();
    const event = events.find((item: { isOrganizer: boolean }) => !item.isOrganizer);
    test.skip(!event);
    await page.request.put(`/api/v1/servers/${server}/events/${event.eventId}/dates/${event.date}/answer`, {
      headers,
      data: { going: true },
    });
    await page.goto(`${app}/events/${event.eventId}?date=${event.date}`);
    await page.getByRole('button', { name: 'Can’t', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'You can’t make it' })).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('heading', { name: 'You’re going' })).toBeVisible();
  });
});

for (const language of ['uk', 'ru'])
  test(`nothing is cut off in ${language}`, async ({ page }) => {
    await signIn(page, 'oleh', language);
    for (const path of ['events', 'events/new', 'votes', 'availability']) {
      await page.goto(`${app}/${path}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('status', { name: /./ })).toHaveCount(0);
      expect(await fits(page), path).toBe(true);
    }
    await signIn(page);
  });
