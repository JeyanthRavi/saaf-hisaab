# Round 1 response drafts — Saaf Hisaab

Prepared 30 November 2026 for team Trough. These are drafts, not submitted or accepted responses. Adjust to the live form's exact wording and limits once unlocked. The latest user-supplied dashboard screenshot shows Round 1 closing 30 November; the same screenshot lists build submission 30 November. No form word limit, deck requirement or Round 2 common brief is asserted here.

## Activity 1 — Idea

Meena cooks in three homes. Each household has a different arrangement, and some days the work changes: guests arrive, dinner is added, or a family cancels a visit. At month end, Meena and a household may remember different things. Explaining a payment difference means reconstructing a month of conversations.

Saaf Hisaab gives the worker and each household a shared record they can understand. Meena speaks an update in the language she uses at work, reviews the proposed entry, and asks the household to acknowledge it. Extra work, leave, advances and payments remain separate. Unanswered entries stay pending; a disagreement remains visible. The month-end statement explains its balance from the agreed baseline and confirmed amounts.

Speech matters because the person doing the work should be able to keep and correct their own record without learning a spreadsheet or typing long messages. The product's most important question is simple: “Why is this month's payment different?” It answers with specific entries and unresolved differences, rather than guessing what either side owes.

## Activity 2 — Prototype-building prompt

Build a responsive web prototype named Saaf Hisaab for a domestic worker and the households they work with. Use a warm cream, forest-green and saffron design, clear large controls, and plain language. Seed one fictional worker, Meena, and three fictional households with different monthly arrangements.

Provide an ordinary text area compatible with Wispr Flow dictation. A spoken or typed update must produce an editable preview with household, entry type, description, date and amount before saving. Support extra work, advances, payments, leave and changes in work scope. Clearly separate an explicitly labelled browser microphone fallback from Wispr Flow. Examples must be visibly labelled fictional examples.

Extra pay is proposed, not automatically due. The other demo role can acknowledge or dispute an entry; its creator cannot acknowledge it. Silence must never mean agreement. Calculate the selected month's statement using the full-month agreed baseline plus confirmed extras, minus confirmed advances and payments. Leave and scope updates must never silently deduct wages or change the baseline. Explain a negative balance as a credit.

Include a timeline, pending/disputed states, an itemized balance explanation, printable statement and notebook export. Preserve the source transcript and show storage errors. Use local storage for the demo, validate persisted records, and clearly label same-device role switching as a demonstration rather than authentication, real notification, or independently verified acknowledgment. No money should move. Test self-acknowledgment prevention, month/household isolation, disputed and pending money exclusion, leave without deduction, and corrupt-storage protection.

## Activity 3 — Impact

Saaf Hisaab is intended to help domestic workers retain an understandable record of their work and help households explain payments clearly. Its intended benefit is fewer forgotten extra tasks and less time reconstructing what happened, while preserving disagreements instead of hiding them.

We would validate it with consenting workers and households using fictional scenarios before any live pilot. We would measure whether both sides can explain a statement, how long recording and correcting an update takes, which entries remain unresolved, and whether the worker can use the voice flow independently. Speech performance needs testing with actual speakers and their chosen languages; typed fixtures cannot establish it.

The current build is a local prototype with fictional data, not evidence of reduced disputes, increased earnings or customer adoption. A real pilot would require separate accounts and private household-specific access. Success means both sides understand the record and can correct it; it does not mean maximizing wage deductions or treating the household's version as automatically true.
