import { describe, expect, it } from 'vitest';
import { createEntry, formatMoney, households, parseUpdate, respondToEntry, seedEntries, summarize, type Draft, type Entry } from './domain';

const day = '2026-11-30';
const draft = (overrides: Partial<Draft> = {}): Draft => ({ kind: 'extra', description: 'Cooked dinner for guests', amount: 400, date: day, transcript: 'Cooked extra dinner for ₹400', needsReview: [], ...overrides });

describe('spoken updates are proposals, not decisions', () => {
  it.each([
    ['Cooked extra dinner for ₹400', 'extra', 400],
    ['Received an advance of Rs. 500', 'advance', 500],
    ['Received payment of 2,000 rupees', 'payment', 2000],
    ['Extra cooking, four hundred rupees', 'extra', 400],
    ['Salary payment of two thousand five hundred rupees', 'payment', 2500],
    ['Aaj extra khana banaya, chaar sau rupaye', 'extra', 400],
    ['आज अतिरिक्त खाना बनाया, चार सौ रुपये', 'extra', 400],
    ['आज पाँच सौ रुपये एडवांस लिया', 'advance', 500],
    ['आज भुगतान मिला ₹२०००', 'payment', 2000],
    ['I took leave today', 'leave', 0],
    ['घर पर छुट्टी थी', 'leave', 0],
    ['Change my work arrangement to include dishes', 'scope', 0],
  ])('parses %s', (text, kind, amount) => {
    const parsed = parseUpdate(text, day);
    expect(parsed.kind).toBe(kind);
    expect(parsed.amount).toBe(amount);
    expect(parsed.transcript).toBe(text);
    expect(parsed.date).toBe(day);
  });

  it('preserves source and asks for clarification rather than selecting among amounts', () => {
    const parsed = parseUpdate('Extra cooking was ₹400, but they offered ₹300', day);
    expect(parsed.amount).toBe(0);
    expect(parsed.needsReview.join(' ')).toMatch(/multiple|more than one/i);
  });
  it('does not treat guest counts or hours as prices', () => {
    const parsed = parseUpdate('Cooked dinner for 6 guests for 2 hours', day);
    expect(parsed.amount).toBe(0);
    expect(parsed.needsReview.length).toBeGreaterThan(0);
  });
  it.each(['₹-400 extra work', 'Extra work minus 400 rupees', 'Extra work -₹400'])('rejects negative spoken money: %s', text => {
    const parsed = parseUpdate(text, day);
    expect(parsed.amount).toBe(0);
    expect(parsed.needsReview.join(' ')).toMatch(/negative/i);
  });
  it('flags unrecognized intentions and blank source', () => {
    expect(parseUpdate('Please make a note', day).needsReview.length).toBeGreaterThan(0);
    expect(parseUpdate('  ', day).needsReview.length).toBeGreaterThan(0);
  });
  it('flags conflicting money actions', () => {
    expect(parseUpdate('Received ₹500 advance and ₹200 payment', day).needsReview.join(' ')).toMatch(/multiple|one update/i);
  });
  it.each([
    'I have not received my salary of 2000 rupees',
    'They have not paid ₹2000',
    "I haven't received ₹2000",
    'Salary 2000 rupees nahi mila',
    'मुझे वेतन ₹२००० नहीं मिला',
    'No advance received, ₹500',
  ])('does not turn negated receipt into completed money: %s', text => {
    const parsed = parseUpdate(text, day);
    expect(parsed.amount).toBe(0);
    expect(parsed.needsReview.join(' ')).toMatch(/not received or paid/i);
    expect(() => createEntry(households[0].id, parsed, 'worker')).toThrow(/amount/i);
  });
  it('does not infer a monetary leave deduction', () => {
    const parsed = parseUpdate('Leave today, deduct ₹100', day);
    expect(parsed.kind).toBe('leave');
    expect(parsed.amount).toBe(0);
    expect(parsed.needsReview.join(' ')).toMatch(/deduct|money/i);
  });
  it('recognizes a valid explicit date and relative yesterday', () => {
    expect(parseUpdate('Extra dinner ₹400 on 2026-11-25', day)).toMatchObject({ date: '2026-11-25', amount: 400 });
    expect(parseUpdate('Extra dinner ₹400 on 2026-11-25', day).needsReview.join(' ')).not.toMatch(/negative/i);
    expect(parseUpdate('Kal extra dinner ₹400', day).needsReview.join(' ')).toMatch(/date|kal/i);
    expect(parseUpdate('Yesterday extra dinner ₹400', day).date).toBe('2026-11-29');
    expect(parseUpdate('Tomorrow extra dinner ₹400', day).date).toBe('2026-12-01');
  });
  it.each(['2026-02-30', '2026-13-01', 'not-a-date'])('does not roll over invalid dates %s', date => {
    expect(() => createEntry(households[0].id, draft({ date }), 'worker')).toThrow(/date/i);
  });
  it('flags invalid spoken dates, decimal and conflicting dates', () => {
    expect(parseUpdate('Extra ₹400 on 2026-02-30', day).needsReview.join(' ')).toMatch(/date/i);
    expect(parseUpdate('Extra ₹400 on 2026-11-20 or 2026-11-21', day).needsReview.join(' ')).toMatch(/date/i);
    expect(parseUpdate('Extra work ₹400.50', day).amount).toBe(400.5);
  });
});

describe('creation validates inputs and keeps original evidence', () => {
  it('starts pending even when a household created it', () => {
    const created = createEntry(households[0].id, draft(), 'household');
    expect(created.status).toBe('pending');
    expect(created.createdBy).toBe('household');
    expect(created.id.length).toBeGreaterThan(10);
    expect(created.transcript).toBe(draft().transcript);
  });
  it.each([-1, NaN, Infinity, 0, 100000000])('rejects invalid monetary amounts %s', amount => {
    expect(() => createEntry(households[0].id, draft({ amount }), 'worker')).toThrow(/amount/i);
  });
  it('rejects excessive precision and invalid actor/category/home/text', () => {
    expect(() => createEntry(households[0].id, draft({ amount: 1.234 }), 'worker')).toThrow(/amount/i);
    expect(() => createEntry('missing', draft(), 'worker')).toThrow(/household/i);
    expect(() => createEntry(households[0].id, draft(), 'other' as never)).toThrow(/role/i);
    expect(() => createEntry(households[0].id, draft({ kind: 'other' as never }), 'worker')).toThrow(/kind/i);
    expect(() => createEntry(households[0].id, draft({ description: ' ' }), 'worker')).toThrow(/description/i);
    expect(() => createEntry(households[0].id, draft({ transcript: '' }), 'worker')).toThrow(/transcript/i);
    expect(() => createEntry(households[0].id, draft({ transcript: 'a'.repeat(5001) }), 'worker')).toThrow(/transcript/i);
    expect(() => createEntry(households[0].id, draft({ kind: 'leave', amount: 100 }), 'worker')).toThrow(/amount/i);
  });
  it('allows zero-money leave and scope entries', () => {
    expect(createEntry(households[0].id, draft({ kind: 'leave', amount: 0 }), 'worker').amount).toBe(0);
    expect(createEntry(households[0].id, draft({ kind: 'scope', amount: 0 }), 'worker').amount).toBe(0);
  });
});

describe('agreement is explicit and counterparty only', () => {
  it('does not mutate entries and retains original fields on confirmation', () => {
    const source = createEntry(households[0].id, draft(), 'worker');
    const original = structuredClone(source);
    const result = respondToEntry([source], source.id, 'household', 'confirmed', 'Agreed ₹400');
    expect(source).toEqual(original);
    expect(result[0]).toEqual({ ...original, status: 'confirmed', response: 'Agreed ₹400' });
  });
  it('requires worker acknowledgment for household-created entries', () => {
    const entry = createEntry(households[0].id, draft(), 'household');
    expect(respondToEntry([entry], entry.id, 'worker', 'disputed', 'Amount is different')[0].status).toBe('disputed');
    expect(() => respondToEntry([entry], entry.id, 'household', 'confirmed')).toThrow(/own/i);
  });
  it('rejects unknown entries, invalid responses and overwriting previous decisions', () => {
    const entry = createEntry(households[0].id, draft(), 'worker');
    expect(() => respondToEntry([entry], entry.id, 'worker', 'confirmed')).toThrow(/own/i);
    expect(() => respondToEntry([entry], 'missing', 'household', 'confirmed')).toThrow(/found/i);
    expect(() => respondToEntry([entry], entry.id, 'other' as never, 'confirmed')).toThrow(/role/i);
    expect(() => respondToEntry([entry], entry.id, 'household', 'pending' as never)).toThrow(/status/i);
    const confirmed = respondToEntry([entry], entry.id, 'household', 'confirmed');
    expect(() => respondToEntry(confirmed, entry.id, 'household', 'disputed')).toThrow(/already/i);
  });
});

describe('monthly reconciliation', () => {
  it('explains the seeded balance without counting unconfirmed entries', () => {
    expect(summarize(households[0], seedEntries, '2026-11')).toMatchObject({ base: 3000, extras: 400, advances: 500, payments: 2000, due: 900 });
  });
  it('filters the household and month, counts unresolved records, never deducts leave', () => {
    const household = households[0];
    const entry = createEntry(household.id, draft(), 'worker');
    const entries: Entry[] = [
      entry,
      { ...entry, id: 'dispute', status: 'disputed' },
      { ...entry, id: 'leave', kind: 'leave', amount: 0, status: 'confirmed' },
      { ...entry, id: 'scope', kind: 'scope', amount: 0, status: 'confirmed' },
      { ...entry, id: 'other-home', householdId: households[1].id, status: 'confirmed' },
      { ...entry, id: 'other-month', date: '2026-10-30', status: 'confirmed' },
    ];
    expect(summarize(household, entries, '2026-11')).toEqual({ base: 3000, extras: 0, advances: 0, payments: 0, due: 3000, pending: 1, disputed: 1 });
  });
  it('keeps credits rather than clamping to zero and handles decimals', () => {
    const entry = { ...createEntry(households[0].id, draft({ kind: 'payment', amount: 3500.5 }), 'worker'), status: 'confirmed' as const };
    expect(summarize(households[0], [entry], '2026-11').due).toBe(-500.5);
  });
  it('rejects invalid months and formats INR', () => {
    expect(() => summarize(households[0], [], '2026-13')).toThrow(/month/i);
    expect(formatMoney(3000)).toMatch(/3,000/);
    expect(formatMoney(400.5)).toMatch(/400.50/);
  });
});
