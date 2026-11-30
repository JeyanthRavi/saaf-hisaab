import { expect, test, type Page } from '@playwright/test';

class Notebook {
  constructor(readonly page: Page) {}

  async open() {
    await this.page.goto('/');
    await expect(this.page.getByRole('heading', { name: /Good evening, Meena/ })).toBeVisible();
  }

  async record(text: string) {
    await this.page.getByRole('textbox', { name: 'What would you like to record?' }).fill(text);
    await this.page.getByRole('button', { name: 'Review my update' }).click();
    const preview = this.page.getByRole('dialog', { name: 'Your words, made clear.' });
    await expect(preview).toBeVisible();
    await preview.getByLabel('Date', { exact: true }).fill('2026-11-30');
    await preview.getByRole('checkbox', { name: /^I checked the type/ }).check();
    await preview.getByRole('button', { name: 'Save for review' }).click();
    await expect(preview).not.toBeVisible();
    return this.page.locator('article.activity-item').filter({ hasText: text });
  }

  balance() {
    return this.page.locator('.balance-card .balance-total strong');
  }
}

test('pending extra needs the counterparty, then updates and survives reload', async ({ page }) => {
  const notebook = new Notebook(page);
  await notebook.open();
  await expect(notebook.balance()).toHaveText('₹900');
  const words = 'Extra cooking for visiting cousins. Proposed extra pay is 450 rupees.';
  const entry = await notebook.record(words);
  await expect(entry).toContainText('Awaiting agreement');
  await expect(entry.getByRole('button', { name: 'Yes, confirm' })).toHaveCount(0);
  await expect(notebook.balance()).toHaveText('₹900');
  await page.getByRole('combobox', { name: 'Viewing as' }).selectOption('household');
  await entry.getByRole('button', { name: 'Yes, confirm' }).click();
  await expect(entry).toContainText('Both sides agree');
  await expect(notebook.balance()).toHaveText('₹1,350');
  await page.reload();
  await expect(notebook.balance()).toHaveText('₹1,350');
  await expect(page.locator('article.activity-item').filter({ hasText: words })).toContainText('Both sides agree');
});

test('disputed extra and confirmed leave never silently change pay', async ({ page }) => {
  const notebook = new Notebook(page);
  await notebook.open();
  const words = 'Extra dinner cooked today. Proposed extra pay is 350 rupees.';
  const entry = await notebook.record(words);
  await page.getByRole('combobox', { name: 'Viewing as' }).selectOption('household');
  await entry.getByRole('button', { name: 'Something differs' }).click();
  await entry.getByRole('textbox', { name: 'What needs checking?' }).fill('We need to agree the amount first.');
  await entry.getByRole('button', { name: 'Record the difference' }).click();
  await expect(entry).toContainText('Needs a conversation');
  await expect(notebook.balance()).toHaveText('₹900');
  const leaveWords = 'The family is away today. Record household leave.';
  const leave = await notebook.record(leaveWords);
  await page.getByRole('combobox', { name: 'Viewing as' }).selectOption('worker');
  await leave.getByRole('button', { name: 'Yes, confirm' }).click();
  await expect(leave).toContainText('Both sides agree');
  await expect(notebook.balance()).toHaveText('₹900');
});

test('unreadable saved notebook stays intact when a new entry is recorded', async ({ page }) => {
  const broken = '{unreadable notebook';
  await page.addInitScript(value => localStorage.setItem('saaf-hisaab.entries.v1', value), broken);
  const notebook = new Notebook(page);
  await notebook.open();
  await expect(page.locator('.live-messages')).toContainText(/unreadable|could not be read/i);
  await notebook.record('Extra breakfast cooking. Proposed extra pay is 150 rupees.');
  expect(await page.evaluate(() => localStorage.getItem('saaf-hisaab.entries.v1'))).toBe(broken);
  await expect(page.locator('.live-messages')).toContainText(/only in memory|could not be saved|unreadable/i);
});

test('responsive guide, statement and export remain usable', async ({ page }) => {
  const notebook = new Notebook(page);
  await notebook.open();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'How it works', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Using Wispr Flow' })).toBeVisible();
  await expect(page.getByText('The recording button shows its transcription provider', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Monthly statement', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'The month, made clear.' })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export records' }).click();
  expect((await download).suggestedFilename()).toBe('saaf-hisaab-sharma-2026-11.json');
  await expect(page.getByRole('button', { name: 'Print statement' })).toBeVisible();
});

test('mobile text, touch targets and all views stay readable without page overflow', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Checks the compact-screen layout.');
  const notebook = new Notebook(page);
  await notebook.open();
  for (const width of [500, 393, 360]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.getByRole('button', { name: 'Overview', exact: true }).click();
    const input = page.getByRole('textbox', { name: 'What would you like to record?' });
    expect(await input.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
    const primary = page.getByRole('button', { name: 'Review my update' });
    expect((await primary.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.locator('.composer-bottom > p').evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(12);
    expect(await page.locator('.activity-content > p').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);
    for (const name of ['My households', 'Monthly statement', 'How it works']) {
      const navigation = page.getByRole('button', { name, exact: true });
      await navigation.click();
      expect((await navigation.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect((await navigation.boundingBox())!.width).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  }
});

test('a spoken household mismatch blocks saving until the target is corrected', async ({ page }) => {
  const notebook = new Notebook(page);
  await notebook.open();
  const words = 'Extra cooking at Iyer family today. Proposed extra pay is 300 rupees.';
  await page.getByRole('textbox', { name: 'What would you like to record?' }).fill(words);
  await page.getByRole('button', { name: 'Review my update' }).click();
  const preview = page.getByRole('dialog', { name: 'Your words, made clear.' });
  await preview.getByRole('checkbox', { name: /^I checked the type/ }).check();
  await expect(preview.getByRole('button', { name: 'Save for review' })).toBeDisabled();
  await expect(preview.getByRole('alert')).toContainText('Iyer family');
  await preview.getByRole('combobox', { name: 'Household for this entry' }).selectOption('iyer');
  await preview.getByRole('checkbox', { name: /^I checked the type/ }).check();
  await preview.getByRole('button', { name: 'Save for review' }).click();
  await expect(preview).not.toBeVisible();
  await expect(notebook.balance()).toHaveText('₹2,500');
  await expect(page.locator('article.activity-item').filter({ hasText: words })).toHaveCount(1);
  await page.getByRole('combobox', { name: 'Household for update' }).selectOption('sharma');
  await expect(page.locator('article.activity-item').filter({ hasText: words })).toHaveCount(0);
});

test('credit at one home never offsets money owed by another home', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('saaf-hisaab.entries.v1', JSON.stringify([{
    id: 'credit-fixture', householdId: 'sharma', kind: 'payment', description: 'Received payment',
    amount: 4000, date: '2026-11-28', status: 'confirmed', createdBy: 'household', transcript: 'Paid ₹4,000', response: 'Received.'
  }])));
  const notebook = new Notebook(page);
  await notebook.open();
  const receivables = page.locator('.stat-card').first();
  await expect(receivables).toContainText('Still to receive');
  await expect(receivables.locator(':scope > strong')).toHaveText('₹4,300');
  await expect(receivables).toContainText('₹1,000 credit kept separate');
  await expect(page.locator('.balance-card .balance-total')).toContainText('Credit for this household');
  await expect(notebook.balance()).toHaveText('₹1,000');
});

test('a dated entry opens its own month instead of disappearing from view', async ({ page }, testInfo) => {
  const notebook = new Notebook(page);
  await notebook.open();
  await page.screenshot({ path: `docs/screenshots/overview-${testInfo.project.name}.png`, fullPage: true });
  const words = 'Extra dinner 200 rupees on 2026-12-01';
  await page.getByRole('textbox', { name: 'What would you like to record?' }).fill(words);
  await page.getByRole('button', { name: 'Review my update' }).click();
  const preview = page.getByRole('dialog', { name: 'Your words, made clear.' });
  await expect(preview.getByLabel('Date', { exact: true })).toHaveValue('2026-12-01');
  await preview.getByRole('checkbox', { name: /^I checked the type/ }).check();
  await preview.getByRole('button', { name: 'Save for review' }).click();
  await expect(preview).not.toBeVisible();
  await expect(page.getByLabel('Statement month', { exact: true })).toHaveValue('2026-12');
  await expect(page.locator('article.activity-item').filter({ hasText: words })).toContainText('Awaiting agreement');
  await expect(notebook.balance()).toHaveText('₹3,000');
});
