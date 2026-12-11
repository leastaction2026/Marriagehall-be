import { Router } from 'express';
import ExcelJS from 'exceljs';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  BusinessSettingsModel,
  InventoryAllocationModel,
  InventoryCategory,
  InventoryItemModel,
  InventoryMovementModel,
  MovementType,
  SlotType,
} from '../models';
import { authenticate, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../lib/permissions';
import { toDecimal128 } from '../lib/money';
import { formatDateOnly, parseDateOnly } from '../lib/slots';
import { generateInventoryCode } from '../lib/codes';
import { getInventoryAvailabilityForSlot } from '../services/bookingService';
import { buildReportPdfBuffer } from '../services/pdfService';
import { recordAudit } from '../lib/audit';

const router = Router();
router.use(authenticate);

router.get(
  '/availability',
  requirePermission(PERMISSIONS.INVENTORY_VIEW),
  async (req, res, next) => {
    try {
      const dateStr = req.query.date
        ? String(req.query.date)
        : formatDateOnly(new Date());
      const slotType = (req.query.slotType
        ? String(req.query.slotType)
        : 'FULL_DAY') as SlotType;
      const excludeBookingId = req.query.excludeBookingId
        ? String(req.query.excludeBookingId)
        : undefined;

      const items = await getInventoryAvailabilityForSlot(
        parseDateOnly(dateStr),
        slotType,
        excludeBookingId
      );

      res.json({ date: dateStr, slotType, items });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/export',
  requirePermission(PERMISSIONS.INVENTORY_VIEW),
  async (req, res, next) => {
    try {
      const dateStr = req.query.date
        ? String(req.query.date)
        : formatDateOnly(new Date());
      const category = req.query.category ? String(req.query.category) : undefined;
      const search = req.query.search
        ? String(req.query.search).trim().toLowerCase()
        : '';
      const format = req.query.format === 'pdf' ? 'pdf' : 'xlsx';

      const allForDate = await getInventoryAvailabilityForSlot(
        parseDateOnly(dateStr),
        'FULL_DAY'
      );

      const filtered = allForDate.filter((item) => {
        if (category && item.category !== category) return false;
        if (
          search &&
          !item.name.toLowerCase().includes(search) &&
          !item.itemCode.toLowerCase().includes(search)
        ) {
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
        const settings = await BusinessSettingsModel.findById('default');
        const pdf = await buildReportPdfBuffer(
          'Inventory Stocks Report',
          `Date: ${dateStr}${category ? ` | Category: ${category}` : ''} | Items: ${filtered.length}`,
          columns,
          rows,
          settings?.businessName || 'BTM Mahal A/c'
        );
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="inventory-stocks-${dateStr}.pdf"`
        );
        res.send(pdf);
        return;
      }

      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Inventory Stocks');
      sheet.addRow(columns);
      sheet.getRow(1).font = { bold: true };
      rows.forEach((r) => sheet.addRow(r));
      sheet.columns.forEach((col) => {
        col.width = 18;
      });
      const buffer = await workbook.xlsx.writeBuffer();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="inventory-stocks-${dateStr}.xlsx"`
      );
      res.send(Buffer.from(buffer));
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/movements',
  requirePermission(PERMISSIONS.INVENTORY_VIEW),
  async (req, res, next) => {
    try {
      const itemId = req.query.itemId ? String(req.query.itemId) : undefined;
      const movements = await InventoryMovementModel.find(
        itemId ? { itemId } : {}
      )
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
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/',
  requirePermission(PERMISSIONS.INVENTORY_VIEW),
  async (req, res, next) => {
    try {
      const dateStr = req.query.date
        ? String(req.query.date)
        : formatDateOnly(new Date());
      const category = req.query.category ? String(req.query.category) : undefined;
      const search = req.query.search ? String(req.query.search).trim().toLowerCase() : '';

      const allForDate = await getInventoryAvailabilityForSlot(
        parseDateOnly(dateStr),
        'FULL_DAY'
      );

      const filtered = allForDate.filter((item) => {
        if (category && item.category !== category) return false;
        if (
          search &&
          !item.name.toLowerCase().includes(search) &&
          !item.itemCode.toLowerCase().includes(search)
        ) {
          return false;
        }
        return true;
      });

      const lowStockAlerts = allForDate.filter(
        (i) => i.availableForSlot <= i.minimumStockAlert
      );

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
          underMaintenanceQuantity: allForDate.reduce(
            (s, i) => s + i.underMaintenanceQuantity,
            0
          ),
          lowStockCount: lowStockAlerts.length,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const itemSchema = z.object({
  name: z.string().trim().min(2),
  category: z.enum([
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
  totalQuantity: z.coerce.number().int().min(0),
  damagedQuantity: z.coerce.number().int().min(0).default(0),
  underMaintenanceQuantity: z.coerce.number().int().min(0).default(0),
  missingQuantity: z.coerce.number().int().min(0).default(0),
  minimumStockAlert: z.coerce.number().int().min(0).default(10),
  unitPrice: z.coerce.number().min(0).default(0),
  storageLocation: z.string().optional(),
  notes: z.string().optional(),
});

router.post(
  '/',
  requirePermission(PERMISSIONS.INVENTORY_MANAGE),
  async (req, res, next) => {
    try {
      const parsed = itemSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid inventory payload', details: parsed.error.flatten() });
        return;
      }

      const d = parsed.data;
      if (
        d.damagedQuantity + d.underMaintenanceQuantity + d.missingQuantity >
        d.totalQuantity
      ) {
        res.status(400).json({
          error: 'Damaged + maintenance + missing quantities cannot exceed total quantity',
        });
        return;
      }

      const existing = await InventoryItemModel.findOne({
        name: { $regex: new RegExp(`^${escapeRegex(d.name)}$`, 'i') },
      });
      if (existing) {
        res.status(409).json({
          error: `Inventory item "${existing.name}" already exists (${existing.itemCode})`,
        });
        return;
      }

      const itemCode = await generateInventoryCode();
      const item = await InventoryItemModel.create({
        itemCode,
        name: d.name,
        category: d.category as InventoryCategory,
        totalQuantity: d.totalQuantity,
        damagedQuantity: d.damagedQuantity,
        underMaintenanceQuantity: d.underMaintenanceQuantity,
        missingQuantity: d.missingQuantity,
        minimumStockAlert: d.minimumStockAlert,
        unitPrice: toDecimal128(d.unitPrice),
        storageLocation: d.storageLocation,
        notes: d.notes,
      });

      await InventoryMovementModel.create({
        itemId: item._id,
        movementType: 'STOCK_IN',
        quantity: d.totalQuantity,
        previousTotal: 0,
        newTotal: d.totalQuantity,
        reason: 'Initial stock creation',
        performedById: req.user?.id || null,
      });

      await recordAudit({
        userId: req.user?.id,
        userName: req.user?.name,
        userRole: req.user?.roleCode,
        action: 'INVENTORY_CREATED',
        entityType: 'InventoryItem',
        entityId: item._id.toString(),
        summary: `Added inventory item ${item.name} (${item.itemCode}) qty ${item.totalQuantity}`,
      });

      res.status(201).json({ item: item.toJSON() });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id',
  requirePermission(PERMISSIONS.INVENTORY_MANAGE),
  async (req, res, next) => {
    try {
      const parsed = itemSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid update', details: parsed.error.flatten() });
        return;
      }

      const item = await InventoryItemModel.findById(String(req.params.id));
      if (!item) {
        res.status(404).json({ error: 'Inventory item not found' });
        return;
      }

      if (parsed.data.name !== undefined) {
        const existing = await InventoryItemModel.findOne({
          _id: { $ne: item._id },
          name: { $regex: new RegExp(`^${escapeRegex(parsed.data.name)}$`, 'i') },
        });
        if (existing) {
          res.status(409).json({
            error: `Inventory item "${existing.name}" already exists (${existing.itemCode})`,
          });
          return;
        }
        item.name = parsed.data.name;
      }
      if (parsed.data.category !== undefined) item.category = parsed.data.category;
      if (parsed.data.minimumStockAlert !== undefined)
        item.minimumStockAlert = parsed.data.minimumStockAlert;
      if (parsed.data.unitPrice !== undefined)
        item.unitPrice = toDecimal128(parsed.data.unitPrice);
      if (parsed.data.storageLocation !== undefined)
        item.storageLocation = parsed.data.storageLocation;
      if (parsed.data.notes !== undefined) item.notes = parsed.data.notes;

      await item.save();
      res.json({ item: item.toJSON() });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/adjust',
  requirePermission(PERMISSIONS.INVENTORY_MANAGE),
  async (req, res, next) => {
    try {
      const schema = z.object({
        movementType: z.enum([
          'STOCK_IN',
          'STOCK_OUT',
          'DAMAGED',
          'MAINTENANCE',
          'RESTORED',
          'MISSING',
        ]),
        quantity: z.coerce.number().int().positive(),
        reason: z.string().min(2),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid adjustment payload', details: parsed.error.flatten() });
        return;
      }

      const session = await mongoose.startSession();
      let updatedJson: Record<string, unknown> | null = null;
      try {
        await session.withTransaction(async () => {
          const item = await InventoryItemModel.findById(String(req.params.id)).session(
            session
          );
          if (!item) throw new Error('NOT_FOUND');

          const qty = parsed.data.quantity;
          const prevTotal = item.totalQuantity;
          const usable =
            item.totalQuantity -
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

          await InventoryMovementModel.create(
            [
              {
                itemId: item._id,
                movementType: parsed.data.movementType as MovementType,
                quantity: qty,
                previousTotal: prevTotal,
                newTotal: item.totalQuantity,
                reason: parsed.data.reason,
                performedById: req.user?.id || null,
              },
            ],
            { session }
          );

          await recordAudit(
            {
              userId: req.user?.id,
              userName: req.user?.name,
              userRole: req.user?.roleCode,
              action: `INVENTORY_${parsed.data.movementType}`,
              entityType: 'InventoryItem',
              entityId: item._id.toString(),
              summary: `${parsed.data.movementType} ${qty} x ${item.name}: ${parsed.data.reason}`,
            },
            session
          );

          updatedJson = item.toJSON() as Record<string, unknown>;
        });
      } finally {
        await session.endSession();
      }

      res.json({ item: updatedJson });
    } catch (err) {
      const msg = (err as Error).message;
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
  }
);

router.delete(
  '/:id',
  requirePermission(PERMISSIONS.INVENTORY_MANAGE),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const item = await InventoryItemModel.findById(id);
      if (!item) {
        res.status(404).json({ error: 'Inventory item not found' });
        return;
      }

      const hasAllocations = await InventoryAllocationModel.exists({ itemId: item._id });
      if (hasAllocations) {
        res.status(400).json({
          error: 'Cannot delete asset item because it is linked to existing bookings.',
        });
        return;
      }

      await InventoryMovementModel.deleteMany({ itemId: item._id });
      await InventoryItemModel.findByIdAndDelete(id);

      await recordAudit({
        userId: req.user?.id,
        userName: req.user?.name,
        userRole: req.user?.roleCode,
        action: 'INVENTORY_DELETED',
        entityType: 'InventoryItem',
        entityId: id,
        summary: `Deleted inventory item ${item.name} (${item.itemCode})`,
      });

      res.json({ message: 'Inventory item deleted' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
