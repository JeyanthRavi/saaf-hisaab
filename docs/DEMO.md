# Two-minute demo

Use fictional data only. Browser role switching demonstrates the workflow; it does not constitute an independent person accepting an entry. This walkthrough is a script, not proof the prototype has been validated.

1. Open the app on its Overview. Show three households: different arrangements, one worker. Select Sharma family. Its full-month baseline is ₹3,000, confirmed extras ₹400, confirmed advance ₹500 and confirmed payment ₹2,000. The explained balance is ₹900. A pending ₹200 extra is visibly excluded.
2. Focus **What would you like to record?**. Press **Record update**, speak, then **Stop & transcribe** (the current provider is explicitly local speech). Alternatively, use the installed **Wispr Flow dictation shortcut** in the field. Say: “I cooked extra dinner for six guests today. Proposed extra pay is four hundred rupees.” If not testing a real microphone, use the explicitly labelled **Extra work** example and describe it as an example, not live transcription.
3. Select **Review my update**. Check household, kind, date and proposed amount. Edit any misheard field. Say why preview matters: a speech error must not silently become a payment record.
4. Check the review checkbox and **Save for review**. This entry stays pending, and the ₹900 balance stays unchanged. The worker cannot acknowledge their own entry.
5. Switch **Demo view → Household**. Find the new extra-work entry and **Yes, confirm**. The statement now includes the extra ₹400: **₹1,300**. This is simulated acknowledgment on one device.
6. Show **Why this balance?** and **Monthly statement**. The proposed ₹200 breakfast remains excluded. Each amount can be traced to an entry and its original words. Print/export are real local actions; no money moves.
7. Optional disagreement: on a separate pending entry choose **Something differs**, write “We have not agreed an amount yet,” and save. The difference is visible and the balance does not change. A leave entry never silently deducts pay.

Opening line: “Meena remembers how three families like their food. At month end, she should not have to reconstruct every extra task from memory.”

Closing line: “A clearer record gives both sides a better conversation.”

## What to say accurately

- The current parser supports constrained English/Hinglish and some Hindi amount/intent patterns, with manual edits for uncertainty. It does not establish performance on regional accents or all Indian languages.
- The generated system-TTS audio fixture passes actual local capture/transcription. Human microphone, accent and liveWisprAPI tests remain unverified.
- Real accounts, private cross-device sharing, household notifications and an agreement setup/edit flow require a subsequent implementation. This prototype deliberately shows its three fictional arrangements.
- No judge result, actual reduced dispute rate, increased earnings or completed submission is claimed.
