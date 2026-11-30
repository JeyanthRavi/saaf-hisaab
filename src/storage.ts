import { households, seedEntries, type Entry } from './domain';

const STORAGE_KEY = 'saaf-hisaab.entries.v1';
const kinds = new Set(['extra', 'advance', 'payment', 'leave', 'scope']);
const roles = new Set(['worker', 'household']);
const statuses = new Set(['pending', 'confirmed', 'disputed']);

function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isEntry(value: unknown): value is Entry {
  if (!value || typeof value !== 'object') return false;
  const e = value as Record<string, unknown>;
  return typeof e.id === 'string' && e.id.length > 0 && e.id.length <= 100 &&
    households.some(h => h.id === e.householdId) && kinds.has(String(e.kind)) &&
    roles.has(String(e.createdBy)) && statuses.has(String(e.status)) &&
    typeof e.description === 'string' && e.description.trim().length > 0 && e.description.length <= 2000 &&
    typeof e.transcript === 'string' && e.transcript.length <= 6000 &&
    typeof e.amount === 'number' && Number.isFinite(e.amount) && e.amount >= 0 && e.amount <= 1_000_000 &&
    Math.abs(e.amount * 100 - Math.round(e.amount * 100)) < 0.0000001 &&
    ((e.kind !== 'leave' && e.kind !== 'scope') || e.amount === 0) &&
    ((e.kind === 'leave' || e.kind === 'scope') || e.amount > 0) &&
    (e.response === undefined || (typeof e.response === 'string' && e.response.length <= 2000)) && isDate(e.date);
}

function isNotebook(value: unknown): value is Entry[] {
  return Array.isArray(value) && value.length <= 10000 && value.every(isEntry) &&
    new Set(value.map(e => e.id)).size === value.length;
}

export function loadEntries(): { entries: Entry[]; warning?: string } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { entries: structuredClone(seedEntries) };
    const parsed: unknown = JSON.parse(raw);
    if (!isNotebook(parsed)) {
      return { entries: structuredClone(seedEntries), warning: 'The saved notebook could not be read safely. Showing sample entries; the saved copy has not been overwritten. Export or recover it before saving new entries.' };
    }
    return { entries: parsed };
  } catch {
    return { entries: structuredClone(seedEntries), warning: 'Storage is unavailable or the saved notebook is unreadable. Showing sample entries. Changes may only last while this page stays open.' };
  }
}

export function saveEntries(entries: Entry[]): string | undefined {
  if (!isNotebook(entries)) return 'An entry could not be saved. Check its amount, date and description.';
  try {
    const previous = localStorage.getItem(STORAGE_KEY);
    if (previous) {
      const parsed: unknown = JSON.parse(previous);
      if (!isNotebook(parsed)) return 'The existing notebook is unreadable. To protect it, this change is only in memory. Export your current entries before closing.';
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    return undefined;
  } catch {
    return 'Your update is visible but could not be saved on this device. Export the notebook before closing this page.';
  }
}
