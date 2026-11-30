import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadEntries, saveEntries } from './storage';
import { seedEntries } from './domain';

const data = new Map<string, string>();
const storage = { getItem: vi.fn((key: string) => data.get(key) ?? null), setItem: vi.fn((key: string, value: string) => { data.set(key, value); }) };
const key = 'saaf-hisaab.entries.v1';

beforeEach(() => { data.clear(); vi.restoreAllMocks(); vi.stubGlobal('localStorage', storage); });

describe('local notebook persistence', () => {
  it('round-trips valid entries and preserves an intentionally empty notebook', () => {
    expect(saveEntries(seedEntries)).toBeUndefined();
    expect(loadEntries()).toEqual({ entries: seedEntries });
    expect(saveEntries([])).toBeUndefined();
    expect(loadEntries()).toEqual({ entries: [] });
  });
  it('keeps corrupt data intact and refuses to overwrite it with sample entries', () => {
    data.set(key, '{broken');
    expect(loadEntries().warning).toBeTruthy();
    expect(saveEntries(seedEntries)).toBeTruthy();
    expect(data.get(key)).toBe('{broken');
  });
  it('rejects impossible dates, duplicate ids, invalid precision and unknown households', () => {
    for (const invalid of [
      [{ ...seedEntries[0], date: '2026-02-30' }],
      [seedEntries[0], seedEntries[0]],
      [{ ...seedEntries[0], amount: 0.29001 }],
      [{ ...seedEntries[0], householdId: 'unknown' }],
      [{ ...seedEntries[0], amount: -200 }],
    ]) {
      data.set(key, JSON.stringify(invalid));
      expect(loadEntries().warning).toBeTruthy();
      expect(saveEntries(seedEntries)).toBeTruthy();
      expect(data.get(key)).toBe(JSON.stringify(invalid));
    }
  });
  it('does not accept money attached to leave', () => {
    expect(saveEntries([{ ...seedEntries[0], kind: 'leave', amount: 300 }])).toBeTruthy();
    expect(data.size).toBe(0);
  });
  it('reports quota or permission failures rather than pretending changes were saved', () => {
    storage.setItem.mockImplementationOnce(() => { throw new Error('quota'); });
    expect(saveEntries(seedEntries)).toContain('could not be saved');
  });
});
