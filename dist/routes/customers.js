"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const models_1 = require("../models");
const auth_1 = require("../middleware/auth");
const permissions_1 = require("../lib/permissions");
const money_1 = require("../lib/money");
const codes_1 = require("../lib/codes");
const slots_1 = require("../lib/slots");
const audit_1 = require("../lib/audit");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
const customerSchema = zod_1.z.object({
    fullName: zod_1.z.string().min(2),
    mobile: zod_1.z.string().min(10),
    alternateMobile: zod_1.z.string().optional().nullable(),
    email: zod_1.z.string().email().optional().or(zod_1.z.literal('')).nullable(),
    address: zod_1.z.string().optional().nullable(),
    city: zod_1.z.string().optional().nullable(),
    notes: zod_1.z.string().optional().nullable(),
});
router.get('/lookup-mobile/:mobile', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.CUSTOMERS_VIEW), async (req, res, next) => {
    try {
        const normalized = (0, codes_1.normalizeMobile)(String(req.params.mobile));
        const customer = await models_1.CustomerModel.findOne({ mobile: normalized });
        res.json({ customer: customer ? customer.toJSON() : null });
    }
    catch (err) {
        next(err);
    }
});
router.get('/', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.CUSTOMERS_VIEW), async (req, res, next) => {
    try {
        const search = req.query.search ? String(req.query.search).trim() : '';
        const page = Math.max(1, Number(req.query.page || 1));
        const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 20)));
        const filter = {};
        if (search) {
            const regex = new RegExp(search, 'i');
            filter.$or = [
                { fullName: regex },
                { mobile: regex },
                { alternateMobile: regex },
                { customerCode: regex },
                { city: regex },
            ];
        }
        const [total, customers] = await Promise.all([
            models_1.CustomerModel.countDocuments(filter),
            models_1.CustomerModel.find(filter)
                .skip((page - 1) * pageSize)
                .limit(pageSize)
                .sort({ createdAt: -1 }),
        ]);
        const custIds = customers.map((c) => c._id);
        const bookings = await models_1.BookingModel.find({
            customerId: { $in: custIds },
        }).select('customerId status totalPaid balanceAmount');
        const enriched = customers.map((c) => {
            const cBookings = bookings.filter((b) => b.customerId.toString() === c._id.toString());
            const totalPaid = cBookings.reduce((sum, b) => sum + (0, money_1.toNumber)(b.totalPaid), 0);
            const outstandingBalance = cBookings
                .filter((b) => b.status !== 'CANCELLED')
                .reduce((sum, b) => sum + (0, money_1.toNumber)(b.balanceAmount), 0);
            return {
                ...c.toJSON(),
                bookingCount: cBookings.length,
                totalPaid,
                outstandingBalance,
            };
        });
        res.json({
            total,
            page,
            pageSize,
            totalPages: Math.ceil(total / pageSize),
            customers: enriched,
        });
    }
    catch (err) {
        next(err);
    }
});
router.get('/:id', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.CUSTOMERS_VIEW), async (req, res, next) => {
    try {
        const customer = await models_1.CustomerModel.findById(String(req.params.id));
        if (!customer) {
            res.status(404).json({ error: 'Customer not found' });
            return;
        }
        const [bookings, payments] = await Promise.all([
            models_1.BookingModel.find({ customerId: customer._id })
                .populate('hallId', 'name')
                .sort({ eventDate: -1 }),
            models_1.PaymentModel.find({ customerId: customer._id })
                .populate('bookingId', 'bookingNumber')
                .sort({ paymentDate: -1 }),
        ]);
        const receipts = await models_1.ReceiptModel.find({
            bookingId: { $in: bookings.map((b) => b._id) },
        });
        const receiptByPayment = new Map(receipts.map((r) => [r.paymentId.toString(), r.toJSON()]));
        const totalPaid = payments
            .filter((p) => p.transactionType === 'PAYMENT')
            .reduce((s, p) => s + (0, money_1.toNumber)(p.amount), 0);
        const totalRefunded = payments
            .filter((p) => p.transactionType === 'REFUND')
            .reduce((s, p) => s + (0, money_1.toNumber)(p.amount), 0);
        const outstandingBalance = bookings
            .filter((b) => b.status !== 'CANCELLED')
            .reduce((s, b) => s + (0, money_1.toNumber)(b.balanceAmount), 0);
        res.json({
            customer: {
                ...customer.toJSON(),
                totalPaid,
                totalRefunded,
                outstandingBalance,
                bookings: bookings.map((b) => ({
                    ...b.toJSON(),
                    eventDate: (0, slots_1.formatDateOnly)(b.eventDate),
                    hall: b.hallId,
                })),
                payments: payments.map((p) => ({
                    ...p.toJSON(),
                    booking: p.bookingId,
                    receipt: receiptByPayment.get(p._id.toString()) || null,
                })),
            },
        });
    }
    catch (err) {
        next(err);
    }
});
router.post('/', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.CUSTOMERS_MANAGE), async (req, res, next) => {
    try {
        const parsed = customerSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid customer data', details: parsed.error.flatten() });
            return;
        }
        const mobile = (0, codes_1.normalizeMobile)(parsed.data.mobile);
        if (mobile.length < 10) {
            res.status(400).json({ error: 'Please provide a valid 10-digit mobile number' });
            return;
        }
        const existing = await models_1.CustomerModel.findOne({ mobile });
        if (existing) {
            res.status(409).json({
                error: `Customer already exists with mobile +91 ${mobile} (${existing.fullName})`,
                existingCustomer: existing.toJSON(),
            });
            return;
        }
        const customerCode = await (0, codes_1.generateCustomerCode)();
        const customer = await models_1.CustomerModel.create({
            customerCode,
            fullName: parsed.data.fullName,
            mobile,
            alternateMobile: parsed.data.alternateMobile
                ? (0, codes_1.normalizeMobile)(parsed.data.alternateMobile)
                : undefined,
            email: parsed.data.email || undefined,
            address: parsed.data.address || undefined,
            city: parsed.data.city || undefined,
            notes: parsed.data.notes || undefined,
        });
        await (0, audit_1.recordAudit)({
            userId: req.user?.id,
            userName: req.user?.name,
            userRole: req.user?.roleCode,
            action: 'CUSTOMER_CREATED',
            entityType: 'Customer',
            entityId: customer._id.toString(),
            summary: `Created customer ${customer.fullName} (${customer.customerCode})`,
        });
        res.status(201).json({ customer: customer.toJSON() });
    }
    catch (err) {
        next(err);
    }
});
router.put('/:id', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.CUSTOMERS_MANAGE), async (req, res, next) => {
    try {
        const parsed = customerSchema.partial().safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid customer update', details: parsed.error.flatten() });
            return;
        }
        const customer = await models_1.CustomerModel.findById(String(req.params.id));
        if (!customer) {
            res.status(404).json({ error: 'Customer not found' });
            return;
        }
        if (parsed.data.mobile) {
            const mobile = (0, codes_1.normalizeMobile)(parsed.data.mobile);
            const dup = await models_1.CustomerModel.findOne({
                mobile,
                _id: { $ne: customer._id },
            });
            if (dup) {
                res.status(409).json({
                    error: `Another customer (${dup.fullName}) already uses mobile +91 ${mobile}`,
                });
                return;
            }
            customer.mobile = mobile;
        }
        if (parsed.data.fullName !== undefined)
            customer.fullName = parsed.data.fullName;
        if (parsed.data.alternateMobile !== undefined) {
            customer.alternateMobile = parsed.data.alternateMobile
                ? (0, codes_1.normalizeMobile)(parsed.data.alternateMobile)
                : undefined;
        }
        if (parsed.data.email !== undefined)
            customer.email = parsed.data.email || undefined;
        if (parsed.data.address !== undefined)
            customer.address = parsed.data.address || undefined;
        if (parsed.data.city !== undefined)
            customer.city = parsed.data.city || undefined;
        if (parsed.data.notes !== undefined)
            customer.notes = parsed.data.notes || undefined;
        await customer.save();
        await (0, audit_1.recordAudit)({
            userId: req.user?.id,
            userName: req.user?.name,
            userRole: req.user?.roleCode,
            action: 'CUSTOMER_UPDATED',
            entityType: 'Customer',
            entityId: customer._id.toString(),
            summary: `Updated customer ${customer.fullName} (${customer.customerCode})`,
        });
        res.json({ customer: customer.toJSON() });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
