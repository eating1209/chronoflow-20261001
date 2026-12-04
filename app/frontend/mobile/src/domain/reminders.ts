import type { EventItem } from '../api';
import { nextOccurrence } from './schedule';

export type Candidate = { event: EventItem; trigger: Date; identifier: string };
export const prefix = 'chronoflow-reminder-';

export function reminderCandidates(events: EventItem[], now = new Date()): Candidate[] {
  const horizon = now.getTime() + 45 * 86_400_000;
  const candidates: Candidate[] = [];
  for (const event of events) {
    if (event.reminder_minutes == null || !Number.isFinite(event.reminder_minutes) || event.reminder_minutes < 0) continue;
    const offset = event.reminder_minutes * 60_000;
    let after = new Date(now.getTime() + offset + 1);
    for (let i = 0; i < 60; i++) {
      const occurrence = nextOccurrence(event, after);
      if (!occurrence || occurrence.getTime() > horizon) break;
      const trigger = new Date(occurrence.getTime() - offset);
      const content = JSON.stringify([event.title, event.address, event.place_name]);
      let hash = 0;
      for (let j = 0; j < content.length; j++) hash = (Math.imul(hash, 31) + content.charCodeAt(j)) | 0;
      candidates.push({ event, trigger, identifier: `${prefix}${event.id}-${trigger.getTime()}-${hash >>> 0}` });
      after = new Date(occurrence.getTime() + 1);
    }
  }
  return candidates.sort((a, b) => a.trigger.getTime() - b.trigger.getTime()).slice(0, 60);
}

