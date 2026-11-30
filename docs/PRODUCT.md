# Saaf Hisaab implementation contract

Selected concept: domestic workers and households keep a clear record of their agreement, extra work, leave, advances and payments. This supersedes the earlier teacher/tiffin ideation for this prototype.

## Scope and truth
Local-first demonstrator with fictional worker Meena and three households. Role switching simulates two sides on one device; it is not authentication or cross-device delivery. No actual money moves, SMS is not sent, and no claim is made that prototype results are user validated.

The recording button captures actual audio, converts it to mono16kHzPCM WAV, and posts to a loopback backend. The default is local Whisper base; a separate official Wispr REST adapter requires approved developer API access and a server-only key. FlowPro native dictation remains available in the standard textarea. Provider attribution is explicit; no browser SpeechRecognition or fabricated voice-build evidence.

## Domain contract for parallel implementation
`src/domain.ts` exports types and pure functions below; `src/App.tsx` owns UI; root owns package/config/docs/storage/voice integration and testing.

Types: `Role = 'worker' | 'household'`; `Kind = 'extra' | 'advance' | 'payment' | 'leave' | 'scope'`; `Status = 'pending' | 'confirmed' | 'disputed'`.
`Household { id:string; name:string; initials:string; color:string; monthlyPay:number; work:string; schedule:string }`.
`Entry { id:string; householdId:string; kind:Kind; description:string; amount:number; date:string; status:Status; createdBy:Role; transcript:string; response?:string }`.
`Draft { kind:Kind; description:string; amount:number; date:string; transcript:string; needsReview:string[] }`.
`Summary { base:number; extras:number; advances:number; payments:number; due:number; pending:number; disputed:number }`.
Exports `households:Household[]`, `seedEntries:Entry[]`, `parseUpdate(text:string, date?:string):Draft`, `summarize(household:Household, entries:Entry[], month:string):Summary`, `createEntry(householdId:string,draft:Draft,role:Role):Entry`, `respondToEntry(entries:Entry[],id:string,role:Role,status:'confirmed'|'disputed',response?:string):Entry[]`, `formatMoney(value:number):string`.

Money uses INR rupees to 2 decimal places. Only confirmed entries for the chosen household and YYYY-MM month affect the baseline. `due = base + confirmed extras - confirmed advances - confirmed payments` (credit can be negative). No automatic leave deductions. Scope and leave do not change money. A proposed extra amount is explicitly an agreement proposal, never a legal entitlement. Creator cannot acknowledge own entry; confirmed/disputed responses preserve transcript and original fields. Entry and response are immutable. Silence never confirms anything. Dates/amounts/transcript need validation; persisted data is untrusted.

## Interface and acceptance
Warm cream, forest green, saffron accent; editorial typography, large approachable touch targets. Sidebar on desktop, accessible compact navigation on mobile. Overview of three households, selected-home activity, explicit pending state, monthly statement and itemized explanation. Voice composer produces editable preview before save, supports examples clearly labelled as examples, clear acknowledgment from other demo role, printable statement, safe export, local persistence and recoverable error display. Demonstrate extra-work update → proposed amount → other-side confirmation → changed balance; dispute/leave never silently deduct.

## Implementation handoff
Ready for implementation. Main risks: dictation needs a real microphone/Flow session; parser is a transparent constrained prototype with editable fields; deployment/auth/real notifications remain outside this local demo.

## Speech implementation update

MediaRecorder capture, microphone permission errors, cancel/retry, local playback,60-second input cap,16kHzWAV conversion and explicitprovider status are implemented. Localmodelweights are installed onlyduring setup; recordings are keptin memory and not written byserver. The browser never receives theWisprkey. A generatedTTSfixture passes realbrowsercapture→localinference→editabletranscript→₹400preview. No humanaccent or realWisprAPIaccuracy claim.
