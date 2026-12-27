import { expect, type Page, test } from '@playwright/test';
import { app, fits, groupHref, signIn } from './helpers';

const groups = `${app}/groups`;
const [oleh, ihor, nazar] = ['900000000000000101', '900000000000000102', '900000000000000103'];

const hero = (name: string) => `https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/${name}.png`;

function statsPage() {
  const card = (userId: string, winRate: number, form: string, kda: number) => ({
    userId,
    label: null,
    state: 'ready',
    dota: { medal: 5, stars: 3, place: null, wins: 14, losses: 9 },
    cs2: null,
    lol: null,
    role: 'safe_lane',
    allTime: false,
    games: 40,
    wins: Math.round(winRate * 0.4),
    winRate,
    form,
    streak: 3,
    numbers: [
      { kind: 'kda', value: kda },
      { kind: 'goldPerMinute', value: 512 },
      { kind: 'heroDamage', value: 23_400 },
    ],
    top: [
      { name: 'Juggernaut', imageUrl: hero('juggernaut'), games: 12, winRate: 66, mostBy: null },
      { name: 'Lion', imageUrl: hero('lion'), games: 7, winRate: 42, mostBy: null },
    ],
    withGroupGames: 11,
    withGroupWins: 7,
    bestWith: [{ first: oleh, second: ihor, games: 6, wins: 4 }],
    rankedGames: 30,
    partyGames: 12,
    aramGames: 0,
    links: [{ name: 'OpenDota', url: 'https://www.opendota.com/' }],
    updatedAt: new Date().toISOString(),
  });
  const player = (userId: string | null, pick: string, ours: boolean) => ({
    userId,
    name: userId ? null : 'Stranger',
    ours,
    pick,
    imageUrl: hero(pick.toLowerCase()),
    kills: 9,
    deaths: 3,
    assists: 14,
    numbers: [{ kind: 'netWorth', value: 21_300 }],
    aramGames: 0,
  });
  const match = (id: string, daysAgo: number, won: boolean) => ({
    id,
    won,
    map: null,
    mode: 'all_pick',
    kind: 'ranked',
    startedAt: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
    seconds: 2400,
    ourScore: 41,
    theirScore: 27,
    whole: true,
    players: [player(oleh, 'Juggernaut', true), player(ihor, 'Lion', true), player(null, 'Axe', false)],
  });
  return {
    games: [
      {
        game: 'dota2',
        won: 2,
        lost: 1,
        bestStreak: 2,
        averageSeconds: 2400,
        averageMembers: 2,
        cards: [
          card(oleh, 60, 'WWWLLWLWWL', 4.2),
          card(ihor, 45, 'LLWLWWLLWL', 2.8),
          { ...card(nazar, 0, '', 0), state: 'notShared', winRate: null, numbers: [], top: [], links: [] },
        ],
        picks: [],
        pairs: [],
        matches: [match('1', 1, true), match('2', 2, true), match('3', 20, false)],
      },
    ],
    youShare: true,
    isMember: true,
    steamLinked: true,
    riotLinked: true,
  };
}

/** Pictures for looking at, when SHOTS names a folder. */
async function shot(page: Page, name: string) {
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/${name}-${test.info().project.name}.png`,
      animations: 'disabled',
    });
}

const withStats = (page: Page) =>
  page.route(/\/api\/v1\/.*\/groups\/[^/]+\/stats(\?|$)/, (route) => route.fulfill({ json: statsPage() }));

test('stats show cards, a table and whole matches', async ({ page }) => {
  await signIn(page);
  await withStats(page);
  await page.goto(`${await groupHref(page, 'Dota squad')}/stats`);
  const main = page.getByRole('main');
  await expect(main.getByText('2 won, 1 lost')).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Top heroes' })).toHaveCount(2);
  await expect(main.getByText('Not sharing:')).toBeVisible();
  await shot(page, 'stats');

  await main
    .getByRole('radio', { name: '7 days' })
    .or(main.getByRole('button', { name: '7 days' }))
    .first()
    .click();
  await expect(main.getByText('2 won, 0 lost')).toBeVisible();

  expect(await fits(page)).toBe(true);

  await main.locator('summary').first().click();
  await expect(main.getByText('Stranger').first()).toBeVisible();

  await main
    .getByRole('radio', { name: 'Table' })
    .or(main.getByRole('button', { name: 'Table' }))
    .first()
    .click();
  const names = main.locator('table').first().locator('tbody tr td:first-child');
  await main.getByRole('button', { name: 'KDA' }).click();
  await expect(names.first()).toContainText('Oleh');
  await main.getByRole('button', { name: 'KDA' }).click();
  await expect(names.first()).not.toContainText('Oleh');
  await shot(page, 'table');
});

test('a group is made, set up and closed', async ({ page }) => {
  await signIn(page);
  const name = `Test ${Date.now()}`;
  await page.goto(groups);
  await page.getByRole('main').getByRole('button', { name: 'New group' }).first().click();
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

  await page.getByRole('link', { name: 'Settings', exact: true }).last().click();
  await page.getByRole('button', { name: 'Anime' }).click();
  await page.getByLabel('Your own tag').fill('Co-op');
  await page.getByLabel('Your own tag').press('Enter');
  const picture = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 900, height: 900 });
    const context = canvas.getContext('2d');
    for (const [index, color] of ['#c8553d', '#588b8b', '#f28f3b'].entries()) {
      if (context) context.fillStyle = color;
      context?.fillRect(0, index * 300, 900, 300);
    }
    return canvas.toDataURL('image/png').split(',')[1] ?? '';
  });
  const file = { name: 'picture.png', mimeType: 'image/png', buffer: Buffer.from(picture, 'base64') };
  await page.getByLabel('Choose a picture: Main picture').setInputFiles(file);
  await page.getByLabel('Zoom').fill('150');
  await page.getByLabel('Choose a picture: Background').setInputFiles(file);
  expect(await fits(page)).toBe(true);
  await shot(page, 'settings');

  // Leaving asks first.
  await page.getByRole('link', { name: 'Members', exact: true }).last().click();
  await expect(page.getByText('Leave without saving?')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('You have unsaved changes.')).toHaveCount(0);
  // The header shows both: the background on top, the main picture over it.
  for (const [kind, width] of [
    ['image', 640],
    ['background', 1500],
  ] as const) {
    const shown = page.getByRole('main').locator(`img[src*="/${kind}?v="]`).first();
    await expect(shown).toBeVisible();
    await expect.poll(() => shown.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(width);
  }
  await shot(page, 'pictures');
  await expect(page.getByRole('main').getByText('co-op').first()).toBeVisible();

  // The note covers the button on a phone, and stays while the mouse is over it.
  await page.mouse.move(0, 0);
  await expect(page.getByText('Saved.')).toHaveCount(0, { timeout: 10_000 });
  await page.getByRole('button', { name: 'Close the group' }).last().click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: 'Close the group' })).toBeDisabled();
  await sheet.getByRole('textbox').fill(name);
  await sheet.getByRole('button', { name: 'Close the group' }).click();
  await expect(page).toHaveURL(/\/groups$/);
  await expect(page.getByRole('main').getByText(name)).toHaveCount(0);
});

test('messages are chosen and kept', async ({ page }) => {
  await signIn(page);
  await page.goto(`${await groupHref(page, 'Dota squad')}/notifications`);
  const votes = page.getByRole('switch', { name: /^New votes/ }).first();
  const before = await votes.isChecked();
  await shot(page, 'notifications');
  expect(await fits(page)).toBe(true);
  const saved = page.waitForResponse((response) => response.request().method() === 'PUT');
  await votes.click();
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await expect(votes).toBeChecked({ checked: !before });
  const back = page.waitForResponse((response) => response.request().method() === 'PUT');
  await votes.click();
  expect((await back).ok()).toBe(true);
});

test('a title is added, watched with undo and removed', async ({ page }) => {
  await signIn(page);
  const title = `Test ${Date.now()}`;
  await page.goto(`${await groupHref(page, 'Anime club')}/watchlist`);
  await page.getByRole('button', { name: 'Add a title' }).click();
  await page.getByRole('searchbox').fill(title);
  await page.getByRole('dialog').getByRole('button', { name: title }).last().click();
  const card = page.getByRole('main').getByRole('listitem').filter({ hasText: title });
  await card.getByRole('button', { name: 'Start watching' }).click();
  await page
    .getByRole('radio', { name: 'Watching' })
    .or(page.getByRole('button', { name: 'Watching' }))
    .first()
    .click();
  await card.getByRole('button', { name: 'Watched episode 1' }).click();
  await expect(card.getByRole('button', { name: 'Watched episode 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect(card.getByRole('button', { name: 'Watched episode 1' })).toBeVisible();
  await card.getByRole('button', { name: `Edit ${title}` }).click();
  await shot(page, 'watch');
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(card).toHaveCount(0);
});

test('each tab of a group opens', async ({ page }) => {
  await signIn(page);
  const dota = await groupHref(page, 'Dota squad');
  for (const tab of ['', '/plan', '/members', '/games', '/notifications', '/settings']) {
    await page.goto(dota + tab);
    await expect(page.getByRole('heading', { level: 1, name: 'Dota squad' })).toBeVisible();
    await expect(page.getByRole('main').getByRole('heading', { level: 2 }).first()).toBeVisible();
    expect(await fits(page)).toBe(true);
    await shot(page, `tab${tab.replace('/', '-')}`);
  }
});
