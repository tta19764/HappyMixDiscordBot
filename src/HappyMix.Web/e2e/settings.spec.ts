import { expect, test } from '@playwright/test';
import { app, fits, signIn } from './helpers';

const settings = `${app}/settings`;

test('a setting is found, changed, saved and undone', async ({ page }) => {
  await signIn(page);
  await page.goto(settings);
  await page.getByRole('searchbox', { name: 'Find a setting' }).fill('hour voice');
  const field = page.getByRole('textbox', { name: 'Coins for an hour in voice' });
  const before = await field.inputValue();
  const next = before === '15' ? '16' : '15';
  await field.fill('9999999');
  await expect(page.getByRole('alert')).toContainText('Enter a whole number');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await field.fill(next);
  await expect(page.getByText(`A 4-hour evening brings ${Number(next) * 4} coins.`)).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('You have unsaved changes.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(field).toHaveValue(before);
  await page.reload();
  await expect(field).toHaveValue(before);
});

test('leaving with unsaved changes asks first, and discarding brings the old value back', async ({ page }) => {
  await signIn(page);
  await page.goto(settings);
  const toggle = page.getByRole('switch', { name: /^Map results/ });
  const before = await toggle.isChecked();
  await toggle.click();
  await page.getByRole('link', { name: 'Home', exact: true }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Leave' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(toggle).toBeChecked({ checked: before });
});

test('a role is put in the shop, gets a new price and is taken out', async ({ page }) => {
  await signIn(page);
  await page.goto(settings);
  const choose = page.getByRole('combobox', { name: 'Role', exact: true });
  const role = (await choose.getByRole('option').nth(1).innerText()).trim();
  await choose.selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Add to the shop' }).click();
  const price = page.getByRole('textbox', { name: `Coins an hour for ${role}`, exact: true });
  await expect(price).toHaveValue('20');
  await price.fill('35');
  await price.press('Enter');
  await expect(page.getByText(`${role} is in the shop for 35 coins an hour.`)).toBeVisible();
  await page.getByRole('button', { name: `Take ${role} out of the shop` }).click();
  await expect(price).toHaveCount(0);
});

test('a member is kept from the soundpad and let back', async ({ page }) => {
  await signIn(page);
  await page.goto(settings);
  const choose = page.getByRole('combobox', { name: 'Member', exact: true });
  const free = choose.getByRole('option').nth(1);
  await expect(free).toBeAttached();
  const name = (await free.innerText()).trim();
  await choose.selectOption({ index: 1 });
  await page.getByRole('textbox', { name: 'Reason (optional)' }).fill('Too loud');
  await page.getByRole('button', { name: 'Block', exact: true }).click();
  await expect(page.getByText(`${name} can’t use the soundpad now.`)).toBeVisible();
  const again = page.getByRole('button', { name: `Allow ${name} again` });
  await again.click();
  await expect(again).toHaveCount(0);
});

test('a game gets its own teams, streams and stream order', async ({ page }) => {
  await signIn(page);
  await page.goto(settings);
  const game = page.getByRole('region', { name: 'Dota 2' });
  const teams = game.getByRole('group', { name: 'Teams to follow' });
  await teams.getByRole('button', { name: 'Our own' }).click();
  const chosen = game.getByRole('listitem').filter({ hasText: 'Team Liquid' });
  await game.getByRole('searchbox', { name: 'Find a team by name' }).fill('liquid');
  await game.getByRole('button', { name: /Team Liquid/ }).click();
  await expect(chosen.first()).toBeVisible();
  await game.getByRole('group', { name: 'Twitch channels in posts' }).getByRole('button', { name: 'Our own' }).click();
  const twitch = game.getByRole('textbox', { name: 'Twitch name or link' });
  await twitch.fill('https://example.com/x');
  await expect(game.getByRole('alert')).toContainText('twitch.tv');
  await twitch.fill('https://www.twitch.tv/Some_Channel');
  await twitch.press('Enter');
  await expect(game.getByRole('link', { name: 'some_channel' })).toBeVisible();
  const streams = game.getByRole('switch', { name: /^Find more live streams/ });
  if (!(await streams.isChecked())) await streams.click();
  await game.getByRole('button', { name: 'Move Language down' }).click();
  await expect(
    game.getByRole('list', { name: 'What makes a stream better' }).getByRole('listitem').first(),
  ).toContainText('Country tags');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('You have unsaved changes.')).toHaveCount(0);
  await page.reload();
  await expect(chosen.first()).toBeVisible();
  await expect(game.getByRole('link', { name: 'some_channel' })).toBeVisible();
  // Back to the usual, for the next run.
  await teams.getByRole('button', { name: 'Bot’s usual' }).click();
  await game
    .getByRole('group', { name: 'Twitch channels in posts' })
    .getByRole('button', { name: 'Bot’s usual' })
    .click();
  await game.getByRole('button', { name: /^Reset to the usual order/ }).click();
  await streams.click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('You have unsaved changes.')).toHaveCount(0);
});

for (const language of ['en', 'uk', 'ru'])
  test(`settings fit in ${language}`, async ({ page }) => {
    await signIn(page, 'oleh', language);
    await page.goto(settings);
    await expect(page.getByRole('switch').first()).toBeVisible();
    expect(await fits(page)).toBe(true);
    expect(await page.getByText(/Cfg_/).count()).toBe(0);
  });
