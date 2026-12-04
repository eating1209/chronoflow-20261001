import type { EventItem } from '../api';
import { urgencyColors } from '../theme';
import { nextOccurrence } from './schedule';

export type UrgencyGroup = {
  id: 'urgent' | 'soon' | 'upcoming' | 'planned' | 'later';
  label: string;
  hint: string;
  color: string;
  count: number;
};

const urgencyBands = [
  { id: 'urgent', label: '紧急', hint: '24 小时内', color: urgencyColors.urgent, minHours: 0, maxHours: 24 },
  { id: 'soon', label: '较急', hint: '1–3 天', color: urgencyColors.soon, minHours: 24, maxHours: 72 },
  { id: 'upcoming', label: '近期', hint: '3–7 天', color: urgencyColors.upcoming, minHours: 72, maxHours: 168 },
  { id: 'planned', label: '计划中', hint: '7–30 天', color: urgencyColors.planned, minHours: 168, maxHours: 720 },
  { id: 'later', label: '远期', hint: '30 天以后', color: urgencyColors.later, minHours: 720, maxHours: Infinity },
] as const;

export function getScheduleUrgencyStats(events: EventItem[], now = Date.now()) {
  const upcoming = events
    .map(event => ({ hoursUntilStart: ((nextOccurrence(event, new Date(now))?.getTime() ?? NaN) - now) / 3_600_000 }))
    .filter(item => item.hoursUntilStart >= 0);

  const groups: UrgencyGroup[] = urgencyBands.map(band => {
    const includesLowerBound = band.minHours === 0;
    const count = upcoming.filter(({ hoursUntilStart }) => {
      const afterLowerBound = includesLowerBound
        ? hoursUntilStart >= band.minHours
        : hoursUntilStart > band.minHours;
      return afterLowerBound && hoursUntilStart <= band.maxHours;
    }).length;

    return { id: band.id, label: band.label, hint: band.hint, color: band.color, count };
  });

  return { total: upcoming.length, groups };
}
