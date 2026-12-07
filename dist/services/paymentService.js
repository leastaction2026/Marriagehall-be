"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.recordPaymentTransaction = recordPaymentTransaction;
const mongoose_1 = __importDefault(require("mongoose"));
const models_1 = require("../models");
const money_1 = require("../lib/money");
const codes_1 = require("../lib/codes");
const audit_1 = require("../lib/audit");
const bookingService_1 = require("./bookingService");
async function recordPaymentTransaction(input, user) {
    const txType = input.transactionType ?? 'PAYMENT';
    const amountNum = (0, money_1.round2)(input.amount);
    if (amountNum <= 0) {
        throw new bookingService_1.AppError('Payment amount must be greater than zero', 400);
    }
    const session = await mongoose_1.default.startSession();
    try {
        let output = null;
        await session.withTransaction(async () => {
            const booking = await models_1.BookingModel.findById(input.bookingId).session(session);
            if (!booking)
                throw new bookingService_1.AppError('Booking not found', 404);
            const [customer, hall, settings] = await Promise.all([
                models_1.CustomerModel.findById(booking.customerId).session(session),
                models_1.HallModel.findById(booking.hallId).session(session),
                models_1.BusinessSettingsModel.findById('default').session(session),
            ]);
            if (!customer || !hall) {
                throw new bookingService_1.AppError('Booking customer or hall missing', 404);
            }
            const currentPaid = (0, money_1.toNumber)(booking.totalPaid);
            const currentRefunded = (0, money_1.toNumber)(booking.totalRefunded);
            let grandTotal = (0, money_1.toNumber)(booking.grandTotal);
            let effectiveAmount = amountNum;
            let effectiveNotes = input.notes;
            if (txType === 'PAYMENT' && input.includeGst18) {
                const gstAmount = (0, money_1.round2)(amountNum * 0.18);
                effectiveAmount = (0, money_1.round2)(amountNum + gstAmount);
                grandTotal = (0, money_1.round2)(grandTotal + gstAmount);
                booking.taxAmount = (0, money_1.toDecimal128)((0, money_1.round2)((0, money_1.toNumber)(booking.taxAmount) + gstAmount));
                booking.grandTotal = (0, money_1.toDecimal128)(grandTotal);
                const gstNote = `Incl. 18% GST (₹${gstAmount.toFixed(2)} on ₹${amountNum.toFixed(2)})`;
                effectiveNotes = effectiveNotes ? `${effectiveNotes} · ${gstNote}` : gstNote;
            }
            let newTotalPaid = currentPaid;
            let newTotalRefunded = currentRefunded;
            if (txType === 'PAYMENT') {
                if (booking.status === 'CANCELLED') {
                    throw new bookingService_1.AppError('Cannot collect new payments on a cancelled booking', 400);
                }
                const remaining = (0, money_1.round2)(grandTotal - currentPaid);
                if (effectiveAmount > remaining) {
                    throw new bookingService_1.AppError(`Payment amount (${effectiveAmount}) exceeds remaining balance (${remaining})`, 400);
                }
                newTotalPaid = (0, money_1.round2)(currentPaid + effectiveAmount);
            }
            else {
                const netPaid = (0, money_1.round2)(currentPaid - currentRefunded);
                if (effectiveAmount > netPaid) {
                    throw new bookingService_1.AppError(`Refund amount (${effectiveAmount}) exceeds refundable net paid (${netPaid})`, 400);
                }
                newTotalRefunded = (0, money_1.round2)(currentRefunded + effectiveAmount);
            }
            const balanceAfter = booking.status === 'CANCELLED' ? 0 : (0, money_1.round2)(grandTotal - newTotalPaid);
            const transactionCode = await (0, codes_1.generateTransactionCode)(session);
            const receiptNumber = await (0, codes_1.generateReceiptNumber)(settings?.receiptPrefix ?? 'RCP', session);
            const [paymentDoc] = await models_1.PaymentModel.create([
                {
                    transactionCode,
                    bookingId: booking._id,
                    customerId: booking.customerId,
                    transactionType: txType,
                    amount: (0, money_1.toDecimal128)(effectiveAmount),
                    paymentMethod: input.paymentMethod,
                    paymentDate: input.paymentDate ? new Date(input.paymentDate) : new Date(),
                    referenceNumber: input.referenceNumber,
                    isAdvance: Boolean(input.isAdvance),
                    notes: effectiveNotes,
                    recordedById: user?.id || null,
                },
            ], { session });
            const [receiptDoc] = await models_1.ReceiptModel.create([
                {
                    receiptNumber,
                    paymentId: paymentDoc._id,
                    bookingId: booking._id,
                    amountPaid: (0, money_1.toDecimal128)(effectiveAmount),
                    balanceAfter: (0, money_1.toDecimal128)(balanceAfter),
                    isFinalSettlement: txType === 'PAYMENT' && balanceAfter === 0,
                    customerNameSnap: customer.fullName,
                    customerMobileSnap: customer.mobile,
                    hallNameSnap: hall.name,
                    eventDateSnap: booking.eventDate,
                    notes: effectiveNotes,
                },
            ], { session });
            booking.totalPaid = (0, money_1.toDecimal128)(newTotalPaid);
            booking.totalRefunded = (0, money_1.toDecimal128)(newTotalRefunded);
            if (booking.status !== 'CANCELLED') {
                booking.balanceAmount = (0, money_1.toDecimal128)(balanceAfter);
            }
            await booking.save({ session });
            await (0, audit_1.recordAudit)({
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
            }, session);
            output = {
                payment: paymentDoc.toJSON(),
                receipt: receiptDoc.toJSON(),
                booking: booking.toJSON(),
            };
        });
        return output;
    }
    finally {
        await session.endSession();
    }
}
