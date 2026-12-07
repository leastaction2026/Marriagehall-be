"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ALL_SLOT_TYPES = exports.DEFAULT_SLOTS = void 0;
exports.slotsOverlap = slotsOverlap;
exports.timeToMinutes = timeToMinutes;
exports.timesOverlap = timesOverlap;
exports.getRequiredLockSlots = getRequiredLockSlots;
exports.parseDateOnly = parseDateOnly;
exports.formatDateOnly = formatDateOnly;
exports.getDateRange = getDateRange;
exports.calculateTotalHours = calculateTotalHours;
exports.DEFAULT_SLOTS = {
    MORNING: { label: 'Morning', startTime: '07:00', endTime: '13:00' },
    AFTERNOON: { label: 'Afternoon', startTime: '13:30', endTime: '17:30' },
    EVENING: { label: 'Evening', startTime: '18:00', endTime: '23:30' },
    FULL_DAY: { label: 'Full Day', startTime: '07:00', endTime: '23:30' },
};
exports.ALL_SLOT_TYPES = [
    'MORNING',
    'AFTERNOON',
    'EVENING',
    'FULL_DAY',
];
function slotsOverlap(a, b) {
    if (a === 'FULL_DAY' || b === 'FULL_DAY')
        return true;
    return a === b;
}
function timeToMinutes(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
}
function timesOverlap(startA, endA, startB, endB) {
    const sA = timeToMinutes(startA);
    const eA = timeToMinutes(endA);
    const sB = timeToMinutes(startB);
    const eB = timeToMinutes(endB);
    return sA < eB && sB < eA;
}
function getRequiredLockSlots(slotType) {
    if (slotType === 'FULL_DAY') {
        return ['MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY'];
    }
    return [slotType];
}
function parseDateOnly(dateStr) {
    const clean = dateStr.slice(0, 10);
    const parsed = new Date(`${clean}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime())) {
        throw new Error(`Invalid date string: ${dateStr}`);
    }
    return parsed;
}
function formatDateOnly(date) {
    return date.toISOString().slice(0, 10);
}
/**
 * Enumerates every UTC-midnight Date from startDate to endDate inclusive.
 */
function getDateRange(startDate, endDate) {
    const dates = [];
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
function calculateTotalHours(startDate, startTime, endDate, endTime) {
    const [sh, sm] = startTime.split(':').map(Number);
    const [eh, em] = endTime.split(':').map(Number);
    const startMs = startDate.getTime() + ((sh || 0) * 60 + (sm || 0)) * 60_000;
    const endMs = endDate.getTime() + ((eh || 0) * 60 + (em || 0)) * 60_000;
    const diffHours = (endMs - startMs) / 3_600_000;
    return Math.round(diffHours * 100) / 100;
}
