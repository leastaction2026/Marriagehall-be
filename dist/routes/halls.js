"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const models_1 = require("../models");
const auth_1 = require("../middleware/auth");
const permissions_1 = require("../lib/permissions");
const money_1 = require("../lib/money");
const slots_1 = require("../lib/slots");
const codes_1 = require("../lib/codes");
const audit_1 = require("../lib/audit");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
const hallSchema = zod_1.z.object({
    name: zod_1.z.string().min(2),
    location: zod_1.z.string().min(2),
    seatingCapacity: zod_1.z.coerce.number().int().min(10),
    description: zod_1.z.string().optional(),
    images: zod_1.z.array(zod_1.z.string()).optional(),
    isAc: zod_1.z.boolean().default(true),
    facilities: zod_1.z.array(zod_1.z.string()).optional(),
    baseRentalPrice: zod_1.z.coerce.number().min(0),
    status: zod_1.z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
    slots: zod_1.z
        .array(zod_1.z.object({
        slotType: zod_1.z.enum(['MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY']),
        label: zod_1.z.string().min(1),
        startTime: zod_1.z.string().min(4),
        endTime: zod_1.z.string().min(4),
        priceOverride: zod_1.z.coerce.number().nullable().optional(),
        isActive: zod_1.z.boolean().default(true),
    }))
        .optional(),
});
router.get('/', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.HALLS_VIEW), async (req, res, next) => {
    try {
        const status = req.query.status ? String(req.query.status) : undefined;
        const halls = await models_1.HallModel.find(status ? { status: status } : {}).sort({ hallCode: 1 });
        const counts = await models_1.BookingModel.aggregate([
            { $match: { status: { $in: ['CONFIRMED', 'TENTATIVE'] } } },
            { $group: { _id: '$hallId', count: { $sum: 1 } } },
        ]);
        const countMap = new Map(counts.map((c) => [c._id.toString(), c.count]));
        res.json({
            halls: halls.map((h) => ({
                ...h.toJSON(),
                slots: h.slots.map((s) => ({
                    ...s.toJSON(),
                    priceOverride: s.priceOverride ? (0, money_1.toNumber)(s.priceOverride) : null,
                })),
                _count: { bookings: countMap.get(h._id.toString()) || 0 },
            })),
        });
    }
    catch (err) {
        next(err);
    }
});
router.get('/:id', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.HALLS_VIEW), async (req, res, next) => {
    try {
        const hall = await models_1.HallModel.findById(String(req.params.id));
        if (!hall) {
            res.status(404).json({ error: 'Hall not found' });
            return;
        }
        const bookings = await models_1.BookingModel.find({ hallId: hall._id })
            .sort({ eventDate: -1 })
            .limit(25)
            .populate('customerId', 'fullName mobile');
        res.json({
            hall: {
                ...hall.toJSON(),
                slots: hall.slots.map((s) => ({
                    ...s.toJSON(),
                    priceOverride: s.priceOverride ? (0, money_1.toNumber)(s.priceOverride) : null,
                })),
                bookings: bookings.map((b) => ({
                    ...b.toJSON(),
                    eventDate: (0, slots_1.formatDateOnly)(b.eventDate),
                    customer: b.customerId,
                })),
            },
        });
    }
    catch (err) {
        next(err);
    }
});
router.get('/:id/calendar', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.HALLS_VIEW), async (req, res, next) => {
    try {
        const from = req.query.from ? (0, slots_1.parseDateOnly)(String(req.query.from)) : undefined;
        const to = req.query.to ? (0, slots_1.parseDateOnly)(String(req.query.to)) : undefined;
        const filter = {
            hallId: String(req.params.id),
            status: { $ne: 'CANCELLED' },
        };
        if (from && to)
            filter.eventDate = { $gte: from, $lte: to };
        else if (from)
            filter.eventDate = { $gte: from };
        const bookings = await models_1.BookingModel.find(filter)
            .populate('customerId', 'fullName mobile')
            .sort({ eventDate: 1, startTime: 1 });
        res.json({
            bookings: bookings.map((b) => ({
                ...b.toJSON(),
                eventDate: (0, slots_1.formatDateOnly)(b.eventDate),
                customer: b.customerId,
            })),
        });
    }
    catch (err) {
        next(err);
    }
});
router.post('/', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.HALLS_MANAGE), async (req, res, next) => {
    try {
        const parsed = hallSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid hall payload', details: parsed.error.flatten() });
            return;
        }
        const hallCode = await (0, codes_1.generateHallCode)();
        const slotInputs = parsed.data.slots?.length
            ? parsed.data.slots
            : slots_1.ALL_SLOT_TYPES.map((st) => ({
                slotType: st,
                label: slots_1.DEFAULT_SLOTS[st].label,
                startTime: slots_1.DEFAULT_SLOTS[st].startTime,
                endTime: slots_1.DEFAULT_SLOTS[st].endTime,
                priceOverride: null,
                isActive: true,
            }));
        const hall = await models_1.HallModel.create({
            hallCode,
            name: parsed.data.name,
            location: parsed.data.location,
            seatingCapacity: parsed.data.seatingCapacity,
            description: parsed.data.description,
            images: parsed.data.images ?? [],
            isAc: parsed.data.isAc,
            facilities: parsed.data.facilities ?? [],
            baseRentalPrice: (0, money_1.toDecimal128)(parsed.data.baseRentalPrice),
            status: parsed.data.status,
            slots: slotInputs.map((s) => ({
                slotType: s.slotType,
                label: s.label,
                startTime: s.startTime,
                endTime: s.endTime,
                priceOverride: s.priceOverride != null ? (0, money_1.toDecimal128)(s.priceOverride) : null,
                isActive: s.isActive,
            })),
        });
        await (0, audit_1.recordAudit)({
            userId: req.user?.id,
            userName: req.user?.name,
            userRole: req.user?.roleCode,
            action: 'HALL_CREATED',
            entityType: 'Hall',
            entityId: hall._id.toString(),
            summary: `Created hall ${hall.name} (${hall.hallCode})`,
        });
        res.status(201).json({ hall: hall.toJSON() });
    }
    catch (err) {
        next(err);
    }
});
router.put('/:id', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.HALLS_MANAGE), async (req, res, next) => {
    try {
        const parsed = hallSchema.partial().safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid hall update', details: parsed.error.flatten() });
            return;
        }
        const hall = await models_1.HallModel.findById(String(req.params.id));
        if (!hall) {
            res.status(404).json({ error: 'Hall not found' });
            return;
        }
        if (parsed.data.name !== undefined)
            hall.name = parsed.data.name;
        if (parsed.data.location !== undefined)
            hall.location = parsed.data.location;
        if (parsed.data.seatingCapacity !== undefined)
            hall.seatingCapacity = parsed.data.seatingCapacity;
        if (parsed.data.description !== undefined)
            hall.description = parsed.data.description;
        if (parsed.data.images !== undefined)
            hall.images = parsed.data.images;
        if (parsed.data.isAc !== undefined)
            hall.isAc = parsed.data.isAc;
        if (parsed.data.facilities !== undefined)
            hall.facilities = parsed.data.facilities;
        if (parsed.data.baseRentalPrice !== undefined)
            hall.baseRentalPrice = (0, money_1.toDecimal128)(parsed.data.baseRentalPrice);
        if (parsed.data.status !== undefined)
            hall.status = parsed.data.status;
        if (parsed.data.slots) {
            hall.slots.splice(0, hall.slots.length);
            for (const s of parsed.data.slots) {
                hall.slots.push({
                    slotType: s.slotType,
                    label: s.label,
                    startTime: s.startTime,
                    endTime: s.endTime,
                    priceOverride: s.priceOverride != null ? (0, money_1.toDecimal128)(s.priceOverride) : null,
                    isActive: s.isActive,
                });
            }
        }
        await hall.save();
        await (0, audit_1.recordAudit)({
            userId: req.user?.id,
            userName: req.user?.name,
            userRole: req.user?.roleCode,
            action: 'HALL_UPDATED',
            entityType: 'Hall',
            entityId: hall._id.toString(),
            summary: `Updated hall ${hall.name}`,
        });
        res.json({
            hall: {
                ...hall.toJSON(),
                slots: hall.slots.map((s) => ({
                    ...s.toJSON(),
                    priceOverride: s.priceOverride ? (0, money_1.toNumber)(s.priceOverride) : null,
                })),
            },
        });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
