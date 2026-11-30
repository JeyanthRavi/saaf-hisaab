import { expect, test, type Page, type Route } from '@playwright/test';

// These are explicit browser/API doubles, not real audio or Wispr transcripts.
const STUB_TRANSCRIPT = 'TEST STUB: Extra dinner for guests, proposed pay 400 rupees.';
const LOCAL_STATUS = { provider: 'local', ready: true, message: 'Test speech service ready', wisprConfigured: false, model: 'test-double' };

test('starting a new recording cannot retry older audio after permission is denied', async ({ page }) => {
  await microphoneDouble(page);
  await statusDouble(page);
  let requests = 0;
  await page.route('**/api/speech/transcribe', route => { requests++; return route.fulfill({ status: 503, json: { message: 'TEST STUB: service temporarily unavailable' } }); });
  await openRecorder(page);
  await stopRecording(page);
  await expect(page.getByRole('button', { name: 'Retry transcription' })).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => { throw new DOMException('Test blocked', 'NotAllowedError'); } });
  });
  await page.getByRole('button', { name: 'Record update', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Microphone access was blocked');
  await expect(page.getByRole('button', { name: 'Retry transcription' })).toHaveCount(0);
  expect(requests).toBe(1);
});

async function microphoneDouble(page: Page, mode: 'ready' | 'denied' | 'unsupported' | 'pending' | 'delayed-stop' = 'ready') {
  await page.addInitScript(({ mode }) => {
    const metrics = { asked: 0, started: 0, stopped: 0, trackStops: 0, resolveCapture: () => {}, resolveStop: () => {}, emitFailure: () => {} };
    Object.assign(window, { __recordingTest: metrics });
    const capture = () => ({ getTracks: () => [{ stop: () => { metrics.trackStops++; } }] });
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
      getUserMedia: async () => {
        metrics.asked++;
        if (mode === 'denied') throw new DOMException('Test permission denied', 'NotAllowedError');
        if (mode === 'pending') return new Promise(resolve => { metrics.resolveCapture = () => resolve(capture()); });
        return capture();
      },
    } });
    if (mode === 'unsupported') {
      Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: undefined });
      return;
    }
    class RecorderDouble {
      state = 'inactive';
      mimeType = 'audio/webm';
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      static isTypeSupported() { return true; }
      start() {
        this.state = 'recording'; metrics.started++;
        metrics.emitFailure = () => {
          this.onerror?.();
          this.state = 'inactive';
          this.ondataavailable?.({ data: new Blob(['TEST_AUDIO_DOUBLE'], { type: this.mimeType }) });
          this.onstop?.();
        };
      }
      stop() {
        this.state = 'inactive'; metrics.stopped++;
        const deliver = () => {
          this.ondataavailable?.({ data: new Blob(['TEST_AUDIO_DOUBLE'], { type: this.mimeType }) });
          this.onstop?.();
        };
        if (mode === 'delayed-stop') metrics.resolveStop = deliver;
        else queueMicrotask(deliver);
      }
    }
    const audio = () => ({ duration: 1, getChannelData: () => new Float32Array(16000) });
    class AudioContextDouble {
      destination = {};
      async decodeAudioData() { return audio(); }
      async resume() {}
      async close() {}
      createAnalyser() { return { fftSize: 256, frequencyBinCount: 128, getByteTimeDomainData: (values: Uint8Array) => values.fill(128) }; }
      createMediaStreamSource() { return { connect() {} }; }
    }
    class OfflineAudioDouble {
      destination = {};
      createBufferSource() { return { buffer: null, connect() {}, start() {} }; }
      async startRendering() { return audio(); }
    }
    Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: RecorderDouble });
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: AudioContextDouble });
    Object.defineProperty(window, 'OfflineAudioContext', { configurable: true, value: OfflineAudioDouble });
  }, { mode });
}

async function statusDouble(page: Page, status = LOCAL_STATUS) {
  await page.route('**/api/speech/status', route => route.fulfill({ json: status }));
}

async function openRecorder(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Record update', exact: true })).toBeEnabled();
}

async function stopRecording(page: Page) {
  await page.getByRole('button', { name: 'Record update', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop & transcribe', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Stop & transcribe', exact: true }).click();
}

test('unsupported recording explains the limitation without claiming capture', async ({ page }) => {
  await microphoneDouble(page, 'unsupported');
  await statusDouble(page);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Record update', exact: true })).toBeDisabled();
  await expect(page.getByText('Recording is unavailable in this browser.', { exact: false })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __recordingTest: { asked: number } }).__recordingTest.asked)).toBe(0);
});

test('permission denial is actionable and leaves text and ledger untouched', async ({ page }) => {
  await microphoneDouble(page, 'denied');
  await statusDouble(page);
  await openRecorder(page);
  await page.getByRole('button', { name: 'Record update', exact: true }).click();
  await expect(page.locator('.record-error')).toContainText('Microphone access was blocked');
  await expect(page.getByRole('textbox', { name: 'What would you like to record?' })).toHaveValue('');
  await expect(page.locator('.balance-card .balance-total strong')).toHaveText('₹900');
  expect(await page.evaluate(() => (window as unknown as { __recordingTest: { started: number } }).__recordingTest.started)).toBe(0);
});

test('stop releases the microphone, transcribes, and inserts editable text without saving', async ({ page }) => {
  await microphoneDouble(page);
  await statusDouble(page);
  let release: () => void = () => {};
  const gate = new Promise<void>(resolve => { release = resolve; });
  let requestBody: { audio: string; language: string } | undefined;
  await page.route('**/api/speech/transcribe', async route => {
    requestBody = route.request().postDataJSON();
    await gate;
    await route.fulfill({ json: { text: STUB_TRANSCRIPT, provider: 'local' } });
  });
  await openRecorder(page);
  await stopRecording(page);
  await expect(page.getByRole('button', { name: 'Transcribing…', exact: true })).toBeVisible();
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __recordingTest: { trackStops: number } }).__recordingTest.trackStops)).toBeGreaterThan(0);
  await expect.poll(() => requestBody?.language).toBe('en');
  expect(Buffer.from(requestBody!.audio, 'base64').subarray(0, 4).toString()).toBe('RIFF');
  release();
  const input = page.getByRole('textbox', { name: 'What would you like to record?' });
  await expect(input).toHaveValue(STUB_TRANSCRIPT);
  await expect(input).toBeEditable();
  await expect(page.locator('.speech-provider')).toContainText('Local speech on this Mac');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.balance-card .balance-total strong')).toHaveText('₹900');
  expect(await page.evaluate(() => localStorage.getItem('saaf-hisaab.entries.v1'))).toBeNull();
});

test('a transient service failure retries the same audio instead of recording again', async ({ page }) => {
  await microphoneDouble(page);
  await statusDouble(page);
  const requests: { audio: string; language: string }[] = [];
  await page.route('**/api/speech/transcribe', async route => {
    requests.push(route.request().postDataJSON());
    if (requests.length === 1) await route.fulfill({ status: 503, json: { message: 'TEST STUB: speech temporarily unavailable' } });
    else await route.fulfill({ json: { text: STUB_TRANSCRIPT, provider: 'local' } });
  });
  await openRecorder(page);
  await page.getByRole('textbox', { name: 'What would you like to record?' }).fill('Existing words.');
  await stopRecording(page);
  await expect(page.locator('.record-error')).toContainText('TEST STUB: speech temporarily unavailable');
  await expect(page.getByLabel('Listen to your recorded update')).toHaveAttribute('src', /^blob:/);
  await page.getByRole('button', { name: 'Retry transcription' }).click();
  await expect(page.getByRole('textbox', { name: 'What would you like to record?' })).toHaveValue(`Existing words.\n${STUB_TRANSCRIPT}`);
  expect(requests).toHaveLength(2);
  expect(requests[0].audio).toBe(requests[1].audio);
  expect(await page.evaluate(() => (window as unknown as { __recordingTest: { started: number } }).__recordingTest.started)).toBe(1);
  await expect(page.locator('.record-error')).toHaveCount(0);
});

test('cancelling transcription suppresses stale results and clears recoverable audio', async ({ page }) => {
  await microphoneDouble(page);
  await statusDouble(page);
  let pending: Route | undefined;
  await page.route('**/api/speech/transcribe', route => { pending = route; });
  await openRecorder(page);
  await stopRecording(page);
  await expect.poll(() => Boolean(pending)).toBe(true);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Record update', exact: true })).toBeEnabled();
  await pending!.fulfill({ json: { text: STUB_TRANSCRIPT, provider: 'local' } }).catch(() => undefined);
  await expect(page.getByRole('textbox', { name: 'What would you like to record?' })).toHaveValue('');
  await expect(page.locator('.record-error')).toHaveCount(0);
  await expect(page.getByLabel('Listen to your recorded update')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __recordingTest: { trackStops: number } }).__recordingTest.trackStops)).toBeGreaterThan(0);
});

test('cancel while permission is pending stops a subsequently granted microphone', async ({ page }) => {
  await microphoneDouble(page, 'pending');
  await statusDouble(page);
  await openRecorder(page);
  await page.getByRole('button', { name: 'Record update', exact: true }).click();
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __recordingTest: { asked: number } }).__recordingTest.asked)).toBe(1);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.evaluate(() => (window as unknown as { __recordingTest: { resolveCapture: () => void } }).__recordingTest.resolveCapture());
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __recordingTest: { trackStops: number } }).__recordingTest.trackStops)).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as unknown as { __recordingTest: { started: number } }).__recordingTest.started)).toBe(0);
  await expect(page.getByRole('textbox', { name: 'What would you like to record?' })).toHaveValue('');
});

test('recorder failure remains visible and never starts transcription on its stop event', async ({ page }) => {
  await microphoneDouble(page);
  await statusDouble(page);
  let uploads = 0;
  await page.route('**/api/speech/transcribe', async route => { uploads++; await route.fulfill({ json: { text: STUB_TRANSCRIPT, provider: 'local' } }); });
  await openRecorder(page);
  await page.getByRole('button', { name: 'Record update', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop & transcribe', exact: true })).toBeVisible();
  await page.evaluate(() => (window as unknown as { __recordingTest: { emitFailure: () => void } }).__recordingTest.emitFailure());
  await expect(page.locator('.record-error')).toContainText('microphone stopped unexpectedly');
  await expect(page.getByRole('button', { name: 'Record update', exact: true })).toBeEnabled();
  expect(uploads).toBe(0);
  await expect(page.getByRole('textbox', { name: 'What would you like to record?' })).toHaveValue('');
});

test('connection recheck failure is visible instead of an unhandled rejection', async ({ page }) => {
  await microphoneDouble(page);
  const uncaught: string[] = [];
  page.on('pageerror', error => uncaught.push(error.message));
  await statusDouble(page, { ...LOCAL_STATUS, ready: false, message: 'TEST STUB: setup waiting' });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Check connection' })).toBeVisible();
  await page.unroute('**/api/speech/status');
  await page.route('**/api/speech/status', route => route.abort('failed'));
  await page.getByRole('button', { name: 'Check connection' }).click();
  await expect(page.locator('.record-error')).toBeVisible();
  expect(uncaught).toEqual([]);
});

test('server-reported local transcription cannot retain a Wispr badge', async ({ page }) => {
  await microphoneDouble(page);
  await statusDouble(page, { ...LOCAL_STATUS, provider: 'wispr', wisprConfigured: true });
  await page.route('**/api/speech/transcribe', route => route.fulfill({ json: { text: STUB_TRANSCRIPT, provider: 'local' } }));
  await openRecorder(page);
  await stopRecording(page);
  await expect(page.getByRole('textbox', { name: 'What would you like to record?' })).toHaveValue(STUB_TRANSCRIPT);
  await expect(page.locator('.speech-provider')).toContainText('Local speech on this Mac');
  await expect(page.locator('.speech-provider')).not.toContainText('Wispr API');
});

test('a delayed stop from a cancelled recording cannot release the next microphone', async ({ page }) => {
  await microphoneDouble(page, 'delayed-stop');
  await statusDouble(page);
  await openRecorder(page);
  await stopRecording(page);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Record update', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop & transcribe', exact: true })).toBeVisible();
  const stopsBefore = await page.evaluate(() => (window as unknown as { __recordingTest: { trackStops: number } }).__recordingTest.trackStops);
  await page.evaluate(() => (window as unknown as { __recordingTest: { resolveStop: () => void } }).__recordingTest.resolveStop());
  expect(await page.evaluate(() => (window as unknown as { __recordingTest: { trackStops: number } }).__recordingTest.trackStops)).toBe(stopsBefore);
  expect(await page.evaluate(() => (window as unknown as { __recordingTest: { started: number } }).__recordingTest.started)).toBe(2);
  await expect(page.getByRole('button', { name: 'Stop & transcribe', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
});
