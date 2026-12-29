import { expect, test } from '@playwright/test';
import { app, fits, saved, shot, signIn } from './helpers';

test('a crew is put together for Barotrauma', async ({ page }) => {
  await signIn(page, 'max');
  await page.goto(`${app}/games/barotrauma/crew`);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'Barotrauma' })).toBeVisible();
  const status = main.getByRole('status').last();
  // The captain can also guard the ship, but not both at once.
  await expect(status).toHaveText('Missing: Security Officer');
  await saved(page, '/crew/me', () => main.getByRole('button', { name: 'Pick Security Officer' }).click());
  await expect(status).toHaveText('Every post is filled. Dive!');
  expect(await fits(page)).toBe(true);
  await page.waitForTimeout(700);
  await shot(page, 'crew', true);
  // Without the doctor the post stays empty, though the assistant could do it: then the assistant does.
  await main.getByRole('button', { name: /^Anna/ }).click();
  await expect(status).toHaveText('Every post is filled. Dive!');
  await saved(page, '/crew/me', () => main.getByRole('button', { name: /^Security Officer: your choice/ }).click());
  await expect(status).toHaveText('Missing: Security Officer');
});

test('jobs move, and hold still for those who ask for it', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/games/barotrauma/crew`);
  const sweep = page.locator('.look-own-spin').first();
  await expect(sweep).toBeAttached();
  const name = () => sweep.evaluate((it) => getComputedStyle(it).animationName);
  expect(await name()).toBe('look-turn');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await name()).toBe('none');
});

test('an administrator sees which roles will be made, and only then makes them', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/games/barotrauma/crew`);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Roles in Discord' }).click();
  const sheet = page.getByRole('dialog');
  const save = sheet.getByRole('button', { name: 'Save' });
  await expect(sheet.getByText('Nothing changes.')).toBeVisible();
  await expect(save).toBeDisabled();
  await sheet.getByLabel('Role for Captain').selectOption('Make a new role');
  await expect(sheet.getByText('New roles without any rights: Captain')).toBeVisible();
  await shot(page, 'crew-roles');
  await saved(page, '/crew/roles', () => save.click());
  await expect(sheet).toBeHidden();

  // The captain has it now, in its own dress.
  await page.goto(`${app}/games/barotrauma/crew`);
  await main.getByRole('button', { name: 'Roles in Discord' }).click();
  await sheet.getByLabel('Role for Captain').selectOption('No role');
  await sheet.getByLabel('Also delete the roles HappyMix made that are no longer given').check();
  await saved(page, '/crew/roles', () => save.click());
  await expect(sheet).toBeHidden();
});

const mods = `${app}/games/barotrauma/mods`;
const settings = `<config><contentpackages><regularpackages>
  <package path="C:/Users/me/AppData/Local/Daedalic Entertainment GmbH/Barotrauma/WorkshopMods/Installed/9000000001/filelist.xml" />
  <package path="C:/Users/me/AppData/Local/Daedalic Entertainment GmbH/Barotrauma/WorkshopMods/Installed/9000000003/filelist.xml" />
</regularpackages></contentpackages></config>`;

test('the mod list shows who misses what, and marks mods by the game’s own file', async ({ page }) => {
  await signIn(page, 'max');
  await page.goto(mods);
  const main = page.getByRole('main');
  const rows = main.getByRole('listitem').filter({ has: page.getByRole('heading', { level: 3 }) });
  await expect(rows).toHaveCount(6);
  await expect(rows.first()).toContainText('Deep Sonar Overhaul');
  await expect(main.getByText(/You have \d of 6 · 224 MB/)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'mods', true);

  await main.getByRole('button', { name: 'Check my list' }).click();
  await page
    .getByLabel('Take from a file')
    .last()
    .setInputFiles({ name: 'config_player.xml', mimeType: 'text/xml', buffer: Buffer.from(settings) });
  await expect(main.getByText('You have 2 of 6 ·')).toBeVisible();
  await main.getByRole('button', { name: 'I’m missing' }).click();
  await expect(rows).toHaveCount(4);
  await main.getByRole('button', { name: 'All', exact: true }).click();
  await main.getByRole('button', { name: /^Oleh Kovalenko/ }).click();
  await expect(main.getByText('Nothing here with these filters.')).toBeVisible();
  await main.getByRole('button', { name: /^Oleh Kovalenko/ }).click();
  await main.getByRole('searchbox', { name: 'Find a mod' }).fill('creature');
  await expect(rows).toHaveCount(1);
  await rows.getByRole('button', { name: /^Comments about Abyss Horrors/ }).click();
  await expect(rows.getByText('Next campaign?')).toBeVisible();
});

test('mods are added by link, voted on, ordered and removed', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(mods);
  const main = page.getByRole('main');
  const titles = main.getByRole('heading', { level: 3 });
  await expect(titles).toHaveCount(6);
  await main.getByRole('button', { name: 'Add mods' }).click();
  const sheet = page.getByRole('dialog');
  await sheet
    .getByLabel('Links, numbers or a saved list')
    .fill('https://steamcommunity.com/sharedfiles/filedetails/?id=9000000009 and 9000000001 and 7123456789');
  await sheet.getByRole('button', { name: 'Add mods' }).click();
  await expect(page.getByText('Added: 1 · already here: 1 · not Barotrauma mods: 1')).toBeVisible();
  await expect(titles).toHaveCount(7);
  await expect(titles.last()).toHaveText('Old Whale');

  await saved(page, '/9000000009/vote', () => main.getByRole('button', { name: 'Vote for Old Whale' }).click());
  await expect(main.getByRole('button', { name: 'Vote for Old Whale' })).toHaveAttribute('aria-pressed', 'true');
  // With the keyboard: take it, one up, put it down.
  const order = page.waitForResponse((answer) => answer.url().includes('/mods/order'));
  const handle = main.getByRole('button', { name: 'Move Old Whale', exact: true });
  await handle.focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(150);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(300);
  await page.keyboard.press('Space');
  expect((await order).ok()).toBe(true);
  await expect(titles.last()).toHaveText('Europa Radio');

  const file = page.waitForEvent('download');
  await main.getByRole('button', { name: 'Download the list' }).click();
  expect((await file).suggestedFilename()).toBe('HappyMix.xml');

  await main.getByRole('button', { name: 'Remove Old Whale from the list' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(titles).toHaveCount(6);
});

test('the collection is compared with the list', async ({ page }) => {
  await signIn(page);
  await page.goto(mods);
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: 'Open the collection' })).toHaveAttribute('href', /id=9000000100/);
  await expect(main.getByText('The collection doesn’t have: Europa Radio')).toBeVisible();
  // A group's list is its own.
  const lists = main.getByLabel('Whose list');
  await lists.selectOption({ index: 1 });
  await expect(main.getByText('There are no mods in this list yet.')).toBeVisible();
});

test('the wiki links jobs, items, illnesses and creatures', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/games/barotrauma/wiki`);
  const main = page.getByRole('main');
  const sheet = page.getByRole('dialog');
  await main.getByRole('button', { name: 'Medical Doctor', exact: true }).click();
  await expect(main.getByRole('heading', { name: 'Xenologist' })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'wiki-jobs', true);

  // A search in another language opens the part that has something.
  const find = main.getByRole('searchbox', { name: 'Find in the wiki' });
  await find.fill('каліксанід');
  await main.getByRole('button', { name: /^Calyxanide/ }).click();
  await expect(sheet.getByRole('heading', { name: 'Calyxanide' })).toBeVisible();
  await expect(sheet.getByText('Made of · Medical fabricator')).toBeVisible();
  await expect(sheet.locator('[data-game-picture=item]').first()).toBeVisible();
  await shot(page, 'wiki-item');
  await sheet.getByRole('button', { name: 'Husk infection' }).click();
  await sheet.getByRole('button', { name: 'Husk Chimera' }).click();
  await expect(sheet.getByText('600')).toBeVisible();
  await sheet.getByRole('button', { name: 'Back' }).click();
  await expect(sheet.getByRole('heading', { name: 'Husk infection' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await find.fill('physicorium');
  await main
    .getByRole('button', { name: /^Physicorium Bar|^Physicorium/ })
    .first()
    .click();
  await expect(sheet.getByText('Where to get it')).toBeVisible();
  await expect(sheet.getByText('Ore outside')).toBeVisible();
  await shot(page, 'wiki-where');
  await page.keyboard.press('Escape');

  await find.fill('');
  await main.getByRole('button', { name: /^Alien ruins/ }).click();
  await expect(main.getByRole('heading', { name: 'The vault with six buttons' })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'wiki-ruins', true);
  await main.getByRole('button', { name: 'Artifact Transport Case' }).first().click();
  await expect(sheet.getByRole('heading', { name: 'Artifact Transport Case' })).toBeVisible();
  await page.keyboard.press('Escape');

  await main.getByRole('checkbox', { name: 'Only from Home & Harbor' }).check();
  await main.getByRole('button', { name: /^Submarines/ }).click();
  await expect(main.getByRole('button', { name: /^DAV Knuckleduster/ })).toBeVisible();
  await expect(main.getByRole('button', { name: /^Dugong/ })).toBeHidden();
  await main.getByRole('checkbox', { name: 'Only from Home & Harbor' }).uncheck();
  await main.getByRole('button', { name: /^Creatures/ }).click();
  await shot(page, 'wiki-creatures', true);
  await main
    .getByRole('button', { name: /^Moloch \d|^Moloch(?! Pupa)/ })
    .first()
    .click();
  await expect(sheet.getByRole('heading', { name: 'At the guns' })).toBeVisible();
  await expect(sheet.locator('[data-game-picture=creature]')).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Works best against it' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Railgun Shell', exact: true })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'wiki-creature');
  await page.keyboard.press('Escape');
  await main.getByRole('button', { name: /^Submarines/ }).click();
  await main.getByRole('button', { name: /^Orca 2/ }).click();
  await expect(sheet.getByRole('heading', { name: 'Do this first' })).toBeVisible();
  await expect(sheet.locator('[data-game-picture=submarine]')).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'wiki-submarine');
  await page.keyboard.press('Escape');
  await main.getByRole('button', { name: /^Items/ }).click();
  await main.getByLabel('Kind').selectOption('medical');
  await expect(main.getByRole('button', { name: /^Bandage/ })).toBeVisible();
  await expect(main.getByRole('button', { name: /^Revolver/ })).toBeHidden();
  expect(await fits(page)).toBe(true);
  await shot(page, 'wiki-items');

  // Every card has a picture, and those who drew them are named.
  const cards = main.locator('li > button');
  expect(await cards.count()).toBeGreaterThan(40);
  await expect(cards.filter({ hasNot: page.locator('svg path, [data-game-picture]') })).toHaveCount(0);
  await expect(main.getByText('Other icons made by Andy Meneely')).toBeVisible();
  await expect(main.getByRole('link', { name: 'https://game-icons.net' })).toBeVisible();
});

test('the garden shows what grows in a place and why the rest does not', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/games/barotrauma/wiki`);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: /^Gardening/ }).click();
  const grows = main.getByRole('region', { name: 'Grows here' });
  const others = main.getByRole('region', { name: 'Does not grow here' });
  await expect(others.getByRole('button', { name: /^Banana.*needs a large box, not enough light/ })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'wiki-garden', true);

  await main.getByRole('button', { name: 'Flooded room' }).click();
  await main.getByRole('button', { name: 'Dark', exact: true }).click();
  await expect(grows.getByRole('button', { name: /^Sea Yeast Shroom/ }).first()).toBeVisible();
  await expect(others.getByRole('button', { name: /^Banana.*too much water/ })).toBeVisible();
  await main.getByRole('button', { name: 'Hydroponic box' }).click();
  await expect(main.getByRole('button', { name: 'Small', exact: true })).toBeHidden();

  await others.getByRole('button', { name: /^Banana/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Full-grown after')).toBeVisible();
  await shot(page, 'wiki-plant');
});
