import { expect, type Page, test } from '@playwright/test';
import { app, fits, shot as picture, signIn } from './helpers';

const cards = `${app}/games/battlegrounds`;

const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.waitForLoadState('networkidle');
  await picture(page, name);
};
const tile = (page: Page, name: string) => page.getByRole('main').getByRole('button', { name, exact: true });
const search = (page: Page) => page.getByRole('searchbox', { name: 'Name or text, in any language' });

test('cards are found by tier, type, lobby, keyword and numbers, and the address keeps it', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(cards);
  await expect(page.getByRole('heading', { name: 'Hearthstone Battlegrounds', level: 1 })).toBeVisible();
  await expect(page.getByText('25 cards')).toBeVisible();
  await shot(page, 'bg-cards');
  await page.getByRole('button', { name: 'Tavern tier 2' }).click();
  await page.getByRole('button', { name: 'Beasts' }).click();
  // Those of all types are beasts too, but the one there is stands on tier 6.
  await expect(page.getByText('2 cards', { exact: true })).toBeVisible();
  await expect(tile(page, 'Sewer Rat')).toBeVisible();
  await page.getByRole('checkbox', { name: 'My lobby' }).check();
  await expect(tile(page, 'Obsessive Artisan')).toBeVisible();
  await expect(tile(page, 'Roadboar')).toHaveCount(0);
  await expect(page).toHaveURL(/tier=2&type=beast&lobby=true/);
  await shot(page, 'bg-filtered');
  expect(await fits(page)).toBe(true);

  await page.reload();
  await expect(page.getByText('3 cards', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remove: My lobby' }).click();
  await page.getByRole('button', { name: 'More filters' }).click();
  const sheet = page.getByRole('dialog', { name: 'More filters' });
  await sheet.getByRole('button', { name: 'Deathrattle' }).click();
  await sheet.getByRole('spinbutton', { name: 'Attack, from' }).fill('3');
  await shot(page, 'bg-more');
  await sheet.getByRole('button', { name: 'Show 1 card' }).click();
  await expect(tile(page, 'Humming Bird')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Remove: Attack ≥ 3' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(page.getByText('25 cards')).toBeVisible();
});

test('a card is found by a Russian word, opens with its texts and leads to cards that go with it', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(cards);
  await search(page).fill('крыса');
  await expect(page.getByText('1 card', { exact: true })).toBeVisible();
  await tile(page, 'Sewer Rat').click();
  const sheet = page.getByRole('dialog', { name: 'Sewer Rat' });
  await expect(sheet.getByText('Сточная крыса')).toBeVisible();
  await expect(sheet.getByText('Does something when it dies.')).toBeVisible();
  await expect(page).toHaveURL(/card=/);
  await shot(page, 'bg-card');
  await sheet.getByRole('listitem').getByRole('button').first().click();
  await expect(sheet).toBeHidden();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // A search that only finds another kind offers it.
  await search(page).fill('shiny ring');
  await expect(page.getByText('But there are some of another kind.')).toBeVisible();
  await page.getByRole('button', { name: 'Show 1 card' }).click();
  await expect(tile(page, 'Shiny Ring')).toBeVisible();
  await search(page).fill('');
  await page.getByRole('button', { name: /^Heroes/ }).click();
  await page.getByRole('button', { name: 'List' }).click();
  await expect(page.getByRole('main').getByRole('button', { name: /Rokara/ })).toBeVisible();
  await shot(page, 'bg-heroes-list');
  expect(await fits(page)).toBe(true);
});

test('a patch shows its cards before and after', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(cards);
  await page.getByRole('link', { name: 'Patch changes' }).click();
  const rat = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Sewer Rat' });
  await expect(rat.getByText('Attack: 2')).toBeVisible();
  await expect(rat.getByText('Attack: 3')).toBeVisible();
  await expect(rat.locator('del').filter({ hasText: '1/2' })).toBeVisible();
  await expect(rat.locator('ins').filter({ hasText: '2/3' })).toBeVisible();
  await shot(page, 'bg-patch');
  expect(await fits(page)).toBe(true);
  await page.getByRole('button', { name: 'Removed 1' }).click();
  // It is in the pool no more, but can still be read about.
  await tile(page, 'Old Tusker').click();
  await expect(page.getByRole('dialog', { name: 'Old Tusker' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('combobox', { name: 'Patch' }).selectOption({ index: 1 });
  await expect(page.getByRole('button', { name: 'Added 3' })).toHaveAttribute('aria-pressed', 'true');
  await expect(tile(page, 'Rokara')).toBeVisible();
});

test('in Russian the cards are Russian, in Ukrainian they are in our own words with the original beside', async ({
  page,
}) => {
  await signIn(page, 'anna', 'ru');
  await page.goto(`${cards}?type=beast`);
  await expect(tile(page, 'Сточная крыса')).toBeVisible();
  await signIn(page, 'anna', 'uk');
  await page.goto(`${cards}?type=beast`);
  await expect(page.getByText('Це неофіційний переклад')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Звірі', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const rat = tile(page, 'Каналізаційний щур');
  await expect(rat).toContainText('Прикличте черепаху 2/3 із провокацією.');
  await shot(page, 'bg-uk');
  expect(await fits(page)).toBe(true);
  await rat.click();
  const sheet = page.getByRole('dialog', { name: 'Каналізаційний щур' });
  await expect(sheet.getByText('Sewer Rat', { exact: true })).toBeVisible();
  await sheet.getByText('Оригінал англійською').click();
  await expect(sheet.getByText('Summon a 2/3 Turtle with')).toBeVisible();
  await shot(page, 'bg-uk-card');
  await page.goto(`${cards}?q=каналізаційний&view=list`);
  await expect(page.getByRole('main').getByRole('button', { name: /Каналізаційний щур.*Sewer Rat/s })).toBeVisible();
  await shot(page, 'bg-uk-list');

  await page.goto(`${cards}/patches`);
  const changed = (name: string) => page.getByRole('main').getByRole('listitem').filter({ hasText: name });
  await expect(changed('Sewer Rat').locator('del').filter({ hasText: '1/2' })).toBeVisible();
  await expect(changed('Sewer Rat').getByText('Прикличте черепаху').first()).toBeVisible();
  // The older text of this one isn't translated, so both sides are English and it says so.
  await expect(changed('Shiny Ring').getByText('Ще не перекладено')).toBeVisible();
  await shot(page, 'bg-uk-patch');
  expect(await fits(page)).toBe(true);
});
