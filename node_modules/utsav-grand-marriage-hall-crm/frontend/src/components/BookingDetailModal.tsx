import { useEffect, useState } from 'react';
import {
  Calendar,
  Building2,
  User,
  IndianRupee,
  Boxes,
  CheckCircle2,
  XCircle,
  Receipt,
  Plus,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateDisplay, formatDateRange, formatINR, formatSlotLabel } from '../lib/format';
import {
  Button,
  ConfirmDialog,
  Input,
  Modal,
  Select,
  Skeleton,
  StatusBadge,
} from './ui/Primitives';
import { useToast } from './ui/Toast';
import { useAuth } from '../contexts/AuthContext';
import { ReceiptViewerModal } from './ReceiptViewerModal';

interface BookingDetail {
  id: string;
  bookingNumber: string;
  eventType: string;
  eventTitle?: string;
  brideName?: string;
  groomName?: string;
  eventDate: string;
  endDate?: string;
  slotType: string;
  startTime: string;
  endTime: string;
  totalHours?: number;
  guestCount: number;
  expectedChairs: number;
  expectedTables: number;
  additionalRequirements?: string;
  status: string;
  tentativeExpiresAt?: string | null;
  cancellationReason?: string | null;
  hallRent: number;
  servicesTotal: number;
  decorationCharges: number;
  cateringCharges: number;
  otherCharges: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  grandTotal: number;
  totalPaid: number;
  totalRefunded: number;
  balanceAmount: number;
  customer: {
    id: string;
    customerCode: string;
    fullName: string;
    mobile: string;
    address?: string;
    city?: string;
  };
  hall: { id: string; name: string; location: string; seatingCapacity: number };
  bookingServices: Array<{
    id: string;
    serviceName: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
  }>;
  payments: Array<{
    id: string;
    transactionCode: string;
    transactionType: string;
    amount: number;
    paymentMethod: string;
    paymentDate: string;
    referenceNumber?: string;
    notes?: string;
    receipt?: { id: string; receiptNumber: string } | null;
  }>;
  inventoryAllocations: Array<{
    id: string;
    quantity: number;
    status: string;
    item: { id: string; name: string; category: string };
  }>;
}

export function BookingDetailModal({
  bookingId,
  onClose,
  onUpdated,
}: {
  bookingId: string | null;
  onClose: () => void;
  onUpdated?: () => void;
}) {
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [booking, setBooking] = useState<BookingDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [receiptModalId, setReceiptModalId] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [statusLoading, setStatusLoading] = useState(false);

  // Payment form state
  const [showPayForm, setShowPayForm] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('UPI');
  const [payType, setPayType] = useState<'PAYMENT' | 'REFUND'>('PAYMENT');
  const [payCategory, setPayCategory] = useState<'ADVANCE' | 'FINAL'>('ADVANCE');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payIncludeGst18, setPayIncludeGst18] = useState(false);
  const [payAcRooms, setPayAcRooms] = useState('');
  const [payNonAcRooms, setPayNonAcRooms] = useState('');
  const [payEbUnits, setPayEbUnits] = useState('');
  const [payEbAmount, setPayEbAmount] = useState('');
  const [paySubmitting, setPaySubmitting] = useState(false);

  const loadBooking = async () => {
    if (!bookingId) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ booking: BookingDetail }>(
        `/api/bookings/${bookingId}`
      );
      setBooking(res.booking);
      setPayAmount(
        res.booking.balanceAmount > 0 ? String(res.booking.balanceAmount) : ''
      );
    } catch (err) {
      toast({
        title: 'Failed to load booking',
        description: (err as Error).message,
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (bookingId) {
      setShowPayForm(false);
      loadBooking();
    } else {
      setBooking(null);
    }
  }, [bookingId]);

  const handleStatusChange = async (newStatus: string, reason?: string) => {
    if (!booking) return;
    setStatusLoading(true);
    try {
      await apiFetch(`/api/bookings/${booking.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus, reason }),
      });
      toast({
        title: `Booking ${newStatus.toLowerCase()}`,
        description: `${booking.bookingNumber} updated successfully.`,
        variant: 'success',
      });
      setCancelOpen(false);
      setCancelReason('');
      await loadBooking();
      onUpdated?.();
    } catch (err) {
      toast({
        title: 'Status update blocked',
        description: (err as Error).message,
        variant: 'error',
      });
    } finally {
      setStatusLoading(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!booking) return;
    setPaySubmitting(true);
    try {
      const res = await apiFetch<{ receipt: { id: string; receiptNumber: string } }>(
        '/api/payments',
        {
          method: 'POST',
          body: JSON.stringify({
            bookingId: booking.id,
            amount: Number(payAmount),
            paymentMethod: payMethod,
            transactionType: payType,
            isAdvance: payType === 'PAYMENT' ? payCategory === 'ADVANCE' : false,
            includeGst18:
              payType === 'PAYMENT' && payCategory === 'ADVANCE'
                ? payIncludeGst18
                : false,
            acRooms:
              payType === 'PAYMENT' &&
              payCategory === 'ADVANCE' &&
              Number(payAcRooms) > 0
                ? Number(payAcRooms)
                : undefined,
            nonAcRooms:
              payType === 'PAYMENT' &&
              payCategory === 'ADVANCE' &&
              Number(payNonAcRooms) > 0
                ? Number(payNonAcRooms)
                : undefined,
            ebUnits:
              payType === 'PAYMENT' &&
              payCategory === 'FINAL' &&
              Number(payEbUnits) > 0
                ? Number(payEbUnits)
                : undefined,
            ebAmount:
              payType === 'PAYMENT' &&
              payCategory === 'FINAL' &&
              Number(payEbAmount) > 0
                ? Number(payEbAmount)
                : undefined,
            referenceNumber: payRef || undefined,
            notes: payNotes || undefined,
          }),
        }
      );
      toast({
        title: `${payType === 'REFUND' ? 'Refund' : 'Payment'} recorded`,
        description: `Receipt ${res.receipt.receiptNumber} generated.`,
        variant: 'success',
      });
      setShowPayForm(false);
      setPayIncludeGst18(false);
      setPayAcRooms('');
      setPayNonAcRooms('');
      setPayEbUnits('');
      setPayEbAmount('');
      setPayRef('');
      setPayNotes('');
      await loadBooking();
      onUpdated?.();
      setReceiptModalId(res.receipt.id);
    } catch (err) {
      toast({
        title: 'Payment failed',
        description: (err as Error).message,
        variant: 'error',
      });
    } finally {
      setPaySubmitting(false);
    }
  };

  return (
    <>
      <Modal
        open={Boolean(bookingId)}
        onClose={onClose}
        title={booking ? `${booking.bookingNumber} — ${booking.eventTitle || booking.eventType}` : 'Booking Details'}
        subtitle={
          booking
            ? `${booking.hall.name} · ${formatDateRange(booking.eventDate, booking.endDate)}`
            : undefined
        }
        maxWidth="max-w-4xl"
      >
        {loading || !booking ? (
          <div className="space-y-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-44 w-full" />
          </div>
        ) : (
          <div className="space-y-6">
            {/* Top Status & Quick Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-ivory-100 border border-ivory-300">
              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge status={booking.status} />
                <span className="text-xs text-slate-600">
                  {formatSlotLabel(booking.slotType)} · {booking.startTime}–{booking.endTime} hrs
                  {booking.totalHours ? ` (${booking.totalHours} hrs)` : ''}
                </span>
                {(booking.brideName || booking.groomName) && (
                  <span className="text-xs font-medium text-navy-900">
                    {[
                      booking.brideName && `Bride: ${booking.brideName}`,
                      booking.groomName && `Groom: ${booking.groomName}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                )}
                {booking.status === 'TENTATIVE' && booking.tentativeExpiresAt && (
                  <span className="text-xs font-medium text-amber-700">
                    Expires {new Date(booking.tentativeExpiresAt).toLocaleString('en-IN')}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {hasPermission('bookings:manage') &&
                  (booking.status === 'ENQUIRY' || booking.status === 'TENTATIVE') && (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => handleStatusChange('CONFIRMED')}
                      disabled={statusLoading}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Confirm & Lock Slot
                    </Button>
                  )}
                {hasPermission('bookings:manage') &&
                  booking.status === 'CONFIRMED' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleStatusChange('COMPLETED')}
                      disabled={statusLoading}
                    >
                      Mark Completed
                    </Button>
                  )}
                {hasPermission('bookings:cancel') &&
                  booking.status !== 'CANCELLED' &&
                  booking.status !== 'COMPLETED' && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => setCancelOpen(true)}
                      disabled={statusLoading}
                    >
                      <XCircle className="h-4 w-4" />
                      Cancel Booking
                    </Button>
                  )}
              </div>
            </div>

            {booking.cancellationReason && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                <strong>Cancellation Reason:</strong> {booking.cancellationReason}
              </div>
            )}

            {/* Info Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl border border-ivory-300 bg-white space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-gold-600 uppercase tracking-wider">
                  <User className="h-3.5 w-3.5" /> Customer
                </div>
                <p className="font-bold text-navy-900">{booking.customer.fullName}</p>
                <p className="text-xs text-slate-600">+91 {booking.customer.mobile}</p>
                {booking.customer.city && (
                  <p className="text-xs text-slate-500">{booking.customer.city}</p>
                )}
              </div>

              <div className="p-4 rounded-2xl border border-ivory-300 bg-white space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-gold-600 uppercase tracking-wider">
                  <Building2 className="h-3.5 w-3.5" /> Venue & Guests
                </div>
                <p className="font-bold text-navy-900">{booking.hall.name}</p>
                <p className="text-xs text-slate-600">
                  {booking.eventType} · {booking.guestCount} Guests
                </p>
                <p className="text-xs text-slate-500">
                  Expected: {booking.expectedChairs} Chairs, {booking.expectedTables} Tables
                </p>
              </div>

              <div className="p-4 rounded-2xl border border-ivory-300 bg-navy-900 text-white space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-gold-400 uppercase tracking-wider">
                  <IndianRupee className="h-3.5 w-3.5" /> Financial Summary
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">Grand Total</span>
                  <span className="font-bold">{formatINR(booking.grandTotal)}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">Total Paid</span>
                  <span className="font-bold text-emerald-400">
                    {formatINR(booking.totalPaid)}
                  </span>
                </div>
                <div className="flex justify-between text-sm pt-1 border-t border-white/10">
                  <span className="text-gold-400 font-semibold">Balance</span>
                  <span className="font-bold text-amber-300">
                    {formatINR(booking.balanceAmount)}
                  </span>
                </div>
              </div>
            </div>

            {/* Charges + Inventory Row */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-ivory-300 rounded-2xl p-4 space-y-2 text-xs">
                <h4 className="font-bold text-navy-900 text-sm mb-2">
                  Charges Breakdown
                </h4>
                <div className="flex justify-between">
                  <span className="text-slate-600">Hall Rent</span>
                  <span className="font-medium">{formatINR(booking.hallRent)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Services ({booking.bookingServices.length})</span>
                  <span className="font-medium">{formatINR(booking.servicesTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Decoration</span>
                  <span className="font-medium">{formatINR(booking.decorationCharges)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Catering</span>
                  <span className="font-medium">{formatINR(booking.cateringCharges)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Other Charges</span>
                  <span className="font-medium">{formatINR(booking.otherCharges)}</span>
                </div>
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span>- {formatINR(booking.discount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">GST ({booking.taxRate}%)</span>
                  <span className="font-medium">{formatINR(booking.taxAmount)}</span>
                </div>
              </div>

              <div className="border border-ivory-300 rounded-2xl p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-navy-900 text-sm mb-2">
                  <Boxes className="h-4 w-4 text-gold-600" />
                  Allocated Inventory ({booking.inventoryAllocations.length})
                </div>
                {booking.inventoryAllocations.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">
                    No inventory items allocated to this event.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-44 overflow-y-auto">
                    {booking.inventoryAllocations.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between text-xs p-2 rounded-xl bg-ivory-50 border border-ivory-200"
                      >
                        <div>
                          <p className="font-semibold text-navy-900">{a.item.name}</p>
                          <p className="text-[11px] text-slate-500">
                            Status: {a.status}
                          </p>
                        </div>
                        <span className="font-bold text-navy-900 px-2.5 py-1 rounded-lg bg-white border border-ivory-300">
                          {a.quantity} units
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Payments & Receipts History */}
            <div className="border border-ivory-300 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-navy-900 text-sm flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-gold-600" />
                  Payment Ledger & Receipts
                </h4>
                {hasPermission('payments:record') && (
                  <Button
                    size="sm"
                    variant="gold"
                    onClick={() => {
                      setPayType(
                        booking.status === 'CANCELLED' ? 'REFUND' : 'PAYMENT'
                      );
                      if (booking.totalPaid > 0) {
                        setPayCategory('FINAL');
                      } else {
                        setPayCategory('ADVANCE');
                      }
                      setShowPayForm((s) => !s);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {booking.status === 'CANCELLED'
                      ? 'Record Refund'
                      : 'Record Payment'}
                  </Button>
                )}
              </div>

              {showPayForm && (
                <form
                  onSubmit={handleRecordPayment}
                  className="p-4 rounded-xl bg-ivory-100 border border-ivory-300 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
                >
                  {payType === 'PAYMENT' && (
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-semibold text-navy-900 mb-1.5">
                        Payment Type (Only 2 Bills)
                      </label>
                      <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-white border border-ivory-300">
                        <button
                          type="button"
                          onClick={() => {
                            setPayCategory('ADVANCE');
                            setPayEbUnits('');
                            setPayEbAmount('');
                          }}
                          className={`py-2 px-3 rounded-lg text-xs font-bold transition ${
                            payCategory === 'ADVANCE'
                              ? 'bg-navy-900 text-white shadow-sm'
                              : 'text-slate-600 hover:text-navy-900'
                          }`}
                        >
                          1. Advance (GST + Rooms)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPayCategory('FINAL');
                            setPayIncludeGst18(false);
                            setPayAcRooms('');
                            setPayNonAcRooms('');
                          }}
                          className={`py-2 px-3 rounded-lg text-xs font-bold transition ${
                            payCategory === 'FINAL'
                              ? 'bg-navy-900 text-white shadow-sm'
                              : 'text-slate-600 hover:text-navy-900'
                          }`}
                        >
                          2. Final Payment (EB Bill)
                        </button>
                      </div>
                    </div>
                  )}
                  <Input
                    label="Amount (₹)"
                    type="number"
                    step="0.01"
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                  />
                  <Select
                    label="Method"
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                  >
                    <option value="UPI">UPI</option>
                    <option value="CASH">Cash</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="CARD">Card</option>
                    <option value="CHEQUE">Cheque</option>
                  </Select>
                  <Input
                    label="Reference / UTR"
                    placeholder="Optional"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                  />
                  {payType === 'PAYMENT' && payCategory === 'ADVANCE' && (
                    <div className="sm:col-span-4 space-y-2.5 pt-2 border-t border-ivory-200">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs font-semibold text-navy-900 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={payIncludeGst18}
                            onChange={(e) => setPayIncludeGst18(e.target.checked)}
                            className="h-4 w-4 rounded border-slate-300 text-gold-600 focus:ring-gold-500"
                          />
                          Add 18% GST
                        </label>
                        {payIncludeGst18 && Number(payAmount) > 0 && (
                          <span className="text-xs text-slate-700">
                            Base: <strong>{formatINR(Number(payAmount))}</strong> + 18% GST:{' '}
                            <strong>{formatINR(Math.round(Number(payAmount) * 18) / 100)}</strong> ={' '}
                            <strong className="text-navy-900">
                              {formatINR(Math.round(Number(payAmount) * 118) / 100)}
                            </strong>
                          </span>
                        )}
                      </div>
                      <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200 space-y-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-navy-900 block">
                          Rooms Allotted to Client
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <Input
                            label="AC Rooms Allotted"
                            type="number"
                            min="0"
                            step="1"
                            placeholder="e.g. 2"
                            value={payAcRooms}
                            onChange={(e) => setPayAcRooms(e.target.value)}
                          />
                          <Input
                            label="Non-AC Rooms Allotted"
                            type="number"
                            min="0"
                            step="1"
                            placeholder="e.g. 4"
                            value={payNonAcRooms}
                            onChange={(e) => setPayNonAcRooms(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                  {payType === 'PAYMENT' && payCategory === 'FINAL' && (
                    <div className="sm:col-span-4 p-3 rounded-xl bg-amber-50/80 border border-amber-200 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-navy-900">
                          EB (Electricity Bill) Charges
                        </span>
                        {(Number(payAmount) > 0 || Number(payEbAmount) > 0) && (
                          <span className="text-xs text-slate-700">
                            Booking: <strong>{formatINR(Number(payAmount || 0))}</strong> + EB:{' '}
                            <strong>{formatINR(Number(payEbAmount || 0))}</strong> = Total:{' '}
                            <strong className="text-navy-900">
                              {formatINR(Number(payAmount || 0) + Number(payEbAmount || 0))}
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
                          value={payEbUnits}
                          onChange={(e) => setPayEbUnits(e.target.value)}
                        />
                        <Input
                          label="EB Payment (₹)"
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="e.g. 1500"
                          value={payEbAmount}
                          onChange={(e) => setPayEbAmount(e.target.value)}
                        />
                      </div>
                    </div>
                  )}
                  <div className="sm:col-span-4 flex justify-end">
                    <Button type="submit" disabled={paySubmitting}>
                      {paySubmitting ? 'Saving...' : 'Save & Issue Receipt'}
                    </Button>
                  </div>
                </form>
              )}

              {booking.payments.length === 0 ? (
                <p className="text-xs text-slate-500 py-3">
                  No payments recorded yet for this booking.
                </p>
              ) : (
                <div className="divide-y divide-ivory-200">
                  {booking.payments.map((p) => (
                    <div
                      key={p.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-navy-900">
                            {p.transactionCode}
                          </span>
                          <StatusBadge status={p.transactionType} />
                          <span className="text-slate-500">
                            {p.paymentMethod.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="text-slate-500 mt-0.5">
                          {new Date(p.paymentDate).toLocaleString('en-IN')}
                          {p.referenceNumber ? ` · Ref: ${p.referenceNumber}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span
                          className={`font-bold text-sm ${
                            p.transactionType === 'REFUND'
                              ? 'text-rose-600'
                              : 'text-emerald-700'
                          }`}
                        >
                          {p.transactionType === 'REFUND' ? '-' : '+'}
                          {formatINR(p.amount)}
                        </span>
                        {p.receipt && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setReceiptModalId(p.receipt!.id)}
                          >
                            <Receipt className="h-3.5 w-3.5" />
                            {p.receipt.receiptNumber}
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={() => handleStatusChange('CANCELLED', cancelReason)}
        title="Cancel Booking & Release Slot?"
        description="Cancelling will immediately release the hall time slot and return any allocated inventory to stock. Existing payment records are preserved."
        confirmLabel="Confirm Cancellation"
        danger
        loading={statusLoading}
      >
        <Input
          label="Cancellation Reason"
          placeholder="e.g., Customer requested date change"
          value={cancelReason}
          onChange={(e) => setCancelReason(e.target.value)}
        />
      </ConfirmDialog>

      <ReceiptViewerModal
        receiptId={receiptModalId}
        onClose={() => setReceiptModalId(null)}
      />
    </>
  );
}
