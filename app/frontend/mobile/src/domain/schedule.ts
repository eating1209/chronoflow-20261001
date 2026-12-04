import type { EventItem, Recurrence } from '../api';

const pad = (value: number) => String(value).padStart(2, '0');
export const dateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const localInput = (date = new Date()) => `${dateKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

// Always calculate from the first occurrence, so a short month does not shift later dates.
export function occurrenceAt(first: Date, recurrence: Recurrence, index: number): Date {
  const next = new Date(first);
  const step = recurrence.interval * index;
  if (recurrence.unit === 'day' || recurrence.unit === 'week') {
    next.setDate(next.getDate() + step * (recurrence.unit === 'week' ? 7 : 1));
  } else {
    const day = next.getDate();
    next.setDate(1);
    if (recurrence.unit === 'month') next.setMonth(next.getMonth() + step);
    else next.setFullYear(next.getFullYear() + step);
    next.setDate(Math.min(day, new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()));
  }
  return next;
}

export function addPeriod(date: Date, recurrence: Recurrence) { return occurrenceAt(date, recurrence, 1); }

export function validRecurrence(recurrence: Recurrence): boolean {
  return Number.isInteger(recurrence.interval) && recurrence.interval > 0 && recurrence.interval <= 10000 && ['day', 'week', 'month', 'year'].includes(recurrence.unit);
}

// Locate the first occurrence on or after a timestamp with logarithmic search.
export function nextOccurrence(event: EventItem, after: Date): Date | null {
  const first = new Date(event.start_at);
  if (!Number.isFinite(first.getTime()) || !Number.isFinite(after.getTime())) return null;
  const rule = event.recurrence;
  if (!rule) return first >= after && !event.skipped_dates?.includes(dateKey(first)) ? first : null;
  if (!validRecurrence(rule)) return null;
  const maximum = rule.end_type === 'count' ? Math.min(10000, Number(rule.end_value) || 0) : 10000;
  let low = 0, high = maximum;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (occurrenceAt(first, rule, middle).getTime() < after.getTime()) low = middle + 1;
    else high = middle;
  }
  for (let index = low; index < maximum; index++) {
    const occurrence = occurrenceAt(first, rule, index);
    if (!Number.isFinite(occurrence.getTime())) return null;
    const key = dateKey(occurrence);
    if (rule.end_type === 'date' && (typeof rule.end_value !== 'string' || key > rule.end_value)) return null;
    if (!event.skipped_dates?.includes(key)) return occurrence;
  }
  return null;
}

export function isOccurrence(event: EventItem, day: Date) {
  const start = new Date(day); start.setHours(0, 0, 0, 0);
  const occurrence = nextOccurrence(event, start);
  return occurrence !== null && dateKey(occurrence) === dateKey(day);
}

export function getOccurrences(events: EventItem[], day: Date) {
  return events.filter(event => isOccurrence(event, day)).sort((left, right) => {
    const a = new Date(left.start_at), b = new Date(right.start_at);
    return (a.getHours() * 60 + a.getMinutes()) - (b.getHours() * 60 + b.getMinutes());
  });
}
