import { Router } from 'express';
import { z } from 'zod';
import {
  BookingModel,
  BusinessSettingsModel,
  CustomerModel,
  PaymentMethod,
  PaymentModel,
  ReceiptModel,
  TransactionType,
} from '../models';
import { authenticate, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../lib/permissions';
import { formatINR } from '../lib/money';
import { formatDateOnly } from '../lib/slots';
import { recordPaymentTransaction } from '../services/paymentService';
import { buildReceiptPdfBuffer } from '../services/pdfService';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.PAYMENTS_VIEW), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 20)));
    const search = req.query.search ? String(req.query.search).trim() : '';
    const method = req.query.method ? String(req.query.method) : undefined;
    const type = req.query.type ? String(req.query.type) : undefined;

    const filter: Record<string, unknown> = {};
    if (method) filter.paymentMethod = method as PaymentMethod;
    if (type) filter.transactionType = type as TransactionType;

    if (search) {
      const regex = new RegExp(search, 'i');
      const [custs, bks, rcps] = await Promise.all([
        CustomerModel.find({ $or: [{ fullName: regex }, { mobile: regex }] }).select('_id'),
        BookingModel.find({ bookingNumber: regex }).select('_id'),
        ReceiptModel.find({ receiptNumber: regex }).select('paymentId'),
      ]);
      filter.$or = [
        { transactionCode: regex },
        { referenceNumber: regex },
        ...(custs.length ? [{ customerId: { $in: custs.map((c) => c._id) } }] : []),
        ...(bks.length ? [{ bookingId: { $in: bks.map((b) => b._id) } }] : []),
        ...(rcps.length ? [{ _id: { $in: rcps.map((r) => r.paymentId) } }] : []),
      ];
    }

    const [total, payments] = await Promise.all([
      PaymentModel.countDocuments(filter),
      PaymentModel.find(filter)
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .sort({ paymentDate: -1 })
        .populate('customerId', 'fullName mobile')
        .populate({
          path: 'bookingId',
          select: 'bookingNumber eventDate grandTotal balanceAmount status hallId',
          populate: { path: 'hallId', select: 'name' },
        })
        .populate('recordedById', 'name'),
    ]);

    const receipts = await ReceiptModel.find({
      paymentId: { $in: payments.map((p) => p._id) },
    });
    const receiptByPayment = new Map(
      receipts.map((r) => [
        r.paymentId.toString(),
        { ...r.toJSON(), eventDateSnap: formatDateOnly(r.eventDateSnap) },
      ])
    );

    res.json({
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
      payments: payments.map((p) => {
        const b = p.bookingId as unknown as {
          toJSON: () => Record<string, unknown>;
          eventDate: Date;
          hallId: unknown;
        };
        return {
          ...p.toJSON(),
          customer: p.customerId,
          booking: b
            ? {
                ...b.toJSON(),
                eventDate: formatDateOnly(b.eventDate),
                hall: b.hallId,
              }
            : null,
          receipt: receiptByPayment.get(p._id.toString()) || null,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  requirePermission(PERMISSIONS.PAYMENTS_RECORD),
  async (req, res, next) => {
    try {
      const schema = z.object({
        bookingId: z.string().min(1),
        amount: z.coerce.number().positive(),
        paymentMethod: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE']),
        transactionType: z.enum(['PAYMENT', 'REFUND']).default('PAYMENT'),
        paymentDate: z.string().optional(),
        referenceNumber: z.string().optional(),
        isAdvance: z.boolean().optional(),
        includeGst18: z.boolean().optional(),
        acRooms: z.coerce.number().int().min(0).optional(),
        nonAcRooms: z.coerce.number().int().min(0).optional(),
        ebUnits: z.coerce.number().min(0).optional(),
        ebAmount: z.coerce.number().min(0).optional(),
        notes: z.string().optional(),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid payment payload', details: parsed.error.flatten() });
        return;
      }

      if (
        parsed.data.transactionType === 'REFUND' &&
        req.user?.roleCode !== 'SUPER_ADMIN' &&
        !req.user?.permissions.includes(PERMISSIONS.PAYMENTS_REFUND)
      ) {
        res.status(403).json({ error: 'Insufficient permissions to issue refunds' });
        return;
      }

      const result = await recordPaymentTransaction(
        {
          ...parsed.data,
          paymentMethod: parsed.data.paymentMethod as PaymentMethod,
          transactionType: parsed.data.transactionType as TransactionType,
        },
        req.user
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/receipts/:id',
  requirePermission(PERMISSIONS.PAYMENTS_VIEW),
  async (req, res, next) => {
    try {
      const receipt = await ReceiptModel.findById(String(req.params.id))
        .populate('paymentId')
        .populate({
          path: 'bookingId',
          populate: [{ path: 'hallId' }, { path: 'customerId' }],
        });

      if (!receipt) {
        res.status(404).json({ error: 'Receipt not found' });
        return;
      }
      const settings = await BusinessSettingsModel.findById('default');
      const payment = receipt.paymentId as unknown as { toJSON: () => Record<string, unknown> };
      const booking = receipt.bookingId as unknown as {
        toJSON: () => Record<string, unknown>;
        eventDate: Date;
        endDate?: Date;
        hallId: unknown;
        customerId: unknown;
      };

      res.json({
        receipt: {
          ...receipt.toJSON(),
          eventDateSnap: formatDateOnly(receipt.eventDateSnap),
          payment: payment?.toJSON(),
          booking: booking
            ? {
                ...booking.toJSON(),
                eventDate: formatDateOnly(booking.eventDate),
                endDate: formatDateOnly(booking.endDate ?? booking.eventDate),
                hall: booking.hallId,
                customer: booking.customerId,
              }
            : null,
        },
        settings: settings?.toJSON(),
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/receipts/:id/pdf',
  requirePermission(PERMISSIONS.PAYMENTS_VIEW),
  async (req, res, next) => {
    try {
      const format = req.query.format === 'thermal' ? 'thermal' : 'a4';
      const receipt = await ReceiptModel.findById(String(req.params.id))
        .populate('paymentId')
        .populate('bookingId');

      if (!receipt) {
        res.status(404).json({ error: 'Receipt not found' });
        return;
      }
      const settings =
        (await BusinessSettingsModel.findById('default')) ?? {
          businessName: 'BTM Mahal A/c',
          address: 'No 24, 1st West Cross Road, Gandhi Nagar (West), Vellore - 632006',
          phone: '+91 98765 43210',
          email: 'concierge@utsavgrand.in',
          gstin: '36AAACU1234F1Z5',
          paymentTerms: '',
          receiptFooter: '',
        };

      const payment = receipt.paymentId as unknown as {
        transactionCode: string;
        transactionType: string;
        paymentMethod: string;
        paymentDate: Date;
        referenceNumber?: string | null;
        isAdvance: boolean;
      };
      const booking = receipt.bookingId as unknown as {
        bookingNumber: string;
        eventType: string;
        slotType: string;
        eventDate?: Date;
        endDate?: Date | null;
        startTime?: string;
        endTime?: string;
        totalHours?: number;
        brideName?: string | null;
        groomName?: string | null;
        grandTotal: unknown;
        totalPaid: unknown;
        balanceAmount: unknown;
        hallRent: unknown;
        servicesTotal: unknown;
        decorationCharges: unknown;
        cateringCharges: unknown;
        otherCharges: unknown;
        discount: unknown;
        taxAmount: unknown;
      };

      const pdf = await buildReceiptPdfBuffer(
        {
          receipt: {
            receiptNumber: receipt.receiptNumber,
            issuedAt: receipt.issuedAt,
            amountPaid: receipt.amountPaid as never,
            balanceAfter: receipt.balanceAfter as never,
            isFinalSettlement: receipt.isFinalSettlement,
            customerNameSnap: receipt.customerNameSnap,
            customerMobileSnap: receipt.customerMobileSnap,
            hallNameSnap: receipt.hallNameSnap,
            eventDateSnap: receipt.eventDateSnap,
            notes: receipt.notes,
          },
          payment,
          booking: booking as never,
          settings: settings as never,
        },
        format
      );

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${receipt.receiptNumber}-${format}.pdf"`
      );
      res.send(pdf);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/receipts/:id/whatsapp',
  requirePermission(PERMISSIONS.PAYMENTS_VIEW),
  async (req, res, next) => {
    try {
      const receipt = await ReceiptModel.findById(String(req.params.id))
        .populate('paymentId')
        .populate('bookingId');
      if (!receipt) {
        res.status(404).json({ error: 'Receipt not found' });
        return;
      }
      const settings = await BusinessSettingsModel.findById('default');
      const payment = receipt.paymentId as unknown as {
        paymentMethod: string;
        transactionType: string;
      };
      const booking = receipt.bookingId as unknown as {
        bookingNumber: string;
        slotType: string;
      };

      const message = [
        `*${settings?.businessName || 'BTM Mahal A/c'}*`,
        `Receipt No: *${receipt.receiptNumber}*`,
        `Booking ID: *${booking.bookingNumber}*`,
        `Guest: ${receipt.customerNameSnap}`,
        `Hall: ${receipt.hallNameSnap}`,
        `Event Date: ${formatDateOnly(receipt.eventDateSnap)} (${booking.slotType.replace('_', ' ')})`,
        `Payment Mode: ${payment.paymentMethod.replace('_', ' ')}`,
        `Amount ${payment.transactionType === 'REFUND' ? 'Refunded' : 'Paid'}: *${formatINR(receipt.amountPaid)}*`,
        `Remaining Balance: *${formatINR(receipt.balanceAfter)}*`,
        receipt.isFinalSettlement ? 'Status: *SETTLED IN FULL*' : '',
        '',
        settings?.receiptFooter || 'Thank you for choosing us!',
      ]
        .filter(Boolean)
        .join('\n');

      const phone = `91${receipt.customerMobileSnap.replace(/\D/g, '').slice(-10)}`;
      const whatsappUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

      res.json({ whatsappUrl, message });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
