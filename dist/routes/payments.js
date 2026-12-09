"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const models_1 = require("../models");
const auth_1 = require("../middleware/auth");
const permissions_1 = require("../lib/permissions");
const money_1 = require("../lib/money");
const slots_1 = require("../lib/slots");
const paymentService_1 = require("../services/paymentService");
const pdfService_1 = require("../services/pdfService");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
router.get('/', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.PAYMENTS_VIEW), async (req, res, next) => {
    try {
        const page = Math.max(1, Number(req.query.page || 1));
        const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 20)));
        const search = req.query.search ? String(req.query.search).trim() : '';
        const method = req.query.method ? String(req.query.method) : undefined;
        const type = req.query.type ? String(req.query.type) : undefined;
        const filter = {};
        if (method)
            filter.paymentMethod = method;
        if (type)
            filter.transactionType = type;
        if (search) {
            const regex = new RegExp(search, 'i');
            const [custs, bks, rcps] = await Promise.all([
                models_1.CustomerModel.find({ $or: [{ fullName: regex }, { mobile: regex }] }).select('_id'),
                models_1.BookingModel.find({ bookingNumber: regex }).select('_id'),
                models_1.ReceiptModel.find({ receiptNumber: regex }).select('paymentId'),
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
            models_1.PaymentModel.countDocuments(filter),
            models_1.PaymentModel.find(filter)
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
        const receipts = await models_1.ReceiptModel.find({
            paymentId: { $in: payments.map((p) => p._id) },
        });
        const receiptByPayment = new Map(receipts.map((r) => [
            r.paymentId.toString(),
            { ...r.toJSON(), eventDateSnap: (0, slots_1.formatDateOnly)(r.eventDateSnap) },
        ]));
        res.json({
            total,
            page,
            pageSize,
            totalPages: Math.ceil(total / pageSize),
            payments: payments.map((p) => {
                const b = p.bookingId;
                return {
                    ...p.toJSON(),
                    customer: p.customerId,
                    booking: b
                        ? {
                            ...b.toJSON(),
                            eventDate: (0, slots_1.formatDateOnly)(b.eventDate),
                            hall: b.hallId,
                        }
                        : null,
                    receipt: receiptByPayment.get(p._id.toString()) || null,
                };
            }),
        });
    }
    catch (err) {
        next(err);
    }
});
router.post('/', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.PAYMENTS_RECORD), async (req, res, next) => {
    try {
        const schema = zod_1.z.object({
            bookingId: zod_1.z.string().min(1),
            amount: zod_1.z.coerce.number().positive(),
            paymentMethod: zod_1.z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE']),
            transactionType: zod_1.z.enum(['PAYMENT', 'REFUND']).default('PAYMENT'),
            paymentDate: zod_1.z.string().optional(),
            referenceNumber: zod_1.z.string().optional(),
            isAdvance: zod_1.z.boolean().optional(),
            includeGst18: zod_1.z.boolean().optional(),
            acRooms: zod_1.z.coerce.number().int().min(0).optional(),
            nonAcRooms: zod_1.z.coerce.number().int().min(0).optional(),
            ebUnits: zod_1.z.coerce.number().min(0).optional(),
            ebAmount: zod_1.z.coerce.number().min(0).optional(),
            notes: zod_1.z.string().optional(),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid payment payload', details: parsed.error.flatten() });
            return;
        }
        if (parsed.data.transactionType === 'REFUND' &&
            req.user?.roleCode !== 'SUPER_ADMIN' &&
            !req.user?.permissions.includes(permissions_1.PERMISSIONS.PAYMENTS_REFUND)) {
            res.status(403).json({ error: 'Insufficient permissions to issue refunds' });
            return;
        }
        const result = await (0, paymentService_1.recordPaymentTransaction)({
            ...parsed.data,
            paymentMethod: parsed.data.paymentMethod,
            transactionType: parsed.data.transactionType,
        }, req.user);
        res.status(201).json(result);
    }
    catch (err) {
        next(err);
    }
});
router.get('/receipts/:id', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.PAYMENTS_VIEW), async (req, res, next) => {
    try {
        const receipt = await models_1.ReceiptModel.findById(String(req.params.id))
            .populate('paymentId')
            .populate({
            path: 'bookingId',
            populate: [{ path: 'hallId' }, { path: 'customerId' }],
        });
        if (!receipt) {
            res.status(404).json({ error: 'Receipt not found' });
            return;
        }
        const settings = await models_1.BusinessSettingsModel.findById('default');
        const payment = receipt.paymentId;
        const booking = receipt.bookingId;
        res.json({
            receipt: {
                ...receipt.toJSON(),
                eventDateSnap: (0, slots_1.formatDateOnly)(receipt.eventDateSnap),
                payment: payment?.toJSON(),
                booking: booking
                    ? {
                        ...booking.toJSON(),
                        eventDate: (0, slots_1.formatDateOnly)(booking.eventDate),
                        endDate: (0, slots_1.formatDateOnly)(booking.endDate ?? booking.eventDate),
                        hall: booking.hallId,
                        customer: booking.customerId,
                    }
                    : null,
            },
            settings: settings?.toJSON(),
        });
    }
    catch (err) {
        next(err);
    }
});
router.get('/receipts/:id/pdf', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.PAYMENTS_VIEW), async (req, res, next) => {
    try {
        const format = req.query.format === 'thermal' ? 'thermal' : 'a4';
        const receipt = await models_1.ReceiptModel.findById(String(req.params.id))
            .populate('paymentId')
            .populate('bookingId');
        if (!receipt) {
            res.status(404).json({ error: 'Receipt not found' });
            return;
        }
        const settings = (await models_1.BusinessSettingsModel.findById('default')) ?? {
            businessName: 'BTM Mahal A/c',
            address: 'No 24, 1st West Cross Road, Gandhi Nagar (West), Vellore - 632006',
            phone: '+91 98765 43210',
            email: 'concierge@utsavgrand.in',
            gstin: '36AAACU1234F1Z5',
            paymentTerms: '',
            receiptFooter: '',
        };
        const payment = receipt.paymentId;
        const booking = receipt.bookingId;
        const pdf = await (0, pdfService_1.buildReceiptPdfBuffer)({
            receipt: {
                receiptNumber: receipt.receiptNumber,
                issuedAt: receipt.issuedAt,
                amountPaid: receipt.amountPaid,
                balanceAfter: receipt.balanceAfter,
                isFinalSettlement: receipt.isFinalSettlement,
                customerNameSnap: receipt.customerNameSnap,
                customerMobileSnap: receipt.customerMobileSnap,
                hallNameSnap: receipt.hallNameSnap,
                eventDateSnap: receipt.eventDateSnap,
                notes: receipt.notes,
            },
            payment,
            booking: booking,
            settings: settings,
        }, format);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${receipt.receiptNumber}-${format}.pdf"`);
        res.send(pdf);
    }
    catch (err) {
        next(err);
    }
});
router.get('/receipts/:id/whatsapp', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.PAYMENTS_VIEW), async (req, res, next) => {
    try {
        const receipt = await models_1.ReceiptModel.findById(String(req.params.id))
            .populate('paymentId')
            .populate('bookingId');
        if (!receipt) {
            res.status(404).json({ error: 'Receipt not found' });
            return;
        }
        const settings = await models_1.BusinessSettingsModel.findById('default');
        const payment = receipt.paymentId;
        const booking = receipt.bookingId;
        const message = [
            `*${settings?.businessName || 'BTM Mahal A/c'}*`,
            `Receipt No: *${receipt.receiptNumber}*`,
            `Booking ID: *${booking.bookingNumber}*`,
            `Guest: ${receipt.customerNameSnap}`,
            `Hall: ${receipt.hallNameSnap}`,
            `Event Date: ${(0, slots_1.formatDateOnly)(receipt.eventDateSnap)} (${booking.slotType.replace('_', ' ')})`,
            `Payment Mode: ${payment.paymentMethod.replace('_', ' ')}`,
            `Amount ${payment.transactionType === 'REFUND' ? 'Refunded' : 'Paid'}: *${(0, money_1.formatINR)(receipt.amountPaid)}*`,
            `Remaining Balance: *${(0, money_1.formatINR)(receipt.balanceAfter)}*`,
            receipt.isFinalSettlement ? 'Status: *SETTLED IN FULL*' : '',
            '',
            settings?.receiptFooter || 'Thank you for choosing us!',
        ]
            .filter(Boolean)
            .join('\n');
        const phone = `91${receipt.customerMobileSnap.replace(/\D/g, '').slice(-10)}`;
        const whatsappUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
        res.json({ whatsappUrl, message });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
