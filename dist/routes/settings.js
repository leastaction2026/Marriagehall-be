"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const zod_1 = require("zod");
const models_1 = require("../models");
const auth_1 = require("../middleware/auth");
const permissions_1 = require("../lib/permissions");
const money_1 = require("../lib/money");
const audit_1 = require("../lib/audit");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
router.get('/', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.DASHBOARD_VIEW), async (_req, res, next) => {
    try {
        const settings = await models_1.BusinessSettingsModel.findOneAndUpdate({ _id: 'default' }, { $setOnInsert: { _id: 'default' } }, { upsert: true, new: true, setDefaultsOnInsert: true });
        res.json({ settings: settings.toJSON() });
    }
    catch (err) {
        next(err);
    }
});
router.put('/', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.SETTINGS_MANAGE), async (req, res, next) => {
    try {
        const schema = zod_1.z.object({
            businessName: zod_1.z.string().min(2).optional(),
            businessLogo: zod_1.z.string().optional().nullable(),
            address: zod_1.z.string().optional(),
            phone: zod_1.z.string().optional(),
            email: zod_1.z.string().email().optional(),
            gstin: zod_1.z.string().optional(),
            receiptPrefix: zod_1.z.string().min(1).max(10).optional(),
            bookingPrefix: zod_1.z.string().min(1).max(10).optional(),
            defaultTaxRate: zod_1.z.coerce.number().min(0).max(50).optional(),
            currency: zod_1.z.string().optional(),
            timezone: zod_1.z.string().optional(),
            tentativeExpiryHours: zod_1.z.coerce.number().int().min(1).max(720).optional(),
            slotConfig: zod_1.z.record(zod_1.z.unknown()).optional(),
            paymentTerms: zod_1.z.string().optional(),
            receiptFooter: zod_1.z.string().optional(),
            whatsappContact: zod_1.z.string().optional(),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid settings payload', details: parsed.error.flatten() });
            return;
        }
        const d = parsed.data;
        const update = {};
        if (d.businessName !== undefined)
            update.businessName = d.businessName;
        if (d.businessLogo !== undefined)
            update.businessLogo = d.businessLogo;
        if (d.address !== undefined)
            update.address = d.address;
        if (d.phone !== undefined)
            update.phone = d.phone;
        if (d.email !== undefined)
            update.email = d.email;
        if (d.gstin !== undefined)
            update.gstin = d.gstin;
        if (d.receiptPrefix !== undefined)
            update.receiptPrefix = d.receiptPrefix;
        if (d.bookingPrefix !== undefined)
            update.bookingPrefix = d.bookingPrefix;
        if (d.defaultTaxRate !== undefined)
            update.defaultTaxRate = (0, money_1.toDecimal128)(d.defaultTaxRate);
        if (d.currency !== undefined)
            update.currency = d.currency;
        if (d.timezone !== undefined)
            update.timezone = d.timezone;
        if (d.tentativeExpiryHours !== undefined)
            update.tentativeExpiryHours = d.tentativeExpiryHours;
        if (d.slotConfig !== undefined)
            update.slotConfig = d.slotConfig;
        if (d.paymentTerms !== undefined)
            update.paymentTerms = d.paymentTerms;
        if (d.receiptFooter !== undefined)
            update.receiptFooter = d.receiptFooter;
        if (d.whatsappContact !== undefined)
            update.whatsappContact = d.whatsappContact;
        const updated = await models_1.BusinessSettingsModel.findOneAndUpdate({ _id: 'default' }, { $set: update }, { upsert: true, new: true, setDefaultsOnInsert: true });
        await (0, audit_1.recordAudit)({
            userId: req.user?.id,
            userName: req.user?.name,
            userRole: req.user?.roleCode,
            action: 'SETTINGS_UPDATED',
            entityType: 'BusinessSettings',
            entityId: 'default',
            summary: 'Updated business settings & configuration',
        });
        res.json({ settings: updated.toJSON() });
    }
    catch (err) {
        next(err);
    }
});
router.get('/roles', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.USERS_MANAGE), async (_req, res, next) => {
    try {
        const roles = await models_1.RoleModel.find().sort({ code: 1 });
        res.json({ roles: roles.map((r) => r.toJSON()) });
    }
    catch (err) {
        next(err);
    }
});
router.get('/users', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.USERS_MANAGE), async (_req, res, next) => {
    try {
        const users = await models_1.UserModel.find().populate('roleId').sort({ createdAt: 1 });
        res.json({
            users: users.map((u) => {
                const role = u.roleId;
                return {
                    id: u._id.toString(),
                    name: u.name,
                    email: u.email,
                    phone: u.phone,
                    roleId: role?._id?.toString(),
                    roleCode: role?.code,
                    roleName: role?.name,
                    isActive: u.isActive,
                    lastLoginAt: u.lastLoginAt,
                    createdAt: u.createdAt,
                };
            }),
        });
    }
    catch (err) {
        next(err);
    }
});
router.post('/users', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.USERS_MANAGE), async (req, res, next) => {
    try {
        const schema = zod_1.z.object({
            name: zod_1.z.string().min(2),
            email: zod_1.z.string().email(),
            phone: zod_1.z.string().optional(),
            password: zod_1.z.string().min(6),
            roleId: zod_1.z.string().min(1),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid user payload', details: parsed.error.flatten() });
            return;
        }
        const email = parsed.data.email.toLowerCase().trim();
        const exists = await models_1.UserModel.findOne({ email });
        if (exists) {
            res.status(409).json({ error: 'User with this email already exists' });
            return;
        }
        const passwordHash = await bcryptjs_1.default.hash(parsed.data.password, 10);
        const user = await models_1.UserModel.create({
            name: parsed.data.name,
            email,
            phone: parsed.data.phone,
            passwordHash,
            roleId: parsed.data.roleId,
        });
        await user.populate('roleId');
        const role = user.roleId;
        await (0, audit_1.recordAudit)({
            userId: req.user?.id,
            userName: req.user?.name,
            userRole: req.user?.roleCode,
            action: 'USER_CREATED',
            entityType: 'User',
            entityId: user._id.toString(),
            summary: `Created staff user ${user.name} (${role.name})`,
        });
        res.status(201).json({
            user: {
                id: user._id.toString(),
                name: user.name,
                email: user.email,
                phone: user.phone,
                roleId: role._id.toString(),
                roleCode: role.code,
                roleName: role.name,
                isActive: user.isActive,
            },
        });
    }
    catch (err) {
        next(err);
    }
});
router.patch('/users/:id', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.USERS_MANAGE), async (req, res, next) => {
    try {
        const schema = zod_1.z.object({
            name: zod_1.z.string().min(2).optional(),
            phone: zod_1.z.string().optional(),
            roleId: zod_1.z.string().optional(),
            isActive: zod_1.z.boolean().optional(),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid user update' });
            return;
        }
        const user = await models_1.UserModel.findByIdAndUpdate(String(req.params.id), { $set: parsed.data }, { new: true }).populate('roleId');
        if (!user) {
            res.status(404).json({ error: 'User not found' });
            return;
        }
        const role = user.roleId;
        res.json({
            user: {
                id: user._id.toString(),
                name: user.name,
                email: user.email,
                phone: user.phone,
                roleId: role._id.toString(),
                roleCode: role.code,
                roleName: role.name,
                isActive: user.isActive,
            },
        });
    }
    catch (err) {
        next(err);
    }
});
router.get('/audit-logs', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.AUDIT_VIEW), async (req, res, next) => {
    try {
        const limit = Math.min(200, Number(req.query.limit || 60));
        const logs = await models_1.AuditLogModel.find().sort({ createdAt: -1 }).limit(limit);
        res.json({ logs: logs.map((l) => l.toJSON()) });
    }
    catch (err) {
        next(err);
    }
});
router.get('/global-search', async (req, res, next) => {
    try {
        const q = String(req.query.q || '').trim();
        if (q.length < 2) {
            res.json({ bookings: [], customers: [], halls: [] });
            return;
        }
        const regex = new RegExp(q, 'i');
        const [customers, halls, matchingCusts] = await Promise.all([
            models_1.CustomerModel.find({
                $or: [{ fullName: regex }, { mobile: regex }, { customerCode: regex }],
            }).limit(5),
            models_1.HallModel.find({
                $or: [{ name: regex }, { location: regex }],
            }).limit(5),
            models_1.CustomerModel.find({
                $or: [{ fullName: regex }, { mobile: regex }],
            }).select('_id'),
        ]);
        const bookings = await models_1.BookingModel.find({
            $or: [
                { bookingNumber: regex },
                { eventTitle: regex },
                ...(matchingCusts.length
                    ? [{ customerId: { $in: matchingCusts.map((c) => c._id) } }]
                    : []),
            ],
        })
            .limit(5)
            .populate('customerId', 'fullName')
            .populate('hallId', 'name');
        res.json({
            bookings: bookings.map((b) => ({
                ...b.toJSON(),
                customer: b.customerId,
                hall: b.hallId,
            })),
            customers: customers.map((c) => c.toJSON()),
            halls: halls.map((h) => h.toJSON()),
        });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
