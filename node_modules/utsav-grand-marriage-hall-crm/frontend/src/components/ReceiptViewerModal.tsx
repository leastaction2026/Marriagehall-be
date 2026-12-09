import { useEffect, useState } from 'react';
import { Download, Printer, MessageCircle, FileText } from 'lucide-react';
import { apiFetch, buildAuthDownloadUrl } from '../lib/api';
import { formatDateDisplay, formatDateRange, formatINR } from '../lib/format';
import { Button, Modal, Skeleton } from './ui/Primitives';

interface ReceiptDetail {
  receipt: {
    id: string;
    receiptNumber: string;
    issuedAt: string;
    amountPaid: number;
    balanceAfter: number;
    isFinalSettlement: boolean;
    customerNameSnap: string;
    customerMobileSnap: string;
    hallNameSnap: string;
    eventDateSnap: string;
    acRooms?: number;
    nonAcRooms?: number;
    ebUnits?: number;
    ebAmount?: number;
    notes?: string;
    payment: {
      transactionCode: string;
      transactionType: string;
      paymentMethod: string;
      referenceNumber?: string;
      isAdvance: boolean;
    };
    booking: {
      bookingNumber: string;
      eventType: string;
      slotType: string;
      eventDate?: string;
      endDate?: string;
      startTime?: string;
      endTime?: string;
      totalHours?: number;
      brideName?: string;
      groomName?: string;
      hallRent: number;
      servicesTotal: number;
      decorationCharges: number;
      cateringCharges: number;
      otherCharges: number;
      discount: number;
      taxAmount: number;
      grandTotal: number;
      totalPaid: number;
      balanceAmount: number;
    };
  };
  settings: {
    businessName: string;
    address: string;
    phone: string;
    email: string;
    gstin: string;
    paymentTerms: string;
    receiptFooter: string;
  };
}

const BILL_NOTES = [
  'Cancellation: No cancellation, no refund.',
  'Date and timing change not allowed.',
  'Cancellation from the owner side will be done before 30 days of the legal notice.',
  'We have separate contractors for decoration, lights, sound system, etc.; outsiders will not be allowed.',
  'Separate set of rules provided along with the bill shall be adhered strictly.',
];

export function ReceiptViewerModal({
  receiptId,
  onClose,
}: {
  receiptId: string | null;
  onClose: () => void;
}) {
  const [data, setData] = useState<ReceiptDetail | null>(null);
  const [format, setFormat] = useState<'a4' | 'thermal'>('a4');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!receiptId) {
      setData(null);
      return;
    }
    setLoading(true);
    apiFetch<ReceiptDetail>(`/api/payments/receipts/${receiptId}`)
      .then(setData)
      .finally(() => setLoading(false));
  }, [receiptId]);

  const handleWhatsapp = async () => {
    if (!receiptId) return;
    const res = await apiFetch<{ whatsappUrl: string }>(
      `/api/payments/receipts/${receiptId}/whatsapp`
    );
    window.open(res.whatsappUrl, '_blank', 'noopener,noreferrer');
  };

  const handleDownloadPdf = () => {
    if (!receiptId) return;
    window.open(
      buildAuthDownloadUrl(`/api/payments/receipts/${receiptId}/pdf?format=${format}`),
      '_blank'
    );
  };

  return (
    <Modal
      open={Boolean(receiptId)}
      onClose={onClose}
      title={data ? `Receipt ${data.receipt.receiptNumber}` : 'Receipt Preview'}
      subtitle="Printable A4 & 80mm Thermal Receipt"
      maxWidth="max-w-3xl"
    >
      {loading || !data ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : (
        <div className="space-y-4">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-ivory-200 no-print">
            <div className="flex items-center gap-1.5 bg-ivory-100 p-1 rounded-xl border border-ivory-300">
              <button
                onClick={() => setFormat('a4')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
                  format === 'a4'
                    ? 'bg-navy-900 text-white'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                <FileText className="h-3.5 w-3.5 inline mr-1" />
                A4 Format
              </button>
              <button
                onClick={() => setFormat('thermal')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
                  format === 'thermal'
                    ? 'bg-navy-900 text-white'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                80mm Thermal
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                Print
              </Button>
              <Button variant="primary" size="sm" onClick={handleDownloadPdf}>
                <Download className="h-4 w-4" />
                Download PDF
              </Button>
              <Button
                variant="gold"
                size="sm"
                onClick={handleWhatsapp}
              >
                <MessageCircle className="h-4 w-4" />
                Share WhatsApp
              </Button>
            </div>
          </div>

          {/* Printable Preview */}
          {format === 'thermal' ? (
            <div className="mx-auto w-[310px] border border-dashed border-slate-400 rounded-xl p-5 bg-white font-mono text-xs text-slate-900 space-y-2.5">
              <div className="text-center border-b border-dashed border-slate-300 pb-2">
                <p className="font-bold text-sm">{data.settings.businessName}</p>
                <p className="text-[10px] text-slate-600">{data.settings.address}</p>
                <p className="text-[10px] text-slate-600">
                  Ph: {data.settings.phone} | GSTIN: {data.settings.gstin}
                </p>
              </div>
              <p className="text-center font-bold tracking-wider">
                {data.receipt.payment.transactionType === 'REFUND'
                  ? 'REFUND VOUCHER'
                  : data.receipt.isFinalSettlement
                    ? 'FINAL SETTLEMENT RECEIPT'
                    : 'PAYMENT RECEIPT'}
              </p>
              <div className="space-y-1 border-b border-dashed border-slate-300 pb-2">
                <div className="flex justify-between">
                  <span>Receipt:</span>
                  <span className="font-bold">{data.receipt.receiptNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span>Booking:</span>
                  <span>{data.receipt.booking.bookingNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span>Customer:</span>
                  <span>{data.receipt.customerNameSnap}</span>
                </div>
                {data.receipt.booking.brideName && (
                  <div className="flex justify-between">
                    <span>Bride:</span>
                    <span>{data.receipt.booking.brideName}</span>
                  </div>
                )}
                {data.receipt.booking.groomName && (
                  <div className="flex justify-between">
                    <span>Groom:</span>
                    <span>{data.receipt.booking.groomName}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Hall:</span>
                  <span>{data.receipt.hallNameSnap}</span>
                </div>
                <div className="flex justify-between">
                  <span>Event Dates:</span>
                  <span>
                    {formatDateRange(
                      data.receipt.booking.eventDate || data.receipt.eventDateSnap,
                      data.receipt.booking.endDate
                    )}
                  </span>
                </div>
                {data.receipt.booking.startTime && data.receipt.booking.endTime && (
                  <div className="flex justify-between">
                    <span>Timing (24h):</span>
                    <span>
                      {data.receipt.booking.startTime}–{data.receipt.booking.endTime} (
                      {data.receipt.booking.totalHours ?? 0}h)
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Mode:</span>
                  <span>{data.receipt.payment.paymentMethod.replace('_', ' ')}</span>
                </div>
                {Boolean((data.receipt.acRooms ?? 0) > 0 || (data.receipt.nonAcRooms ?? 0) > 0) && (
                  <div className="flex justify-between">
                    <span>Rooms:</span>
                    <span>
                      {data.receipt.acRooms ?? 0} AC, {data.receipt.nonAcRooms ?? 0} Non-AC
                    </span>
                  </div>
                )}
              </div>
              <div className="space-y-1">
                {Boolean(data.receipt.ebAmount && data.receipt.ebAmount > 0) && (
                  <div className="flex justify-between">
                    <span>
                      EB ({data.receipt.ebUnits ?? 0} units):
                    </span>
                    <span>{formatINR(data.receipt.ebAmount!)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Grand Total:</span>
                  <span>{formatINR(data.receipt.booking.grandTotal)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm">
                  <span>Paid Now:</span>
                  <span>{formatINR(data.receipt.amountPaid)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Balance Due:</span>
                  <span className="font-bold">{formatINR(data.receipt.balanceAfter)}</span>
                </div>
              </div>
              <div className="pt-2 border-t border-dashed border-slate-300 text-[9.5px] text-slate-700 space-y-0.5">
                <p className="font-bold">NOTE:</p>
                {BILL_NOTES.map((note, idx) => (
                  <p key={idx}>• {note}</p>
                ))}
              </div>
              <p className="text-center text-[10px] text-slate-500 pt-2 border-t border-dashed border-slate-300">
                {data.settings.receiptFooter}
              </p>
            </div>
          ) : (
            <div className="border border-ivory-300 rounded-2xl overflow-hidden bg-white">
              <div className="bg-navy-900 text-white p-6 flex flex-wrap justify-between gap-4 border-b-4 border-gold-500">
                <div>
                  <h2 className="text-lg font-bold text-gold-400">
                    {data.settings.businessName}
                  </h2>
                  <p className="text-xs text-slate-300 mt-1 max-w-sm">
                    {data.settings.address}
                  </p>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {data.settings.phone} · GSTIN: {data.settings.gstin}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs uppercase tracking-widest text-slate-300">
                    {data.receipt.payment.transactionType === 'REFUND'
                      ? 'Refund Voucher'
                      : data.receipt.isFinalSettlement
                        ? 'Final Settlement Receipt'
                        : 'Payment Receipt'}
                  </p>
                  <p className="text-xl font-bold text-gold-400 mt-0.5">
                    {data.receipt.receiptNumber}
                  </p>
                  <p className="text-xs text-slate-300 mt-1">
                    Issued: {new Date(data.receipt.issuedAt).toLocaleString('en-IN')}
                  </p>
                </div>
              </div>

              <div className="p-6 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-ivory-100 border border-ivory-300">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Customer Details
                    </p>
                    <p className="text-sm font-bold text-navy-900 mt-1">
                      {data.receipt.customerNameSnap}
                    </p>
                    <p className="text-xs text-slate-600">
                      Mobile: +91 {data.receipt.customerMobileSnap}
                    </p>
                    <p className="text-xs text-slate-600">
                      Booking: {data.receipt.booking.bookingNumber} ({data.receipt.booking.eventType})
                    </p>
                    {(data.receipt.booking.brideName || data.receipt.booking.groomName) && (
                      <p className="text-xs text-slate-700 font-medium mt-0.5">
                        {[
                          data.receipt.booking.brideName && `Bride: ${data.receipt.booking.brideName}`,
                          data.receipt.booking.groomName && `Groom: ${data.receipt.booking.groomName}`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                  <div className="p-4 rounded-xl bg-ivory-100 border border-ivory-300">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Event & Transaction
                    </p>
                    <p className="text-sm font-bold text-navy-900 mt-1">
                      {data.receipt.hallNameSnap}
                    </p>
                    <p className="text-xs text-slate-600">
                      Dates:{' '}
                      {formatDateRange(
                        data.receipt.booking.eventDate || data.receipt.eventDateSnap,
                        data.receipt.booking.endDate
                      )}
                    </p>
                    <p className="text-xs text-slate-600">
                      Timing (24h):{' '}
                      {data.receipt.booking.startTime && data.receipt.booking.endTime
                        ? `${data.receipt.booking.startTime} – ${data.receipt.booking.endTime} hrs (${data.receipt.booking.totalHours ?? 0} hrs)`
                        : data.receipt.booking.slotType.replace('_', ' ')}
                    </p>
                    <p className="text-xs text-slate-600">
                      Mode: {data.receipt.payment.paymentMethod.replace('_', ' ')} · Txn{' '}
                      {data.receipt.payment.transactionCode}
                    </p>
                    {Boolean((data.receipt.acRooms ?? 0) > 0 || (data.receipt.nonAcRooms ?? 0) > 0) && (
                      <p className="text-xs text-navy-900 font-semibold mt-1">
                        Rooms Allotted: {data.receipt.acRooms ?? 0} AC ·{' '}
                        {data.receipt.nonAcRooms ?? 0} Non-AC
                      </p>
                    )}
                  </div>
                </div>

                <div className="border border-ivory-300 rounded-xl overflow-hidden text-xs">
                  <div className="bg-navy-900 text-white px-4 py-2.5 flex justify-between font-semibold">
                    <span>Billing Breakdown</span>
                    <span>Amount (₹)</span>
                  </div>
                  <div className="divide-y divide-ivory-200">
                    <div className="px-4 py-2 flex justify-between">
                      <span>Hall Rental</span>
                      <span>{formatINR(data.receipt.booking.hallRent)}</span>
                    </div>
                    <div className="px-4 py-2 flex justify-between">
                      <span>Additional Services</span>
                      <span>{formatINR(data.receipt.booking.servicesTotal)}</span>
                    </div>
                    <div className="px-4 py-2 flex justify-between">
                      <span>Decoration & Catering</span>
                      <span>
                        {formatINR(
                          data.receipt.booking.decorationCharges +
                            data.receipt.booking.cateringCharges +
                            data.receipt.booking.otherCharges
                        )}
                      </span>
                    </div>
                    {data.receipt.booking.discount > 0 && (
                      <div className="px-4 py-2 flex justify-between text-emerald-700">
                        <span>Discount</span>
                        <span>- {formatINR(data.receipt.booking.discount)}</span>
                      </div>
                    )}
                    <div className="px-4 py-2 flex justify-between">
                      <span>GST / Tax</span>
                      <span>{formatINR(data.receipt.booking.taxAmount)}</span>
                    </div>
                    {Boolean(data.receipt.ebAmount && data.receipt.ebAmount > 0) && (
                      <div className="px-4 py-2 flex justify-between bg-amber-50/60">
                        <span>
                          EB Charges ({data.receipt.ebUnits ?? 0} units)
                        </span>
                        <span>{formatINR(data.receipt.ebAmount!)}</span>
                      </div>
                    )}
                    <div className="px-4 py-2.5 flex justify-between font-bold bg-ivory-100 text-navy-900">
                      <span>Grand Total</span>
                      <span>{formatINR(data.receipt.booking.grandTotal)}</span>
                    </div>
                  </div>
                </div>

                <div className="p-5 rounded-xl bg-navy-900 text-white flex flex-wrap items-center justify-between gap-4 border border-gold-500">
                  <div>
                    <p className="text-xs uppercase tracking-wider text-gold-400 font-semibold">
                      {data.receipt.payment.transactionType === 'REFUND'
                        ? 'Refund Issued'
                        : 'Amount Paid in This Receipt'}
                    </p>
                    <p className="text-2xl font-bold mt-0.5">
                      {formatINR(data.receipt.amountPaid)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-300">
                      Cumulative Paid: {formatINR(data.receipt.booking.totalPaid)}
                    </p>
                    <p
                      className={`text-sm font-bold mt-1 ${
                        data.receipt.balanceAfter === 0
                          ? 'text-emerald-400'
                          : 'text-amber-300'
                      }`}
                    >
                      {data.receipt.balanceAfter === 0
                        ? 'SETTLED IN FULL (₹0.00)'
                        : `Remaining Balance: ${formatINR(data.receipt.balanceAfter)}`}
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-ivory-100 border border-ivory-300 text-xs text-slate-700 space-y-1">
                  <p className="font-bold text-navy-900 uppercase tracking-wider text-[11px]">
                    Note / Terms &amp; Conditions
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                    {BILL_NOTES.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                </div>

                <p className="text-[11px] text-slate-500 text-center pt-2">
                  {data.settings.receiptFooter}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
