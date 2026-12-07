import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import {
  AuditLogModel,
  BookingModel,
  BusinessSettingsModel,
  CustomerModel,
  HallModel,
  RoleModel,
  UserModel,
} from '../models';
import { authenticate, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../lib/permissions';
import { toDecimal128 } from '../lib/money';
import { recordAudit } from '../lib/audit';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  requirePermission(PERMISSIONS.DASHBOARD_VIEW),
  async (_req, res, next) => {
    try {
      const settings = await BusinessSettingsModel.findOneAndUpdate(
        { _id: 'default' },
        { $setOnInsert: { _id: 'default' } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      res.json({ settings: settings.toJSON() });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/',
  requirePermission(PERMISSIONS.SETTINGS_MANAGE),
  async (req, res, next) => {
    try {
      const schema = z.object({
        businessName: z.string().min(2).optional(),
        businessLogo: z.string().optional().nullable(),
        address: z.string().optional(),
        phone: z.string().optional(),
        email: z.string().email().optional(),
        gstin: z.string().optional(),
        receiptPrefix: z.string().min(1).max(10).optional(),
        bookingPrefix: z.string().min(1).max(10).optional(),
        defaultTaxRate: z.coerce.number().min(0).max(50).optional(),
        currency: z.string().optional(),
        timezone: z.string().optional(),
        tentativeExpiryHours: z.coerce.number().int().min(1).max(720).optional(),
        slotConfig: z.record(z.unknown()).optional(),
        paymentTerms: z.string().optional(),
        receiptFooter: z.string().optional(),
        whatsappContact: z.string().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid settings payload', details: parsed.error.flatten() });
        return;
      }

      const d = parsed.data;
      const update: Record<string, unknown> = {};
      if (d.businessName !== undefined) update.businessName = d.businessName;
      if (d.businessLogo !== undefined) update.businessLogo = d.businessLogo;
      if (d.address !== undefined) update.address = d.address;
      if (d.phone !== undefined) update.phone = d.phone;
      if (d.email !== undefined) update.email = d.email;
      if (d.gstin !== undefined) update.gstin = d.gstin;
      if (d.receiptPrefix !== undefined) update.receiptPrefix = d.receiptPrefix;
      if (d.bookingPrefix !== undefined) update.bookingPrefix = d.bookingPrefix;
      if (d.defaultTaxRate !== undefined)
        update.defaultTaxRate = toDecimal128(d.defaultTaxRate);
      if (d.currency !== undefined) update.currency = d.currency;
      if (d.timezone !== undefined) update.timezone = d.timezone;
      if (d.tentativeExpiryHours !== undefined)
        update.tentativeExpiryHours = d.tentativeExpiryHours;
      if (d.slotConfig !== undefined) update.slotConfig = d.slotConfig;
      if (d.paymentTerms !== undefined) update.paymentTerms = d.paymentTerms;
      if (d.receiptFooter !== undefined) update.receiptFooter = d.receiptFooter;
      if (d.whatsappContact !== undefined) update.whatsappContact = d.whatsappContact;

      const updated = await BusinessSettingsModel.findOneAndUpdate(
        { _id: 'default' },
        { $set: update },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );

      await recordAudit({
        userId: req.user?.id,
        userName: req.user?.name,
        userRole: req.user?.roleCode,
        action: 'SETTINGS_UPDATED',
        entityType: 'BusinessSettings',
        entityId: 'default',
        summary: 'Updated business settings & configuration',
      });

      res.json({ settings: updated.toJSON() });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/roles',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  async (_req, res, next) => {
    try {
      const roles = await RoleModel.find().sort({ code: 1 });
      res.json({ roles: roles.map((r) => r.toJSON()) });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/users',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  async (_req, res, next) => {
    try {
      const users = await UserModel.find().populate('roleId').sort({ createdAt: 1 });
      res.json({
        users: users.map((u) => {
          const role = u.roleId as unknown as {
            _id: { toString: () => string };
            code: string;
            name: string;
          };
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
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/users',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  async (req, res, next) => {
    try {
      const schema = z.object({
        name: z.string().min(2),
        email: z.string().email(),
        phone: z.string().optional(),
        password: z.string().min(6),
        roleId: z.string().min(1),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid user payload', details: parsed.error.flatten() });
        return;
      }

      const email = parsed.data.email.toLowerCase().trim();
      const exists = await UserModel.findOne({ email });
      if (exists) {
        res.status(409).json({ error: 'User with this email already exists' });
        return;
      }

      const passwordHash = await bcrypt.hash(parsed.data.password, 10);
      const user = await UserModel.create({
        name: parsed.data.name,
        email,
        phone: parsed.data.phone,
        passwordHash,
        roleId: parsed.data.roleId,
      });
      await user.populate('roleId');

      const role = user.roleId as unknown as {
        _id: { toString: () => string };
        code: string;
        name: string;
      };

      await recordAudit({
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
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/users/:id',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  async (req, res, next) => {
    try {
      const schema = z.object({
        name: z.string().min(2).optional(),
        phone: z.string().optional(),
        roleId: z.string().optional(),
        isActive: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid user update' });
        return;
      }

      const user = await UserModel.findByIdAndUpdate(
        String(req.params.id),
        { $set: parsed.data },
        { new: true }
      ).populate('roleId');

      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const role = user.roleId as unknown as {
        _id: { toString: () => string };
        code: string;
        name: string;
      };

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
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/audit-logs',
  requirePermission(PERMISSIONS.AUDIT_VIEW),
  async (req, res, next) => {
    try {
      const limit = Math.min(200, Number(req.query.limit || 60));
      const logs = await AuditLogModel.find().sort({ createdAt: -1 }).limit(limit);
      res.json({ logs: logs.map((l) => l.toJSON()) });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/global-search', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      res.json({ bookings: [], customers: [], halls: [] });
      return;
    }

    const regex = new RegExp(q, 'i');
    const [customers, halls, matchingCusts] = await Promise.all([
      CustomerModel.find({
        $or: [{ fullName: regex }, { mobile: regex }, { customerCode: regex }],
      }).limit(5),
      HallModel.find({
        $or: [{ name: regex }, { location: regex }],
      }).limit(5),
      CustomerModel.find({
        $or: [{ fullName: regex }, { mobile: regex }],
      }).select('_id'),
    ]);

    const bookings = await BookingModel.find({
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
  } catch (err) {
    next(err);
  }
});

export default router;
