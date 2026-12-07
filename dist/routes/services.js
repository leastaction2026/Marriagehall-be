"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const models_1 = require("../models");
const auth_1 = require("../middleware/auth");
const permissions_1 = require("../lib/permissions");
const money_1 = require("../lib/money");
const audit_1 = require("../lib/audit");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
const serviceSchema = zod_1.z.object({
    name: zod_1.z.string().min(2),
    description: zod_1.z.string().optional(),
    pricingType: zod_1.z.enum(['FIXED', 'PER_GUEST', 'PER_HOUR', 'CUSTOM']).default('FIXED'),
    defaultPrice: zod_1.z.coerce.number().min(0),
    isActive: zod_1.z.boolean().default(true),
});
router.get('/', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.SERVICES_VIEW), async (req, res, next) => {
    try {
        const activeOnly = req.query.activeOnly === 'true';
        const services = await models_1.AdditionalServiceModel.find(activeOnly ? { isActive: true } : {}).sort({ name: 1 });
        res.json({
            services: services.map((s) => s.toJSON()),
        });
    }
    catch (err) {
        next(err);
    }
});
router.post('/', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.SERVICES_MANAGE), async (req, res, next) => {
    try {
        const parsed = serviceSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid service payload', details: parsed.error.flatten() });
            return;
        }
        const service = await models_1.AdditionalServiceModel.create({
            name: parsed.data.name,
            description: parsed.data.description,
            pricingType: parsed.data.pricingType,
            defaultPrice: (0, money_1.toDecimal128)(parsed.data.defaultPrice),
            isActive: parsed.data.isActive,
        });
        await (0, audit_1.recordAudit)({
            userId: req.user?.id,
            userName: req.user?.name,
            userRole: req.user?.roleCode,
            action: 'SERVICE_CREATED',
            entityType: 'AdditionalService',
            entityId: service._id.toString(),
            summary: `Created service ${service.name}`,
        });
        res.status(201).json({ service: service.toJSON() });
    }
    catch (err) {
        next(err);
    }
});
router.put('/:id', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.SERVICES_MANAGE), async (req, res, next) => {
    try {
        const parsed = serviceSchema.partial().safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid service update', details: parsed.error.flatten() });
            return;
        }
        const service = await models_1.AdditionalServiceModel.findById(String(req.params.id));
        if (!service) {
            res.status(404).json({ error: 'Service not found' });
            return;
        }
        if (parsed.data.name !== undefined)
            service.name = parsed.data.name;
        if (parsed.data.description !== undefined)
            service.description = parsed.data.description;
        if (parsed.data.pricingType !== undefined)
            service.pricingType = parsed.data.pricingType;
        if (parsed.data.defaultPrice !== undefined)
            service.defaultPrice = (0, money_1.toDecimal128)(parsed.data.defaultPrice);
        if (parsed.data.isActive !== undefined)
            service.isActive = parsed.data.isActive;
        await service.save();
        res.json({ service: service.toJSON() });
    }
    catch (err) {
        next(err);
    }
});
router.delete('/:id', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.SERVICES_MANAGE), async (req, res, next) => {
    try {
        await models_1.AdditionalServiceModel.findByIdAndUpdate(String(req.params.id), {
            isActive: false,
        });
        res.json({ message: 'Service deactivated' });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
