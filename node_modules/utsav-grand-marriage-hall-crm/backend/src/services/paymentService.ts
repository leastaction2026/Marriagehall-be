import mongoose from 'mongoose';
import {
  BookingModel,
  BusinessSettingsModel,
  CustomerModel,
  HallModel,
  PaymentMethod,
  PaymentModel,
  ReceiptModel,
  TransactionType,
} from '../models';
import { round2, toDecimal128, toNumber } from '../lib/money';
import { generateReceiptNumber, generateTransactionCode } from '../lib/codes';
import { recordAudit } from '../lib/audit';
import { AuthUser } from '../middleware/auth';
import { AppError } from './bookingService';

export interface RecordPaymentInput {
  bookingId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  transactionType?: TransactionType;
  paymentDate?: string;
  referenceNumber?: string;
  isAdvance?: boolean;
  includeGst18?: boolean;
  acRooms?: number;
  nonAcRooms?: number;
  ebUnits?: number;
  ebAmount?: number;
  notes?: string;
}

export async function recordPaymentTransaction(
  input: RecordPaymentInput,
  user?: AuthUser
) {
  const txType: TransactionType = input.transactionType ?? 'PAYMENT';
  const amountNum = round2(input.amount);

  if (amountNum <= 0) {
    throw new AppError('Payment amount must be greater than zero', 400);
  }

  const session = await mongoose.startSession();
  try {
    let output: {
      payment: Record<string, unknown>;
      receipt: Record<string, unknown>;
      booking: Record<string, unknown>;
    } | null = null;

    await session.withTransaction(async () => {
      const booking = await BookingModel.findById(input.bookingId).session(session);
      if (!booking) throw new AppError('Booking not found', 404);

      const [customer, hall, settings] = await Promise.all([
        CustomerModel.findById(booking.customerId).session(session),
        HallModel.findById(booking.hallId).session(session),
        BusinessSettingsModel.findById('default').session(session),
      ]);

      if (!customer || !hall) {
        throw new AppError('Booking customer or hall missing', 404);
      }

      const currentPaid = toNumber(booking.totalPaid);
      const currentRefunded = toNumber(booking.totalRefunded);
      let grandTotal = toNumber(booking.grandTotal);
      let effectiveAmount = amountNum;
      let effectiveNotes = input.notes;
      const ebUnitsVal =
        txType === 'PAYMENT' && input.ebUnits && input.ebUnits > 0
          ? round2(input.ebUnits)
          : 0;
      const ebAmountVal =
        txType === 'PAYMENT' && input.ebAmount && input.ebAmount > 0
          ? round2(input.ebAmount)
          : 0;
      const acRoomsVal =
        txType === 'PAYMENT' && input.acRooms && input.acRooms > 0
          ? Math.floor(input.acRooms)
          : 0;
      const nonAcRoomsVal =
        txType === 'PAYMENT' && input.nonAcRooms && input.nonAcRooms > 0
          ? Math.floor(input.nonAcRooms)
          : 0;

      if (txType === 'PAYMENT' && (acRoomsVal > 0 || nonAcRoomsVal > 0)) {
        const roomParts: string[] = [];
        if (acRoomsVal > 0) roomParts.push(`${acRoomsVal} AC`);
        if (nonAcRoomsVal > 0) roomParts.push(`${nonAcRoomsVal} Non-AC`);
        const roomNote = `Rooms Allotted: ${roomParts.join(', ')}`;
        effectiveNotes = effectiveNotes ? `${effectiveNotes} · ${roomNote}` : roomNote;
      }

      if (txType === 'PAYMENT' && input.includeGst18) {
        const gstAmount = round2(amountNum * 0.18);
        effectiveAmount = round2(effectiveAmount + gstAmount);
        grandTotal = round2(grandTotal + gstAmount);
        booking.taxAmount = toDecimal128(round2(toNumber(booking.taxAmount) + gstAmount));
        booking.grandTotal = toDecimal128(grandTotal);
        const gstNote = `Incl. 18% GST (₹${gstAmount.toFixed(2)} on ₹${amountNum.toFixed(2)})`;
        effectiveNotes = effectiveNotes ? `${effectiveNotes} · ${gstNote}` : gstNote;
      }

      if (txType === 'PAYMENT' && ebAmountVal > 0) {
        effectiveAmount = round2(effectiveAmount + ebAmountVal);
        grandTotal = round2(grandTotal + ebAmountVal);
        booking.otherCharges = toDecimal128(
          round2(toNumber(booking.otherCharges) + ebAmountVal)
        );
        booking.grandTotal = toDecimal128(grandTotal);
        const ebNote =
          ebUnitsVal > 0
            ? `EB: ${ebUnitsVal} units (₹${ebAmountVal.toFixed(2)})`
            : `EB Charges: ₹${ebAmountVal.toFixed(2)}`;
        effectiveNotes = effectiveNotes ? `${effectiveNotes} · ${ebNote}` : ebNote;
      }

      let newTotalPaid = currentPaid;
      let newTotalRefunded = currentRefunded;

      if (txType === 'PAYMENT') {
        if (booking.status === 'CANCELLED') {
          throw new AppError(
            'Cannot collect new payments on a cancelled booking',
            400
          );
        }
        const existingPayments = await PaymentModel.find({
          bookingId: booking._id,
          transactionType: 'PAYMENT',
        })
          .select('isAdvance')
          .session(session);
        const hasAdvance = existingPayments.some((p) => Boolean(p.isAdvance));
        const hasFinal = existingPayments.some((p) => !p.isAdvance);
        if (input.isAdvance && hasAdvance) {
          throw new AppError(
            'Advance payment has already been recorded for this booking. Please record the Final Payment.',
            400
          );
        }
        if (!input.isAdvance && hasFinal) {
          throw new AppError(
            'Final payment has already been recorded for this booking.',
            400
          );
        }
        const remaining = round2(grandTotal - currentPaid);
        if (effectiveAmount > remaining) {
          throw new AppError(
            `Payment amount (${effectiveAmount}) exceeds remaining balance (${remaining})`,
            400
          );
        }
        newTotalPaid = round2(currentPaid + effectiveAmount);
      } else {
        const netPaid = round2(currentPaid - currentRefunded);
        if (effectiveAmount > netPaid) {
          throw new AppError(
            `Refund amount (${effectiveAmount}) exceeds refundable net paid (${netPaid})`,
            400
          );
        }
        newTotalRefunded = round2(currentRefunded + effectiveAmount);
      }

      const balanceAfter =
        booking.status === 'CANCELLED' ? 0 : round2(grandTotal - newTotalPaid);

      const transactionCode = await generateTransactionCode(session);
      const receiptNumber = await generateReceiptNumber(
        settings?.receiptPrefix ?? 'RCP',
        session
      );

      const [paymentDoc] = await PaymentModel.create(
        [
          {
            transactionCode,
            bookingId: booking._id,
            customerId: booking.customerId,
            transactionType: txType,
            amount: toDecimal128(effectiveAmount),
            paymentMethod: input.paymentMethod,
            paymentDate: input.paymentDate ? new Date(input.paymentDate) : new Date(),
            referenceNumber: input.referenceNumber,
            isAdvance: Boolean(input.isAdvance),
            acRooms: acRoomsVal,
            nonAcRooms: nonAcRoomsVal,
            ebUnits: ebUnitsVal,
            ebAmount: toDecimal128(ebAmountVal),
            notes: effectiveNotes,
            recordedById: user?.id || null,
          },
        ],
        { session }
      );

      const [receiptDoc] = await ReceiptModel.create(
        [
          {
            receiptNumber,
            paymentId: paymentDoc._id,
            bookingId: booking._id,
            amountPaid: toDecimal128(effectiveAmount),
            balanceAfter: toDecimal128(balanceAfter),
            isFinalSettlement: txType === 'PAYMENT' && balanceAfter === 0,
            customerNameSnap: customer.fullName,
            customerMobileSnap: customer.mobile,
            hallNameSnap: hall.name,
            eventDateSnap: booking.eventDate,
            acRooms: acRoomsVal,
            nonAcRooms: nonAcRoomsVal,
            ebUnits: ebUnitsVal,
            ebAmount: toDecimal128(ebAmountVal),
            notes: effectiveNotes,
          },
        ],
        { session }
      );

      booking.totalPaid = toDecimal128(newTotalPaid);
      booking.totalRefunded = toDecimal128(newTotalRefunded);
      if (booking.status !== 'CANCELLED') {
        booking.balanceAmount = toDecimal128(balanceAfter);
      }
      await booking.save({ session });

      await recordAudit(
        {
          userId: user?.id,
          userName: user?.name,
          userRole: user?.roleCode,
          action: txType === 'REFUND' ? 'REFUND_RECORDED' : 'PAYMENT_RECORDED',
          entityType: 'Payment',
          entityId: paymentDoc._id.toString(),
          summary: `Recorded ${txType.toLowerCase()} ${transactionCode} of INR ${amountNum} via ${input.paymentMethod} for ${booking.bookingNumber} (Receipt ${receiptNumber})`,
          metadata: {
            bookingNumber: booking.bookingNumber,
            receiptNumber,
            amount: amountNum,
            balanceAfter,
          },
        },
        session
      );

      output = {
        payment: paymentDoc.toJSON() as Record<string, unknown>,
        receipt: receiptDoc.toJSON() as Record<string, unknown>,
        booking: booking.toJSON() as Record<string, unknown>,
      };
    });

    return output!;
  } finally {
    await session.endSession();
  }
}
