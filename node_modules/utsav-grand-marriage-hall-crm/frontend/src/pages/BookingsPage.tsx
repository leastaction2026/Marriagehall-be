import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  CalendarDays,
  List,
  Plus,
  ChevronLeft,
  ChevronRight,
  Search,
  Highlighter,
  Eraser,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateDisplay, formatDateRange, formatINR } from '../lib/format';
import {
  Button,
  Card,
  EmptyState,
  Select,
  Skeleton,
  StatusBadge,
} from '../components/ui/Primitives';
import { BookingDetailModal } from '../components/BookingDetailModal';
import { useAuth } from '../contexts/AuthContext';

interface BookingRow {
  id: string;
  bookingNumber: string;
  eventTitle?: string;
  eventType: string;
  eventDate: string;
  endDate?: string;
  slotType: string;
  startTime: string;
  endTime: string;
  totalHours?: number;
  brideName?: string;
  groomName?: string;
  guestCount: number;
  status: string;
  grandTotal: number;
  totalPaid: number;
  balanceAmount: number;
  customer: { id: string; fullName: string; mobile: string };
  hall: { id: string; name: string };
}

type CalendarScale = 'year' | 'month' | 'week' | 'day';
type MarkSlot = 'c1' | 'c2';
type MarkMode = 'none' | MarkSlot | 'erase';

interface MarkColors {
  c1: { hex: string; label: string };
  c2: { hex: string; label: string };
}

const DEFAULT_MARK_COLORS: MarkColors = {
  c1: { hex: '#7c3aed', label: 'Color 1' },
  c2: { hex: '#ec4899', label: 'Color 2' },
};

const MARKS_STORAGE_KEY = 'btm_calendar_date_marks';
const COLORS_STORAGE_KEY = 'btm_calendar_mark_colors';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function toLocalDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function getContrastText(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#0f172a';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0f172a' : '#ffffff';
}

function getMonthCells(y: number, m: number) {
  const firstWeekday = new Date(y, m, 1).getDay();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
  for (let i = 0; i < firstWeekday; i++) cells.push({ dateStr: null, dayNum: null });
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ dateStr, dayNum: d });
  }
  return cells;
}

export function BookingsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { hasPermission } = useAuth();

  const [viewMode, setViewMode] = useState<'table' | 'calendar'>('calendar');
  const [calendarScale, setCalendarScale] = useState<CalendarScale>('month');
  const [anchorDate, setAnchorDate] = useState(new Date());

  const [markMode, setMarkMode] = useState<MarkMode>('none');
  const [markColors, setMarkColors] = useState<MarkColors>(() => {
    try {
      const raw = localStorage.getItem(COLORS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.c1?.hex && parsed?.c2?.hex) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_MARK_COLORS;
  });
  const [dateMarks, setDateMarks] = useState<Record<string, MarkSlot>>(() => {
    try {
      const raw = localStorage.getItem(MARKS_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore storage errors
    }
    return {};
  });

  useEffect(() => {
    try {
      localStorage.setItem(COLORS_STORAGE_KEY, JSON.stringify(markColors));
    } catch {
      // ignore
    }
  }, [markColors]);

  useEffect(() => {
    try {
      localStorage.setItem(MARKS_STORAGE_KEY, JSON.stringify(dateMarks));
    } catch {
      // ignore
    }
  }, [dateMarks]);

  const toggleDateMark = (dateStr: string) => {
    if (markMode === 'none') return;
    setDateMarks((prev) => {
      const next = { ...prev };
      if (markMode === 'erase' || next[dateStr] === markMode) {
        delete next[dateStr];
      } else {
        next[dateStr] = markMode;
      }
      return next;
    });
  };

  const [halls, setHalls] = useState<Array<{ id: string; name: string }>>([]);
  const [hallFilter, setHallFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [calendarBookings, setCalendarBookings] = useState<BookingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(
    searchParams.get('open')
  );

  useEffect(() => {
    apiFetch<{ halls: Array<{ id: string; name: string }> }>('/api/halls').then(
      (res) => setHalls(res.halls)
    );
  }, []);

  const loadList = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: '12',
        ...(search ? { search } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(hallFilter ? { hallId: hallFilter } : {}),
      });
      const res = await apiFetch<{
        bookings: BookingRow[];
        totalPages: number;
      }>(`/api/bookings?${qs}`);
      setBookings(res.bookings);
      setTotalPages(Math.max(1, res.totalPages));
    } finally {
      setLoading(false);
    }
  };

  const getCalendarRange = () => {
    const y = anchorDate.getFullYear();
    const m = anchorDate.getMonth();
    if (calendarScale === 'year') {
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    }
    if (calendarScale === 'day') {
      const iso = toLocalDateStr(anchorDate);
      return { from: iso, to: iso };
    }
    if (calendarScale === 'week') {
      const d = new Date(anchorDate);
      d.setDate(d.getDate() - d.getDay());
      const from = toLocalDateStr(d);
      const end = new Date(d);
      end.setDate(end.getDate() + 6);
      return { from, to: toLocalDateStr(end) };
    }
    const from = `${y}-${String(m + 1).padStart(2, '0')}-01`;
    const to = toLocalDateStr(new Date(y, m + 1, 0));
    return { from, to };
  };

  const loadCalendar = async () => {
    setLoading(true);
    try {
      const { from, to } = getCalendarRange();
      const qs = new URLSearchParams({
        from,
        to,
        ...(hallFilter ? { hallId: hallFilter } : {}),
      });
      const res = await apiFetch<{ bookings: BookingRow[] }>(
        `/api/bookings/calendar?${qs}`
      );
      setCalendarBookings(res.bookings);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (viewMode === 'table') loadList();
    else loadCalendar();
  }, [viewMode, page, search, statusFilter, hallFilter, anchorDate, calendarScale]);

  const shiftDate = (dir: number) => {
    const next = new Date(anchorDate);
    if (calendarScale === 'year') next.setFullYear(next.getFullYear() + dir);
    else if (calendarScale === 'month') next.setMonth(next.getMonth() + dir);
    else if (calendarScale === 'week') next.setDate(next.getDate() + dir * 7);
    else next.setDate(next.getDate() + dir);
    setAnchorDate(next);
  };

  const chipColor = (status: string) => {
    if (status === 'CONFIRMED') return 'bg-emerald-100 text-emerald-900 border-emerald-300';
    if (status === 'TENTATIVE') return 'bg-amber-100 text-amber-900 border-amber-300';
    if (status === 'COMPLETED') return 'bg-sky-100 text-sky-900 border-sky-300';
    if (status === 'CANCELLED') return 'bg-rose-100 text-rose-800 border-rose-200 line-through opacity-70';
    return 'bg-slate-100 text-slate-700 border-slate-300';
  };

  const bookingsByDate = useMemo(() => {
    const map = new Map<string, BookingRow[]>();
    for (const b of calendarBookings) {
      const list = map.get(b.eventDate) || [];
      list.push(b);
      map.set(b.eventDate, list);
    }
    return map;
  }, [calendarBookings]);

  const renderMonthDays = () =>
    getMonthCells(anchorDate.getFullYear(), anchorDate.getMonth());

  const renderWeekDays = () => {
    const start = new Date(anchorDate);
    start.setDate(start.getDate() - start.getDay());
    return Array.from({ length: 7 }).map((_, i) => {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      return toLocalDateStr(d);
    });
  };

  const todayStr = toLocalDateStr(new Date());

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-navy-900">
            Bookings &amp; Availability Calendar
          </h1>
          <p className="text-sm text-slate-500">
            Track reservations across halls with daily, weekly, monthly, and yearly views.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex bg-white border border-ivory-300 rounded-xl p-1">
            <button
              onClick={() => setViewMode('calendar')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 ${
                viewMode === 'calendar' ? 'bg-navy-900 text-white' : 'text-slate-600'
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Calendar
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 ${
                viewMode === 'table' ? 'bg-navy-900 text-white' : 'text-slate-600'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Table List
            </button>
          </div>
          {hasPermission('bookings:manage') && (
            <Button variant="gold" onClick={() => navigate('/bookings/new')}>
              <Plus className="h-4 w-4" />
              New Booking
            </Button>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          {viewMode === 'table' && (
            <div className="relative min-w-[240px] flex-1 max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search ID, customer, mobile..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-ivory-300 bg-ivory-50 focus:bg-white focus:border-gold-500 focus:outline-none"
              />
            </div>
          )}
          <Select
            value={hallFilter}
            onChange={(e) => {
              setHallFilter(e.target.value);
              setPage(1);
            }}
            className="w-52 text-xs"
          >
            <option value="">All Halls</option>
            {halls.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </Select>
          {viewMode === 'table' && (
            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-40 text-xs"
            >
              <option value="">All Statuses</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="TENTATIVE">Tentative</option>
              <option value="ENQUIRY">Enquiry</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </Select>
          )}
        </div>

        {/* Color Legend */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Confirmed
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Tentative
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-400" /> Enquiry
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Cancelled
          </span>
        </div>
      </Card>

      {/* Calendar View */}
      {viewMode === 'calendar' ? (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => shiftDate(-1)}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAnchorDate(new Date())}
              >
                Today
              </Button>
              <Button variant="outline" size="sm" onClick={() => shiftDate(1)}>
                <ChevronRight className="h-4 w-4" />
              </Button>
              <h3 className="text-base font-bold text-navy-900 ml-2">
                {calendarScale === 'year'
                  ? anchorDate.getFullYear()
                  : anchorDate.toLocaleDateString('en-IN', {
                      month: 'long',
                      year: 'numeric',
                      ...(calendarScale === 'day' ? { day: 'numeric' } : {}),
                    })}
              </h3>
            </div>

            <div className="flex bg-ivory-100 border border-ivory-300 rounded-xl p-1">
              {(['day', 'week', 'month', 'year'] as const).map((sc) => (
                <button
                  key={sc}
                  onClick={() => setCalendarScale(sc)}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg capitalize ${
                    calendarScale === sc
                      ? 'bg-navy-900 text-white'
                      : 'text-slate-600'
                  }`}
                >
                  {sc === 'day'
                    ? 'Daily'
                    : sc === 'week'
                    ? 'Weekly'
                    : sc === 'month'
                    ? 'Monthly'
                    : 'Yearly'}
                </button>
              ))}
            </div>
          </div>

          {/* Two-Color Date Marking Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ivory-300 bg-ivory-50/70 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-navy-900 mr-1">
                <Highlighter className="h-3.5 w-3.5 text-gold-600" />
                Paint Dates:
              </span>

              {(['c1', 'c2'] as const).map((slot) => {
                const cfg = markColors[slot];
                const isActive = markMode === slot;
                return (
                  <div
                    key={slot}
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition ${
                      isActive
                        ? 'bg-white shadow-sm ring-2 ring-navy-900/25 border-navy-900'
                        : 'bg-white border-ivory-300 hover:border-slate-400'
                    }`}
                  >
                    <input
                      type="color"
                      value={cfg.hex}
                      onChange={(e) => {
                        const hex = e.target.value;
                        setMarkColors((prev) => ({
                          ...prev,
                          [slot]: { ...prev[slot], hex },
                        }));
                        setMarkMode(slot);
                      }}
                      title="Choose custom color"
                      aria-label={`Choose ${cfg.label} color`}
                      className="h-5 w-5 rounded-full border border-slate-300 cursor-pointer bg-transparent p-0 overflow-hidden shrink-0"
                    />
                    <button
                      type="button"
                      onClick={() => setMarkMode(isActive ? 'none' : slot)}
                      className={`px-1.5 py-0.5 rounded font-semibold transition ${
                        isActive
                          ? 'bg-navy-900 text-white'
                          : 'text-slate-700 hover:text-navy-900'
                      }`}
                      title={`Click to ${isActive ? 'stop' : 'start'} painting dates with ${cfg.label}`}
                    >
                      {isActive ? `Painting (${cfg.label})` : cfg.label}
                    </button>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => setMarkMode(markMode === 'erase' ? 'none' : 'erase')}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                  markMode === 'erase'
                    ? 'bg-rose-50 border-rose-400 text-rose-800'
                    : 'bg-white border-ivory-300 text-slate-600 hover:border-slate-400'
                }`}
                title="Click dates to remove color mark"
              >
                <Eraser className="h-3.5 w-3.5" />
                Clear Date
              </button>

              {markMode !== 'none' && (
                <button
                  type="button"
                  onClick={() => setMarkMode('none')}
                  className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:text-navy-900"
                >
                  <X className="h-3.5 w-3.5" />
                  Done
                </button>
              )}
            </div>

            <div className="text-[11px] text-slate-500">
              {markMode === 'c1' || markMode === 'c2' ? (
                <span>
                  Click any date below to paint/unpaint it with{' '}
                  <strong className="text-navy-900">
                    {markColors[markMode].label}
                  </strong>
                </span>
              ) : markMode === 'erase' ? (
                <span>Click any painted date to clear its color</span>
              ) : (
                <span>Click a color circle to choose your color, then click dates to paint</span>
              )}
            </div>
          </div>

          {loading ? (
            <Skeleton className="h-96 w-full" />
          ) : calendarScale === 'year' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {MONTH_NAMES.map((monthName, mIdx) => {
                const y = anchorDate.getFullYear();
                const cells = getMonthCells(y, mIdx);
                const monthPrefix = `${y}-${String(mIdx + 1).padStart(2, '0')}-`;
                const monthBookingCount = calendarBookings.filter(
                  (b) => b.eventDate.startsWith(monthPrefix) && b.status !== 'CANCELLED'
                ).length;

                return (
                  <div
                    key={monthName}
                    className="rounded-xl border border-ivory-300 bg-white p-3 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between border-b border-ivory-200 pb-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setAnchorDate(new Date(y, mIdx, 1));
                          setCalendarScale('month');
                        }}
                        className="text-xs font-extrabold text-navy-900 hover:text-gold-600 transition"
                        title={`Open ${monthName} ${y}`}
                      >
                        {monthName}
                      </button>
                      {monthBookingCount > 0 && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                          {monthBookingCount}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-7 gap-1 text-center">
                      {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((wd, i) => (
                        <div
                          key={i}
                          className="text-[10px] font-bold text-slate-400 py-0.5"
                        >
                          {wd}
                        </div>
                      ))}

                      {cells.map((cell, idx) => {
                        if (!cell.dateStr || !cell.dayNum) {
                          return <div key={idx} className="h-7" />;
                        }
                        const dateStr = cell.dateStr;
                        const dayEvents = bookingsByDate.get(dateStr) || [];
                        const activeEvents = dayEvents.filter(
                          (b) => b.status !== 'CANCELLED'
                        );
                        const isToday = dateStr === todayStr;
                        const markSlot = dateMarks[dateStr];
                        const markHex = markSlot ? markColors[markSlot].hex : null;

                        let dotColor = '';
                        if (activeEvents.some((e) => e.status === 'CONFIRMED')) {
                          dotColor = 'bg-emerald-500';
                        } else if (activeEvents.some((e) => e.status === 'TENTATIVE')) {
                          dotColor = 'bg-amber-500';
                        } else if (activeEvents.length > 0) {
                          dotColor = 'bg-slate-400';
                        }

                        return (
                          <button
                            key={dateStr}
                            type="button"
                            onClick={() => {
                              if (markMode !== 'none') {
                                toggleDateMark(dateStr);
                              } else {
                                setAnchorDate(new Date(y, mIdx, cell.dayNum!));
                                setCalendarScale('day');
                              }
                            }}
                            style={
                              markHex
                                ? {
                                    backgroundColor: markHex,
                                    borderColor: markHex,
                                    color: getContrastText(markHex),
                                  }
                                : undefined
                            }
                            title={`${formatDateDisplay(dateStr)}${
                              markSlot
                                ? ` · ${markColors[markSlot].label || 'Marked'}`
                                : ''
                            }${
                              activeEvents.length > 0
                                ? ` · ${activeEvents.length} booking(s)`
                                : ''
                            }`}
                            className={`relative h-7 rounded-md text-[11px] font-semibold flex flex-col items-center justify-center border transition ${
                              markHex
                                ? 'font-bold shadow-sm'
                                : isToday
                                ? 'border-gold-500 bg-gold-50 text-gold-700 font-bold'
                                : 'border-transparent hover:bg-ivory-100 text-navy-900'
                            } ${isToday && markHex ? 'ring-2 ring-gold-500' : ''}`}
                          >
                            <span className="leading-none">{cell.dayNum}</span>
                            {dotColor && (
                              <span
                                className={`mt-0.5 h-1 w-1 rounded-full ${dotColor}`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : calendarScale === 'month' ? (
            <div className="grid grid-cols-7 gap-2">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div
                  key={d}
                  className="text-center text-[11px] font-bold uppercase text-slate-500 py-1"
                >
                  {d}
                </div>
              ))}
              {renderMonthDays().map((cell, idx) => {
                if (!cell.dateStr) {
                  return <div key={idx} className="min-h-[104px] rounded-xl bg-ivory-50/40" />;
                }
                const dateStr = cell.dateStr;
                const dayEvents = bookingsByDate.get(dateStr) || [];
                const isToday = dateStr === todayStr;
                const markSlot = dateMarks[dateStr];
                const markHex = markSlot ? markColors[markSlot].hex : null;

                return (
                  <div
                    key={dateStr}
                    onClick={() => {
                      if (markMode !== 'none') toggleDateMark(dateStr);
                    }}
                    className={`min-h-[108px] rounded-xl border p-2 flex flex-col gap-1 transition ${
                      markMode !== 'none' ? 'cursor-pointer hover:ring-2 hover:ring-navy-900/20' : ''
                    } ${
                      isToday
                        ? 'border-gold-500 bg-gold-50/40'
                        : 'border-ivory-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        style={
                          markHex
                            ? {
                                backgroundColor: markHex,
                                color: getContrastText(markHex),
                              }
                            : undefined
                        }
                        className={`text-xs font-bold inline-flex items-center justify-center ${
                          markHex
                            ? 'h-6 min-w-[24px] px-1.5 rounded-full shadow-sm'
                            : isToday
                            ? 'text-gold-600'
                            : 'text-navy-900'
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      {hasPermission('bookings:manage') && markMode === 'none' && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/bookings/new?date=${dateStr}`);
                          }}
                          className="text-slate-400 hover:text-gold-600 text-xs"
                          title="Book on this date"
                        >
                          +
                        </button>
                      )}
                    </div>
                    <div className="space-y-1 overflow-y-auto max-h-24">
                      {dayEvents.map((ev) => (
                        <button
                          key={ev.id}
                          onClick={(e) => {
                            if (markMode !== 'none') return;
                            e.stopPropagation();
                            setSelectedBookingId(ev.id);
                          }}
                          className={`w-full text-left px-1.5 py-1 rounded-md border text-[10px] font-semibold truncate ${chipColor(
                            ev.status
                          )}`}
                        >
                          {ev.slotType[0]} · {ev.hall.name.split(' ')[0]} ·{' '}
                          {ev.customer.fullName.split(' ')[0]}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : calendarScale === 'week' ? (
            <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
              {renderWeekDays().map((dateStr) => {
                const dayEvents = bookingsByDate.get(dateStr) || [];
                const markSlot = dateMarks[dateStr];
                const markHex = markSlot ? markColors[markSlot].hex : null;
                return (
                  <div
                    key={dateStr}
                    onClick={() => {
                      if (markMode !== 'none') toggleDateMark(dateStr);
                    }}
                    style={
                      markHex
                        ? {
                            backgroundColor: `${markHex}14`,
                            borderColor: `${markHex}99`,
                          }
                        : undefined
                    }
                    className={`rounded-xl border p-3 min-h-[220px] space-y-2 ${
                      markMode !== 'none' ? 'cursor-pointer' : ''
                    } ${markHex ? '' : 'border-ivory-300 bg-ivory-50/50'}`}
                  >
                    <div className="flex items-center justify-between gap-1 border-b border-ivory-200 pb-1.5">
                      <p className="text-xs font-bold text-navy-900">
                        {formatDateDisplay(dateStr)}
                      </p>
                      {markHex && markSlot && (
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: markHex }}
                          title={markColors[markSlot].label}
                        />
                      )}
                    </div>
                    {dayEvents.length === 0 ? (
                      <p className="text-[11px] text-slate-400">Open</p>
                    ) : (
                      dayEvents.map((ev) => (
                        <div
                          key={ev.id}
                          onClick={(e) => {
                            if (markMode !== 'none') return;
                            e.stopPropagation();
                            setSelectedBookingId(ev.id);
                          }}
                          className={`p-2 rounded-lg border text-[11px] cursor-pointer ${chipColor(
                            ev.status
                          )}`}
                        >
                          <p className="font-bold">{ev.slotType.replace('_', ' ')}</p>
                          <p className="truncate">{ev.hall.name}</p>
                          <p className="truncate">{ev.customer.fullName}</p>
                        </div>
                      ))
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3">
              {(() => {
                const dayStr = toLocalDateStr(anchorDate);
                const markSlot = dateMarks[dayStr];
                const markHex = markSlot ? markColors[markSlot].hex : null;
                return markHex && markSlot ? (
                  <div
                    className="inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-bold text-navy-900"
                    style={{
                      backgroundColor: `${markHex}18`,
                      borderColor: `${markHex}99`,
                    }}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: markHex }}
                    />
                    Marked: {markColors[markSlot].label || 'Custom'}
                  </div>
                ) : null;
              })()}
              {calendarBookings.length === 0 ? (
                <EmptyState
                  icon={<CalendarDays className="h-6 w-6" />}
                  title="No bookings for this day"
                  description="All halls and slots are open on this date."
                />
              ) : (
                calendarBookings.map((ev) => (
                  <div
                    key={ev.id}
                    onClick={() => setSelectedBookingId(ev.id)}
                    className="p-4 rounded-xl border border-ivory-300 hover:border-gold-400 bg-white cursor-pointer flex flex-wrap items-center justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-navy-900">
                          {ev.bookingNumber}
                        </span>
                        <StatusBadge status={ev.status} />
                        <span className="text-xs text-slate-500">
                          {ev.startTime} – {ev.endTime} ({ev.slotType.replace('_', ' ')})
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-navy-900 mt-1">
                        {ev.eventTitle || ev.eventType} · {ev.hall.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {ev.customer.fullName} (+91 {ev.customer.mobile}) · {ev.guestCount} guests
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-navy-900">
                        {formatINR(ev.grandTotal)}
                      </p>
                      <p className="text-xs text-amber-700 font-semibold">
                        Due: {formatINR(ev.balanceAmount)}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </Card>
      ) : (
        /* Table View */
        <Card className="overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : bookings.length === 0 ? (
            <EmptyState
              icon={<CalendarDays className="h-6 w-6" />}
              title="No matching bookings"
              description="Try adjusting your filters or create a new hall booking."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-ivory-100 border-b border-ivory-300 text-navy-900 font-bold uppercase tracking-wider">
                    <tr>
                      <th className="px-4 py-3">Booking ID</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Hall &amp; Event</th>
                      <th className="px-4 py-3">Date &amp; Slot</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Grand Total</th>
                      <th className="px-4 py-3 text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ivory-200">
                    {bookings.map((b) => (
                      <tr
                        key={b.id}
                        onClick={() => setSelectedBookingId(b.id)}
                        className="hover:bg-ivory-50 cursor-pointer transition"
                      >
                        <td className="px-4 py-3 font-bold text-navy-900">
                          {b.bookingNumber}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-navy-900">
                            {b.customer.fullName}
                          </p>
                          <p className="text-slate-500">+91 {b.customer.mobile}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-navy-900">{b.hall.name}</p>
                          <p className="text-slate-500">
                            {b.eventType} · {b.guestCount} pax
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-navy-900">
                            {formatDateRange(b.eventDate, b.endDate)}
                          </p>
                          <p className="text-slate-500">
                            {b.startTime}–{b.endTime} hrs
                            {b.totalHours ? ` (${b.totalHours}h)` : ''} · {b.slotType.replace('_', ' ')}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={b.status} />
                        </td>
                        <td className="px-4 py-3 text-right font-semibold">
                          {formatINR(b.grandTotal)}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-amber-700">
                          {formatINR(b.balanceAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between px-4 py-3 border-t border-ivory-200 bg-ivory-50 text-xs">
                <span className="text-slate-500">
                  Page {page} of {totalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </Card>
      )}

      <BookingDetailModal
        bookingId={selectedBookingId}
        onClose={() => setSelectedBookingId(null)}
        onUpdated={() => (viewMode === 'table' ? loadList() : loadCalendar())}
      />
    </div>
  );
}
