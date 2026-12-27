import { expect, test } from '@playwright/test';
import { app, fits, server, shot, signIn } from './helpers';

const api = `/api/v1/servers/${server}`;

test('this season shows how many episodes are out and when the next one comes', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/anime`);
  const main = page.getByRole('main');
  const card = (name: string) => main.getByRole('listitem').filter({ hasText: name });
  await expect(card('Black Clover Season 2')).toContainText('Episodes out: 9 of 13');
  await expect(card('Black Clover Season 2')).toContainText(/Episode 10: (Today|Tomorrow), \d\d:30/);
  // Nobody has said how long this one is.
  await expect(card('Tokyo Revengers')).toContainText('Episodes out: 9, total not announced');
  await expect(card('Reincarnated as a Sword')).toContainText('On a break');
  // One that began long ago goes on, and one that has ended isn't among what airs.
  await expect(card('ONE PIECE')).toBeVisible();
  await expect(card('The Apothecary Diaries')).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  await shot(page, 'anime-now', true);

  await main.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Ended' }).click();
  await expect(card('The Apothecary Diaries')).toContainText('Episodes out: 12 of 12');
  await main.getByLabel('Kind').selectOption('film');
  await expect(main.getByRole('listitem')).toHaveCount(1);
  await main.getByRole('searchbox').fill('nothing like this');
  await expect(main.getByText('Nothing found')).toBeVisible();
});

test('the timetable has a week of episodes by day', async ({ page, isMobile }) => {
  await signIn(page);
  await page.goto(`${app}/anime/week`);
  const main = page.getByRole('main');
  await expect(main.getByText(/in your time zone/)).toBeVisible();
  if (isMobile) {
    // One day at a time; the last one is a week from now.
    const days = main.getByRole('group', { name: 'Days' }).getByRole('button');
    await expect(days).toHaveCount(7);
    await days.filter({ hasNotText: /0$/ }).last().click();
  } else await expect(main.getByRole('heading', { level: 2 })).toHaveCount(7);
  await expect(main.getByRole('button', { name: /Episode \d+/ }).first()).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'anime-week', true);
});

test('an episode is at the time of the viewer, not of the server', async ({ browser, isMobile }) => {
  test.skip(isMobile, 'the same rule');
  const times: string[] = [];
  for (const timezoneId of ['Europe/Kyiv', 'Asia/Tokyo']) {
    const context = await browser.newContext({ timezoneId, viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    await signIn(page);
    await page.goto(`${app}/anime`);
    const card = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Black Clover Season 2' });
    times.push(/\d\d:\d\d/.exec(await card.innerText())?.[0] ?? '');
    await context.close();
  }
  const [kyiv = '', tokyo = ''] = times;
  const hours = (Number(tokyo.slice(0, 2)) - Number(kyiv.slice(0, 2)) + 24) % 24;
  // Six in summer, seven in winter.
  expect([6, 7]).toContain(hours);
});

test('the next season goes by date and says when a date isn’t known', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/anime/next`);
  const main = page.getByRole('main');
  const sections = main.getByRole('region');
  // The one that has started is Chinese; those show only when asked for, and the browser remembers it.
  await expect(sections.last()).toHaveAccessibleName('No date yet');
  await expect(main.getByText('Huo Wang')).toHaveCount(0);
  await main.getByRole('checkbox', { name: 'Show Chinese and Korean titles' }).check();
  await expect(main.getByText('Huo Wang')).toBeVisible();
  await page.reload();
  await expect(sections.first()).toHaveAccessibleName('Already started');
  await expect(sections.last()).toHaveAccessibleName('No date yet');
  await expect(sections.last()).toContainText('Golden Kamuy');
  const first = sections.nth(1).getByRole('listitem');
  await expect(first.first()).toContainText('Sekiro');
  await expect(first.last()).toContainText('day not announced');
  expect(await fits(page)).toBe(true);
  await shot(page, 'anime-next', true);
});

test('everything announced is there, with a date or without', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/anime`);
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'Announced' }).click();
  await expect(page).toHaveURL(/anime\/announced$/);
  const sections = main.getByRole('region');
  await expect(main.getByText(/checked every day/)).toBeVisible();
  // The next season is among them, and what comes long after it.
  await expect(sections.first()).toContainText('Sekiro');
  await expect(sections.last()).toHaveAccessibleName('No date yet');
  await expect(sections.last()).toContainText('Bocchi the Rock! 2nd Season');
  await expect(main.getByRole('listitem').filter({ hasText: 'Chainsaw Man' })).toContainText(
    /\d{4}, month not announced/,
  );
  expect(await fits(page)).toBe(true);
  await shot(page, 'anime-announced', true);

  await main.getByLabel('When').selectOption({ label: 'No date yet' });
  await expect(sections).toHaveCount(1);
  await expect(main.getByRole('listitem').filter({ hasText: 'Sekiro' })).toHaveCount(0);
  await main.getByLabel('When').selectOption({ label: 'Any time' });
  await main.getByLabel('Order').selectOption({ label: 'By name' });
  await expect(main.getByRole('listitem').first()).toContainText('Aware! Meisaku-kun');

  const name = 'Kagurabachi';
  await main.getByRole('button', { name: `Add to a watchlist: ${name}` }).click();
  await expect(page.getByRole('dialog', { name }).getByRole('button', { name: 'Add: My own list' })).toBeVisible();
});

test('an anime goes on one’s own list and on a group’s', async ({ page, isMobile }) => {
  const headers = await signIn(page);
  const name = isMobile ? 'Shangri-La Frontier Season 3' : 'Sekiro: No Defeat';
  await page.goto(`${app}/anime/next`);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: `Add to a watchlist: ${name}` }).click();
  const sheet = page.getByRole('dialog', { name });
  await sheet.getByRole('button', { name: 'Add: My own list' }).click();
  await expect(sheet.getByText('Already on it')).toHaveCount(1);
  await sheet.getByRole('button', { name: 'Add: Anime club' }).click();
  await expect(sheet.getByText('Already on it')).toHaveCount(2);
  await shot(page, 'anime-add');
  await page.keyboard.press('Escape');
  await main.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'On my lists' }).click();
  await expect(main.getByRole('listitem').filter({ hasText: name })).toBeVisible();

  // The lists are as before for the other tests.
  const lists: { groupId: string; titles: string[] }[] = await (
    await page.request.get(`${api}/anime/watchlists`)
  ).json();
  let removed = 0;
  for (const { groupId } of lists) {
    const address = `${api}/groups/${groupId}/watchlist`;
    const { titles } = await (await page.request.get(address)).json();
    for (const title of titles.filter((item: { title: string }) => item.title === name)) {
      expect((await page.request.delete(`${address}/${title.id}`, { headers })).ok()).toBe(true);
      removed++;
    }
  }
  expect(removed).toBe(2);
});

test('titles and genres are in the viewer’s language', async ({ page }) => {
  await signIn(page, 'oleh', 'uk');
  await page.goto(`${app}/anime`);
  const main = page.getByRole('main');
  const card = main.getByRole('listitem').filter({ hasText: 'Блакитна скринька' });
  await expect(card).toContainText('Романтика');
  await expect(main.getByText('Blue Box')).toHaveCount(0);
  await shot(page, 'anime-uk', true);
  // The other titles are there too, and find it.
  await main.getByRole('searchbox').fill('ao no hako');
  await expect(main.getByRole('listitem')).toHaveCount(1);
  await main.getByRole('button', { name: /Блакитна скринька/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Blue Box Season 2 / Ao no Hako Season 2');
  await page.keyboard.press('Escape');

  await signIn(page, 'oleh', 'ru');
  await page.goto(`${app}/anime/announced`);
  await expect(main.getByText('Одинокий рокер! 2')).toBeVisible();
  // Nobody has translated this one.
  await expect(main.getByText('Aware! Meisaku-kun')).toBeVisible();
  expect(await fits(page)).toBe(true);
  await signIn(page);
});
