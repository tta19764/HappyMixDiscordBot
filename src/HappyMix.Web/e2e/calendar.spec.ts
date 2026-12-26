import { expect, type Page, test } from '@playwright/test';
import { app, fits, server, shot, signIn } from './helpers';

const names = ['Oleh', 'Kateryna'];

test('the month shows celebrations with an explanation, birthdays and vacations', async ({ page }) => {
  await signIn(page);
  await page.clock.setFixedTime(new Date('2027-05-10T12:00:00Z'));
  await page.goto(`${app}/calendar`);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'May 2027' })).toBeVisible();
  const month = main.getByRole('region', { name: 'Month' });
  await expect(month.getByText('Vyshyvanka Day', { exact: true })).toBeVisible();
  await expect(month.getByText(/always on the third Thursday/i)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'calendar-month', true);
  // One day of it.
  await main.getByRole('button', { name: /^\w+ 2 May/ }).click();
  const day = main.getByRole('region', { name: /^\w+ 2 May/ });
  await expect(day.getByText('Easter', { exact: true })).toBeVisible();
  await expect(main.getByText(/always on the third Thursday/i)).toHaveCount(0);
  await main.getByRole('button', { name: 'Show the whole month' }).click();
  await main.getByRole('button', { name: 'Next month' }).click();
  await expect(main.getByRole('heading', { name: 'June 2027' })).toBeVisible();
  await expect(month.getByText('Constitution Day', { exact: true })).toBeVisible();
  await main.getByRole('button', { name: 'Today' }).click();
  await expect(main.getByRole('heading', { name: 'May 2027' })).toBeVisible();
});

test('a celebration is added, changed, turned off and removed', async ({ page }, info) => {
  await signIn(page);
  const name = `Party ${names[info.project.name === 'phone' ? 1 : 0]} ${Date.now()}`;
  await page.goto(`${app}/calendar/celebrations`);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Add a celebration' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Name').fill(name);
  await sheet.getByLabel('Date').fill('2027-03-02');
  await sheet.getByLabel('Short explanation (optional)').fill('We meet at Max’s.');
  await shot(page, 'calendar-add');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await main.getByLabel('Find a celebration').fill(name);
  const row = main.getByRole('listitem').filter({ hasText: name });
  await expect(row.getByText('We meet at Max’s.')).toBeVisible();
  await expect(row.getByText('2 Mar', { exact: true })).toBeVisible();

  await row.getByRole('button', { name: /^Actions/ }).click();
  await page.getByRole('menuitem', { name: 'Change' }).click();
  await sheet.getByLabel('Every year').uncheck();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(row.getByText('2 Mar 2027')).toBeVisible();

  await row.getByRole('checkbox').click();
  await expect(row.getByText('Off', { exact: true })).toBeVisible();
  await row.getByRole('checkbox').click();
  await expect(row.getByText('Off', { exact: true })).toHaveCount(0);
  await row.getByRole('button', { name: /^Actions/ }).click();
  await page.getByRole('menuitem', { name: 'Remove' }).click();
  await expect(row).toHaveCount(0);
  await main.getByLabel('Find a celebration').fill('');
  await expect(main.getByText('Christmas', { exact: true })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'calendar-celebrations');
});

test('members add their own vacations and can’t turn celebrations off', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/calendar/vacations`);
  const main = page.getByRole('main');
  await expect(main.getByText(/Carpathians/)).toBeVisible();
  await expect(main.getByRole('button', { name: 'Actions for Max Bondar' })).toHaveCount(0);
  await main.getByRole('button', { name: 'Add my vacation' }).click();
  const sheet = page.getByRole('dialog');
  const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  await sheet.getByLabel('First day').fill(day(40));
  await sheet.getByLabel('Last day').fill(day(39));
  await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled();
  await sheet.getByLabel('Last day').fill(day(50));
  await sheet.getByLabel('Note (optional)').fill('Lisbon');
  await sheet.getByRole('button', { name: 'Save' }).click();
  const row = main.getByRole('listitem').filter({ hasText: 'Lisbon' });
  await expect(row).toHaveCount(1);
  expect(await fits(page)).toBe(true);
  await shot(page, 'calendar-vacations', true);
  await row.getByRole('button', { name: /^Actions/ }).click();
  await page.getByRole('menuitem', { name: 'Remove' }).click();
  await expect(row).toHaveCount(0);

  await page.goto(`${app}/calendar/celebrations`);
  await expect(main.getByText('Christmas', { exact: true })).toBeVisible();
  await expect(main.getByRole('checkbox')).toHaveCount(0);
});

interface Release {
  id: string;
  title: string;
  date: string;
  first: number | null;
  lists: { name: string | null }[];
}

/** What a person's calendar gets from their lists in the weeks around today. */
async function releasesOf(page: Page): Promise<Release[]> {
  const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  const address = `/api/v1/servers/${server}/calendar/releases?from=${day(-10)}&to=${day(48)}`;
  return (await page.request.get(address)).json();
}

test('releases from one’s own lists are in the calendar until they are turned off', async ({ page }) => {
  await signIn(page);
  await expect.poll(async () => (await releasesOf(page)).length, { timeout: 30_000 }).toBeGreaterThan(5);
  const releases = await releasesOf(page);
  const dropped = releases.find(({ title }) => title === 'Arcane');
  const weekly = releases.find(({ title, first }) => title === 'The Last of Us' && first === 2);
  // Nine episodes of one day are one, and a title on two lists shows once.
  expect(releases.filter(({ title }) => title === 'Arcane')).toHaveLength(1);
  expect(weekly?.lists.map(({ name }) => name)).toEqual([null, 'CS Friday stack']);

  await page.clock.setFixedTime(new Date(`${dropped?.date}T09:00:00Z`));
  await page.goto(`${app}/calendar`);
  const main = page.getByRole('main');
  const month = main.getByRole('region', { name: 'Month' });
  const row = month.getByRole('listitem').filter({ hasText: 'Arcane' });
  await expect(row.getByText('Season 3, episodes 1–9', { exact: true })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'calendar-releases', true);

  const shown = main.getByLabel('Releases from my watchlists');
  await shown.uncheck();
  await expect(row).toHaveCount(0);
  await page.reload();
  await expect(main.getByRole('heading', { level: 2 }).first()).toBeVisible();
  await expect(shown).not.toBeChecked();
  await expect(row).toHaveCount(0);
  await shown.check();
  await row.getByRole('link', { name: 'CS Friday stack' }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}\/watchlist$/);

  await page.clock.setFixedTime(new Date(`${weekly?.date}T09:00:00Z`));
  await page.goto(`${app}/calendar`);
  // By its date: just after midnight the server's today is a day later than the sample's.
  const day = new Date(`${weekly?.date}T12:00:00Z`)
    .toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    .replace(',', '');
  await main.getByRole('button', { name: new RegExp(`^${day}`) }).click();
  const own = main.getByRole('listitem').filter({ hasText: 'The Last of Us' });
  await expect(own).toHaveCount(1);
  // The server's time zone is Kyiv's.
  await expect(own.getByText(/^Season 3, episode 2 · 2[01]:00$/)).toBeVisible();
  await own.getByRole('link', { name: 'My watchlist' }).click();
  await expect(page).toHaveURL(/\/me\/watchlist$/);
});

test('another member doesn’t see them', async ({ page }) => {
  await signIn(page, 'anna');
  const releases = await releasesOf(page);
  expect(new Set(releases.flatMap(({ lists }) => lists.map(({ name }) => name)))).toEqual(new Set(['CS Friday stack']));
  // Oleh is in the Anime club, Anna isn't.
  expect(releases.map(({ title }) => title)).not.toContain('One Piece');
});

test('a day with many releases stays readable', async ({ page }) => {
  await signIn(page, 'oleh', 'uk');
  await page.clock.setFixedTime(new Date('2027-05-10T09:00:00Z'));
  const kinds = ['series', 'anime', 'film'];
  const names = [
    'Одіссея',
    'Frieren: Beyond Journey’s End',
    'Severance',
    'Dune: Part Three',
    'One Piece',
    'Slow Horses',
  ];
  const many = names.map((title, index) => ({
    id: `sample-${index}`,
    source: 'sample',
    externalId: String(index),
    kind: kinds[index % 3],
    title,
    url: null,
    imageUrl: null,
    date: '2027-05-13',
    at: index % 2 ? `2027-05-13T1${index}:30:00Z` : null,
    season: index % 3 ? null : 2,
    first: index % 3 === 2 ? null : index + 1,
    last: index % 3 === 2 ? null : index + 1,
    lists: [{ groupId: '00000000-0000-0000-0000-000000000001', name: index % 2 ? 'Anime club' : null }],
  }));
  await page.route('**/calendar/releases?*', (route) => route.fulfill({ json: many }));
  await page.goto(`${app}/calendar`);
  const main = page.getByRole('main');
  const more = main.getByRole('button', { name: 'Ще цього дня: 3' });
  await expect(more).toBeVisible();
  await expect(main.getByRole('listitem').filter({ hasText: 'Dune' })).toHaveCount(0);
  await shot(page, 'calendar-many', true);
  await more.click();
  await expect(main.getByRole('listitem').filter({ hasText: 'Dune' })).toBeVisible();
  await expect(main.getByText('Сезон 2, серія 1', { exact: true })).toBeVisible();
  // One of the films has a time as well.
  await expect(main.getByText(/^Прем’єра( · 1\d:30)?$/)).toHaveCount(2);
  expect(await fits(page)).toBe(true);
  await shot(page, 'calendar-many-day', true);
});
