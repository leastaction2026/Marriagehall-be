import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Users, Search, Plus, Phone, MapPin, Receipt, FileText } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateDisplay, formatINR } from '../lib/format';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Skeleton,
  StatusBadge,
} from '../components/ui/Primitives';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../contexts/AuthContext';
import { ReceiptViewerModal } from '../components/ReceiptViewerModal';

interface CustomerRow {
  id: string;
  customerCode: string;
  fullName: string;
  mobile: string;
  alternateMobile?: string;
  email?: string;
  address?: string;
  city?: string;
  notes?: string;
  bookingCount: number;
  totalPaid: number;
  outstandingBalance: number;
}

interface CustomerDetail {
  id: string;
  customerCode: string;
  fullName: string;
  mobile: string;
  alternateMobile?: string;
  email?: string;
  address?: string;
  city?: string;
  notes?: string;
  totalPaid: number;
  totalRefunded: number;
  outstandingBalance: number;
  bookings: Array<{
    id: string;
    bookingNumber: string;
    eventType: string;
    eventDate: string;
    status: string;
    grandTotal: number;
    totalPaid: number;
    balanceAmount: number;
    hall: { name: string };
  }>;
  payments: Array<{
    id: string;
    transactionCode: string;
    transactionType: string;
    amount: number;
    paymentMethod: string;
    paymentDate: string;
    booking: { bookingNumber: string };
    receipt?: { id: string; receiptNumber: string } | null;
  }>;
}

export function CustomersPage() {
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [searchParams] = useSearchParams();
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [receiptId, setReceiptId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    mobile: '',
    alternateMobile: '',
    email: '',
    address: '',
    city: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  const loadCustomers = async () => {
    setLoading(true);
    try {
      const qs = search ? `?search=${encodeURIComponent(search)}` : '';
      const res = await apiFetch<{ customers: CustomerRow[] }>(`/api/customers${qs}`);
      setCustomers(res.customers);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCustomers();
  }, [search]);

  const openCustomer = async (id: string) => {
    const res = await apiFetch<{ customer: CustomerDetail }>(`/api/customers/${id}`);
    setDetail(res.customer);
    setNotesDraft(res.customer.notes || '');
  };

  useEffect(() => {
    const openId = searchParams.get('open');
    if (openId) openCustomer(openId);
  }, [searchParams]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/customers', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      toast({ title: 'Customer created', variant: 'success' });
      setCreateOpen(false);
      setForm({
        fullName: '',
        mobile: '',
        alternateMobile: '',
        email: '',
        address: '',
        city: '',
        notes: '',
      });
      loadCustomers();
    } catch (err) {
      toast({
        title: 'Could not save customer',
        description: (err as Error).message,
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const saveNotes = async () => {
    if (!detail) return;
    await apiFetch(`/api/customers/${detail.id}`, {
      method: 'PUT',
      body: JSON.stringify({ notes: notesDraft }),
    });
    toast({ title: 'Internal notes updated', variant: 'success' });
    openCustomer(detail.id);
    loadCustomers();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-navy-900">
            Customer CRM Directory
          </h1>
          <p className="text-sm text-slate-500">
            Deduplicated guest profiles, lifetime value, booking history, and receipts.
          </p>
        </div>
        {hasPermission('customers:manage') && (
          <Button variant="gold" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Customer
          </Button>
        )}
      </div>

      <Card className="p-4">
        <div className="relative max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by customer name, mobile, or code..."
            className="w-full pl-10 pr-4 py-2 text-sm rounded-xl border border-ivory-300 bg-ivory-50 focus:bg-white focus:border-gold-500 focus:outline-none"
          />
        </div>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : customers.length === 0 ? (
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="No customers found"
            description="Customers are automatically added during booking or via Add Customer."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-ivory-100 border-b border-ivory-300 font-bold uppercase text-navy-900">
                <tr>
                  <th className="px-4 py-3">Customer ID</th>
                  <th className="px-4 py-3">Name &amp; Mobile</th>
                  <th className="px-4 py-3">City / Address</th>
                  <th className="px-4 py-3 text-center">Bookings</th>
                  <th className="px-4 py-3 text-right">Total Paid</th>
                  <th className="px-4 py-3 text-right">Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {customers.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => openCustomer(c.id)}
                    className="hover:bg-ivory-50 cursor-pointer transition"
                  >
                    <td className="px-4 py-3 font-bold text-navy-900">
                      {c.customerCode}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-navy-900">{c.fullName}</p>
                      <p className="text-slate-500 flex items-center gap-1">
                        <Phone className="h-3 w-3" /> +91 {c.mobile}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <span className="flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-gold-600" />
                        {c.city || c.address || '-'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center font-semibold">
                      {c.bookingCount}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                      {formatINR(c.totalPaid)}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-amber-700">
                      {formatINR(c.outstandingBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Customer 360 Detail Modal */}
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail ? `${detail.fullName} (${detail.customerCode})` : ''}
        subtitle={detail ? `+91 ${detail.mobile} · ${detail.city || ''}` : ''}
        maxWidth="max-w-4xl"
      >
        {detail && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-ivory-100 border border-ivory-300">
                <p className="text-xs text-slate-500 font-semibold">Total Paid</p>
                <p className="text-xl font-extrabold text-emerald-700 mt-1">
                  {formatINR(detail.totalPaid)}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-ivory-100 border border-ivory-300">
                <p className="text-xs text-slate-500 font-semibold">Outstanding Balance</p>
                <p className="text-xl font-extrabold text-amber-700 mt-1">
                  {formatINR(detail.outstandingBalance)}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-ivory-100 border border-ivory-300">
                <p className="text-xs text-slate-500 font-semibold">Total Bookings</p>
                <p className="text-xl font-extrabold text-navy-900 mt-1">
                  {detail.bookings.length}
                </p>
              </div>
            </div>

            {/* Internal Notes */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-navy-900 flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-gold-600" />
                Internal CRM Notes
              </label>
              <div className="flex gap-2">
                <input
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Preferences, VIP notes, family contacts..."
                  className="flex-1 rounded-xl border border-ivory-300 px-3 py-2 text-xs"
                />
                {hasPermission('customers:manage') && (
                  <Button size="sm" variant="primary" onClick={saveNotes}>
                    Save Note
                  </Button>
                )}
              </div>
            </div>

            {/* Booking History */}
            <div className="space-y-2">
              <h4 className="text-sm font-bold text-navy-900">Booking History</h4>
              <div className="divide-y divide-ivory-200 border border-ivory-300 rounded-xl">
                {detail.bookings.map((b) => (
                  <div
                    key={b.id}
                    className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-navy-900">
                        {b.bookingNumber} · {b.hall.name}
                      </p>
                      <p className="text-slate-500">
                        {b.eventType} · {formatDateDisplay(b.eventDate)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusBadge status={b.status} />
                      <div className="text-right">
                        <p className="font-semibold">{formatINR(b.grandTotal)}</p>
                        <p className="text-amber-700">Due: {formatINR(b.balanceAmount)}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Receipts */}
            <div className="space-y-2">
              <h4 className="text-sm font-bold text-navy-900">Receipts &amp; Transactions</h4>
              <div className="divide-y divide-ivory-200 border border-ivory-300 rounded-xl">
                {detail.payments.map((p) => (
                  <div
                    key={p.id}
                    className="p-3 flex items-center justify-between text-xs"
                  >
                    <div>
                      <p className="font-bold text-navy-900">
                        {p.transactionCode} · {p.booking.bookingNumber}
                      </p>
                      <p className="text-slate-500">
                        {new Date(p.paymentDate).toLocaleDateString('en-IN')} ·{' '}
                        {p.paymentMethod.replace('_', ' ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-emerald-700">
                        {formatINR(p.amount)}
                      </span>
                      {p.receipt && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setReceiptId(p.receipt!.id)}
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          {p.receipt.receiptNumber}
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Add Customer Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add New Customer"
        subtitle="Mobile numbers are validated to prevent duplicate CRM profiles."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Full Name *"
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            />
            <Input
              label="Mobile Number *"
              required
              value={form.mobile}
              onChange={(e) => setForm({ ...form, mobile: e.target.value })}
            />
            <Input
              label="Alternate Mobile"
              value={form.alternateMobile}
              onChange={(e) => setForm({ ...form, alternateMobile: e.target.value })}
            />
            <Input
              label="Email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            <Input
              label="City"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
            <Input
              label="Address"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </div>
          <Input
            label="Internal Notes"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="gold" disabled={saving}>
              {saving ? 'Saving...' : 'Create Customer'}
            </Button>
          </div>
        </form>
      </Modal>

      <ReceiptViewerModal receiptId={receiptId} onClose={() => setReceiptId(null)} />
    </div>
  );
}
