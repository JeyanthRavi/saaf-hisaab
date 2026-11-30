# Review and verification

Status: reviewed local demonstrator, 30 November 2026. Core browser journeys pass. This is not a production-readiness certification.

## Review scope

ECC code-reviewer and e2e-runner guidance applied to the local demonstrator. The review checks the domain contract, actual UI call sites, persistence, recognition lifecycle and payment explanation. Role switching is a demo convenience, not authentication or evidence that a real household acknowledged an entry.

## Critical journeys to verify

1. An extra-work proposal is editable before saving, remains pending, and does not change the balance until the opposite demo role confirms it.
2. The creating role cannot acknowledge its own entry. Disputing preserves original text and excludes the amount from the balance.
3. Leave and scope notes never deduct wages or create money adjustments.
4. Confirmed payments and advances reduce the balance exactly once; another home or month does not leak into the selected statement. A negative balance is labelled credit.
5. Browser reload preserves valid entries. Corrupt or unsupported stored records produce a recovery warning without silently destroying the stored copy.
6. The Wispr dictation path uses a normal focusable text field. An optional browser recognizer is identified separately and reports permission/unavailability errors.
7. Keyboard-only composition, dialog dismissal, clear labels, visible focus, and narrow mobile layout remain usable.
8. Export contains the intended local records, and printing presents the selected household and month without controls.

## Contract observations

The agreement is a full-month baseline, not an automatic pro-rated entitlement. The demo should make this interpretation visible, especially if month selection is exposed. Pending payments must be excluded just like pending extras. Local storage is untrusted input and needs structural, numeric and date validation before aggregation.

## Findings resolved during review

- **HIGH — saved-notebook overwrite:** load rejected duplicate IDs but save previously checked only entry shapes, allowing a later save to replace the unreadable original with samples. Both paths now use the same notebook validator. Corrupt-record preservation is covered in unit and browser tests.
- **MEDIUM — date interpreted as negative money:** ISO date hyphens triggered the negative-amount check and cleared otherwise valid money. The parser now excludes digit-preceded date hyphens, with a date-and-amount regression.
- **MEDIUM — negated payment:** “I have not received my salary of 2000 rupees” previously proposed a received payment. Negated money updates now require clarification and do not carry a positive amount. English, Hinglish and Hindi regression cases were added by the domain owner.
- **MEDIUM — inaccessible mobile navigation:** hiding navigation text left icon buttons unnamed. Explicit accessible labels now preserve keyboard/assistive navigation.
- **MEDIUM — cross-household netting:** the total previously offset one household’s credit against another household’s debt. Receivables now sum positive balances and show credits separately. Browser tests verify ₹1,000 credit does not reduce ₹4,300 due from other homes.
- **MEDIUM — mobile readability and touch targets:** small text and 38-pixel navigation targets were enlarged. Checks cover 500-, 393- and 360-pixel screens, input font ≥16px, activity text ≥14px, helper text ≥12px, primary/navigation targets ≥44px, and no horizontal page overflow in all views.
- **MEDIUM — misleading saved status:** the unconditional “Saved on this device” header was changed to “Local notebook”. Failed writes display an explicit warning and preserve the original stored copy.
- **MEDIUM — wrong household / hidden future-month entry:** preview blocks a spoken household mismatch until corrected; saving an entry dated in December moves the visible month to December. Both flows have browser regressions.

## Executed browser checks

`tests/e2e/notebook.spec.ts` contains eight scenarios run across desktop and mobile projects. Fifteen applicable cases passed across the latest full and targeted verification runs; the desktop instance of the mobile-only sizing check is intentionally skipped. Earlier observed failures were fixed and their affected cases rerun successfully.

Verified in a real local Chromium browser: pending→counterparty confirmation→balance update; creator cannot confirm; persistence after reload; dispute exclusion; no leave deduction; corrupt-storage preservation; navigation, export, responsive layout; explicit household correction; independent household credits; and entry-month visibility.

Screenshots captured from the initial fictional-data overview before the subsequent banner/footer cleanup:

- `docs/screenshots/overview-desktop.png`
- `docs/screenshots/overview-mobile.png`

Source review found no raw HTML rendering, executable user text, embedded credentials, or app network requests in `src`. This narrow source check is not a dependency vulnerability audit.

## Limits and verdict

**APPROVE for the documented local prototype scope.** No unresolved HIGH/CRITICAL source-review findings remain. The evidence does not establish multi-user authentication, cross-device acknowledgment, notification delivery, real payments, actual-user validation, or production security.

Real microphone dictation and a human Wispr Flow session were not exercised by these automated tests. The app exposes a standard textarea for installed Flow dictation and labels optional browser speech recognition separately; its guided instructions and input workflow were checked, not actual speech accuracy.

## Interface cleanup

Removed the workspace breadcrumb, demo strip, demo profile suffix, footer slogans and prototype paragraph at user request. The same-device role selector is now labelled “Viewing as”; implementation limits remain in the README. Production build and five applicable desktop/mobile regression cases passed after this change (one desktop copy of the mobile-only sizing test skipped).

## Speech implementation review

The direct recorder/transcription implementation was added after the original review above and received a separate source review and browser lifecycle checks. These tests use explicit microphone, Web Audio and HTTP test doubles; they cannot establish human dictation accuracy or real Wispr API operation.

The [official Wispr API quickstart](https://api-docs.wisprflow.ai/quickstart) requires an approved developer organization and API key; a Flow Pro app subscription does not establish API access. No real Wispr API call is authorized or claimed by the test fixtures. The implementation keeps the API key server-side and distinguishes local Whisper transcription from Wispr results.

### Speech findings resolved

- **MEDIUM — recorder failure masked by stop event:** an error followed by the recorder's normal stop event could start transcription and obscure the original failure. Recorder errors now cancel and invalidate that session before showing the error.
- **MEDIUM — connection recheck rejection:** a failed manual status refresh previously rejected without handling. Refresh now exposes the connection error in the interface and does not leave an unhandled browser error.
- **MEDIUM — stale provider badge:** transcription previously ignored the response provider. Successful results now require a known provider and update the visible attribution from the actual response.
- **HIGH — stale stop event could stop the next microphone:** cancelling after `MediaRecorder.stop()` made its state inactive before the queued stop callback ran. A later callback could release a new session's microphone before checking its ID. This was reproduced in desktop and mobile tests. The callback now checks its session before cleanup, and cancellation always detaches the old stop callback. Both regressions pass after the fix.
- **MEDIUM — recording duration mismatch:** automatic stop at 60 seconds could produce slightly more than the backend's 60-second limit. Automatic stop now occurs at 59 seconds, while WAV validation remains bounded.

### Speech verification results

`tests/e2e/speech.spec.ts` has ten scenarios across desktop and mobile. Twenty applicable cases passed in the latest full (18 cases) and subsequent targeted race-regression run (2 cases). Test-double transcripts are explicitly prefixed `TEST STUB`; they are not evidence of real speech recognition.

Verified: unsupported capture, microphone permission denial, recording→stop→transcribing→editable text without saving, microphone release, retry of the identical audio without recording again, cancellation of a pending request, cleanup of late-granted microphone access, recorder failures staying visible, handled status-refresh failures, actual provider attribution, and a cancelled session's late stop event not affecting a new session.

Backend source review verified loopback binding and Host checks, exact trusted-origin allowlisting, no-store responses, request-size and strict WAV format/duration validation, bounded active transcription slots, server-only credentials, disabled upstream redirects, cached-only local model loading during requests, and no audio/transcript request logging. The direct Wispr adapter does not silently fall back to local transcription when its credentials fail. This is a bounded local-development service, not a public deployment design.

**Speech review verdict: APPROVE for the local prototype scope.** No unresolved HIGH/CRITICAL findings remain in the reviewed speech paths. Human microphone accuracy and real Wispr API access remain unverified by these lifecycle tests. Any separate real local-Whisper smoke test using a generated audio fixture must be described as generated-fixture evidence, not human dictation or Wispr API evidence.
