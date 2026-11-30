export type Role = 'worker' | 'household';
export type Kind = 'extra' | 'advance' | 'payment' | 'leave' | 'scope';
export type Status = 'pending' | 'confirmed' | 'disputed';
export interface Household { id: string; name: string; initials: string; color: string; monthlyPay: number; work: string; schedule: string }
export interface Entry { id: string; householdId: string; kind: Kind; description: string; amount: number; date: string; status: Status; createdBy: Role; transcript: string; response?: string }
export interface Draft { kind: Kind; description: string; amount: number; date: string; transcript: string; needsReview: string[] }
export interface Summary { base: number; extras: number; advances: number; payments: number; due: number; pending: number; disputed: number }

export const households: Household[] = [
  { id: 'sharma', name: 'Sharma family', initials: 'SH', color: '#f3d4b7', monthlyPay: 3000, work: 'Cook lunch for the family', schedule: 'Monday–Saturday · 10:00 am' },
  { id: 'iyer', name: 'Iyer family', initials: 'IY', color: '#d7e3cd', monthlyPay: 2500, work: 'Cleaning and dishes', schedule: 'Monday–Saturday · 8:00 am' },
  { id: 'khan', name: 'Khan family', initials: 'KH', color: '#ddd6ee', monthlyPay: 1800, work: 'Dishes and laundry', schedule: 'Monday–Friday · 2:00 pm' },
];

export const seedEntries: Entry[] = [
  { id: 'seed-extra', householdId: 'sharma', kind: 'extra', description: 'Cooked dinner for six guests', amount: 400, date: '2026-11-24', status: 'confirmed', createdBy: 'worker', transcript: 'Extra dinner for six guests, agreed ₹400.', response: 'Agreed ₹400 for the extra dinner.' },
  { id: 'seed-advance', householdId: 'sharma', kind: 'advance', description: 'Advance received', amount: 500, date: '2026-11-25', status: 'confirmed', createdBy: 'household', transcript: 'Paid Meena an advance of ₹500.', response: 'Received ₹500.' },
  { id: 'seed-payment', householdId: 'sharma', kind: 'payment', description: 'Monthly payment received', amount: 2000, date: '2026-11-28', status: 'confirmed', createdBy: 'household', transcript: 'Paid ₹2,000 towards November pay.', response: 'Received ₹2,000.' },
  { id: 'seed-pending', householdId: 'sharma', kind: 'extra', description: 'Additional breakfast cooking', amount: 200, date: '2026-11-29', status: 'pending', createdBy: 'worker', transcript: 'Cooked breakfast as well today. Proposing ₹200 for the extra work.' },
  { id: 'seed-leave', householdId: 'iyer', kind: 'leave', description: 'Household away; visit cancelled', amount: 0, date: '2026-11-26', status: 'confirmed', createdBy: 'household', transcript: 'We are away today. Please do not travel here.', response: 'Understood, I will not come today.' },
  { id: 'seed-scope', householdId: 'khan', kind: 'scope', description: 'Discuss adding ironing to the arrangement', amount: 0, date: '2026-11-29', status: 'disputed', createdBy: 'household', transcript: 'Please add ironing to the regular work.', response: 'Ironing was not part of our arrangement. Let us discuss the time and amount first.' },
];

const kinds: Kind[] = ['extra', 'advance', 'payment', 'leave', 'scope'];
const monetary = (kind: Kind) => ['extra', 'advance', 'payment'].includes(kind);
const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const validRole = (role: Role) => role === 'worker' || role === 'household';

function localDay(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validateAmount(kind: Kind, amount: number): void {
  if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000 || Math.abs(round(amount) - amount) > 1e-8) throw new Error('Enter a valid amount with at most two decimal places.');
  if (monetary(kind) && amount <= 0) throw new Error('Enter an amount greater than zero.');
  if (!monetary(kind) && amount !== 0) throw new Error('Leave and work-arrangement entries must have a zero amount; no automatic deductions.');
}

const numberWords: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10,
  bees: 20, tees: 30, chaalis: 40, pachaas: 50,
  एक: 1, दो: 2, तीन: 3, चार: 4, पांच: 5, पाँच: 5, छह: 6, सात: 7, आठ: 8, नौ: 9, दस: 10, बीस: 20, तीस: 30, पचास: 50,
};
const scales: Record<string, number> = { hundred: 100, sau: 100, सौ: 100, thousand: 1000, hazaar: 1000, hazar: 1000, हजार: 1000, हज़ार: 1000, lakh: 100000, लाख: 100000 };

function wordsToAmount(value: string): number {
  let total = 0;
  let section = 0;
  for (const word of value.replace(/-/g, ' ').split(/\s+/)) {
    if (word === 'and') continue;
    const scale = scales[word];
    if (scale === 100) section = (section || 1) * scale;
    else if (scale) { total += (section || 1) * scale; section = 0; }
    else section += numberWords[word] ?? 0;
  }
  return total + section;
}

function amountsFrom(text: string): number[] {
  const amounts: number[] = [];
  const currency = '(?:rupees?|rupaye|rupay|रुपये|रुपए|रुपया)';
  const digitPattern = new RegExp(`(?:₹|rs\\.?|inr)\\s*([+-]?\\s*[\\d,]+(?:\\.\\d+)?)|([+-]?\\s*[\\d,]+(?:\\.\\d+)?)\\s*${currency}`, 'giu');
  for (const match of text.matchAll(digitPattern)) amounts.push(Number((match[1] ?? match[2]).replace(/[\s,]/g, '')));
  const vocabulary = [...Object.keys(numberWords), ...Object.keys(scales), 'and'].join('|');
  const wordPattern = new RegExp(`((?:${vocabulary})(?:[ -]+(?:${vocabulary}))*)\\s*${currency}`, 'giu');
  for (const match of text.matchAll(wordPattern)) amounts.push(wordsToAmount(match[1]));
  return amounts;
}

function extractDate(text: string, fallback: string, notes: string[]): string {
  const explicit = [...text.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)].map(match => match[0]);
  if (explicit.length > 1) { notes.push('More than one date was mentioned. Choose the date for this entry.'); return fallback; }
  if (explicit.length === 1) {
    if (validDate(explicit[0])) return explicit[0];
    notes.push('The spoken date is invalid. Check the date before saving.');
    return fallback;
  }
  if (/\bkal\b|कल/u.test(text)) notes.push('Kal can mean yesterday or tomorrow. Choose the intended date.');
  if (/\btomorrow\b/i.test(text)) {
    const date = new Date(`${fallback}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString().slice(0, 10);
  }
  if (/\byesterday\b/i.test(text)) {
    const date = new Date(`${fallback}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - 1);
    return date.toISOString().slice(0, 10);
  }
  return fallback;
}

export function parseUpdate(text: string, date = localDay()): Draft {
  const transcript = typeof text === 'string' ? text.trim() : '';
  const normalized = transcript.toLowerCase().replace(/[०-९]/g, digit => String('०१२३४५६७८९'.indexOf(digit)));
  const needsReview: string[] = [];
  const matched: Kind[] = [];
  if (/\badvance\b|\badvans\b|एडवांस|अग्रिम/u.test(normalized)) matched.push('advance');
  if (/\bpayment\b|\bsalary\b|\bpaid\b|\bwages\b|भुगतान|तनख्वाह|वेतन/u.test(normalized)) matched.push('payment');
  if (/\bleave\b|\bholiday\b|\bcancelled\b|\baway\b|\bchutti\b|छुट्टी/u.test(normalized)) matched.push('leave');
  if (/\barrangement\b|\bduties\b|\bscope\b|\badd ironing\b|काम बदल/u.test(normalized)) matched.push('scope');
  if (/\bextra\b|\badditional\b|\bguests?\b|\bdinner\b|अतिरिक्त|मेहमान/u.test(normalized)) matched.push('extra');
  let kind: Kind = matched[0] ?? 'extra';
  if (matched.includes('leave')) kind = 'leave';
  if (!matched.length) needsReview.push('Choose the type of update; the description was not recognized.');
  const moneyKinds = matched.filter(monetary);
  if (moneyKinds.length > 1) needsReview.push('Multiple types were mentioned. Record one update at a time and check its type.');
  if (!transcript) needsReview.push('Say or type what happened before saving.');
  if (transcript.length > 5000) needsReview.push('This update is too long. Keep the source under 5,000 characters.');
  const amounts = amountsFrom(normalized);
  let amount = 0;
  const negatedMoney = /\b(?:not|no|never|haven['’]?t|hasn['’]?t|didn['’]?t|wasn['’]?t|nahi|nahin)\b|नहीं|नही/u.test(normalized)
    && /\b(?:received?|paid|payment|pay|salary|advance|get|got|mila|mile|paise)\b|भुगतान|तनख्वाह|वेतन|एडवांस|मिला|मिले|पैसे/u.test(normalized);
  if (negatedMoney && monetary(kind)) {
    if (!matched.length) kind = 'payment';
    needsReview.push('You said this money was not received or paid. Do not record it as a completed payment; clarify the update and amount.');
  } else if (/(?<![\d])[-−]\s*(?:₹|rs|inr)?\s*\d|(?:₹|rs\.?|inr)\s*[-−]|\bminus\b|ऋणात्मक/u.test(normalized) || amounts.some(value => value < 0)) {
    needsReview.push('Negative amounts are not supported. Choose the correct entry type and a positive amount.');
  } else if (amounts.length > 1) {
    needsReview.push('Multiple amounts were mentioned. Enter the amount for this one entry.');
  } else if (amounts.length === 1 && monetary(kind)) {
    const candidate = amounts[0];
    if (candidate > 0 && candidate <= 1_000_000 && candidate === round(candidate)) amount = candidate;
    else needsReview.push('Check the amount: use a positive value and at most two decimal places.');
  } else if (monetary(kind)) needsReview.push('Enter the proposed amount in rupees. Counts and hours are not treated as money.');
  if (!monetary(kind) && amounts.length) needsReview.push('This update does not change money. Leave never creates an automatic deduction.');
  if (!validDate(date)) { needsReview.push('The supplied date was invalid. Check the entry date.'); date = localDay(); }
  return { kind, description: transcript.slice(0, 1000), amount, date: extractDate(normalized, date, needsReview), transcript, needsReview };
}

export function createEntry(householdId: string, draft: Draft, role: Role): Entry {
  if (!households.some(home => home.id === householdId)) throw new Error('Choose a valid household.');
  if (!validRole(role)) throw new Error('Choose a valid role.');
  if (!kinds.includes(draft.kind)) throw new Error('Choose a valid kind of update.');
  if (!draft.description?.trim() || draft.description.length > 1000) throw new Error('Enter a description between 1 and 1,000 characters.');
  if (!draft.transcript?.trim() || draft.transcript.length > 5000) throw new Error('Keep the original transcript between 1 and 5,000 characters.');
  if (!validDate(draft.date)) throw new Error('Enter a valid date in YYYY-MM-DD format.');
  validateAmount(draft.kind, draft.amount);
  return { id: crypto.randomUUID(), householdId, kind: draft.kind, description: draft.description.trim(), amount: draft.amount, date: draft.date, status: 'pending', createdBy: role, transcript: draft.transcript };
}

export function respondToEntry(entries: Entry[], id: string, role: Role, status: 'confirmed' | 'disputed', response?: string): Entry[] {
  if (!validRole(role)) throw new Error('Choose a valid role.');
  if (status !== 'confirmed' && status !== 'disputed') throw new Error('Choose a valid response status.');
  const entry = entries.find(item => item.id === id);
  if (!entry) throw new Error('Entry not found.');
  if (entry.createdBy === role) throw new Error('You cannot acknowledge your own entry. Switch to the other demo role.');
  if (entry.status !== 'pending') throw new Error('This entry already has a response. Keep the original record and add a new update.');
  if (response && response.length > 1000) throw new Error('Keep the response under 1,000 characters.');
  return entries.map(item => item.id === id ? { ...item, status, response: response?.trim() || undefined } : item);
}

export function summarize(household: Household, entries: Entry[], month: string): Summary {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Choose a valid month in YYYY-MM format.');
  if (!Number.isFinite(household.monthlyPay) || household.monthlyPay < 0) throw new Error('The household monthly amount is invalid.');
  const relevant = entries.filter(entry => entry.householdId === household.id && entry.date.slice(0, 7) === month);
  const summary: Summary = { base: round(household.monthlyPay), extras: 0, advances: 0, payments: 0, due: 0, pending: 0, disputed: 0 };
  for (const entry of relevant) {
    if (entry.status === 'pending') summary.pending++;
    else if (entry.status === 'disputed') summary.disputed++;
    else if (entry.status === 'confirmed') {
      validateAmount(entry.kind, entry.amount);
      if (entry.kind === 'extra') summary.extras = round(summary.extras + entry.amount);
      else if (entry.kind === 'advance') summary.advances = round(summary.advances + entry.amount);
      else if (entry.kind === 'payment') summary.payments = round(summary.payments + entry.amount);
    }
  }
  return { ...summary, due: round(summary.base + summary.extras - summary.advances - summary.payments) };
}

export function formatMoney(value: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(value) ? 0 : 2 }).format(value);
}
