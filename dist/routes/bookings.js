"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const models_1 = require("../models");
const auth_1 = require("../middleware/auth");
const permissions_1 = require("../lib/permissions");
const money_1 = require("../lib/money");
const slots_1 = require("../lib/slots");
const bookingService_1 = require("../services/bookingService");
const audit_1 = require("../lib/audit");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
router.get('/availability', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.BOOKINGS_VIEW), async (req, res, next) => {
    try {
        const hallId = String(req.query.hallId || '');
        const date = String(req.query.date || '');
        const excludeBookingId = req.query.excludeBookingId
            ? String(req.query.excludeBookingId)
            : undefined;
        if (!hallId || !date) {
            res.status(400).json({ error: 'hallId and date query params are required' });
            return;
        }
        const result = await (0, bookingService_1.getHallAvailabilityForDate)(hallId, date, excludeBookingId);
        res.json(result);
    }
    catch (err) {
        next(err);
    }
});
router.get('/calendar', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.BOOKINGS_VIEW), async (req, res, next) => {
    try {
        const fromStr = String(req.query.from || '');
        const toStr = String(req.query.to || '');
        const hallId = req.query.hallId ? String(req.query.hallId) : undefined;
        if (!fromStr || !toStr) {
            res.status(400).json({ error: 'from and to dates are required' });
            return;
        }
        const fromDate = (0, slots_1.parseDateOnly)(fromStr);
        const toDate = (0, slots_1.parseDateOnly)(toStr);
        const bookings = await models_1.BookingModel.find({
            ...(hallId ? { hallId } : {}),
            $or: [
                { eventDate: { $gte: fromDate, $lte: toDate } },
                { eventDate: { $lte: toDate }, endDate: { $gte: fromDate } },
            ],
        })
            .populate('customerId', 'fullName mobile')
            .populate('hallId', 'name hallCode')
            .sort({ eventDate: 1, startTime: 1 });
        res.json({
            bookings: bookings.map((b) => ({
                ...b.toJSON(),
                eventDate: (0, slots_1.formatDateOnly)(b.eventDate),
                endDate: (0, slots_1.formatDateOnly)(b.endDate ?? b.eventDate),
                customer: b.customerId,
                hall: b.hallId,
            })),
        });
    }
    catch (err) {
        next(err);
    }
});
router.get('/', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.BOOKINGS_VIEW), async (req, res, next) => {
    try {
        const page = Math.max(1, Number(req.query.page || 1));
        const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 15)));
        const search = req.query.search ? String(req.query.search).trim() : '';
        const status = req.query.status ? String(req.query.status) : undefined;
        const hallId = req.query.hallId ? String(req.query.hallId) : undefined;
        const from = req.query.from ? (0, slots_1.parseDateOnly)(String(req.query.from)) : undefined;
        const to = req.query.to ? (0, slots_1.parseDateOnly)(String(req.query.to)) : undefined;
        const sortBy = String(req.query.sortBy || 'eventDate');
        const sortDir = String(req.query.sortDir || 'desc') === 'asc' ? 1 : -1;
        const filter = {};
        if (status)
            filter.status = status;
        if (hallId)
            filter.hallId = hallId;
        if (from && to)
            filter.eventDate = { $gte: from, $lte: to };
        if (search) {
            const regex = new RegExp(search, 'i');
            const matchingCustomers = await models_1.CustomerModel.find({
                $or: [{ fullName: regex }, { mobile: regex }],
            }).select('_id');
            const custIds = matchingCustomers.map((c) => c._id);
            filter.$or = [
                { bookingNumber: regex },
                { eventTitle: regex },
                { eventType: regex },
                ...(custIds.length > 0 ? [{ customerId: { $in: custIds } }] : []),
            ];
        }
        const allowedSorts = ['eventDate', 'createdAt', 'grandTotal', 'balanceAmount', 'bookingNumber'];
        const orderKey = allowedSorts.includes(sortBy) ? sortBy : 'eventDate';
        const [total, rows] = await Promise.all([
            models_1.BookingModel.countDocuments(filter),
            models_1.BookingModel.find(filter)
                .skip((page - 1) * pageSize)
                .limit(pageSize)
                .sort({ [orderKey]: sortDir })
                .populate('customerId', 'customerCode fullName mobile')
                .populate('hallId', 'hallCode name'),
        ]);
        res.json({
            total,
            page,
            pageSize,
            totalPages: Math.ceil(total / pageSize),
            bookings: rows.map((b) => ({
                ...b.toJSON(),
                eventDate: (0, slots_1.formatDateOnly)(b.eventDate),
                endDate: (0, slots_1.formatDateOnly)(b.endDate ?? b.eventDate),
                customer: b.customerId,
                hall: b.hallId,
            })),
        });
    }
    catch (err) {
        next(err);
    }
});
router.get('/:id', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.BOOKINGS_VIEW), async (req, res, next) => {
    try {
        const id = String(req.params.id);
        const booking = await models_1.BookingModel.findById(id)
            .populate('customerId')
            .populate('hallId')
            .populate('createdById', 'name email');
        if (!booking) {
            res.status(404).json({ error: 'Booking not found' });
            return;
        }
        const [payments, receipts, allocations] = await Promise.all([
            models_1.PaymentModel.find({ bookingId: booking._id })
                .populate('recordedById', 'name')
                .sort({ paymentDate: -1 }),
            models_1.ReceiptModel.find({ bookingId: booking._id }).sort({ issuedAt: -1 }),
            models_1.InventoryAllocationModel.find({ bookingId: booking._id }).populate('itemId'),
        ]);
        const receiptByPayment = new Map(receipts.map((r) => [
            r.paymentId.toString(),
            { ...r.toJSON(), eventDateSnap: (0, slots_1.formatDateOnly)(r.eventDateSnap) },
        ]));
        res.json({
            booking: {
                ...booking.toJSON(),
                eventDate: (0, slots_1.formatDateOnly)(booking.eventDate),
                endDate: (0, slots_1.formatDateOnly)(booking.endDate ?? booking.eventDate),
                customer: booking.customerId,
                hall: booking.hallId,
                bookingServices: booking.services.map((s) => s.toJSON()),
                payments: payments.map((p) => ({
                    ...p.toJSON(),
                    receipt: receiptByPayment.get(p._id.toString()) || null,
                })),
                receipts: receipts.map((r) => ({
                    ...r.toJSON(),
                    eventDateSnap: (0, slots_1.formatDateOnly)(r.eventDateSnap),
                })),
                inventoryAllocations: allocations.map((a) => ({
                    ...a.toJSON(),
                    eventDate: (0, slots_1.formatDateOnly)(a.eventDate),
                    item: a.itemId,
                })),
            },
        });
    }
    catch (err) {
        next(err);
    }
});
const createBookingSchema = zod_1.z.object({
    customerId: zod_1.z.string().optional(),
    customer: zod_1.z
        .object({
        fullName: zod_1.z.string().min(2),
        mobile: zod_1.z.string().min(10),
        alternateMobile: zod_1.z.string().optional(),
        email: zod_1.z.string().email().optional().or(zod_1.z.literal('')),
        address: zod_1.z.string().optional(),
        city: zod_1.z.string().optional(),
    })
        .optional(),
    hallId: zod_1.z.string().min(1),
    eventType: zod_1.z.string().min(2),
    eventTitle: zod_1.z.string().optional(),
    brideName: zod_1.z.string().optional(),
    groomName: zod_1.z.string().optional(),
    eventDate: zod_1.z.string().min(10),
    endDate: zod_1.z.string().min(10).optional(),
    slotType: zod_1.z.enum(['MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY']),
    startTime: zod_1.z.string().regex(/^\d{2}:\d{2}$/).optional(),
    endTime: zod_1.z.string().regex(/^\d{2}:\d{2}$/).optional(),
    guestCount: zod_1.z.coerce.number().int().min(1),
    expectedChairs: zod_1.z.coerce.number().int().min(0).optional(),
    expectedTables: zod_1.z.coerce.number().int().min(0).optional(),
    additionalRequirements: zod_1.z.string().optional(),
    status: zod_1.z.enum(['ENQUIRY', 'TENTATIVE', 'CONFIRMED', 'CANCELLED', 'COMPLETED']).default('CONFIRMED'),
    tentativeExpiryHours: zod_1.z.coerce.number().int().min(1).optional(),
    hallRent: zod_1.z.coerce.number().min(0).optional(),
    decorationCharges: zod_1.z.coerce.number().min(0).optional(),
    cateringCharges: zod_1.z.coerce.number().min(0).optional(),
    otherCharges: zod_1.z.coerce.number().min(0).optional(),
    discount: zod_1.z.coerce.number().min(0).optional(),
    taxRate: zod_1.z.coerce.number().min(0).max(50).optional(),
    services: zod_1.z
        .array(zod_1.z.object({
        serviceId: zod_1.z.string().optional(),
        serviceName: zod_1.z.string().min(1),
        pricingType: zod_1.z.enum(['FIXED', 'PER_GUEST', 'PER_HOUR', 'CUSTOM']).optional(),
        quantity: zod_1.z.coerce.number().int().min(1).optional(),
        unitPrice: zod_1.z.coerce.number().min(0),
        notes: zod_1.z.string().optional(),
    }))
        .optional(),
    inventoryAllocations: zod_1.z
        .array(zod_1.z.object({
        itemId: zod_1.z.string().min(1),
        quantity: zod_1.z.coerce.number().int().min(0),
        notes: zod_1.z.string().optional(),
    }))
        .optional(),
    advancePayment: zod_1.z
        .object({
        amount: zod_1.z.coerce.number().min(0),
        paymentMethod: zod_1.z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE']),
        referenceNumber: zod_1.z.string().optional(),
        notes: zod_1.z.string().optional(),
    })
        .optional(),
});
router.post('/', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.BOOKINGS_MANAGE), async (req, res, next) => {
    try {
        const parsed = createBookingSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({
                error: 'Invalid booking data',
                details: parsed.error.flatten(),
            });
            return;
        }
        const result = await (0, bookingService_1.createBooking)({
            ...parsed.data,
            slotType: parsed.data.slotType,
            status: parsed.data.status,
            services: parsed.data.services?.map((s) => ({
                ...s,
                pricingType: s.pricingType,
            })),
            advancePayment: parsed.data.advancePayment
                ? {
                    ...parsed.data.advancePayment,
                    paymentMethod: parsed.data.advancePayment.paymentMethod,
                }
                : undefined,
        }, req.user);
        res.status(201).json(result);
    }
    catch (err) {
        next(err);
    }
});
router.put('/:id', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.BOOKINGS_MANAGE), async (req, res, next) => {
    try {
        const schema = zod_1.z.object({
            eventType: zod_1.z.string().min(2).optional(),
            eventTitle: zod_1.z.string().optional(),
            brideName: zod_1.z.string().optional(),
            groomName: zod_1.z.string().optional(),
            guestCount: zod_1.z.coerce.number().int().min(1).optional(),
            expectedChairs: zod_1.z.coerce.number().int().min(0).optional(),
            expectedTables: zod_1.z.coerce.number().int().min(0).optional(),
            additionalRequirements: zod_1.z.string().optional(),
            hallRent: zod_1.z.coerce.number().min(0).optional(),
            decorationCharges: zod_1.z.coerce.number().min(0).optional(),
            cateringCharges: zod_1.z.coerce.number().min(0).optional(),
            otherCharges: zod_1.z.coerce.number().min(0).optional(),
            discount: zod_1.z.coerce.number().min(0).optional(),
            taxRate: zod_1.z.coerce.number().min(0).max(50).optional(),
            services: zod_1.z
                .array(zod_1.z.object({
                serviceId: zod_1.z.string().optional(),
                serviceName: zod_1.z.string().min(1),
                pricingType: zod_1.z.enum(['FIXED', 'PER_GUEST', 'PER_HOUR', 'CUSTOM']).optional(),
                quantity: zod_1.z.coerce.number().int().min(1).optional(),
                unitPrice: zod_1.z.coerce.number().min(0),
                notes: zod_1.z.string().optional(),
            }))
                .optional(),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid update payload', details: parsed.error.flatten() });
            return;
        }
        const existing = await models_1.BookingModel.findById(String(req.params.id));
        if (!existing) {
            res.status(404).json({ error: 'Booking not found' });
            return;
        }
        let servicesTotal = (0, money_1.toNumber)(existing.servicesTotal);
        if (parsed.data.services) {
            existing.services.splice(0, existing.services.length);
            servicesTotal = 0;
            for (const s of parsed.data.services) {
                const qty = Math.max(1, s.quantity ?? 1);
                const unit = (0, money_1.round2)(s.unitPrice);
                const total = (0, money_1.round2)(unit * qty);
                servicesTotal = (0, money_1.round2)(servicesTotal + total);
                existing.services.push({
                    serviceId: s.serviceId || null,
                    serviceName: s.serviceName,
                    pricingType: (s.pricingType ?? 'FIXED'),
                    quantity: qty,
                    unitPrice: (0, money_1.toDecimal128)(unit),
                    totalPrice: (0, money_1.toDecimal128)(total),
                    notes: s.notes,
                });
            }
        }
        const financials = (0, money_1.calculateBookingTotals)({
            hallRent: parsed.data.hallRent ?? existing.hallRent,
            servicesTotal,
            decorationCharges: parsed.data.decorationCharges ?? existing.decorationCharges,
            cateringCharges: parsed.data.cateringCharges ?? existing.cateringCharges,
            otherCharges: parsed.data.otherCharges ?? existing.otherCharges,
            discount: parsed.data.discount ?? existing.discount,
            taxRate: parsed.data.taxRate ?? existing.taxRate,
            totalPaid: existing.totalPaid,
        });
        if (parsed.data.eventType !== undefined)
            existing.eventType = parsed.data.eventType;
        if (parsed.data.eventTitle !== undefined)
            existing.eventTitle = parsed.data.eventTitle;
        if (parsed.data.brideName !== undefined)
            existing.brideName = parsed.data.brideName;
        if (parsed.data.groomName !== undefined)
            existing.groomName = parsed.data.groomName;
        if (parsed.data.guestCount !== undefined)
            existing.guestCount = parsed.data.guestCount;
        if (parsed.data.expectedChairs !== undefined)
            existing.expectedChairs = parsed.data.expectedChairs;
        if (parsed.data.expectedTables !== undefined)
            existing.expectedTables = parsed.data.expectedTables;
        if (parsed.data.additionalRequirements !== undefined)
            existing.additionalRequirements = parsed.data.additionalRequirements;
        existing.hallRent = (0, money_1.toDecimal128)(financials.hallRent);
        existing.servicesTotal = (0, money_1.toDecimal128)(financials.servicesTotal);
        existing.decorationCharges = (0, money_1.toDecimal128)(financials.decorationCharges);
        existing.cateringCharges = (0, money_1.toDecimal128)(financials.cateringCharges);
        existing.otherCharges = (0, money_1.toDecimal128)(financials.otherCharges);
        existing.discount = (0, money_1.toDecimal128)(financials.discount);
        existing.taxRate = (0, money_1.toDecimal128)(financials.taxRate);
        existing.taxAmount = (0, money_1.toDecimal128)(financials.taxAmount);
        existing.grandTotal = (0, money_1.toDecimal128)(financials.grandTotal);
        existing.balanceAmount = (0, money_1.toDecimal128)(financials.balanceAmount);
        await existing.save();
        await (0, audit_1.recordAudit)({
            userId: req.user?.id,
            userName: req.user?.name,
            userRole: req.user?.roleCode,
            action: 'BOOKING_UPDATED',
            entityType: 'Booking',
            entityId: existing._id.toString(),
            summary: `Updated charges/details for booking ${existing.bookingNumber}`,
        });
        res.json({
            booking: {
                ...existing.toJSON(),
                eventDate: (0, slots_1.formatDateOnly)(existing.eventDate),
            },
        });
    }
    catch (err) {
        next(err);
    }
});
router.patch('/:id/status', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.BOOKINGS_MANAGE), async (req, res, next) => {
    try {
        const schema = zod_1.z.object({
            status: zod_1.z.enum(['ENQUIRY', 'TENTATIVE', 'CONFIRMED', 'CANCELLED', 'COMPLETED']),
            reason: zod_1.z.string().optional(),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Valid status is required' });
            return;
        }
        if (parsed.data.status === 'CANCELLED' &&
            req.user?.roleCode !== 'SUPER_ADMIN' &&
            !req.user?.permissions.includes(permissions_1.PERMISSIONS.BOOKINGS_CANCEL)) {
            res.status(403).json({ error: 'Permission denied to cancel bookings' });
            return;
        }
        const booking = await (0, bookingService_1.transitionBookingStatus)(String(req.params.id), parsed.data.status, parsed.data.reason, req.user);
        res.json({ booking });
    }
    catch (err) {
        next(err);
    }
});
router.put('/:id/allocations', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.INVENTORY_ALLOCATE), async (req, res, next) => {
    try {
        const schema = zod_1.z.object({
            items: zod_1.z.array(zod_1.z.object({
                itemId: zod_1.z.string().min(1),
                quantity: zod_1.z.coerce.number().int().min(0),
                notes: zod_1.z.string().optional(),
            })),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid allocations list' });
            return;
        }
        const allocations = await (0, bookingService_1.updateBookingAllocations)(String(req.params.id), parsed.data.items, req.user);
        res.json({ allocations });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
