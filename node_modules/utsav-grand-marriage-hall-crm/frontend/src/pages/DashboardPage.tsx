import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarCheck,
  CalendarClock,
  Sparkles,
  Building2,
  IndianRupee,
  AlertCircle,
  Users,
  Boxes,
  Plus,
  ArrowUpRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
} from 'recharts';
import { apiFetch } from '../lib/api';
import { formatDateDisplay, formatINR, formatINRCompact } from '../lib/format';
import { Button, Card, Input, Skeleton, StatusBadge } from '../components/ui/Primitives';
import { BookingDetailModal } from '../components/BookingDetailModal';
import { ReceiptViewerModal } from '../components/ReceiptViewerModal';
import { useAuth } from '../contexts/AuthContext';

interface DashboardData {
  dateWindow: { range: string; from: string; to: string };
  kpis: {
    totalBookings: number;
    todaysEvents: number;
    upcomingEvents: number;
    availableHallsToday: number;
    activeHalls: number;
    totalHalls: number;
    totalRevenue: number;
    pendingPayments: number;
    totalCustomers: number;
    inventoryAvailabilityPct: number;
    lowStockCount: number;
  };
  charts: {
    monthlyTrends: Array<{
      month: string;
      revenue: number;
      bookings: number;
      confirmed: number;
      cancelled: number;
    }>;
  };
  recentBookings: Array<{
    id: string;
    bookingNumber: string;
    eventTitle?: string;
    eventType: string;
    eventDate: string;
    slotType: string;
    status: string;
    grandTotal: number;
    balanceAmount: number;
    customer: { fullName: string; mobile: string };
    hall: { name: string };
  }>;
  recentPayments: Array<{
    id: string;
    transactionCode: string;
    transactionType: string;
    amount: number;
    paymentMethod: string;
    paymentDate: string;
    customer: { fullName: string };
    booking: { bookingNumber: string };
    receipt?: { id: string; receiptNumber: string } | null;
  }>;
  pendingBalanceAlerts: Array<{
    id: string;
    bookingNumber: string;
    eventDate: string;
    balanceAmount: number;
    customer: { fullName: string; mobile: string };
    hall: { name: string };
  }>;
  upcomingCalendar: Array<{
    id: string;
    bookingNumber: string;
    eventTitle: string;
    eventDate: string;
    slotType: string;
    status: string;
    customerName: string;
    hallName: string;
  }>;
  inventorySummary: Array<{
    id: string;
    name: string;
    category: string;
    totalQuantity: number;
    usableQuantity: number;
    allocatedToday: number;
    availableToday: number;
    isLowStock: boolean;
  }>;
}

export function DashboardPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [range, setRange] = useState<'today' | 'week' | 'month' | 'custom'>('month');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [selectedReceiptId, setSelectedReceiptId] = useState<string | null>(null);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const qs =
        range === 'custom' && from && to
          ? `range=custom&from=${from}&to=${to}`
          : `range=${range}`;
      const res = await apiFetch<DashboardData>(`/api/dashboard/overview?${qs}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (range !== 'custom' || (from && to)) {
      loadDashboard();
    }
  }, [range, from, to]);

  const kpiCards = data
    ? [
        {
          label: 'Total Bookings',
          value: data.kpis.totalBookings,
          sub: `${formatDateDisplay(data.dateWindow.from)} – ${formatDateDisplay(data.dateWindow.to)}`,
          icon: <CalendarCheck className="h-5 w-5 text-gold-600" />,
        },
        {
          label: "Today's Events",
          value: data.kpis.todaysEvents,
          sub: 'Active events scheduled today',
          icon: <Sparkles className="h-5 w-5 text-emerald-600" />,
        },
        {
          label: 'Upcoming Events',
          value: data.kpis.upcomingEvents,
          sub: 'Confirmed & tentative pipeline',
          icon: <CalendarClock className="h-5 w-5 text-sky-600" />,
        },
        {
          label: 'Available Halls Today',
          value: `${data.kpis.availableHallsToday} / ${data.kpis.activeHalls}`,
          sub: `${data.kpis.totalHalls} total venues configured`,
          icon: <Building2 className="h-5 w-5 text-navy-900" />,
        },
        {
          label: 'Total Revenue',
          value: formatINRCompact(data.kpis.totalRevenue),
          sub: formatINR(data.kpis.totalRevenue),
          icon: <IndianRupee className="h-5 w-5 text-emerald-700" />,
        },
        {
          label: 'Pending Payments',
          value: formatINRCompact(data.kpis.pendingPayments),
          sub: `${data.pendingBalanceAlerts.length} active balances due`,
          icon: <AlertCircle className="h-5 w-5 text-amber-600" />,
        },
        {
          label: 'Total Customers',
          value: data.kpis.totalCustomers,
          sub: 'Deduplicated CRM profiles',
          icon: <Users className="h-5 w-5 text-indigo-600" />,
        },
        {
          label: 'Inventory Availability',
          value: `${data.kpis.inventoryAvailabilityPct}%`,
          sub:
            data.kpis.lowStockCount > 0
              ? `${data.kpis.lowStockCount} low-stock alerts`
              : 'All assets healthy',
          icon: <Boxes className="h-5 w-5 text-gold-600" />,
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Header + Date Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-navy-900 tracking-tight">
            Executive Command Center
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time bookings, revenue collections, hall availability, and asset utilization.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex bg-white border border-ivory-300 rounded-xl p-1 shadow-sm">
            {(['today', 'week', 'month', 'custom'] as const).map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize transition ${
                  range === r
                    ? 'bg-navy-900 text-white'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                {r === 'week'
                  ? 'This Week'
                  : r === 'month'
                    ? 'This Month'
                    : r === 'custom'
                      ? 'Custom Range'
                      : 'Today'}
              </button>
            ))}
          </div>

          {range === 'custom' && (
            <div className="flex items-center gap-2">
              <Input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="py-1.5 text-xs"
              />
              <Input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="py-1.5 text-xs"
              />
            </div>
          )}

          {hasPermission('bookings:manage') && (
            <Button variant="gold" onClick={() => navigate('/bookings/new')}>
              <Plus className="h-4 w-4" />
              New Booking
            </Button>
          )}
        </div>
      </div>

      {/* 8 KPI Cards */}
      {loading || !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {kpiCards.map((k) => (
            <Card
              key={k.label}
              className="p-5 hover:border-gold-400/70 transition-all"
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    {k.label}
                  </p>
                  <p className="text-2xl font-extrabold text-navy-900 mt-1.5">
                    {k.value}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 truncate">{k.sub}</p>
                </div>
                <div className="h-10 w-10 rounded-xl bg-ivory-100 border border-ivory-300 flex items-center justify-center shrink-0">
                  {k.icon}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Charts Row */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-navy-900">
                  Monthly Revenue Collections
                </h3>
                <p className="text-xs text-slate-500">
                  Net receipts in INR across recent months
                </p>
              </div>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.charts.monthlyTrends}>
                  <defs>
                    <linearGradient id="goldRev" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#C59B43" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#C59B43" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5DEC9" />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#475569' }}
                    tickFormatter={(v) => `₹${Math.round(v / 1000)}k`}
                  />
                  <Tooltip
                    formatter={(val: number) => [formatINR(val), 'Revenue']}
                    contentStyle={{
                      borderRadius: '12px',
                      borderColor: '#E5DEC9',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#C59B43"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#goldRev)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-navy-900">
                  Booking Volume & Confirmation Trends
                </h3>
                <p className="text-xs text-slate-500">
                  Confirmed events vs total enquiries & cancellations
                </p>
              </div>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.monthlyTrends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5DEC9" />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '12px',
                      borderColor: '#E5DEC9',
                    }}
                  />
                  <Bar
                    dataKey="confirmed"
                    name="Confirmed/Completed"
                    fill="#0F172A"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="bookings"
                    name="Total Bookings"
                    fill="#C59B43"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}

      {/* Operational Widgets Grid */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Upcoming Booking Calendar */}
          <Card className="p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-navy-900">
                Upcoming Event Calendar
              </h3>
              <button
                onClick={() => navigate('/bookings')}
                className="text-xs font-semibold text-gold-600 hover:underline flex items-center gap-0.5"
              >
                Full Calendar <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {data.upcomingCalendar.map((ev) => (
                <div
                  key={ev.id}
                  onClick={() => setSelectedBookingId(ev.id)}
                  className="p-3 rounded-xl border border-ivory-200 hover:border-gold-400 bg-ivory-50/70 cursor-pointer transition flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-navy-900 truncate">
                      {ev.eventTitle}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {ev.hallName} · {ev.customerName}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-semibold text-navy-900">
                      {formatDateDisplay(ev.eventDate)}
                    </p>
                    <StatusBadge status={ev.status} />
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Pending Balance Alerts */}
          <Card className="p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-navy-900">
                Pending Balance Alerts
              </h3>
              <button
                onClick={() => navigate('/billing')}
                className="text-xs font-semibold text-gold-600 hover:underline"
              >
                Collect Dues
              </button>
            </div>
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {data.pendingBalanceAlerts.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  No pending balances!
                </p>
              ) : (
                data.pendingBalanceAlerts.map((b) => (
                  <div
                    key={b.id}
                    onClick={() => setSelectedBookingId(b.id)}
                    className="p-3 rounded-xl border border-amber-200 bg-amber-50/50 cursor-pointer flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-navy-900 truncate">
                        {b.customer.fullName} ({b.bookingNumber})
                      </p>
                      <p className="text-[11px] text-slate-600">
                        {b.hall.name} · {formatDateDisplay(b.eventDate)}
                      </p>
                    </div>
                    <span className="text-xs font-extrabold text-amber-800 shrink-0">
                      {formatINR(b.balanceAmount)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </Card>

          {/* Inventory Availability Summary */}
          <Card className="p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-navy-900">
                Today's Asset Availability
              </h3>
              <button
                onClick={() => navigate('/inventory')}
                className="text-xs font-semibold text-gold-600 hover:underline"
              >
                Manage Stock
              </button>
            </div>
            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {data.inventorySummary.map((item) => {
                const pct =
                  item.usableQuantity > 0
                    ? Math.round((item.availableToday / item.usableQuantity) * 100)
                    : 0;
                return (
                  <div key={item.id} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-navy-900 truncate pr-2">
                        {item.name}
                      </span>
                      <span className="text-slate-600 shrink-0">
                        <strong className="text-navy-900">{item.availableToday}</strong> /{' '}
                        {item.usableQuantity} free
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-ivory-200 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          item.isLowStock ? 'bg-amber-500' : 'bg-navy-900'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      {/* Recent Bookings & Recent Payments */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="p-5">
            <h3 className="text-sm font-bold text-navy-900 mb-3">
              Recent Customer Bookings
            </h3>
            <div className="divide-y divide-ivory-200">
              {data.recentBookings.map((b) => (
                <div
                  key={b.id}
                  onClick={() => setSelectedBookingId(b.id)}
                  className="py-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-ivory-50 px-2 rounded-lg"
                >
                  <div>
                    <p className="text-xs font-bold text-navy-900">
                      {b.bookingNumber} · {b.customer.fullName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {b.hall.name} · {formatDateDisplay(b.eventDate)}
                    </p>
                  </div>
                  <div className="text-right">
                    <StatusBadge status={b.status} />
                    <p className="text-xs font-semibold text-navy-900 mt-1">
                      {formatINR(b.grandTotal)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="text-sm font-bold text-navy-900 mb-3">
              Recent Payment Transactions
            </h3>
            <div className="divide-y divide-ivory-200">
              {data.recentPayments.map((p) => (
                <div
                  key={p.id}
                  onClick={() => p.receipt && setSelectedReceiptId(p.receipt.id)}
                  className="py-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-ivory-50 px-2 rounded-lg"
                >
                  <div>
                    <p className="text-xs font-bold text-navy-900">
                      {p.customer.fullName} · {p.booking.bookingNumber}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {p.receipt?.receiptNumber || p.transactionCode} ·{' '}
                      {p.paymentMethod.replace('_', ' ')}
                    </p>
                  </div>
                  <div className="text-right">
                    <span
                      className={`text-xs font-bold ${
                        p.transactionType === 'REFUND'
                          ? 'text-rose-600'
                          : 'text-emerald-700'
                      }`}
                    >
                      {p.transactionType === 'REFUND' ? '-' : '+'}
                      {formatINR(p.amount)}
                    </span>
                    <p className="text-[10px] text-slate-400">
                      {new Date(p.paymentDate).toLocaleDateString('en-IN')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      <BookingDetailModal
        bookingId={selectedBookingId}
        onClose={() => setSelectedBookingId(null)}
        onUpdated={loadDashboard}
      />
      <ReceiptViewerModal
        receiptId={selectedReceiptId}
        onClose={() => setSelectedReceiptId(null)}
      />
    </div>
  );
}
