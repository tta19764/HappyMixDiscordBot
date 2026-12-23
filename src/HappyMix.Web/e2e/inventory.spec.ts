import { expect, test } from '@playwright/test';
import { app, fits, people, shot, signIn } from './helpers';

test('the overview tells the value, and the currency changes it', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/inventory`);
  const main = page.getByRole('main');
  await expect(main.getByText('Total value')).toBeVisible();
  const chart = main.getByRole('slider', { name: 'Value over time' });
  await expect(chart).toHaveAttribute('aria-valuetext', /\$/);
  const before = await chart.getAttribute('aria-valuetext');
  await chart.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(chart).not.toHaveAttribute('aria-valuetext', before ?? '');
  await main.getByRole('button', { name: '₴ UAH' }).click();
  await expect(chart).toHaveAttribute('aria-valuetext', /₴/);
  await main.getByRole('button', { name: '$ USD' }).click();
  await expect(chart).toHaveAttribute('aria-valuetext', /\$/);
  expect(await fits(page)).toBe(true);
});

test('each game has a tab with filters of its own, kept in the address', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/inventory`);
  const main = page.getByRole('main');
  await main.getByRole('link', { name: /^CS2 items/ }).click();
  await expect(page).toHaveURL(/inventory\/cs2$/);
  const rifles = main.getByRole('group', { name: 'Type' }).getByRole('button', { name: /^Rifle/ });
  await rifles.click();
  await expect(rifles).toHaveAttribute('aria-pressed', 'true');
  await main
    .getByRole('group', { name: 'Exterior' })
    .getByRole('button', { name: /^Factory New/ })
    .click();
  await expect(page).toHaveURL(/tags=.*WearCategory0/);
  await page.reload();
  await expect(rifles).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('heading', { level: 2 })).not.toHaveCount(0);
  await main.getByRole('button', { name: 'Clear all' }).click();
  await expect(page).not.toHaveURL(/tags=/);
  await main.getByRole('searchbox', { name: 'Find an item' }).fill('no such thing');
  await expect(main.getByText('No items match these filters')).toBeVisible();
  expect(await fits(page)).toBe(true);

  await main.getByRole('link', { name: /^Dota 2 items/ }).click();
  await expect(main.getByRole('searchbox', { name: 'Find an item' })).toHaveValue('');
  const hero = main.getByRole('group', { name: 'Hero' }).getByRole('button', { name: /^Axe/ });
  await hero.click();
  await expect(hero).toHaveAttribute('aria-pressed', 'true');
  expect(await fits(page)).toBe(true);
});

test('CS2 items can be shown at CSFloat prices', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/inventory/cs2`);
  const main = page.getByRole('main');
  const source = main.getByRole('group', { name: 'Prices from' });
  const item = main.getByRole('heading', { level: 2 }).first().getByRole('link');
  await expect(item).toHaveAttribute('href', /steamcommunity\.com/);
  await source.getByRole('button', { name: 'CSFloat' }).click();
  await expect(page).toHaveURL(/prices=csFloat/);
  await expect(item).toHaveAttribute('href', /csfloat\.com/);
  await expect(main.getByText(/cheapest listing with the same float/)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await expect(main.getByText(/^Float 0\.\d{4} · pattern \d+$/).first()).toBeVisible();
  await main.getByRole('button', { name: 'Look at AWP | Asiimov (Field-Tested)' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Cheapest with this float or lower')).toBeVisible();
  await expect(sheet.getByText('Lowest price of its kind')).toBeVisible();
  await expect(sheet.getByText("Lil' Ava")).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'Inspect in game' })).toHaveAttribute('href', /^steam:\/\/run\/730/);
  await expect(sheet.getByRole('link', { name: 'Open on CSFloat' })).toBeVisible();
  await shot(page, 'item-preview');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await shot(page, 'csfloat-prices', true);
  await source.getByRole('button', { name: 'Steam' }).click();
  await expect(item).toHaveAttribute('href', /steamcommunity\.com/);
  await expect(page).not.toHaveURL(/prices=/);
});

test('an item is shown in 3D only when it is asked for', async ({ page }) => {
  const asked: string[] = [];
  await page.route('https://www.steamanalyst.com/**', (route) => {
    asked.push(route.request().url());
    return route.fulfill({ contentType: 'text/html', body: '<p>viewer</p>' });
  });
  await signIn(page);
  // Steam's prices: the float and Inspect are there too.
  await page.goto(`${app}/inventory/cs2`);
  await page.getByRole('button', { name: 'Look at AWP | Asiimov (Field-Tested)' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText(/^Float 0\.\d{9}$/)).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'Inspect in game' })).toBeVisible();
  await expect(sheet.getByText("Lil' Ava")).toBeVisible();
  expect(asked).toEqual([]);
  await sheet.getByRole('button', { name: '3D', exact: true }).click();
  await expect(sheet.frameLocator('iframe').getByText('viewer')).toBeVisible();
  expect(asked[0]).toMatch(/embed\/3d\?c=[0-9A-F]+&bg=transparent&ui=min&autorotate=1$/);
  await sheet.getByRole('button', { name: '3D with maps' }).click();
  await expect(sheet.getByText(/hardware \(graphics\) acceleration/)).toBeVisible();
  await expect.poll(() => asked.length).toBe(2);
  expect(asked[1]).toMatch(/embed\/3d\?c=[0-9A-F]+$/);
  expect(await fits(page)).toBe(true);
  await shot(page, 'item-3d');
  await sheet.getByRole('button', { name: 'Picture' }).click();
  await expect(sheet.locator('iframe')).toHaveCount(0);
});

test('a price alert is set, changed, removed and brought back', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/inventory/alerts`);
  const main = page.getByRole('main');
  await main.getByRole('searchbox', { name: 'Find an item' }).fill('asiimov');
  await main.getByRole('button', { name: 'Price alert for AWP | Asiimov (Field-Tested)' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: /−10%/ }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  const remove = main.getByRole('button', { name: 'Remove the price alert for AWP | Asiimov (Field-Tested)' });
  await expect(remove).toBeVisible();
  await main.getByRole('button', { name: 'Change the price alert for AWP | Asiimov (Field-Tested)' }).first().click();
  await sheet.getByLabel('Target price, $').fill('0');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/above \$0/)).toBeVisible();
  await sheet.getByLabel('Target price, $').fill('77,5');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(main.getByText('$77.50')).toBeVisible();
  await remove.click();
  await expect(remove).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(main.getByText('$77.50')).toBeVisible();
  await remove.click();
  await expect(remove).toHaveCount(0);
  expect(await fits(page)).toBe(true);
});

test('others are seen only when they share', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(`${app}/people/${people.oleh}/inventory`);
  await expect(page.getByText('This member keeps their inventory value private.')).toBeVisible();
  await signIn(page);
  await page.goto(`${app}/inventory/board`);
  const main = page.getByRole('main');
  await main.getByRole('listitem').getByRole('link', { name: /Anna/ }).click();
  await expect(main.getByRole('heading', { level: 1, name: /Anna/ })).toBeVisible();
  await expect(main.getByText('Total value')).toBeVisible();
  await expect(main.getByRole('switch')).toHaveCount(0);
  await expect(main.getByRole('link', { name: 'Price alerts' })).toHaveCount(0);
  await main.getByRole('link', { name: 'Back to my inventory' }).click();
  const share = main.getByRole('switch', { name: /Show my inventory value/ });
  await share.click();
  await expect(share).toBeChecked();
  await expect(share).toBeEnabled();
  await share.click();
  await expect(share).not.toBeChecked();
  await expect(share).toBeEnabled();
});

test('the inventory of someone who shares it is picked from a list', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/inventory/cs2`);
  const whose = page.getByRole('combobox', { name: 'Whose inventory' });
  await whose.selectOption({ label: 'Anna Shevchenko' });
  await expect(page).toHaveURL(/people\/\d+\/inventory\/cs2$/);
  await expect(page.getByRole('heading', { level: 1, name: /Anna/ })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await whose.selectOption({ label: 'My inventory' });
  await expect(page.getByRole('heading', { level: 1, name: 'Inventory', exact: true })).toBeVisible();
});

test('a trade opens in Steam, and a trade link is saved and removed', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/people/${people.anna}/inventory`);
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: 'Trade', exact: true })).toHaveAttribute(
    'href',
    /^https:\/\/steamcommunity\.com\/tradeoffer\/new\/\?partner=\d+&token=Preview1$/,
  );
  expect(await fits(page)).toBe(true);
  await shot(page, 'trade');
  await page.goto(`${app}/people/${people.anna}/inventory/cs2`);
  await main
    .getByRole('button', { name: /^Look at .*Field-Tested/ })
    .first()
    .click();
  const sheet = page.getByRole('dialog');
  const name = await sheet.getByRole('heading').first().innerText();
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => void document.body.setAttribute('data-copied', text);
  });
  const trade = sheet.getByRole('link', { name: 'Trade', exact: true });
  await expect(trade).toHaveAttribute('target', '_blank');
  // Steam itself isn't opened by the test.
  await trade.evaluate((link) => link.addEventListener('click', (event) => event.preventDefault()));
  await trade.click();
  await expect(page.locator('body')).toHaveAttribute('data-copied', name.replace(/[()]/g, ''));
  await expect(page.getByText('Item name copied')).toBeVisible();
  await shot(page, 'trade-item');
  await page.goto(`${app}/inventory`);
  const field = main.getByRole('textbox', { name: /trade link/ });
  await field.fill('https://steamcommunity.com/tradeoffer/new/?partner=5&token=abc');
  await main.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(/a Steam account you haven’t proven/)).toBeVisible();
  // The preview's own proven account.
  const accounts = await page.request.get(`/api/v1/servers/${app.split('/').at(-1)}/inventory`);
  const id = (await accounts.json()).accounts.find((account: { counted: boolean }) => account.counted).id;
  await field.fill(`https://steamcommunity.com/tradeoffer/new/?partner=${BigInt(id) - 76561197960265728n}&token=abc`);
  await main.getByRole('button', { name: 'Save', exact: true }).click();
  const remove = main.getByRole('button', { name: /Remove the trade link/ });
  await expect(remove).toBeVisible();
  await remove.scrollIntoViewIfNeeded();
  await shot(page, 'trade-link');
  await remove.click();
  await expect(remove).toHaveCount(0);
  expect(await fits(page)).toBe(true);
});

test('the checks tell the accounts and what is next', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/inventory/accounts`);
  const main = page.getByRole('main');
  await expect(main.getByText('Smurf')).toBeVisible();
  await expect(main.getByText('Not counted')).toBeVisible();
  await expect(main.getByRole('heading', { name: 'What is checked next' })).toBeVisible();
  await main.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'All' }).click();
  expect(await fits(page)).toBe(true);
});

test('price changes tell which items became more or less expensive', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/inventory`);
  const main = page.getByRole('main');
  const week = main.getByRole('region', { name: 'Price changes in 7 days' });
  await expect(week.getByRole('heading', { name: 'More expensive' })).toBeVisible();
  await week.getByRole('link', { name: 'All changes' }).click();
  await expect(page).toHaveURL(/inventory\/changes$/);
  const first = main.getByRole('listitem').filter({ hasText: 'each' }).first();
  await expect(first).toContainText('+$');
  const before = await first.textContent();
  await main.getByRole('group', { name: 'Biggest first' }).getByRole('button', { name: 'In percent' }).click();
  await expect(first).not.toHaveText(before ?? '');
  await main.getByRole('group', { name: 'Compare with' }).getByRole('button', { name: '30 days ago' }).click();
  await expect(main.getByRole('button', { name: '30 days ago' })).toHaveAttribute('aria-pressed', 'true');
  expect(await fits(page)).toBe(true);
  await shot(page, 'price-changes', true);
});
