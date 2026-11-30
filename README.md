# Saaf Hisaab

**A voice-first work and payment record for domestic workers and the households they work with.**

Meena works in three homes, each with a different arrangement. Extra tasks, advances, cancelled visits and payments are easy to remember differently. Saaf Hisaab turns a spoken update into a checked entry, keeps disagreements visible, and explains the month's balance from the underlying records.

Built for **Scaler × Wispr Flow — India Runs on Voice**, team **Trough**.

## Try the core journey

1. Open the app and select Sharma family: the explained balance starts at **₹900**.
2. Record an extra-work update and propose **₹400**. Review and save it: the balance stays **₹900** while the entry is pending.
3. Switch perspective to Household and confirm the entry: the balance becomes **₹1,300**.
4. Inspect the original words, record a disagreement, or export the monthly statement. Leave never silently reduces pay.

The repository contains a local prototype with fictional data and same-device perspective switching; real account authentication and cross-device acknowledgments are not implemented. The recording button currently uses **local Whisper**. The official Wispr API adapter is implemented but inactive without approved developer credentials; installed Flow dictation works through its desktop shortcut.

**Submission overview:** [Round 2 handoff](docs/ROUND2-SUBMISSION.md) · [Demo script](docs/DEMO.md) · [Verification](docs/VERIFICATION.md) · [Source review](docs/REVIEW.md)

<details>
<summary>Application screenshot</summary>

![Saaf Hisaab overview](docs/screenshots/overview-desktop.png)

</details>

## Run

Requires Node 22.12+ (tested locally with Node 26).

```sh
npm ci
npm run setup:voice
npm run dev
```

Voice setup uses [uv](https://docs.astral.sh/uv/) to create a Python 3.12 environment and download the multilingual Whisper base model once (about 141 MB). `npm run dev` starts both Vite and the local speech service. Open the local URL printed by Vite. `npm run build` produces `dist/`; for production preview, start `.venv/bin/python server/speech_server.py` alongside `npm run preview`. `npm test` runs domain/storage/audio tests; `npm run test:speech-server` runs backend tests; `npm run test:e2e` runs browser checks. See `docs/PRODUCT.md` for the capability contract.

## Record directly in the app

Choose a household and language, press **Record update**, allow microphone access, speak, then choose **Stop & transcribe**. The transcript appears in the editable field; review and save remain separate actions. The microphone level, timer, permission errors and retry control are visible. A failed transcription keeps the recording in browser memory for playback/retry; leaving the composer or cancelling releases it. The app writes no recording files to disk.

The default provider is **Local speech on this Mac** (Whisper base). Audio is sent only to this app's loopback service, converted to mono 16 kHz PCM and transcribed locally. Model files are downloaded during setup, never as part of a transcription request. This does not consume Wispr/API credits. Browser `SpeechRecognition` is no longer used. If the embedded browser cannot grant microphone access, open the local address in Chrome.

## Official Wispr API integration

Wispr's developer API requires an approved organisation and a separate API key. **A Flow Pro subscription is not API access.** The backend implements the [official REST endpoint](https://api-docs.wisprflow.ai/rest_api), but does not activate it without credentials or silently pretend local output came from Wispr.

To enable approved API access, copy `.env.example` to `.env`, set `SPEECH_PROVIDER=wispr` and `WISPR_API_KEY` locally, then restart `npm run dev`. The key stays in the Python backend and is never put in a `VITE_` variable, frontend bundle or browser storage. Real audio will then be sent to Wispr and billed under that developer account's API terms. The UI shows the actual provider. A missing/rejected key gives an explicit error, with no disguised provider fallback.

Primary sources: [developer access requirements](https://api-docs.wisprflow.ai/quickstart), [REST schema](https://api-docs.wisprflow.ai/rest_api_transcribe), [usage/billing](https://api-docs.wisprflow.ai/usage_billing).

## Use your installed Wispr Flow app instead

1. Keep the official Wispr Flow desktop application running and signed in.
2. Focus the update textarea in Saaf Hisaab.
3. Use **your configured Wispr dictation shortcut**, speak an update, and stop dictation. Flow inserts the transcript into this normal text field.
4. Review the proposed entry, correct its type/date/amount, then save. Nothing is saved or sent automatically by speech.

Official desktop dictation documentation: https://docs.wisprflow.ai/articles/2772472373-what-is-flow . Native Flow is independent of this app's recording button and retains its own permissions and data policies. The app cannot detect whether text was inserted by Flow or typed.

## Speech verification limits

The real local audio smoke test uses a **generated system-TTS fixture**, not a live human voice: Chromium capture → MediaRecorder → WAV conversion → local backend → actual Whisper inference → editable transcript → ₹400 preview. Lifecycle tests use explicitly labelled API/browser doubles. Wispr request-contract tests use a stub upstream, not paid API calls. A real Wispr API key, human accent testing and physical microphone testing remain unverified.

## Demo scope and money rules

- Fictional worker Meena and three fictional households. Switch demo roles on the same device to show the acknowledgment process. There is no real login, verified identity, other-party notification or multi-device sync.
- Entries are kept in this browser's local storage. Clearing browser data removes them. Export a copy when needed; do not use real personal or financial data for this prototype.
- Proposed amounts and self-reported work stay pending until the other demo role acknowledges. Silence never confirms an entry.
- Only confirmed extra pay, advances and payments in the selected month affect its agreed full-month baseline. Leave and scope changes never automatically deduct wages or change the baseline. A negative balance is a credit, not money owed by default.
- This is an agreement record and arithmetic explanation, not a determination of wages or legal entitlement. It does not move money, send messages, or verify that work/payment occurred.
- Parsing is intentionally constrained and editable. Ambiguous amounts need human correction. No paid AI credentials are required.

## Workflow provenance

Built with the repository's actual ECC `product-capability`, planning, review and verification guidance from https://github.com/affaan-m/ECC. ECC is the workflow collection whose maintainer describes winning an Anthropic × Forum Ventures hackathon with Zenith; it is not itself that winning application. Subagents own the domain, UI and independent review. No unsupported claim of a win, user validation, or organiser acceptance is made.
