"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const exceljs_1 = __importDefault(require("exceljs"));
const mongoose_1 = __importDefault(require("mongoose"));
const zod_1 = require("zod");
const models_1 = require("../models");
const auth_1 = require("../middleware/auth");
const permissions_1 = require("../lib/permissions");
const money_1 = require("../lib/money");
const slots_1 = require("../lib/slots");
const codes_1 = require("../lib/codes");
const bookingService_1 = require("../services/bookingService");
const pdfService_1 = require("../services/pdfService");
const audit_1 = require("../lib/audit");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
router.get('/availability', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.INVENTORY_VIEW), async (req, res, next) => {
    try {
        const dateStr = req.query.date
            ? String(req.query.date)
            : (0, slots_1.formatDateOnly)(new Date());
        const slotType = (req.query.slotType
            ? String(req.query.slotType)
            : 'FULL_DAY');
        const excludeBookingId = req.query.excludeBookingId
            ? String(req.query.excludeBookingId)
            : undefined;
        const items = await (0, bookingService_1.getInventoryAvailabilityForSlot)((0, slots_1.parseDateOnly)(dateStr), slotType, excludeBookingId);
        res.json({ date: dateStr, slotType, items });
    }
    catch (err) {
        next(err);
    }
});
router.get('/export', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.INVENTORY_VIEW), async (req, res, next) => {
    try {
        const dateStr = req.query.date
            ? String(req.query.date)
            : (0, slots_1.formatDateOnly)(new Date());
        const category = req.query.category ? String(req.query.category) : undefined;
        const search = req.query.search
            ? String(req.query.search).trim().toLowerCase()
            : '';
        const format = req.query.format === 'pdf' ? 'pdf' : 'xlsx';
        const allForDate = await (0, bookingService_1.getInventoryAvailabilityForSlot)((0, slots_1.parseDateOnly)(dateStr), 'FULL_DAY');
        const filtered = allForDate.filter((item) => {
            if (category && item.category !== category)
                return false;
            if (search &&
                !item.name.toLowerCase().includes(search) &&
                !item.itemCode.toLowerCase().includes(search)) {
                return false;
            }
            return true;
        });
        const columns = [
            'Item Code',
            'Item Name',
            'Category',
            'Location',
            'Total',
            'Usable',
            'Available',
            'Allocated',
            'Damaged',
            'Maintenance',
            'Unit Price (INR)',
        ];
        const rows = filtered.map((item) => [
            item.itemCode,
            item.name,
            item.category.replace(/_/g, ' '),
            item.storageLocation || '-',
            item.totalQuantity,
            item.usableTotal,
            item.availableForSlot,
            item.allocatedForSlot,
            item.damagedQuantity,
            item.underMaintenanceQuantity,
            item.unitPrice,
        ]);
        if (format === 'pdf') {
            const settings = await models_1.BusinessSettingsModel.findById('default');
            const pdf = await (0, pdfService_1.buildReportPdfBuffer)('Inventory Stocks Report', `Date: ${dateStr}${category ? ` | Category: ${category}` : ''} | Items: ${filtered.length}`, columns, rows, settings?.businessName || 'BTM Mahal A/c');
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename="inventory-stocks-${dateStr}.pdf"`);
            res.send(pdf);
            return;
        }
        const workbook = new exceljs_1.default.Workbook();
        const sheet = workbook.addWorksheet('Inventory Stocks');
        sheet.addRow(columns);
        sheet.getRow(1).font = { bold: true };
        rows.forEach((r) => sheet.addRow(r));
        sheet.columns.forEach((col) => {
            col.width = 18;
        });
        const buffer = await workbook.xlsx.writeBuffer();
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="inventory-stocks-${dateStr}.xlsx"`);
        res.send(Buffer.from(buffer));
    }
    catch (err) {
        next(err);
    }
});
router.get('/movements', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.INVENTORY_VIEW), async (req, res, next) => {
    try {
        const itemId = req.query.itemId ? String(req.query.itemId) : undefined;
        const movements = await models_1.InventoryMovementModel.find(itemId ? { itemId } : {})
            .sort({ createdAt: -1 })
            .limit(100)
            .populate('itemId', 'itemCode name category')
            .populate('performedById', 'name');
        res.json({
            movements: movements.map((m) => ({
                ...m.toJSON(),
                item: m.itemId,
                performedBy: m.performedById,
            })),
        });
    }
    catch (err) {
        next(err);
    }
});
router.get('/', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.INVENTORY_VIEW), async (req, res, next) => {
    try {
        const dateStr = req.query.date
            ? String(req.query.date)
            : (0, slots_1.formatDateOnly)(new Date());
        const category = req.query.category ? String(req.query.category) : undefined;
        const search = req.query.search ? String(req.query.search).trim().toLowerCase() : '';
        const allForDate = await (0, bookingService_1.getInventoryAvailabilityForSlot)((0, slots_1.parseDateOnly)(dateStr), 'FULL_DAY');
        const filtered = allForDate.filter((item) => {
            if (category && item.category !== category)
                return false;
            if (search &&
                !item.name.toLowerCase().includes(search) &&
                !item.itemCode.toLowerCase().includes(search)) {
                return false;
            }
            return true;
        });
        const lowStockAlerts = allForDate.filter((i) => i.availableForSlot <= i.minimumStockAlert);
        res.json({
            date: dateStr,
            items: filtered,
            lowStockAlerts,
            summary: {
                totalItems: allForDate.length,
                totalQuantity: allForDate.reduce((s, i) => s + i.totalQuantity, 0),
                availableToday: allForDate.reduce((s, i) => s + i.availableForSlot, 0),
                allocatedToday: allForDate.reduce((s, i) => s + i.allocatedForSlot, 0),
                damagedQuantity: allForDate.reduce((s, i) => s + i.damagedQuantity, 0),
                underMaintenanceQuantity: allForDate.reduce((s, i) => s + i.underMaintenanceQuantity, 0),
                lowStockCount: lowStockAlerts.length,
            },
        });
    }
    catch (err) {
        next(err);
    }
});
const itemSchema = zod_1.z.object({
    name: zod_1.z.string().min(2),
    category: zod_1.z.enum([
        'CHAIRS',
        'TABLES',
        'SOFAS',
        'DINING_TABLES',
        'FANS',
        'AC_UNITS',
        'PROJECTORS',
        'SOUND_SYSTEMS',
        'STAGE_EQUIPMENT',
        'LIGHTING_EQUIPMENT',
        'OTHER_ASSETS',
    ]),
    totalQuantity: zod_1.z.coerce.number().int().min(0),
    damagedQuantity: zod_1.z.coerce.number().int().min(0).default(0),
    underMaintenanceQuantity: zod_1.z.coerce.number().int().min(0).default(0),
    missingQuantity: zod_1.z.coerce.number().int().min(0).default(0),
    minimumStockAlert: zod_1.z.coerce.number().int().min(0).default(10),
    unitPrice: zod_1.z.coerce.number().min(0).default(0),
    storageLocation: zod_1.z.string().optional(),
    notes: zod_1.z.string().optional(),
});
router.post('/', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.INVENTORY_MANAGE), async (req, res, next) => {
    try {
        const parsed = itemSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid inventory payload', details: parsed.error.flatten() });
            return;
        }
        const d = parsed.data;
        if (d.damagedQuantity + d.underMaintenanceQuantity + d.missingQuantity >
            d.totalQuantity) {
            res.status(400).json({
                error: 'Damaged + maintenance + missing quantities cannot exceed total quantity',
            });
            return;
        }
        const itemCode = await (0, codes_1.generateInventoryCode)();
        const item = await models_1.InventoryItemModel.create({
            itemCode,
            name: d.name,
            category: d.category,
            totalQuantity: d.totalQuantity,
            damagedQuantity: d.damagedQuantity,
            underMaintenanceQuantity: d.underMaintenanceQuantity,
            missingQuantity: d.missingQuantity,
            minimumStockAlert: d.minimumStockAlert,
            unitPrice: (0, money_1.toDecimal128)(d.unitPrice),
            storageLocation: d.storageLocation,
            notes: d.notes,
        });
        await models_1.InventoryMovementModel.create({
            itemId: item._id,
            movementType: 'STOCK_IN',
            quantity: d.totalQuantity,
            previousTotal: 0,
            newTotal: d.totalQuantity,
            reason: 'Initial stock creation',
            performedById: req.user?.id || null,
        });
        await (0, audit_1.recordAudit)({
            userId: req.user?.id,
            userName: req.user?.name,
            userRole: req.user?.roleCode,
            action: 'INVENTORY_CREATED',
            entityType: 'InventoryItem',
            entityId: item._id.toString(),
            summary: `Added inventory item ${item.name} (${item.itemCode}) qty ${item.totalQuantity}`,
        });
        res.status(201).json({ item: item.toJSON() });
    }
    catch (err) {
        next(err);
    }
});
router.put('/:id', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.INVENTORY_MANAGE), async (req, res, next) => {
    try {
        const parsed = itemSchema.partial().safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid update', details: parsed.error.flatten() });
            return;
        }
        const item = await models_1.InventoryItemModel.findById(String(req.params.id));
        if (!item) {
            res.status(404).json({ error: 'Inventory item not found' });
            return;
        }
        if (parsed.data.name !== undefined)
            item.name = parsed.data.name;
        if (parsed.data.category !== undefined)
            item.category = parsed.data.category;
        if (parsed.data.minimumStockAlert !== undefined)
            item.minimumStockAlert = parsed.data.minimumStockAlert;
        if (parsed.data.unitPrice !== undefined)
            item.unitPrice = (0, money_1.toDecimal128)(parsed.data.unitPrice);
        if (parsed.data.storageLocation !== undefined)
            item.storageLocation = parsed.data.storageLocation;
        if (parsed.data.notes !== undefined)
            item.notes = parsed.data.notes;
        await item.save();
        res.json({ item: item.toJSON() });
    }
    catch (err) {
        next(err);
    }
});
router.post('/:id/adjust', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.INVENTORY_MANAGE), async (req, res, next) => {
    try {
        const schema = zod_1.z.object({
            movementType: zod_1.z.enum([
                'STOCK_IN',
                'STOCK_OUT',
                'DAMAGED',
                'MAINTENANCE',
                'RESTORED',
                'MISSING',
            ]),
            quantity: zod_1.z.coerce.number().int().positive(),
            reason: zod_1.z.string().min(2),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid adjustment payload', details: parsed.error.flatten() });
            return;
        }
        const session = await mongoose_1.default.startSession();
        let updatedJson = null;
        try {
            await session.withTransaction(async () => {
                const item = await models_1.InventoryItemModel.findById(String(req.params.id)).session(session);
                if (!item)
                    throw new Error('NOT_FOUND');
                const qty = parsed.data.quantity;
                const prevTotal = item.totalQuantity;
                const usable = item.totalQuantity -
                    item.damagedQuantity -
                    item.underMaintenanceQuantity -
                    item.missingQuantity;
                switch (parsed.data.movementType) {
                    case 'STOCK_IN':
                        item.totalQuantity += qty;
                        break;
                    case 'STOCK_OUT':
                        if (qty > usable) {
                            throw new Error(`INSUFFICIENT:Only ${usable} usable units available to remove`);
                        }
                        item.totalQuantity -= qty;
                        break;
                    case 'DAMAGED':
                        if (qty > usable) {
                            throw new Error(`INSUFFICIENT:Only ${usable} usable units can be marked damaged`);
                        }
                        item.damagedQuantity += qty;
                        break;
                    case 'MAINTENANCE':
                        if (qty > usable) {
                            throw new Error(`INSUFFICIENT:Only ${usable} usable units can be sent to maintenance`);
                        }
                        item.underMaintenanceQuantity += qty;
                        break;
                    case 'MISSING':
                        if (qty > usable) {
                            throw new Error(`INSUFFICIENT:Only ${usable} usable units can be marked missing`);
                        }
                        item.missingQuantity += qty;
                        break;
                    case 'RESTORED': {
                        const nonUsable = item.damagedQuantity + item.underMaintenanceQuantity;
                        if (qty > nonUsable) {
                            throw new Error(`INSUFFICIENT:Only ${nonUsable} damaged/maintenance units can be restored`);
                        }
                        let rem = qty;
                        const fromMaint = Math.min(rem, item.underMaintenanceQuantity);
                        item.underMaintenanceQuantity -= fromMaint;
                        rem -= fromMaint;
                        const fromDamaged = Math.min(rem, item.damagedQuantity);
                        item.damagedQuantity -= fromDamaged;
                        break;
                    }
                }
                await item.save({ session });
                await models_1.InventoryMovementModel.create([
                    {
                        itemId: item._id,
                        movementType: parsed.data.movementType,
                        quantity: qty,
                        previousTotal: prevTotal,
                        newTotal: item.totalQuantity,
                        reason: parsed.data.reason,
                        performedById: req.user?.id || null,
                    },
                ], { session });
                await (0, audit_1.recordAudit)({
                    userId: req.user?.id,
                    userName: req.user?.name,
                    userRole: req.user?.roleCode,
                    action: `INVENTORY_${parsed.data.movementType}`,
                    entityType: 'InventoryItem',
                    entityId: item._id.toString(),
                    summary: `${parsed.data.movementType} ${qty} x ${item.name}: ${parsed.data.reason}`,
                }, session);
                updatedJson = item.toJSON();
            });
        }
        finally {
            await session.endSession();
        }
        res.json({ item: updatedJson });
    }
    catch (err) {
        const msg = err.message;
        if (msg === 'NOT_FOUND') {
            res.status(404).json({ error: 'Inventory item not found' });
            return;
        }
        if (msg.startsWith('INSUFFICIENT:')) {
            res.status(400).json({ error: msg.replace('INSUFFICIENT:', '') });
            return;
        }
        next(err);
    }
});
exports.default = router;
