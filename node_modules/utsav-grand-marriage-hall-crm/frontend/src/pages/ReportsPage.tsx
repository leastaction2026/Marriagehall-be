import { useEffect, useState } from 'react';
import { BarChart3, Download, Printer } from 'lucide-react';
import { apiFetch, buildAuthDownloadUrl } from '../lib/api';
import { Button, Card, Input, Select, Skeleton } from '../components/ui/Primitives';
import { useAuth } from '../contexts/AuthContext';

const REPORT_OPTIONS = [
  { id: 'daily-booking', label: 'Daily Booking Report' },
  { id: 'monthly-booking', label: 'Monthly Booking Report' },
  { id: 'hall-occupancy', label: 'Hall Occupancy Report' },
  { id: 'revenue', label: 'Revenue Report' },
  { id: 'pending-payment', label: 'Pending Payment Report' },
  { id: 'customer', label: 'Customer CRM Report' },
  { id: 'inventory-utilization', label: 'Inventory Utilization Report' },
  { id: 'expense', label: 'Expense Report' },
  { id: 'profit-loss', label: 'Profit & Loss Summary' },
  { id: 'cancellation', label: 'Cancellation Report' },
  { id: 'payment-collection', label: 'Payment Collection Report' },
];

interface ReportData {
  title: string;
  subtitle: string;
  columns: string[];
  rows: Array<Array<string | number>>;
  summary: Record<string, string | number>;
}

export function ReportsPage() {
  const { hasPermission } = useAuth();
  const now = new Date();
  const defaultFrom = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, 1)
  )
    .toISOString()
    .slice(0, 10);
  const defaultTo = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 0)
  )
    .toISOString()
    .slice(0, 10);

  const [reportType, setReportType] = useState('profit-loss');
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [hallId, setHallId] = useState('');
  const [halls, setHalls] = useState<Array<{ id: string; name: string }>>([]);
  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ halls: Array<{ id: string; name: string }> }>('/api/halls').then(
      (res) => setHalls(res.halls)
    );
  }, []);

  useEffect(() => {
    setLoading(true);
    const qs = new URLSearchParams({
      from,
      to,
      ...(hallId ? { hallId } : {}),
    });
    apiFetch<ReportData>(`/api/reports/${reportType}?${qs}`)
      .then(setReport)
      .finally(() => setLoading(false));
  }, [reportType, from, to, hallId]);

  const handleExport = (format: 'xlsx' | 'pdf') => {
    const qs = new URLSearchParams({
      format,
      from,
      to,
      ...(hallId ? { hallId } : {}),
    });
    window.open(
      buildAuthDownloadUrl(`/api/reports/${reportType}/export?${qs}`),
      '_blank'
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-extrabold text-navy-900">
            Reports &amp; Business Analytics
          </h1>
          <p className="text-sm text-slate-500">
            11 operational &amp; financial reports with Excel (.xlsx), PDF, and print support.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Print
          </Button>
          {hasPermission('reports:export') && (
            <>
              <Button variant="primary" onClick={() => handleExport('xlsx')}>
                <Download className="h-4 w-4" />
                Export Excel
              </Button>
              <Button variant="gold" onClick={() => handleExport('pdf')}>
                <Download className="h-4 w-4" />
                Export PDF
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Report Selector & Filters */}
      <Card className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 no-print">
        <Select
          label="Report Type"
          value={reportType}
          onChange={(e) => setReportType(e.target.value)}
        >
          {REPORT_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </Select>
        <Select
          label="Filter by Hall"
          value={hallId}
          onChange={(e) => setHallId(e.target.value)}
        >
          <option value="">All Halls</option>
          {halls.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
            </option>
          ))}
        </Select>
        <Input
          label="From Date"
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <Input
          label="To Date"
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
      </Card>

      {loading || !report ? (
        <Skeleton className="h-80 w-full" />
      ) : (
        <Card className="p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ivory-200 pb-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-navy-900 text-gold-400 flex items-center justify-center">
                <BarChart3 className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-navy-900">{report.title}</h2>
                <p className="text-xs text-slate-500">{report.subtitle}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              {Object.entries(report.summary).map(([k, v]) => (
                <div
                  key={k}
                  className="px-4 py-2 rounded-xl bg-ivory-100 border border-ivory-300"
                >
                  <p className="text-[10px] font-bold uppercase text-slate-500">
                    {k}
                  </p>
                  <p className="text-sm font-extrabold text-navy-900">{v}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-navy-900 text-white font-bold uppercase">
                <tr>
                  {report.columns.map((c) => (
                    <th key={c} className="px-3.5 py-2.5">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {report.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={report.columns.length}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      No records found for this date range.
                    </td>
                  </tr>
                ) : (
                  report.rows.map((r, i) => (
                    <tr key={i} className="hover:bg-ivory-50">
                      {r.map((cell, j) => {
                        const colHeader = (report.columns[j] || '').toLowerCase();
                        const isCurrencyCol =
                          colHeader.includes('inr') ||
                          colHeader.includes('amount') ||
                          colHeader.includes('total') ||
                          colHeader.includes('rent') ||
                          colHeader.includes('balance') ||
                          colHeader.includes('paid') ||
                          colHeader.includes('tax') ||
                          colHeader.includes('value') ||
                          colHeader.includes('refunded') ||
                          colHeader.includes('extras');
                        return (
                          <td key={j} className="px-3.5 py-2.5 text-navy-900">
                            {typeof cell === 'number'
                              ? cell.toLocaleString('en-IN', {
                                  minimumFractionDigits: isCurrencyCol ? 2 : 0,
                                  maximumFractionDigits: isCurrencyCol ? 2 : 0,
                                })
                              : cell}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
