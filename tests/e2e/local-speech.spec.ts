import { test, expect, chromium } from '@playwright/test';
import path from 'node:path';

test('generated speech passes through real browser recording, WAV conversion and local transcription', async ({ request }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Run the real local CPU/audio integration once.');
  test.setTimeout(60000);
  const availability = await request.get('/api/speech/status');
  expect(await availability.json()).toMatchObject({ provider: 'local', ready: true, wisprConfigured: false });
  // System-TTS fixture, not a human microphone or Wispr API accuracy test.
  const browser = await chromium.launch({ args: [
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${path.resolve('tests/fixtures/update.wav')}`,
  ] });
  try {
    const context = await browser.newContext({ permissions: ['microphone'] });
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:5173/');
    await expect(page.getByRole('button', { name: 'Record update', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Record update', exact: true }).click();
    await expect(page.locator('.record-status')).toContainText(/Recording · 0:0[7-9]/, { timeout: 12000 });
    await page.getByRole('button', { name: 'Stop & transcribe', exact: true }).click();
    const field = page.getByRole('textbox', { name: 'What would you like to record?' });
    await expect(field).toHaveValue(/extra.*dinner/i, { timeout: 30000 });
    await expect(field).toHaveValue(/400|four hundred/i);
    await expect(page.locator('.speech-provider')).toContainText('Local speech');
    await expect(page.locator('.balance-card .balance-total strong')).toHaveText('₹900');
    await page.getByRole('button', { name: 'Review my update', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByLabel('Proposed extra pay (₹)')).toHaveValue('400');
    await page.screenshot({ path: 'docs/screenshots/speech-real-local.png', fullPage: false });
  } finally { await browser.close(); }
});
