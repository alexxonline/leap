import { expect, test, type Browser, type Page } from '@playwright/test';

const MISSION = 'Ship a side project';
const BADGE = 'Graduate';
const PRIZE = 'Cinema tickets for two';

/** Logs in through the login simulator, in a separate browser context per user. */
async function login(browser: Browser, name: string, errors: string[]) {
  const page = await (await browser.newContext()).newPage();
  page.on('dialog', (d) => d.accept());
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto('/login');
  await page.getByRole('button', { name: new RegExp(`^${name} `) }).click();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
  return page;
}

async function assignToBruno(admin: Page) {
  await admin.goto('/admin/missions');
  const rows = admin.getByRole('row').filter({ hasText: MISSION });
  await expect(admin.getByRole('row').first()).toBeVisible();
  const before = await rows.count();
  const template = admin.getByLabel('Template');
  await template.selectOption({ label: `${MISSION} — 1 time in total` });
  await admin.locator('.chip', { hasText: 'Bruno' }).click();
  await admin.getByRole('button', { name: 'Assign to 1 user' }).click();
  await expect(rows).toHaveCount(before + 1);
}

/** Bruno logs one unfinished copy of the mission, and the admin approves it. */
async function completeOne(admin: Page, bruno: Page) {
  await bruno.goto('/');
  const open = bruno.locator('.mission', { hasText: MISSION }).filter({ has: bruno.getByRole('button', { name: 'I did it' }) });
  await open.first().getByRole('button', { name: 'I did it' }).click();
  await expect(bruno.getByText('Waiting for review', { exact: true })).toBeVisible();

  await admin.goto('/admin/review');
  await admin.getByRole('button', { name: 'Approve' }).click();
  await expect(admin.getByText('Nothing here')).toBeVisible();
}

test('a badge is created, earned, limited, redeemed and delivered', async ({ browser }) => {
  const errors: string[] = [];
  const admin = await login(browser, 'Admin', errors);
  const bruno = await login(browser, 'Bruno', errors);
  const card = bruno.locator('.badge-card', { hasText: BADGE });

  await test.step('admin creates a badge with a limit of 1', async () => {
    await admin.goto('/admin/badges');
    await admin.getByRole('button', { name: 'Use 🚀' }).click();
    await admin.getByLabel('Name').fill(BADGE);
    await admin.getByLabel('Prize').fill(PRIZE);
    await admin.getByLabel('Most a user can hold').fill('1');
    await admin.getByLabel('Points when at the limit').fill('300');
    await admin.getByRole('button', { name: 'Save' }).click();
    await expect(admin.getByRole('row').filter({ hasText: BADGE })).toContainText('300 pts at the limit');
  });

  await test.step('admin attaches it to a mission and assigns that twice', async () => {
    await admin.goto('/admin/templates');
    await admin.getByLabel('Description').fill(MISSION);
    await admin.getByLabel('Badge for reaching the target').selectOption({ label: `🚀 ${BADGE}` });
    await admin.getByRole('button', { name: 'Save' }).click();
    await expect(admin.getByRole('row').filter({ hasText: MISSION })).toContainText(BADGE);
    await assignToBruno(admin);
    await assignToBruno(admin);
  });

  await test.step('user sees the badge, not earned yet', async () => {
    await bruno.goto('/badges');
    await expect(card).toContainText('0 of 1 held');
  });

  await test.step('first completion earns the badge and no points', async () => {
    await completeOne(admin, bruno);
    await bruno.goto('/badges');
    await expect(card).toContainText('1 of 1 held');
    await expect(bruno.locator('.points-badge')).toContainText('0 pts');
    await bruno.goto('/');
    await expect(bruno.getByText('You hold 1 of 1, so the next one becomes 300 pts')).toBeVisible();
  });

  await test.step('second completion is over the limit and pays points', async () => {
    await completeOne(admin, bruno);
    await bruno.goto('/badges');
    await expect(card).toContainText('1 of 1 held');
    await expect(bruno.locator('.points-badge')).toContainText('300 pts');
    await bruno.goto('/points');
    await expect(bruno.getByRole('row').filter({ hasText: `Badge limit reached: ${BADGE}` })).toContainText('+300 pts');
  });

  await test.step('user requests the prize and keeps the badge meanwhile', async () => {
    await bruno.goto('/badges');
    await card.getByRole('button', { name: 'Redeem' }).click();
    await expect(card).toContainText('requested');
    await expect(card).toContainText('1 of 1 held');
    await expect(card.getByRole('button', { name: 'Redeem' })).toHaveCount(0);
  });

  await test.step('admin delivers it, which frees the slot', async () => {
    await admin.goto('/admin/redemptions');
    const request = admin.getByRole('row').filter({ hasText: 'Bruno' });
    await expect(request).toContainText(PRIZE);
    await request.getByRole('button', { name: 'Mark delivered' }).click();
    await expect(admin.getByText('Nothing here')).toBeVisible();
    await bruno.goto('/badges');
    await expect(card).toContainText('0 of 1 held');
    await expect(bruno.getByRole('row').filter({ hasText: PRIZE })).toContainText('delivered');
  });

  await test.step('user can earn it again', async () => {
    await assignToBruno(admin);
    await completeOne(admin, bruno);
    await bruno.goto('/badges');
    await expect(card).toContainText('1 of 1 held');
    await expect(bruno.locator('.points-badge')).toContainText('300 pts');
  });

  expect(errors).toEqual([]);
});
