import { Router } from 'express';
import { z } from 'zod';
import { BookingModel, CustomerModel, PaymentModel, ReceiptModel } from '../models';
import { authenticate, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../lib/permissions';
import { toNumber } from '../lib/money';
import { generateCustomerCode, normalizeMobile } from '../lib/codes';
import { formatDateOnly } from '../lib/slots';
import { recordAudit } from '../lib/audit';

const router = Router();
router.use(authenticate);

const customerSchema = z.object({
  fullName: z.string().min(2),
  mobile: z.string().min(10),
  alternateMobile: z.string().optional().nullable(),
  email: z.string().email().optional().or(z.literal('')).nullable(),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

router.get(
  '/lookup-mobile/:mobile',
  requirePermission(PERMISSIONS.CUSTOMERS_VIEW),
  async (req, res, next) => {
    try {
      const normalized = normalizeMobile(String(req.params.mobile));
      const customer = await CustomerModel.findOne({ mobile: normalized });
      res.json({ customer: customer ? customer.toJSON() : null });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/',
  requirePermission(PERMISSIONS.CUSTOMERS_VIEW),
  async (req, res, next) => {
    try {
      const search = req.query.search ? String(req.query.search).trim() : '';
      const page = Math.max(1, Number(req.query.page || 1));
      const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 20)));

      const filter: Record<string, unknown> = {};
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
        CustomerModel.countDocuments(filter),
        CustomerModel.find(filter)
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .sort({ createdAt: -1 }),
      ]);

      const custIds = customers.map((c) => c._id);
      const bookings = await BookingModel.find({
        customerId: { $in: custIds },
      }).select('customerId status totalPaid balanceAmount');

      const enriched = customers.map((c) => {
        const cBookings = bookings.filter(
          (b) => b.customerId.toString() === c._id.toString()
        );
        const totalPaid = cBookings.reduce(
          (sum, b) => sum + toNumber(b.totalPaid),
          0
        );
        const outstandingBalance = cBookings
          .filter((b) => b.status !== 'CANCELLED')
          .reduce((sum, b) => sum + toNumber(b.balanceAmount), 0);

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
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.CUSTOMERS_VIEW),
  async (req, res, next) => {
    try {
      const customer = await CustomerModel.findById(String(req.params.id));
      if (!customer) {
        res.status(404).json({ error: 'Customer not found' });
        return;
      }

      const [bookings, payments] = await Promise.all([
        BookingModel.find({ customerId: customer._id })
          .populate('hallId', 'name')
          .sort({ eventDate: -1 }),
        PaymentModel.find({ customerId: customer._id })
          .populate('bookingId', 'bookingNumber')
          .sort({ paymentDate: -1 }),
      ]);

      const receipts = await ReceiptModel.find({
        bookingId: { $in: bookings.map((b) => b._id) },
      });
      const receiptByPayment = new Map(
        receipts.map((r) => [r.paymentId.toString(), r.toJSON()])
      );

      const totalPaid = payments
        .filter((p) => p.transactionType === 'PAYMENT')
        .reduce((s, p) => s + toNumber(p.amount), 0);
      const totalRefunded = payments
        .filter((p) => p.transactionType === 'REFUND')
        .reduce((s, p) => s + toNumber(p.amount), 0);
      const outstandingBalance = bookings
        .filter((b) => b.status !== 'CANCELLED')
        .reduce((s, b) => s + toNumber(b.balanceAmount), 0);

      res.json({
        customer: {
          ...customer.toJSON(),
          totalPaid,
          totalRefunded,
          outstandingBalance,
          bookings: bookings.map((b) => ({
            ...b.toJSON(),
            eventDate: formatDateOnly(b.eventDate),
            hall: b.hallId,
          })),
          payments: payments.map((p) => ({
            ...p.toJSON(),
            booking: p.bookingId,
            receipt: receiptByPayment.get(p._id.toString()) || null,
          })),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/',
  requirePermission(PERMISSIONS.CUSTOMERS_MANAGE),
  async (req, res, next) => {
    try {
      const parsed = customerSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid customer data', details: parsed.error.flatten() });
        return;
      }

      const mobile = normalizeMobile(parsed.data.mobile);
      if (mobile.length < 10) {
        res.status(400).json({ error: 'Please provide a valid 10-digit mobile number' });
        return;
      }

      const existing = await CustomerModel.findOne({ mobile });
      if (existing) {
        res.status(409).json({
          error: `Customer already exists with mobile +91 ${mobile} (${existing.fullName})`,
          existingCustomer: existing.toJSON(),
        });
        return;
      }

      const customerCode = await generateCustomerCode();
      const customer = await CustomerModel.create({
        customerCode,
        fullName: parsed.data.fullName,
        mobile,
        alternateMobile: parsed.data.alternateMobile
          ? normalizeMobile(parsed.data.alternateMobile)
          : undefined,
        email: parsed.data.email || undefined,
        address: parsed.data.address || undefined,
        city: parsed.data.city || undefined,
        notes: parsed.data.notes || undefined,
      });

      await recordAudit({
        userId: req.user?.id,
        userName: req.user?.name,
        userRole: req.user?.roleCode,
        action: 'CUSTOMER_CREATED',
        entityType: 'Customer',
        entityId: customer._id.toString(),
        summary: `Created customer ${customer.fullName} (${customer.customerCode})`,
      });

      res.status(201).json({ customer: customer.toJSON() });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id',
  requirePermission(PERMISSIONS.CUSTOMERS_MANAGE),
  async (req, res, next) => {
    try {
      const parsed = customerSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid customer update', details: parsed.error.flatten() });
        return;
      }

      const customer = await CustomerModel.findById(String(req.params.id));
      if (!customer) {
        res.status(404).json({ error: 'Customer not found' });
        return;
      }

      if (parsed.data.mobile) {
        const mobile = normalizeMobile(parsed.data.mobile);
        const dup = await CustomerModel.findOne({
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

      if (parsed.data.fullName !== undefined) customer.fullName = parsed.data.fullName;
      if (parsed.data.alternateMobile !== undefined) {
        customer.alternateMobile = parsed.data.alternateMobile
          ? normalizeMobile(parsed.data.alternateMobile)
          : undefined;
      }
      if (parsed.data.email !== undefined) customer.email = parsed.data.email || undefined;
      if (parsed.data.address !== undefined)
        customer.address = parsed.data.address || undefined;
      if (parsed.data.city !== undefined) customer.city = parsed.data.city || undefined;
      if (parsed.data.notes !== undefined) customer.notes = parsed.data.notes || undefined;

      await customer.save();

      await recordAudit({
        userId: req.user?.id,
        userName: req.user?.name,
        userRole: req.user?.roleCode,
        action: 'CUSTOMER_UPDATED',
        entityType: 'Customer',
        entityId: customer._id.toString(),
        summary: `Updated customer ${customer.fullName} (${customer.customerCode})`,
      });

      res.json({ customer: customer.toJSON() });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
