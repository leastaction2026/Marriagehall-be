import { SlotType } from '../models';

export const DEFAULT_SLOTS: Record<
  SlotType,
  { label: string; startTime: string; endTime: string }
> = {
  MORNING: { label: 'Morning', startTime: '07:00', endTime: '13:00' },
  AFTERNOON: { label: 'Afternoon', startTime: '13:30', endTime: '17:30' },
  EVENING: { label: 'Evening', startTime: '18:00', endTime: '23:30' },
  FULL_DAY: { label: 'Full Day', startTime: '07:00', endTime: '23:30' },
};

export const ALL_SLOT_TYPES: SlotType[] = [
  'MORNING',
  'AFTERNOON',
  'EVENING',
  'FULL_DAY',
];

export function slotsOverlap(a: SlotType, b: SlotType): boolean {
  if (a === 'FULL_DAY' || b === 'FULL_DAY') return true;
  return a === b;
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function timesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  const sA = timeToMinutes(startA);
  const eA = timeToMinutes(endA);
  const sB = timeToMinutes(startB);
  const eB = timeToMinutes(endB);
  return sA < eB && sB < eA;
}

export function getRequiredLockSlots(slotType: SlotType): SlotType[] {
  if (slotType === 'FULL_DAY') {
    return ['MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY'];
  }
  return [slotType];
}

export function parseDateOnly(dateStr: string): Date {
  const clean = dateStr.slice(0, 10);
  const parsed = new Date(`${clean}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid date string: ${dateStr}`);
  }
  return parsed;
}

export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Enumerates every UTC-midnight Date from startDate to endDate inclusive.
 */
export function getDateRange(startDate: Date, endDate: Date): Date[] {
  const dates: Date[] = [];
  const cur = new Date(startDate.getTime());
  const endMs = endDate.getTime();
  while (cur.getTime() <= endMs) {
    dates.push(new Date(cur.getTime()));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

/**
 * Calculates total hours (rounded to 2 decimal places) between
 * (startDate, startTime "HH:mm") and (endDate, endTime "HH:mm") in 24-hour railway timing.
 */
export function calculateTotalHours(
  startDate: Date,
  startTime: string,
  endDate: Date,
  endTime: string
): number {
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  const startMs = startDate.getTime() + ((sh || 0) * 60 + (sm || 0)) * 60_000;
  const endMs = endDate.getTime() + ((eh || 0) * 60 + (em || 0)) * 60_000;
  const diffHours = (endMs - startMs) / 3_600_000;
  return Math.round(diffHours * 100) / 100;
}
