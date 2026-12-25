import { expect, type Page, test } from '@playwright/test';

const server = '900000000000000001';
const people = { oleh: '900000000000000101', anna: '900000000000000102' };

/** A vote of the test's own: the sample ones may be answered already. */
async function startVote(page: Page) {
  const session = await (await page.request.get('/api/v1/session')).json();
  const headers = { RequestVerificationToken: session.csrfToken };
  const votes = `/api/v1/servers/${server}/votes`;
  const question = `Test ${crypto.randomUUID()}?`;
  const started = await page.request.post(votes, {
    headers,
    data: {
      requestId: crypto.randomUUID(),
      purpose: 'choice',
      everyone: true,
      question,
      options: ['Dune', 'Spirited Away'],
      multiple: false,
      coinVotes: false,
      minutes: 60,
      postToGroupChannel: false,
    },
  });
  expect(started.ok()).toBe(true);
  const { open } = await (await page.request.get(votes)).json();
  const { pollId } = open.find((vote: { question: string }) => vote.question === question);
  return { question, end: () => page.request.post(`${votes}/${pollId}/end`, { headers }) };
}

async function openHome(page: Page, user: keyof typeof people = 'oleh', language = 'en') {
  await page.request.post('/preview/signin', { form: { userId: people[user] } });
  const session = await (await page.request.get('/api/v1/session')).json();
  await page.request.put('/api/v1/session/language', {
    headers: { RequestVerificationToken: session.csrfToken },
    data: { language },
  });
  // Start from the same place, whatever an earlier run left.
  for (const [path, data] of [
    ['pins', []],
    ['bar', []],
    ['home/layout', { order: null, hidden: null }],
  ] as const)
    await page.request.put(`/api/v1/servers/${server}/${path}`, {
      headers: { RequestVerificationToken: session.csrfToken },
      data,
    });
  await page.goto('/app');
  await expect(page).toHaveURL(`/app/servers/${server}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

const block = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
/** The page never scrolls sideways. */
const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

test.describe('on a computer', () => {
  test.skip(({ isMobile }) => isMobile);

  test('Home shows my numbers first, and I choose what stays', async ({ page }) => {
    await openHome(page);
    const about = block(page, 'About you');
    const league = about.getByRole('link', { name: /League of Legends/ });
    await expect(league).toBeVisible();
    const tiles = await about.getByRole('link').count();
    await expect(page.getByRole('main').getByRole('region').first()).toHaveAccessibleName('About you');

    await page.getByRole('button', { name: 'Edit Home' }).click();
    const sheet = page.getByRole('dialog', { name: 'Edit Home' });
    await sheet.getByRole('switch', { name: /League of Legends/ }).click();
    await sheet.getByRole('switch', { name: /This week/ }).click();
    await sheet
      .getByRole('button', { name: /About you/ })
      .last()
      .click();
    await sheet.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(sheet).toBeHidden();

    await expect(about.getByRole('link')).toHaveCount(tiles - 1);
    await expect(block(page, 'This week')).toBeHidden();
    await expect(page.getByRole('main').getByRole('region').first()).toHaveAccessibleName('Needs your answer');

    // It is saved with my account, not in the browser.
    await page.reload();
    await expect(about.getByRole('link')).toHaveCount(tiles - 1);

    await page.getByRole('button', { name: 'Edit Home' }).click();
    await page.getByRole('button', { name: 'Back to default' }).click();
    await expect(about.getByRole('link')).toHaveCount(tiles);
    await expect(block(page, 'This week')).toBeVisible();
  });

  test('I vote and undo it', async ({ page }) => {
    await openHome(page);
    const { question, end } = await startVote(page);
    await page.reload();
    const needs = block(page, 'Needs your answer');
    const vote = needs.getByRole('listitem').filter({ hasText: question });
    await vote.getByRole('button', { name: /Spirited Away/ }).click();
    await expect(vote).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(vote.first()).toBeVisible();
    await end();
  });

  test('search opens with the keyboard, finds pages and pins them', async ({ page }) => {
    await openHome(page);
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'Search' }).fill('leader');
    const found = page.getByRole('option', { name: /Leaderboard/ });
    await expect(found).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Alt+Enter');
    await page.keyboard.press('Escape');
    const pin = page.getByRole('navigation').getByRole('button', { name: 'Remove from the menu: Leaderboard' });
    await expect(pin).toBeVisible();
    await pin.click();
    await expect(pin).toHaveCount(0);

    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'Search' }).fill('leader');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/app/servers/${server}/leaderboard`);
  });

  test('I call the bot and play a sound', async ({ page }) => {
    await openHome(page);
    const soundpad = block(page, 'Soundpad');
    const horn = soundpad.getByRole('button', { name: 'Play Air horn: 5 coins' });
    const call = soundpad.getByRole('button', { name: 'Call the bot' });
    await expect(horn).toBeVisible();
    // An earlier run may have left the bot in the channel.
    if (await call.isVisible()) {
      await expect(horn).toBeDisabled();
      await call.click();
      await expect(page.getByText('The bot joined CS2.')).toBeVisible();
    }
    await expect(horn).toBeEnabled({ timeout: 15_000 });
    await horn.click();
    await expect(page.getByText('Air horn is in the queue.')).toBeVisible();
    // The next one has to wait.
    await expect(soundpad.getByText(/Next sound in \d+ s/)).toBeVisible();
    await expect(horn).toBeDisabled();
  });

  test('sliders move with the arrows and with the keyboard', async ({ page }) => {
    await openHome(page);
    const clips = block(page, 'Fresh clips');
    const back = clips.getByRole('button', { name: 'Previous' });
    await expect(back).toBeDisabled();
    await clips.getByRole('button', { name: 'Next' }).click();
    await expect(back).toBeEnabled();
    await clips.getByRole('list').focus();
    await page.keyboard.press('Home');
    await expect(back).toBeDisabled();
  });

  test('sliders move on their own until I turn that off', async ({ page }) => {
    await openHome(page);
    const clips = block(page, 'Fresh clips');
    await expect(clips.getByRole('button', { name: 'Next' })).toBeVisible();
    await clips
      .getByRole('link')
      .last()
      .evaluate((card) => card.scrollIntoView({ block: 'center', inline: 'nearest' }));
    await clips.getByRole('list').evaluate((list) => list.scrollTo(0, 0));
    await page.mouse.move(0, 0);
    await expect(clips.getByRole('button', { name: 'Previous' })).toBeEnabled({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Edit Home' }).click();
    await page.getByRole('switch', { name: 'Sliders move on their own' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(clips.getByRole('button', { name: 'Next' })).toBeVisible();
    await expect(clips.getByRole('button', { name: 'Stop moving' })).toBeHidden();
  });

  test('theme and language change at once and stay', async ({ page }) => {
    await openHome(page);
    await page.getByRole('button', { name: 'Account' }).click();
    // The device's row has its own picture, and a check mark only while it is chosen.
    const device = page.getByRole('menuitemradio', { name: 'As on the device' });
    await device.click();
    await expect(device.locator('svg')).toHaveCount(2);
    await page.getByRole('menuitemradio', { name: 'Sand' }).click();
    await expect(device.locator('svg')).toHaveCount(1);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('menuitemradio', { name: 'Dracula' }).click();
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(40, 42, 54)');
    await page.getByRole('menuitemradio', { name: 'Українська' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
    await expect(page.getByRole('menuitemradio', { name: 'Токійська ніч' })).toBeVisible();
    // Only the chosen language has the check mark.
    await expect(page.getByRole('menuitemradio', { name: 'Українська' }).locator('svg')).toBeVisible();
    await expect(page.getByRole('menuitemradio', { name: 'English' }).locator('svg')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dracula');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(40, 42, 54)');
    await expect(page.getByRole('heading', { name: 'Чекає на відповідь' })).toBeVisible();
  });

  test('a member without the right sees no admin pages', async ({ page }) => {
    await openHome(page, 'anna');
    await expect(page.getByRole('navigation').getByRole('button', { name: 'Plan' })).toBeVisible();
    await expect(page.getByRole('navigation').getByRole('button', { name: 'Admin' })).toHaveCount(0);
    await page.goto('/app/servers/123');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('navigation')).toHaveCount(0);
  });

  test('icons keep still with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openHome(page);
    const link = page.getByRole('navigation').getByRole('link', { name: 'Groups' });
    await link.hover();
    expect(
      await link.evaluate(
        (item) =>
          item.getAnimations({ subtree: true }).filter((move) => move.constructor.name === 'CSSAnimation').length,
      ),
    ).toBe(0);
  });
});

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile);

  test('Home fits, and the bottom bar opens the pages', async ({ page }) => {
    await openHome(page);
    await expect(block(page, 'Needs your answer')).toBeVisible();
    expect(await fits(page)).toBe(true);
    const bar = page.getByRole('navigation', { name: 'Menu' });
    const names = async () =>
      (await bar.getByRole('link').allInnerTexts()).map((name) => name.replace(/\s*\d.*$/s, ''));
    expect(await names()).toEqual(['Home', 'Games', 'Esports', 'Groups', 'Profile']);
    await bar.getByRole('link', { name: 'Esports' }).click();
    await expect(page).toHaveURL(new RegExp(`/app/servers/${server}/esports`));
    await expect(bar.getByRole('link', { name: 'Esports' })).toHaveAttribute('aria-current', 'page');
    await bar.getByRole('button', { name: /^More/ }).click();
    const more = page.getByRole('dialog', { name: 'More' });
    await expect(more.getByRole('link', { name: /^Events/ })).toHaveAttribute('href', `/app/servers/${server}/events`);
    await expect(more.getByRole('link', { name: 'Leaderboard' })).toBeVisible();
    // What is in the bar isn't here once more.
    await expect(more.getByRole('link', { name: 'Esports' })).toHaveCount(0);
  });

  test('everyone chooses the pages of their bar', async ({ page }) => {
    await openHome(page);
    const bar = page.getByRole('navigation', { name: 'Menu' });
    await bar.getByRole('button', { name: /^More/ }).click();
    await page.getByRole('button', { name: 'Bottom bar' }).click();
    const choose = page.getByRole('dialog', { name: 'Bottom bar' });
    const saved = () =>
      page.waitForResponse((answer) => answer.url().endsWith('/bar') && answer.request().method() === 'PUT');
    let answer = saved();
    await choose.getByLabel('Place 2').selectOption('Clips');
    expect((await answer).status()).toBe(200);
    // A page that is in the bar already changes places.
    answer = saved();
    await choose.getByLabel('Place 1').selectOption('Profile');
    expect((await answer).status()).toBe(200);
    await expect(choose.getByLabel('Place 4')).toHaveValue('games');
    await page.reload();
    await expect(bar.getByRole('link').nth(1)).toHaveText('Profile');
    await expect(bar.getByRole('link').nth(2)).toHaveText('Clips');
    await expect(bar.getByRole('link').nth(4)).toHaveText('Games');
    await bar.getByRole('button', { name: /^More/ }).click();
    await page.getByRole('button', { name: 'Bottom bar' }).click();
    answer = saved();
    await choose.getByRole('button', { name: 'Back to default' }).click();
    expect((await answer).status()).toBe(200);
    await expect(choose.getByLabel('Place 1')).toHaveValue('games');
  });

  test('a waiting row opens in place of the first card', async ({ page }) => {
    await openHome(page);
    // Two, so that one of them is a row whatever else waits.
    const votes = [await startVote(page), await startVote(page)];
    await page.reload();
    const needs = block(page, 'Needs your answer');
    const mine = new RegExp(votes.map((vote) => vote.question.slice(0, -1)).join('|'));
    const row = needs.getByRole('button', { name: mine }).last();
    const text = await row.innerText();
    const question = votes.map((vote) => vote.question).find((item) => text.includes(item));
    await row.click();
    await expect(needs.getByRole('heading', { name: question })).toBeVisible();
    await expect(needs.getByRole('button', { name: /Spirited Away/ })).toBeVisible();
    for (const vote of votes) await vote.end();
  });

  for (const language of ['uk', 'ru'])
    test(`Home fits in ${language}`, async ({ page }) => {
      await openHome(page, 'oleh', language);
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      await expect(page.getByRole('main').getByRole('region').nth(3)).toBeVisible();
      expect(await fits(page)).toBe(true);
    });
});
