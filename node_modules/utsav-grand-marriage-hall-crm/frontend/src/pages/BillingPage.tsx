import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ReceiptIndianRupee, Search, Plus, Receipt, FileText } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateDisplay, formatINR } from '../lib/format';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Select,
  Skeleton,
  StatusBadge,
} from '../components/ui/Primitives';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../contexts/AuthContext';
import { ReceiptViewerModal } from '../components/ReceiptViewerModal';

interface PaymentRow {
  id: string;
  transactionCode: string;
  transactionType: string;
  amount: number;
  paymentMethod: string;
  paymentDate: string;
  referenceNumber?: string;
  isAdvance: boolean;
  customer: { id: string; fullName: string; mobile: string };
  booking: {
    id: string;
    bookingNumber: string;
    eventDate: string;
    grandTotal: number;
    balanceAmount: number;
    hall: { name: string };
  };
  receipt?: { id: string; receiptNumber: string; isFinalSettlement: boolean } | null;
}

interface BookingOption {
  id: string;
  bookingNumber: string;
  balanceAmount: number;
  grandTotal: number;
  status: string;
  customer: { fullName: string };
  hall: { name: string };
}

export function BillingPage() {
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [method, setMethod] = useState('');
  const [receiptId, setReceiptId] = useState<string | null>(null);

  const [payOpen, setPayOpen] = useState(false);
  const [bookingsList, setBookingsList] = useState<BookingOption[]>([]);
  const [selectedBookingId, setSelectedBookingId] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [paymentCategory, setPaymentCategory] = useState<'ADVANCE' | 'FINAL'>('ADVANCE');
  const [includeGst18, setIncludeGst18] = useState(false);
  const [acRooms, setAcRooms] = useState('');
  const [nonAcRooms, setNonAcRooms] = useState('');
  const [ebUnits, setEbUnits] = useState('');
  const [ebAmount, setEbAmount] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadPayments = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        ...(search ? { search } : {}),
        ...(method ? { method } : {}),
      });
      const res = await apiFetch<{ payments: PaymentRow[] }>(`/api/payments?${qs}`);
      setPayments(res.payments);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPayments();
  }, [search, method]);

  const openCollectModal = async (preselectBookingId?: string) => {
    const res = await apiFetch<{ bookings: BookingOption[] }>(
      '/api/bookings?pageSize=50'
    );
    const eligible = res.bookings.filter(
      (b) => b.balanceAmount > 0 && b.status !== 'CANCELLED'
    );
    setBookingsList(eligible);
    const target =
      (preselectBookingId && eligible.find((b) => b.id === preselectBookingId)) ||
      eligible[0];
    if (target) {
      setSelectedBookingId(target.id);
      setAmount(target.balanceAmount > 0 ? String(target.balanceAmount) : '');
      setPaymentCategory(
        target.balanceAmount < target.grandTotal ? 'FINAL' : 'ADVANCE'
      );
    }
    setPayOpen(true);
  };

  useEffect(() => {
    const receiptParam = searchParams.get('receiptId');
    const bookingParam = searchParams.get('bookingId');
    const collectParam = searchParams.get('collect');

    if (receiptParam) {
      setReceiptId(receiptParam);
      setSearchParams({}, { replace: true });
    } else if (collectParam === '1' && bookingParam) {
      openCollectModal(bookingParam);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams]);

  const handleRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ receipt: { id: string; receiptNumber: string } }>(
        '/api/payments',
        {
          method: 'POST',
          body: JSON.stringify({
            bookingId: selectedBookingId,
            amount: Number(amount),
            paymentMethod,
            transactionType: 'PAYMENT',
            isAdvance: paymentCategory === 'ADVANCE',
            includeGst18: paymentCategory === 'ADVANCE' ? includeGst18 : false,
            acRooms:
              paymentCategory === 'ADVANCE' && Number(acRooms) > 0
                ? Number(acRooms)
                : undefined,
            nonAcRooms:
              paymentCategory === 'ADVANCE' && Number(nonAcRooms) > 0
                ? Number(nonAcRooms)
                : undefined,
            ebUnits:
              paymentCategory === 'FINAL' && Number(ebUnits) > 0
                ? Number(ebUnits)
                : undefined,
            ebAmount:
              paymentCategory === 'FINAL' && Number(ebAmount) > 0
                ? Number(ebAmount)
                : undefined,
            referenceNumber: referenceNumber || undefined,
            notes: notes || undefined,
          }),
        }
      );
      toast({
        title: `Receipt ${res.receipt.receiptNumber} Issued`,
        variant: 'success',
      });
      setPayOpen(false);
      setIncludeGst18(false);
      setAcRooms('');
      setNonAcRooms('');
      setEbUnits('');
      setEbAmount('');
      setReferenceNumber('');
      setNotes('');
      await loadPayments();
      setReceiptId(res.receipt.id);
    } catch (err) {
      toast({
        title: 'Transaction failed',
        description: (err as Error).message,
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-navy-900">
            Billing, Payments &amp; Receipts
          </h1>
          <p className="text-sm text-slate-500">
            Immutable payment ledger with A4 / 80mm thermal PDF receipts and WhatsApp sharing.
          </p>
        </div>
        {hasPermission('payments:record') && (
          <Button variant="gold" onClick={() => openCollectModal()}>
            <Plus className="h-4 w-4" />
            Record Payment / Settlement
          </Button>
        )}
      </div>

      <Card className="p-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search receipt no, booking ID, customer, UTR..."
            className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-ivory-300 bg-ivory-50 focus:bg-white focus:border-gold-500 focus:outline-none"
          />
        </div>
        <Select
          value={method}
          onChange={(e) => setMethod(e.target.value)}
          className="w-44 text-xs"
        >
          <option value="">All Payment Methods</option>
          <option value="CASH">Cash</option>
          <option value="UPI">UPI</option>
          <option value="BANK_TRANSFER">Bank Transfer</option>
          <option value="CARD">Card</option>
          <option value="CHEQUE">Cheque</option>
        </Select>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : payments.length === 0 ? (
          <EmptyState
            icon={<ReceiptIndianRupee className="h-6 w-6" />}
            title="No payment transactions found"
            description="Record an advance or settlement payment to generate receipts."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-ivory-100 border-b border-ivory-300 font-bold uppercase text-navy-900">
                <tr>
                  <th className="px-4 py-3">Receipt / Txn</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Booking &amp; Hall</th>
                  <th className="px-4 py-3">Method &amp; Ref</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-ivory-50">
                    <td className="px-4 py-3">
                      <p className="font-bold text-navy-900">
                        {p.receipt?.receiptNumber || '-'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {p.transactionCode} ·{' '}
                        {new Date(p.paymentDate).toLocaleDateString('en-IN')}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-navy-900">
                        {p.customer.fullName}
                      </p>
                      <p className="text-slate-500">+91 {p.customer.mobile}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-navy-900">
                        {p.booking.bookingNumber}
                      </p>
                      <p className="text-slate-500">
                        {p.booking.hall.name} · {formatDateDisplay(p.booking.eventDate)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-navy-900">
                        {p.paymentMethod.replace('_', ' ')}
                      </p>
                      {p.referenceNumber && (
                        <p className="text-[11px] text-slate-500">{p.referenceNumber}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={p.transactionType} />
                      {p.receipt?.isFinalSettlement && (
                        <span className="ml-1.5 text-[10px] font-bold text-emerald-700">
                          FINAL
                        </span>
                      )}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-extrabold ${
                        p.transactionType === 'REFUND'
                          ? 'text-rose-600'
                          : 'text-emerald-700'
                      }`}
                    >
                      {p.transactionType === 'REFUND' ? '-' : '+'}
                      {formatINR(p.amount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {p.receipt && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setReceiptId(p.receipt!.id)}
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          View / PDF
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Collect Payment Modal */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Record Payment / Settlement"
        subtitle="Each transaction is recorded immutably and generates a unique receipt."
      >
        <form onSubmit={handleRecord} className="space-y-4">
          <Select
            label="Select Booking *"
            value={selectedBookingId}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedBookingId(id);
              const found = bookingsList.find((b) => b.id === id);
              if (found) {
                if (found.balanceAmount > 0) {
                  setAmount(String(found.balanceAmount));
                }
                setPaymentCategory(
                  found.balanceAmount < found.grandTotal ? 'FINAL' : 'ADVANCE'
                );
              }
            }}
          >
            {bookingsList.map((b) => (
              <option key={b.id} value={b.id}>
                {b.bookingNumber} · {b.customer.fullName} (Due: {formatINR(b.balanceAmount)})
              </option>
            ))}
          </Select>

          <div>
            <label className="block text-xs font-semibold text-navy-900 mb-1.5">
              Payment Type (Only 2 Bills)
            </label>
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-ivory-100 border border-ivory-300">
              <button
                type="button"
                onClick={() => {
                  setPaymentCategory('ADVANCE');
                  setEbUnits('');
                  setEbAmount('');
                }}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition ${
                  paymentCategory === 'ADVANCE'
                    ? 'bg-navy-900 text-white shadow-sm'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                1. Advance (GST + Rooms)
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaymentCategory('FINAL');
                  setIncludeGst18(false);
                  setAcRooms('');
                  setNonAcRooms('');
                }}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition ${
                  paymentCategory === 'FINAL'
                    ? 'bg-navy-900 text-white shadow-sm'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                2. Final Payment (EB Bill)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Amount (₹) *"
              type="number"
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <Select
              label="Payment Method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
            >
              <option value="UPI">UPI</option>
              <option value="CASH">Cash</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="CARD">Card</option>
              <option value="CHEQUE">Cheque</option>
            </Select>
          </div>

          {paymentCategory === 'ADVANCE' ? (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-ivory-100 border border-ivory-300 flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-sm font-semibold text-navy-900 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeGst18}
                    onChange={(e) => setIncludeGst18(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-gold-600 focus:ring-gold-500"
                  />
                  Add 18% GST
                </label>
                {includeGst18 && Number(amount) > 0 && (
                  <div className="text-xs text-slate-700">
                    Base: <strong>{formatINR(Number(amount))}</strong> + 18% GST:{' '}
                    <strong>{formatINR(Math.round(Number(amount) * 18) / 100)}</strong> = Total:{' '}
                    <strong className="text-navy-900">
                      {formatINR(Math.round(Number(amount) * 118) / 100)}
                    </strong>
                  </div>
                )}
              </div>
              <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200 space-y-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-navy-900 block">
                  Rooms Allotted to Client
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="AC Rooms Allotted"
                    type="number"
                    min="0"
                    step="1"
                    placeholder="e.g. 2"
                    value={acRooms}
                    onChange={(e) => setAcRooms(e.target.value)}
                  />
                  <Input
                    label="Non-AC Rooms Allotted"
                    type="number"
                    min="0"
                    step="1"
                    placeholder="e.g. 4"
                    value={nonAcRooms}
                    onChange={(e) => setNonAcRooms(e.target.value)}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-navy-900">
                  EB (Electricity Bill) Charges
                </span>
                {(Number(amount) > 0 || Number(ebAmount) > 0) && (
                  <span className="text-xs text-slate-700">
                    Booking: <strong>{formatINR(Number(amount || 0))}</strong> + EB:{' '}
                    <strong>{formatINR(Number(ebAmount || 0))}</strong> = Total:{' '}
                    <strong className="text-navy-900">
                      {formatINR(Number(amount || 0) + Number(ebAmount || 0))}
                    </strong>
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="EB Units Used"
                  type="number"
                  min="0"
                  step="1"
                  placeholder="e.g. 150"
                  value={ebUnits}
                  onChange={(e) => setEbUnits(e.target.value)}
                />
                <Input
                  label="EB Payment (₹)"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="e.g. 1500"
                  value={ebAmount}
                  onChange={(e) => setEbAmount(e.target.value)}
                />
              </div>
            </div>
          )}

          <Input
            label="Reference / UTR / Cheque No."
            value={referenceNumber}
            onChange={(e) => setReferenceNumber(e.target.value)}
          />
          <Input
            label="Remarks / Notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setPayOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="gold" disabled={saving}>
              <FileText className="h-4 w-4" />
              {saving ? 'Recording...' : 'Save & Generate Receipt'}
            </Button>
          </div>
        </form>
      </Modal>

      <ReceiptViewerModal receiptId={receiptId} onClose={() => setReceiptId(null)} />
    </div>
  );
}
