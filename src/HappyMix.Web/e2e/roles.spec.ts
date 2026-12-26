import { expect, test } from '@playwright/test';
import { app, fits, people, saved, shot, signIn } from './helpers';

test('a role only for show is made, given and seen on the mini profile, then deleted', async ({ page }, {
  project,
}) => {
  const name = `Coach ${project.name}`;
  await signIn(page);
  await page.goto(`${app}/roles`);
  await expect(page.getByRole('button', { name: /^Moderator Staff/ })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'roles', true);
  await page.getByRole('button', { name: 'New role' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: 'Only for show' })).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await sheet.getByRole('radio', { name: '#e91e63' }).check();
  await sheet.getByRole('checkbox', { name: 'Anna Shevchenko' }).check();
  await shot(page, 'role-new');
  await sheet.getByRole('button', { name: 'Create role' }).click();
  await expect(page.getByText('The role is created.')).toBeVisible();
  const line = page.getByRole('button', { name: new RegExp(`^${name}`) });
  await expect(line).toContainText('1 person');

  await page.goto(`${app}/people`);
  const tile = page.getByRole('button', { name: /Anna Shevchenko/ }).first();
  await expect(tile).toContainText('Moderator');
  await shot(page, 'roles-people', true);
  await tile.click();
  const card = page.getByRole('dialog', { name: /Anna Shevchenko/ });
  await expect(card.getByText(name)).toBeVisible();
  // Roles for alerts say nothing about her.
  await expect(card.getByText('CS2 pings')).toHaveCount(0);
  await shot(page, 'roles-card');

  await page.goto(`${app}/roles`);
  await line.click();
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(page.getByText('1 person will lose it.')).toBeVisible();
  await shot(page, 'role-delete');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('The role is deleted.')).toBeVisible();
  await expect(line).toHaveCount(0);
});

test('one member gets exactly the chosen rights, and loses them again', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/settings/members/${people.max}`);
  await page.getByRole('main').getByRole('link', { name: 'Roles and rights' }).click();
  await expect(page.getByRole('dialog', { name: /^Max/ })).toBeVisible();
  const sheet = page.getByRole('dialog');
  await shot(page, 'person-roles');
  await sheet.getByRole('button', { name: 'Rights', exact: true }).click();
  await sheet.getByText('People and order').click();
  await sheet.getByRole('checkbox', { name: 'Kick people' }).check();
  const outcome = sheet.getByRole('region', { name: 'What will change' });
  await expect(outcome).toContainText('Kick people');
  await shot(page, 'person-rights');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('The access is changed.')).toBeVisible();

  await page.goto(`${app}/roles/people`);
  const line = page.getByRole('button', { name: /Max/ });
  await expect(line).toContainText('1 strong right');
  await shot(page, 'roles-tab-people', true);
  await line.click();
  await sheet.getByRole('button', { name: 'Rights', exact: true }).click();
  await sheet.getByText('People and order').click();
  await expect(sheet.getByText(/^From: Max.* · HappyMix$/).first()).toBeVisible();
  await sheet.getByRole('checkbox', { name: 'Kick people' }).uncheck();
  await expect(outcome).toContainText('Their personal role goes');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(line).not.toContainText('strong right');
});

test('one right is taken from one moderator, who stays a moderator on profiles', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/roles/people`);
  const line = page.getByRole('button', { name: /Anna Shevchenko/ });
  await expect(line).not.toContainText('News ·');
  await line.click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('checkbox', { name: /^Moderator/ })).toBeVisible();
  await expect(sheet.getByRole('checkbox', { name: /^News/ })).toHaveCount(0);
  const kick = sheet.getByRole('checkbox', { name: 'Kick people' });
  await sheet.getByRole('button', { name: 'Rights', exact: true }).click();
  await sheet.getByText('People and order').click();
  await kick.uncheck();
  const outcome = sheet.getByRole('region', { name: 'What will change' });
  await expect(outcome).toContainText('Moderator without: Kick people');
  await shot(page, 'person-take-right');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(line).toContainText('Moderator · HappyMix');
  await page.goto(`${app}/people`);
  await expect(page.getByRole('button', { name: /Anna Shevchenko/ }).first()).toContainText('Moderator');

  // The role itself comes back with the right, and the copy goes.
  await page.goto(`${app}/roles/people`);
  await line.click();
  await sheet.getByRole('button', { name: 'Rights', exact: true }).click();
  await sheet.getByText('People and order').click();
  await kick.check();
  await expect(outcome).toContainText('Gets');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(line).not.toContainText('HappyMix');
  await expect(line).toContainText('Moderator');
});

test('a role follows a set, and one that decorates gets a look', async ({ page }, { project }) => {
  const name = `Judge ${project.name}`;
  await signIn(page);
  await page.goto(`${app}/roles`);
  const line = page.getByRole('button', { name: new RegExp(`^${name}`) });
  const sheet = page.getByRole('dialog');
  await page.getByRole('button', { name: 'New role' }).click();
  await sheet.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await sheet.getByRole('button', { name: 'Helper', exact: true }).click();
  await sheet.getByRole('button', { name: 'Create role' }).click();
  await line.click();
  await expect(sheet.getByText('The rights are the same as in the set.')).toBeVisible();
  await sheet.getByText('People and order').click();
  await sheet.getByRole('checkbox', { name: 'Ban people' }).check();
  await expect(sheet.getByText('More than the set: Ban people.')).toBeVisible();
  await shot(page, 'role-set');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(line).toContainText('Not like its set');
  await page.goto(`${app}/roles/advice`);
  const advice = page.getByRole('listitem').filter({ has: page.getByRole('button', { name, exact: true }) });
  await advice.getByRole('button', { name: 'Reset to the set' }).click();
  await expect(page.getByText('The role has the rights of its set again.')).toBeVisible();

  await page.goto(`${app}/roles`);
  await expect(line).toContainText('set: Helper');
  await line.click();
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await sheet.getByRole('button', { name: 'Delete' }).click();
  await expect(line).toHaveCount(0);
  // The phone run comes after the desktop one on the same server, so it needs a look of its own to have something to save.
  const look = project.name === 'phone' ? 'Gold' : 'Spectrum';
  await page.getByRole('button', { name: /^Movie buff/ }).click();
  await sheet.getByRole('radio', { name: look }).check();
  await sheet.getByRole('radio', { name: look }).scrollIntoViewIfNeeded();
  await shot(page, 'role-look');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('The role is saved.')).toBeVisible();
  await page.goto(`${app}/people/${people.anna}`);
  await expect(page.locator(`.role-look-${look.toLowerCase()}`).first()).toContainText('Movie buff');
  await shot(page, 'role-look-profile');
  await page.goto(`${app}/coins/shop`);
  await expect(page.locator('.role-look').first()).toBeVisible();
  await shot(page, 'role-look-shop');
});

test('advice finds repeated and unused roles, and can be put aside', async ({ page }) => {
  await signIn(page, 'oleh', 'uk');
  await page.goto(`${app}/roles/advice`);
  await expect(page.getByRole('heading', { name: 'Ролі, що повторюються' })).toBeVisible();
  await shot(page, 'roles-advice-uk', true);
  await signIn(page);
  await page.reload();
  expect(await fits(page)).toBe(true);
  const item = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Chat helper' }) });
  await item.getByRole('button', { name: 'Merge' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Chat helper', { exact: true }).last()).toBeVisible();
  await shot(page, 'roles-merge');
  await sheet.getByRole('button', { name: 'Cancel' }).click();

  const unused = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Summer cup 2025' }) });
  await unused.getByRole('button', { name: 'Leave as is' }).click();
  await expect(page.getByText('This advice won’t come up again.')).toBeVisible();
  await page.getByText(/^Left as they are/).click();
  await saved(page, '/roles/advice', () => unused.getByRole('button', { name: 'Show again' }).click());
  await expect(unused.getByRole('button', { name: 'Leave as is' })).toBeVisible();
});

test('the page is for administrators', async ({ page }) => {
  await signIn(page, 'max');
  expect((await page.request.get(`${app.replace('/app', '/api/v1')}/roles`)).status()).toBe(403);
});

test('roles change places when nobody’s rights depend on it', async ({ page }, { project }) => {
  await signIn(page);
  await page.goto(`${app}/roles/order`);
  const rows = page.getByRole('main').getByRole('listitem').filter({ hasText: /\S/ });
  const place = async (name: string) =>
    (await rows.allInnerTexts()).findIndex((text) => text.split('\n').some((part) => part.trim() === name));
  const [save, undo] = [
    page.getByRole('button', { name: 'Save', exact: true }),
    page.getByRole('button', { name: 'Undo', exact: true }),
  ];
  // Everything from HappyMix's role up stays, and says why.
  await expect(rows.filter({ hasText: 'Founder' })).toContainText('Above HappyMix’s role');
  await expect(rows.filter({ hasText: 'HappyMix’s own role' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Move Founder up' })).toHaveCount(0);
  await expect(page.getByText('put HappyMix’s role higher in Discord')).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'roles-order', true);

  // A moderator would no longer reach the helper, so it can't be saved.
  await page.getByRole('button', { name: 'Move Moderator down' }).click();
  await expect(page.getByRole('status').getByText('Moderator ↔ Helper')).toBeVisible();
  await expect(save).toBeDisabled();
  expect(await fits(page)).toBe(true);
  await shot(page, 'roles-order-refused');
  await undo.click();
  await expect(save).toHaveCount(0);

  // Labels under everybody with power are free. The keyboard moves the same button's row again.
  const before = await place('Night owl');
  await page.getByRole('button', { name: 'Move Night owl up' }).focus();
  await page.keyboard.press('Enter');
  await expect(save).toBeEnabled();
  await page.keyboard.press('Enter');
  await expect.poll(() => place('Night owl')).toBe(before - 2);
  await undo.click();
  await expect.poll(() => place('Night owl')).toBe(before - 1);
  await save.click();
  await expect(page.getByText('The order is saved in Discord.')).toBeVisible();
  await page.reload();
  await expect.poll(() => place('Night owl')).toBe(before - 1);

  // Dragging puts it back.
  const handle = page.getByRole('button', { name: 'Drag Night owl' });
  const below = page.getByRole('button', { name: 'Drag Gold' });
  // Near an edge the page would scroll along.
  await below.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const [from, to] = [await handle.boundingBox(), await below.boundingBox()];
  if (!from || !to) throw new Error('The handles are not on the page.');
  await page.mouse.move(from.x + 10, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(from.x + 10, from.y + 30, { steps: 4 });
  await page.mouse.move(to.x + 10, to.y + 14, { steps: 6 });
  await shot(page, 'roles-order-drag');
  await page.mouse.up();
  await expect.poll(() => place('Night owl')).toBe(before);
  // Leaving asks first. Right after a drop dnd-kit swallows clicks for 50 ms.
  await page.waitForTimeout(150);
  await page.getByRole('link', { name: 'Advice' }).click();
  await expect(page.getByText('The new order of roles will be lost.')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await saved(page, '/roles/order', () => save.click());

  // Only the groups of the member list.
  await page.getByRole('button', { name: /^Own groups/ }).click();
  await expect(rows.filter({ hasText: 'Night owl' })).toHaveCount(0);
  await expect(rows.filter({ hasText: 'Moderator' })).toHaveCount(1);
  await shot(page, 'roles-order-groups');
  if (project.name === 'phone') {
    await signIn(page, 'oleh', 'uk');
    await page.goto(`${app}/roles/order`);
    await expect(page.getByText('Вища за роль HappyMix').first()).toBeVisible();
    expect(await fits(page)).toBe(true);
    await shot(page, 'roles-order-uk', true);
  }
});
