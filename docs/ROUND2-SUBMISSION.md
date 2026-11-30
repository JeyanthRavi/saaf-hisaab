# Saaf Hisaab — Round 2 project handoff

**Team:** Trough
**Repository:** https://github.com/JeyanthRavi/saaf-hisaab
**Event:** Scaler × Wispr Flow, India Runs on Voice

## Problem and proposed solution

Domestic workers and households may remember extra work, cancelled visits, advances and payments differently. A worker needs a record they can enter and correct through speech. Saaf Hisaab records the source words, presents an editable entry before saving, and keeps it pending until the other perspective acknowledges it. A statement explains the agreed monthly baseline and confirmed changes. Unanswered or disputed amounts stay outside the balance.

## What is implemented

- Responsive React/TypeScript interface with three fictional household arrangements.
- Actual microphone recording, recording status and level, local Whisper transcription, editable previews, retry/playback and microphone cleanup.
- English/Hinglish and some Hindi amount/intent parsing with manual correction. Language options for transcription do not establish tested accuracy for every language or accent.
- Separate official Wispr REST adapter with server-only API-key configuration. It is not active with the current Flow Pro account. Native Flow can insert dictation into the standard input field.
- Counterparty-only confirmation, visible disputes, preserved source words, monthly reconciliation, separate household credits, local persistence, export and print.

## Judge setup

Install Node.js 22.12+ and [uv](https://docs.astral.sh/uv/), then:

```sh
git clone https://github.com/JeyanthRavi/saaf-hisaab.git
cd saaf-hisaab
npm ci
npm run setup:voice
npm run dev
```

Setup creates a Python 3.12 environment and downloads the base speech model once. Open the local address printed by the app, normally http://127.0.0.1:5173/ . Microphone permission is needed only when recording. No API key is needed for local speech. Model weights, environments, credentials and installed dependencies are intentionally excluded from GitHub.

For the official Wispr API, use an approved developer key in the server's local `.env` and select `SPEECH_PROVIDER=wispr`. Flow Pro billing does not supply API access. See the README for exact configuration.

## Verification evidence

- Production build and TypeScript passed.
- 54 frontend unit checks and 13 Python backend checks passed.
- Full browser suite: 36 passed and two deliberate skips; two additional targeted browser regressions passed after the final stale-audio cleanup.
- Generated system-TTS audio passed real Chromium recording, WAV conversion, actual local Whisper inference and a ₹400 preview, without saving the entry automatically.
- Lifecycle/API doubles are labelled in tests. No real Wispr API call, human-accent accuracy, customer validation, increased earnings or reduced dispute rate is claimed.

## Scope and delivery status

This is a runnable local prototype. Household acknowledgments are demonstrated through perspective switching on one device; there are no separate authenticated accounts, remote invitations, real payments or cross-device sync. Browser storage can be exported but is not a production database.

The repository is the source-code handoff. A public hosted application and demo-video URL are not supplied here. Uploading this repository does not itself submit an entry to the organiser's dashboard. Exact Round 2 form fields and conformity with the unlocked common problem statement remain to be checked in the portal.
