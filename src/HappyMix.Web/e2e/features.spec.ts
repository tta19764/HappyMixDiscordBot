import { expect, type Locator, test } from '@playwright/test';
import { app, fits, shot, signIn } from './helpers';

test('every game opens from the games page', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/games`);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Dota 2',
    'Counter-Strike 2',
    'League of Legends',
    'Phasmophobia',
    'Hearthstone Battlegrounds',
    'Barotrauma',
  ]);
  // Posting the meta is for administrators.
  await expect(page.getByRole('link', { name: 'Posting in Discord' })).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  await page.getByRole('link', { name: 'Champion mastery' }).click();
  await expect(page.getByRole('heading', { name: 'League of Legends', level: 1 })).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test('the server’s stats and the hero meta', async ({ page }) => {
  await signIn(page, 'oleh');
  await page.goto(`${app}/games/dota-2`);
  await expect(page.getByRole('heading', { name: 'Latest matches' })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await page.getByRole('link', { name: 'Hero meta' }).click();
  const heroes = page.getByRole('main').getByRole('listitem').filter({ hasText: 'games' });
  await expect(heroes.first()).toBeVisible();
  await page.getByRole('searchbox', { name: 'Find a hero' }).fill('no such hero');
  await expect(page.getByText('No heroes fit')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Find a hero' }).fill('');
  await page.getByRole('button', { name: '1 · Carry' }).click();
  await expect(page.getByRole('button', { name: '1 · Carry' })).toHaveAttribute('aria-pressed', 'true');
  await expect(heroes.first()).toBeVisible();
  expect(await fits(page)).toBe(true);
  await page.getByRole('link', { name: 'Posting in Discord' }).click();
  await page.getByRole('button', { name: /^Every day/ }).click();
  await expect(page.getByRole('combobox', { name: 'Not before' })).toBeVisible();
  await page.getByRole('button', { name: /^Once a week/ }).click();
  await expect(page.getByRole('combobox', { name: 'Day' }).getByRole('option')).toHaveCount(7);
  expect(await fits(page)).toBe(true);
});

test('a page that breaks says so and keeps the menu', async ({ page }) => {
  await signIn(page, 'oleh');
  await page.route('**/games/dota2/meta/posts', (route) => route.fulfill({ json: { posts: null } }));
  await page.goto(`${app}/games/dota-2/posting`);
  await expect(page.getByText('This page broke')).toBeVisible();
  await expect(page.getByText('No connection')).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  // The menu still leads to another page.
  await page.locator(`a[href="${app}"]:visible`).first().click();
  await expect(page.getByText('This page broke')).toHaveCount(0);
});

test('without a connection the page says so, and trying again opens it', async ({ page }) => {
  await signIn(page, 'oleh');
  await page.route('**/api/v1/session', (route) => route.abort());
  await page.goto(`${app}/games/dota-2/posting`);
  await expect(page.getByText('No connection to HappyMix')).toBeVisible({ timeout: 15_000 });
  await page.unroute('**/api/v1/session');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Dota 2', level: 1 })).toBeVisible();
});

test('hero combos by size, lane and hero', async ({ page }) => {
  await signIn(page, 'oleh');
  await page.goto(`${app}/games/dota-2/combos`);
  const combos = page.getByRole('main').getByRole('listitem').filter({ hasText: 'from playing together' });
  await expect(combos.first()).toContainText('games together');
  await page.getByRole('combobox', { name: 'With these heroes' }).selectOption({ label: 'Faceless Void' });
  await expect(combos.first()).toContainText('Invoker');
  await expect(combos.first()).toContainText(/% won, \d+% even, \d+% lost/);
  // Only those that win at least half of their games, until the others are asked for.
  const rates = async () => {
    const all = await combos.locator('b').allTextContents();
    return all.map((rate) => Number.parseFloat(rate));
  };
  await expect.poll(async () => Math.min(...(await rates()))).toBeGreaterThanOrEqual(50);
  await page.getByRole('checkbox', { name: 'Also show combos that win less than half' }).check();
  await expect.poll(async () => Math.min(...(await rates()))).toBeLessThan(50);
  await page.getByRole('checkbox', { name: 'Also show combos that win less than half' }).uncheck();
  expect(await fits(page)).toBe(true);
  await page.getByRole('button', { name: 'Remove Faceless Void' }).click();
  // Pairs with few games are left out, and how many are needed can be chosen.
  const games = async () =>
    (await combos.allTextContents()).map((text) =>
      Number(text.match(/([\d,]+) games together/)?.[1]?.replace(',', '')),
    );
  await expect.poll(async () => Math.min(...(await games()))).toBeGreaterThanOrEqual(1000);
  await page.getByRole('combobox', { name: 'At least this many games together' }).selectOption('5000');
  await expect.poll(async () => Math.min(...(await games()))).toBeGreaterThanOrEqual(5000);
  await page.getByRole('combobox', { name: 'At least this many games together' }).selectOption('');

  await page.getByRole('button', { name: 'Most games' }).click();
  await expect
    .poll(async () => {
      const all = await games();
      return all.length > 1 && all.every((count, index) => index === 0 || count <= (all[index - 1] ?? 0));
    })
    .toBe(true);
  await page.getByRole('button', { name: 'Hard lane 3 + 4' }).click();
  await expect(combos.first()).toContainText('3 · Offlane');
  await expect(combos.first()).toContainText('4 · Soft support');
  await page.getByRole('button', { name: 'Best lane' }).click();
  // A third position needs a third hero, and three have no lane of their own.
  await page.getByRole('button', { name: '1 · Carry' }).click();
  await expect(page.getByRole('button', { name: '3', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Best lane' })).toHaveCount(0);
  await expect(combos.first()).toContainText('Estimated win rate');
  await page.getByRole('button', { name: '5', exact: true }).click();
  await expect(combos.first().getByRole('listitem')).toHaveCount(5);
  expect(await fits(page)).toBe(true);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/combos-${test.info().project.name}.png` });
});

test('Counter-Strike 2 stats are split by season', async ({ page }) => {
  await signIn(page, 'oleh');
  await page.goto(`${app}/games/cs2`);
  const main = page.getByRole('main');
  const season = main.getByRole('combobox', { name: 'FACEIT season' });
  // This season opens by itself and is compared with the one before.
  await expect(season.getByRole('option', { selected: true })).toHaveText(/^FACEIT season \d+(, now)? · /);
  await expect(main.getByText('These are FACEIT’s seasons')).toBeVisible();
  await expect(main.getByText(/^Against season \d+/).first()).toBeVisible();
  await season.selectOption('8');
  await expect(page).toHaveURL(/season=8$/);
  await expect(main.getByText('Against season 7').first()).toBeVisible();
  await shot(page, 'season', true);
  expect(await fits(page)).toBe(true);

  // It stays on the next tab, also after the lineups, which have no seasons.
  await main.getByRole('link', { name: 'Faceit', exact: true }).click();
  await expect(season).toHaveValue('8');
  await expect(main.getByText('Average Elo')).toHaveCount(0);
  await main.getByRole('button', { name: 'Elo', exact: true }).click();
  await expect(main.getByText(/^\d+ games · \d+% wins · K\/D/).first()).toBeVisible();
  await main.getByRole('button', { name: 'Elo by day: Oleh Kovalenko' }).click();
  await expect(main.getByText('HappyMix hasn’t saved Elo in this season')).toBeVisible();
  await shot(page, 'season-elo', true);
  expect(await fits(page)).toBe(true);
  await page.getByRole('link', { name: 'Lineups' }).click();
  await page.getByRole('link', { name: 'Server stats' }).click();
  await expect(season).toHaveValue('8');

  await season.selectOption('All time');
  await expect(page).toHaveURL(/season=all$/);
  await expect(main.getByText('(all time)').first()).toBeVisible();
  await expect(main.getByText(/^Against season/)).toHaveCount(0);

  // All time has the games and wins of everyone too.
  await main.getByRole('link', { name: 'Faceit', exact: true }).click();
  await main.getByRole('button', { name: 'Elo', exact: true }).click();
  await expect(main.getByText(/^[\d,]+ games · \d+% wins · K\/D/).first()).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test('Faceit: maps for a team, Elo by day and the opponents', async ({ page }) => {
  await signIn(page, 'oleh');
  await page.goto(`${app}/games/cs2/faceit`);
  const main = page.getByRole('main');
  // The reader is chosen already; someone else changes the average and the maps.
  await expect(main.getByRole('button', { name: /^Oleh/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByText('Average Elo: 1,480')).toBeVisible();
  await main.getByRole('button', { name: /^Anna/ }).click();
  await expect(main.getByText('Average Elo: 1,685')).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Mirage' })).toBeVisible();
  await expect(main.getByText('Pick', { exact: true })).toHaveCount(2);
  expect(await fits(page)).toBe(true);

  await main.getByRole('button', { name: 'Elo', exact: true }).click();
  await main.getByRole('button', { name: 'Elo by day: Oleh Kovalenko' }).click();
  await expect(main.getByRole('slider', { name: 'Elo by day: Oleh Kovalenko' })).toHaveAttribute(
    'aria-valuetext',
    /1,480/,
  );
  await main.getByRole('button', { name: 'Climb in 7 days' }).click();
  expect(await fits(page)).toBe(true);

  await main.getByRole('button', { name: 'Opponents' }).click();
  const link = main.getByRole('textbox', { name: 'Link to the FACEIT match' });
  await link.fill('https://www.faceit.com/en/players/someone');
  await main.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByText('This isn’t a link to a FACEIT match')).toBeVisible();
  await link.fill('https://www.faceit.com/en/cs2/room/1-11111111-2222-3333-4444-555555555555');
  await main.getByRole('button', { name: 'Check' }).click();
  await expect(main.getByRole('button', { name: 'team_kateryna_clutch' })).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByText('Map vote', { exact: true })).toBeVisible();
  await expect(main.getByRole('listitem').filter({ hasText: 'Nuke' })).toContainText('for you');
  await main.getByRole('button', { name: 'team_tapko' }).click();
  await expect(main.getByRole('listitem').filter({ hasText: 'Nuke' })).toContainText('for them');
  expect(await fits(page)).toBe(true);
});

test('hero combos are posted in a channel', async ({ page }, info) => {
  // Someone else on each browser size: a member can post once in 15 seconds.
  await signIn(page, info.project.name === 'phone' ? 'anna' : 'oleh');
  await page.goto(`${app}/games/dota-2/combos`);
  await page.getByRole('button', { name: 'Post in Discord' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: 'Pick a channel' })).toBeDisabled();
  await sheet.getByRole('button', { name: '3', exact: true }).click();
  await sheet.getByRole('listitem').first().getByRole('button').click();
  await sheet.getByRole('button', { name: /^Post in #/ }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText(/^Posted in #/)).toBeVisible();
  // One combo at once after that is refused with a reason.
  await page.getByRole('button', { name: 'Post this combo in Discord' }).first().click();
  await sheet.getByRole('listitem').first().getByRole('button').click();
  await sheet.getByRole('button', { name: /^Post in #/ }).click();
  await expect(page.getByText('You have just posted', { exact: false })).toBeVisible();
  await page.goto('/preview');
  // In the community's language, with the heroes' and positions' icons.
  await expect(page.locator('body')).toContainText(/Dota 2 · найкращі комбінації героїв[\s\S]*### 1\. <:d2h\d+:\d+> /);
});

test('evidence leaves the ghosts that fit', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/games/phasmophobia`);
  await page.getByRole('button', { name: 'Ghost Orb: Found' }).click();
  await page.getByRole('button', { name: 'Ghost Writing: Found' }).click();
  await page.getByRole('button', { name: 'Freezing Temperatures: Found' }).click();
  await expect(page.getByRole('status')).toContainText('Still possible: 1 of');
  await expect(page.getByRole('heading', { name: 'Revenant' })).toBeVisible();
  await page.getByRole('button', { name: 'Cross out Revenant' }).click();
  await expect(page.getByText('No ghost fits', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Bring back' }).click();
  await page.getByRole('button', { name: 'Details: Revenant' }).click();
  await expect(page.getByRole('dialog').getByText('Strength')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Start over' }).click();
  await expect(page.getByRole('heading', { name: 'Banshee' })).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test('what the ghost did rules others out, and the marks stay while looking around', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/games/phasmophobia`);
  await page.getByText('Did it do something special?').click();
  await page.getByRole('button', { name: 'Left a six-finger handprint' }).click();
  await expect(page.getByRole('status')).toContainText('Still possible: 2 of');
  await expect(page.getByRole('heading', { name: 'Obake' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The Mimic' })).toBeVisible();
  await expect(page.getByText('Never does this: Left a six-finger handprint').first()).toBeVisible();
  await page.getByRole('link', { name: 'Ghosts', exact: true }).click();
  await page.getByRole('button', { name: 'Ghost Orb', exact: true }).click();
  await page.getByRole('button', { name: 'Freezing Temperatures', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Hantu' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Obake' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Find the ghost' }).click();
  await expect(page.getByRole('status')).toContainText('Still possible: 2 of');
});

test('a map has a plan with its floors, rooms and marks', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/games/phasmophobia/maps`);
  const main = page.getByRole('main');
  await main.getByRole('searchbox').fill('morgue');
  await expect(main.getByRole('heading', { level: 3 })).toHaveCount(1);
  await main.getByRole('searchbox').fill('');
  // By size, with the maps to begin with and what the colors mean.
  await expect(main.getByRole('heading', { level: 2 })).toHaveText(['Small maps', 'Medium maps', 'Large maps']);
  await expect(main.getByText('Good first map')).toHaveCount(3);
  await expect(main.getByRole('list', { name: 'What the colors mean' })).toContainText('Bathrooms');
  expect(await fits(page)).toBe(true);
  await main.getByRole('button', { name: 'Large' }).click();
  await expect(main.getByRole('heading', { name: 'Brownstone High School' })).toBeVisible();
  await main.getByRole('button', { name: 'All', exact: true }).click();
  await main.getByRole('link', { name: /6 Tanglewood Drive/ }).click();
  await expect(page).toHaveURL(/maps\?map=tanglewood$/);
  const plan = main.getByTestId('plan');
  await plan.locator('[data-room="Garage"]').click();
  const garage = main.getByRole('region', { name: 'Garage' });
  await expect(garage).toContainText('The fuse box can be here');
  await expect(garage).toContainText('Monkey Paw');
  await expect(garage).toContainText('Garages and storage');
  await expect(plan.locator('[data-furniture="Garage"]')).toHaveCount(1);
  await expect(plan.locator('[data-stairs="down"]')).toHaveCount(1);
  await main.getByRole('button', { name: /^Fuse box/ }).click();
  await expect(plan.locator('[data-mark="fuse"]')).toHaveCount(0);
  await main.getByRole('button', { name: 'Zoom in' }).click();
  expect(await fits(page)).toBe(true);
  // A thing in a list opens its floor.
  await main.getByRole('button', { name: /^Ouija Board/ }).click();
  await expect(main.getByRole('region', { name: 'Basement' })).toContainText('Summoning Circle');
  await expect(main.getByRole('button', { name: 'Basement', pressed: true })).toBeVisible();
  await main.getByRole('link', { name: 'All maps' }).click();
  await expect(main.getByRole('heading', { name: 'Point Hope' })).toBeVisible();
});

test('a restricted version of a map is kept in the address', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/games/phasmophobia/maps?map=prison`);
  const main = page.getByRole('main');
  await main.getByRole('combobox', { name: 'Version' }).selectOption('Restricted: first floor');
  await expect(page).toHaveURL(/map=prison&part=first/);
  await page.reload();
  await expect(main.getByRole('combobox', { name: 'Room' })).toBeVisible();
  await expect(main.getByRole('combobox', { name: 'Room' }).getByRole('option', { name: 'Cafeteria' })).toHaveCount(0);
  expect(await fits(page)).toBe(true);
});

test('lineups open from the map and can be watched', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/games/cs2/lineups?map=mirage`);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Window 1' }).click();
  await expect(main.getByRole('heading', { name: /^Window/ })).toBeVisible();
  // Any place of the map can be pressed, and more names show when it is bigger.
  const names = () => main.locator('[data-spot]').count();
  const before = await names();
  await main.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(names).toBeGreaterThan(before);
  await main.getByRole('button', { name: 'Whole map' }).click();
  const map = main.getByRole('img', { name: 'Mirage' });
  const box = await still(map);
  await page.mouse.click(box.x + box.width * 0.92, box.y + box.height * 0.28);
  await expect(main.getByRole('heading', { name: /^T Spawn/ })).toBeVisible();
  await main.getByRole('button', { name: 'Add one for T Spawn' }).click();
  await expect(page.getByRole('combobox', { name: 'Lands at' })).toHaveValue('T Spawn');
  await page.keyboard.press('Escape');
  await main.getByRole('button', { name: 'Whole map' }).click();
  await still(map);
  await main.getByRole('button', { name: 'Window 1' }).click();
  expect(await fits(page)).toBe(true);
  await main.getByRole('button', { name: 'Watch: Window' }).click();
  await expect(page.getByRole('dialog', { name: 'Window' }).getByTitle('Window')).toBeVisible();
  await page.keyboard.press('Escape');
  // The channels are for administrators.
  await expect(main.getByRole('link', { name: 'Map channels' })).toHaveCount(0);
});

/** Where the map stands after its movement ended; `center` puts it in the middle of the screen before. */
async function still(map: Locator, center = true) {
  // Until its picture is here the map is as high as wide.
  await expect.poll(() => map.evaluate((picture: HTMLImageElement) => picture.naturalWidth)).toBeGreaterThan(0);
  if (center) await map.evaluate((picture) => picture.scrollIntoView({ block: 'center' }));
  // A movement begins a moment after the press.
  await map.page().waitForTimeout(100);
  let box = await map.boundingBox();
  // A slow computer can skip a few pictures of a movement, so it has to stand for a while.
  let same = 0;
  await expect
    .poll(
      async () => {
        const before = box;
        box = await map.boundingBox();
        same = JSON.stringify(before) === JSON.stringify(box) ? same + 1 : 0;
        return same;
      },
      { intervals: [100] },
    )
    .toBeGreaterThanOrEqual(4);
  if (!box) throw new Error('The map has no size');
  return box;
}

test('a map can be looked at and zoomed', async ({ page, isMobile }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/games/cs2/positions?map=mirage`);
  const main = page.getByRole('main');
  const map = main.getByRole('img', { name: 'Mirage', exact: true });
  // Nothing can be changed until the switch is on.
  await expect(main.getByRole('switch', { name: 'Edit positions' })).not.toBeChecked();
  await expect(main.getByRole('button', { name: 'New position' })).toHaveCount(0);
  const all = await still(map);
  // A place chosen in the list comes closer, and all of the map comes back.
  await main.getByRole('button', { name: 'Palace', exact: true }).click();
  await expect(main.getByRole('status').getByText('Palace', { exact: true })).toBeVisible();
  await expect.poll(async () => (await map.boundingBox())?.width ?? 0).toBeGreaterThan(all.width * 1.5);
  await main.getByRole('button', { name: 'Whole map' }).click();
  await expect.poll(async () => (await map.boundingBox())?.width ?? 0).toBeCloseTo(all.width, 0);
  const again = await still(map);
  expect(again.width).toBeCloseTo(all.width, 0);
  const at = { x: again.x + again.width * 0.3, y: again.y + again.height * 0.3 };
  if (!isMobile) {
    // The wheel zooms to the pointer: what is under it stays there.
    await page.mouse.move(at.x, at.y);
    // The page itself was scrolled just now.
    await page.waitForTimeout(400);
    await page.mouse.wheel(0, -200);
    await page.mouse.wheel(0, -200);
    await expect.poll(async () => (await map.boundingBox())?.width ?? 0).toBeGreaterThan(all.width * 1.9);
    const near = await still(map, false);
    expect((at.x - near.x) / near.width).toBeCloseTo(0.3, 1);
    expect((at.y - near.y) / near.height).toBeCloseTo(0.3, 1);
    // It is dragged with the mouse, which isn't a press.
    await page.mouse.down();
    await page.mouse.move(at.x - 60, at.y - 40, { steps: 4 });
    await page.mouse.up();
    const dragged = await still(map, false);
    expect(near.x - dragged.x).toBeCloseTo(60, 0);
    await main.getByRole('button', { name: 'Whole map' }).click();
    await still(map);
  }
  await page.mouse.dblclick(at.x, at.y);
  await expect.poll(async () => (await map.boundingBox())?.width ?? 0).toBeGreaterThan(all.width * 1.9);
  // Only one part of the map, without names.
  await main.getByRole('group', { name: 'Part of the map' }).getByRole('button', { name: 'Mid' }).click();
  await expect(main.getByRole('button', { name: 'Palace', exact: true })).toHaveCount(0);
  await main.getByRole('switch', { name: 'Show names' }).click();
  await expect(main.locator('[data-spot]')).toHaveCount(0);
  await main.getByRole('button', { name: /^Window/ }).click();
  expect(await fits(page)).toBe(true);
  await main.getByRole('button', { name: 'See the lineups' }).click();
  await expect(main.getByRole('heading', { name: /^Window/ })).toBeVisible();
});

test('names of positions follow the language at once', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The language is chosen in the same way there');
  await signIn(page, 'anna');
  await page.goto(`${app}/games/cs2/positions?map=mirage`);
  const main = page.getByRole('main');
  await expect(main.getByRole('button', { name: 'T Ramp', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('menuitemradio', { name: 'Українська' }).click();
  await expect(main.getByRole('button', { name: 'Т рампа', exact: true, includeHidden: true })).toBeVisible();
  await expect(main.getByRole('button', { name: 'T Ramp', exact: true, includeHidden: true })).toHaveCount(0);
});

test('every map has its picture', async ({ page }) => {
  await signIn(page, 'anna');
  for (const [id, name] of [
    ['train', 'Train'],
    ['overpass', 'Overpass'],
    ['vertigo', 'Vertigo'],
  ] as const) {
    await page.goto(`${app}/games/cs2/positions?map=${id}`);
    await still(page.getByRole('main').getByRole('img', { name, exact: true }));
  }
});

test('a position is drawn on the map and removed', async ({ page, isMobile }) => {
  const name = `Test spot ${isMobile ? 'phone' : 'desktop'}`;
  await signIn(page, 'oleh');
  await page.goto(`${app}/games/cs2/positions?map=mirage`);
  const main = page.getByRole('main');
  await main.getByRole('switch', { name: 'Edit positions' }).click();
  await main.getByRole('button', { name: 'New position' }).click();
  await main.getByRole('textbox', { name: 'English' }).fill(name);
  const map = main.getByRole('img', { name: 'Mirage' });
  const box = await still(map);
  const press = (x: number, y: number) => page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  await press(0.85, 0.05);
  await press(0.95, 0.05);
  await expect(main.getByText('A shape needs at least 3 dots.')).toBeVisible();
  await press(0.95, 0.15);
  await expect(main.getByText('Drawn on the map.')).toBeVisible();
  expect(await fits(page)).toBe(true);
  await main.getByRole('button', { name: 'Save' }).click();
  // The message covers what is under it, and it stays while the mouse rests on it.
  await expect(page.getByText('Position saved')).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(page.getByText('Position saved')).toHaveCount(0, { timeout: 10_000 });
  await main.getByRole('button', { name, exact: true }).click();
  await main.getByRole('button', { name: 'Remove', exact: true }).last().click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Remove' }).click();
  await expect(main.getByRole('button', { name, exact: true })).toHaveCount(0);
});

test('one video gets several lineups', async ({ page, isMobile }) => {
  await signIn(page, 'oleh');
  await page.goto(`${app}/games/cs2/lineups?map=${isMobile ? 'train' : 'cache'}`);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Add a lineup' }).click();
  const sheet = page.getByRole('dialog');
  await sheet
    .getByRole('textbox', { name: 'Video link' })
    .fill(`https://www.tiktok.com/@someone/video/8${isMobile ? 1 : 2}00000000`);
  await sheet.getByRole('button', { name: 'T', exact: true }).click();
  await sheet.getByRole('button', { name: 'Smoke' }).click();
  await sheet.getByRole('combobox', { name: 'Lands at' }).fill('A Site');
  await sheet.getByRole('button', { name: 'Save and add another' }).click();
  await expect(sheet.getByText('In this video: 1')).toBeVisible();
  await expect(sheet.getByRole('combobox', { name: 'Lands at' })).toHaveValue('');
  await sheet.getByRole('button', { name: 'Flash' }).click();
  await sheet.getByRole('combobox', { name: 'Lands at' }).fill('B Site');
  await sheet.getByRole('button', { name: 'Add a lineup' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(main.getByText('In this video: 2')).toHaveCount(2);
  expect(await fits(page)).toBe(true);
  await main.getByRole('button', { name: 'Watch: A Site' }).click();
  await expect(sheet.getByRole('listitem')).toHaveCount(2);
  await page.keyboard.press('Escape');
  // One more from the menu, then all of them go.
  await main.getByRole('button', { name: 'More: B Site' }).click();
  await page.getByRole('menuitem', { name: 'Add another from this video' }).click();
  await sheet.getByRole('button', { name: 'Decoy' }).click();
  await sheet.getByRole('combobox', { name: 'Lands at' }).fill('T Spawn');
  await sheet.getByRole('button', { name: 'Add a lineup' }).click();
  await expect(main.getByText('In this video: 3')).toHaveCount(3);
  for (const spot of ['A Site', 'B Site', 'T Spawn']) {
    await main.getByRole('button', { name: `More: ${spot}` }).click();
    await page.getByRole('menuitem', { name: 'Remove' }).click();
    await page.getByRole('alertdialog').or(sheet).getByRole('button', { name: 'Remove' }).click();
    await expect(main.getByRole('button', { name: `Watch: ${spot}` })).toHaveCount(0);
  }
});

test('a video goes to the moment of a lineup, and moments are marked while it plays', async ({ page }) => {
  // Stands in for TikTok's player: it answers only once it plays, says its second and goes where it is told.
  await page.route('https://www.tiktok.com/player/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<p id="at"></p><script>
        const say = (type, value) => parent.postMessage({ type, value, 'x-tiktok-player': true }, '*');
        const at = (value) => { document.getElementById('at').textContent = value; say('onCurrentTime', { currentTime: value + 0.4, duration: 78 }); };
        if (location.search.includes('autoplay=1')) {
          addEventListener('message', ({ data }) => {
            if (data.type === 'seekTo') at(data.value);
            if (data.type === 'unMute') document.body.append('loud');
          });
          say('onPlayerReady');
          at(0);
          say('onStateChange', 1);
        }
      </script>`,
    }),
  );
  await signIn(page, 'oleh');
  await page.goto(`${app}/games/cs2/lineups?map=mirage`);
  const main = page.getByRole('main');
  const sheet = page.getByRole('dialog');
  const second = page.frameLocator('iframe').locator('#at');
  await main.getByRole('button', { name: 'Watch: Connector' }).first().click();
  await expect(second).toHaveText('41');
  await expect(page.frameLocator('iframe').getByText('loud')).toBeVisible();
  const first = sheet.getByRole('listitem').first();
  await expect(first).toContainText('0:04');
  await first.getByRole('button').click();
  await expect(second).toHaveText('4');
  await expect(first.getByRole('button')).toHaveAttribute('aria-current', 'true');
  expect(await fits(page)).toBe(true);
  // The third has no time yet.
  await sheet.getByRole('listitem').filter({ hasText: 'Connector' }).getByRole('button').click();
  await sheet.getByRole('button', { name: 'Set times' }).click();
  await sheet.getByRole('listitem').filter({ hasText: 'A Site' }).getByRole('button').click();
  await expect(sheet.getByRole('listitem').filter({ hasText: 'A Site' })).toContainText('0:41');
  await sheet.getByRole('button', { name: 'Done' }).click();
  await page.keyboard.press('Escape');
  // It can be written too, and taken away.
  const card = main.getByRole('listitem').filter({ hasText: 'A Site' }).filter({ hasText: 'A Ramp' });
  await expect(card).toContainText('0:41');
  await card.getByRole('button', { name: 'More: A Site' }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  const starts = sheet.getByRole('textbox', { name: 'Starts at' });
  await expect(starts).toHaveValue('0:41');
  await starts.fill('soon');
  await expect(sheet.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await starts.fill('');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(card).not.toContainText('0:41');
});

test('a place of a map gets another name', async ({ page, isMobile }) => {
  const [name, other] = isMobile ? ['Sandwich', 'Toast'] : ['Stairs', 'Steps'];
  await signIn(page, 'oleh');
  await page.goto(`${app}/games/cs2/positions?map=mirage`);
  const main = page.getByRole('main');
  const sheet = page.getByRole('dialog');
  const rename = async (from: string, to: string) => {
    await main.getByRole('button', { name: 'Rename' }).click();
    await expect(sheet.getByRole('textbox', { name: 'English' })).toHaveValue(from);
    await sheet.getByRole('textbox', { name: 'English' }).fill(to);
    expect(await fits(page)).toBe(true);
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(main.getByRole('status').getByText(to, { exact: true })).toBeVisible();
  };
  await main.getByRole('button', { name, exact: true }).click();
  await rename(name, other);
  await expect(main.getByRole('button', { name, exact: true })).toHaveCount(0);
  await rename(other, name);
  await expect(main.getByRole('button', { name: other, exact: true })).toHaveCount(0);
});

test('a hidden position can be shown again', async ({ page, isMobile }) => {
  const name = isMobile ? 'Triple' : 'Ninja';
  await signIn(page, 'oleh');
  await page.goto(`${app}/games/cs2/positions?map=mirage`);
  const main = page.getByRole('main');
  await main.getByRole('switch', { name: 'Edit positions' }).click();
  await main.getByRole('button', { name, exact: true }).click();
  await main.getByRole('button', { name: 'Hide', exact: true }).click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Hide' }).click();
  await expect(main.getByRole('heading', { name: 'Hidden positions' })).toBeVisible();
  await main.getByRole('button', { name: `Show again: ${name}` }).click();
  await expect(main.getByRole('button', { name: `Show again: ${name}` })).toHaveCount(0);
  await expect(main.getByRole('button', { name, exact: true })).toBeVisible();
});

test('map channels are guessed until they are saved', async ({ page }) => {
  await signIn(page, 'oleh');
  await page.goto(`${app}/games/cs2/channels`);
  await expect(page.getByRole('combobox', { name: 'Mirage' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Older messages' })).toBeVisible();
  expect(await fits(page)).toBe(true);
});
