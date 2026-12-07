export function formatINR(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  if (Number.isNaN(num)) return '₹0.00';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatINRCompact(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  if (Number.isNaN(num)) return '₹0';
  if (num >= 10000000) return `₹${(num / 10000000).toFixed(2)} Cr`;
  if (num >= 100000) return `₹${(num / 100000).toFixed(2)} L`;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatDateDisplay(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return '-';
  const str = typeof dateStr === 'string' ? dateStr.slice(0, 10) : dateStr.toISOString().slice(0, 10);
  const d = new Date(`${str}T00:00:00`);
  if (Number.isNaN(d.getTime())) return str;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateRange(
  startDate: string | Date | null | undefined,
  endDate?: string | Date | null
): string {
  const s = formatDateDisplay(startDate);
  if (!endDate) return s;
  const e = formatDateDisplay(endDate);
  return e !== '-' && e !== s ? `${s} – ${e}` : s;
}

export function calculateRailwayTotalHours(
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string
): { totalHours: number; hoursPart: number; minutesPart: number; isValid: boolean } {
  if (!startDate || !endDate || !startTime || !endTime) {
    return { totalHours: 0, hoursPart: 0, minutesPart: 0, isValid: false };
  }
  const startMs = new Date(`${startDate.slice(0, 10)}T${startTime}:00`).getTime();
  const endMs = new Date(`${endDate.slice(0, 10)}T${endTime}:00`).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    return { totalHours: 0, hoursPart: 0, minutesPart: 0, isValid: false };
  }
  const diffMins = Math.round((endMs - startMs) / 60000);
  const hoursPart = Math.floor(diffMins / 60);
  const minutesPart = diffMins % 60;
  const totalHours = Math.round((diffMins / 60) * 100) / 100;
  return { totalHours, hoursPart, minutesPart, isValid: true };
}

export function formatSlotLabel(slot: string): string {
  const map: Record<string, string> = {
    MORNING: 'Morning (7 AM – 1 PM)',
    AFTERNOON: 'Afternoon (1:30 PM – 5:30 PM)',
    EVENING: 'Evening (6 PM – 11:30 PM)',
    FULL_DAY: 'Full Day (7 AM – 11:30 PM)',
  };
  return map[slot] || slot.replace('_', ' ');
}

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}
