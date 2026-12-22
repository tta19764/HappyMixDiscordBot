import { expect, type Page, test } from '@playwright/test';
import { app, fits, signIn } from './helpers';

const groups = `${app}/groups`;
const dota = `${groups}/75dc5a01-1239-471b-8bcc-e860dc150bae`;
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

const withStats = (page: Page) =>
  page.route('**/api/v1/**/groups/*/stats', (route) => route.fulfill({ json: statsPage() }));

test('stats show cards, a table and whole matches', async ({ page }) => {
  await signIn(page);
  await withStats(page);
  await page.goto(`${dota}/stats`);
  const main = page.getByRole('main');
  await expect(main.getByText('2 won, 1 lost')).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Top heroes' })).toHaveCount(2);
  await expect(main.getByText('Not sharing:')).toBeVisible();
  if (process.env.SHOTS)
    await page.screenshot({ path: `${process.env.SHOTS}/stats-${test.info().project.name}.png`, fullPage: true });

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
  if (process.env.SHOTS)
    await page.screenshot({ path: `${process.env.SHOTS}/table-${test.info().project.name}.png`, fullPage: true });
});
