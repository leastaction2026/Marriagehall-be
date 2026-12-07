import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  CalendarDays,
  List,
  Plus,
  ChevronLeft,
  ChevronRight,
  Search,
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

export function BookingsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { hasPermission } = useAuth();

  const [viewMode, setViewMode] = useState<'table' | 'calendar'>('calendar');
  const [calendarScale, setCalendarScale] = useState<'month' | 'week' | 'day'>('month');
  const [anchorDate, setAnchorDate] = useState(new Date());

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
    if (calendarScale === 'day') {
      const iso = anchorDate.toISOString().slice(0, 10);
      return { from: iso, to: iso };
    }
    if (calendarScale === 'week') {
      const d = new Date(anchorDate);
      const day = d.getDay();
      d.setDate(d.getDate() - day);
      const from = d.toISOString().slice(0, 10);
      const end = new Date(d);
      end.setDate(end.getDate() + 6);
      return { from, to: end.toISOString().slice(0, 10) };
    }
    const from = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    const to = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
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
    if (calendarScale === 'month') next.setMonth(next.getMonth() + dir);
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

  const renderMonthDays = () => {
    const y = anchorDate.getFullYear();
    const m = anchorDate.getMonth();
    const firstWeekday = new Date(y, m, 1).getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push({ dateStr: null, dayNum: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ dateStr, dayNum: d });
    }
    return cells;
  };

  const renderWeekDays = () => {
    const start = new Date(anchorDate);
    start.setDate(start.getDate() - start.getDay());
    return Array.from({ length: 7 }).map((_, i) => {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      return d.toISOString().slice(0, 10);
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-navy-900">
            Bookings &amp; Availability Calendar
          </h1>
          <p className="text-sm text-slate-500">
            Track reservations across halls with daily, weekly, and monthly views.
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
                {anchorDate.toLocaleDateString('en-IN', {
                  month: 'long',
                  year: 'numeric',
                  ...(calendarScale === 'day' ? { day: 'numeric' } : {}),
                })}
              </h3>
            </div>

            <div className="flex bg-ivory-100 border border-ivory-300 rounded-xl p-1">
              {(['day', 'week', 'month'] as const).map((sc) => (
                <button
                  key={sc}
                  onClick={() => setCalendarScale(sc)}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg capitalize ${
                    calendarScale === sc
                      ? 'bg-navy-900 text-white'
                      : 'text-slate-600'
                  }`}
                >
                  {sc === 'day' ? 'Daily' : sc === 'week' ? 'Weekly' : 'Monthly'}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <Skeleton className="h-96 w-full" />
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
                const dayEvents = calendarBookings.filter(
                  (b) => b.eventDate === cell.dateStr
                );
                const isToday =
                  cell.dateStr === new Date().toISOString().slice(0, 10);
                return (
                  <div
                    key={cell.dateStr}
                    className={`min-h-[108px] rounded-xl border p-2 flex flex-col gap-1 ${
                      isToday
                        ? 'border-gold-500 bg-gold-50/40'
                        : 'border-ivory-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs font-bold ${
                          isToday ? 'text-gold-600' : 'text-navy-900'
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      {hasPermission('bookings:manage') && (
                        <button
                          onClick={() =>
                            navigate(`/bookings/new?date=${cell.dateStr}`)
                          }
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
                          onClick={() => setSelectedBookingId(ev.id)}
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
                const dayEvents = calendarBookings.filter(
                  (b) => b.eventDate === dateStr
                );
                return (
                  <div
                    key={dateStr}
                    className="rounded-xl border border-ivory-300 bg-ivory-50/50 p-3 min-h-[220px] space-y-2"
                  >
                    <p className="text-xs font-bold text-navy-900 border-b border-ivory-200 pb-1.5">
                      {formatDateDisplay(dateStr)}
                    </p>
                    {dayEvents.length === 0 ? (
                      <p className="text-[11px] text-slate-400">Open</p>
                    ) : (
                      dayEvents.map((ev) => (
                        <div
                          key={ev.id}
                          onClick={() => setSelectedBookingId(ev.id)}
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
