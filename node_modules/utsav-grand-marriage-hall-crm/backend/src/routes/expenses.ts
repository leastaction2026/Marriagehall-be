import { Router } from 'express';
import { z } from 'zod';
import {
  ExpenseCategory,
  ExpenseModel,
  PaymentMethod,
  VendorModel,
} from '../models';
import { authenticate, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../lib/permissions';
import { toDecimal128, toNumber } from '../lib/money';
import { formatDateOnly, parseDateOnly } from '../lib/slots';
import { generateExpenseCode } from '../lib/codes';
import { recordAudit } from '../lib/audit';

const router = Router();
router.use(authenticate);

const expenseSchema = z.object({
  category: z.enum([
    'ELECTRICITY',
    'STAFF_SALARY',
    'MAINTENANCE',
    'CLEANING',
    'REPAIRS',
    'WATER',
    'OTHER',
  ]),
  description: z.string().min(2),
  amount: z.coerce.number().positive(),
  paymentDate: z.string().min(10),
  paymentMethod: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE']),
  vendorId: z.string().optional().nullable(),
  vendorName: z.string().min(2),
  notes: z.string().optional().nullable(),
  attachmentUrl: z.string().optional().nullable(),
});

router.get(
  '/vendors',
  requirePermission(PERMISSIONS.EXPENSES_VIEW),
  async (_req, res, next) => {
    try {
      const vendors = await VendorModel.find().sort({ name: 1 });
      res.json({ vendors: vendors.map((v) => v.toJSON()) });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/vendors',
  requirePermission(PERMISSIONS.EXPENSES_MANAGE),
  async (req, res, next) => {
    try {
      const schema = z.object({
        name: z.string().min(2),
        phone: z.string().optional(),
        email: z.string().optional(),
        category: z.string().optional(),
        gstin: z.string().optional(),
        address: z.string().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid vendor payload' });
        return;
      }
      const vendor = await VendorModel.create(parsed.data);
      res.status(201).json({ vendor: vendor.toJSON() });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/',
  requirePermission(PERMISSIONS.EXPENSES_VIEW),
  async (req, res, next) => {
    try {
      const category = req.query.category ? String(req.query.category) : undefined;
      const from = req.query.from ? parseDateOnly(String(req.query.from)) : undefined;
      const to = req.query.to ? parseDateOnly(String(req.query.to)) : undefined;
      const search = req.query.search ? String(req.query.search).trim() : '';

      const filter: Record<string, unknown> = {};
      if (category) filter.category = category as ExpenseCategory;
      if (from && to) filter.paymentDate = { $gte: from, $lte: to };
      if (search) {
        const regex = new RegExp(search, 'i');
        filter.$or = [
          { expenseCode: regex },
          { description: regex },
          { vendorName: regex },
        ];
      }

      const expenses = await ExpenseModel.find(filter)
        .sort({ paymentDate: -1 })
        .populate('vendorId')
        .populate('recordedById', 'name');

      const byCategory = new Map<string, number>();
      let totalExpenses = 0;
      for (const e of expenses) {
        const amt = toNumber(e.amount);
        totalExpenses += amt;
        byCategory.set(e.category, (byCategory.get(e.category) || 0) + amt);
      }

      res.json({
        expenses: expenses.map((e) => ({
          ...e.toJSON(),
          paymentDate: formatDateOnly(e.paymentDate),
        })),
        summary: {
          totalExpenses,
          count: expenses.length,
          byCategory: Array.from(byCategory.entries()).map(([cat, total]) => ({
            category: cat,
            total,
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
  requirePermission(PERMISSIONS.EXPENSES_MANAGE),
  async (req, res, next) => {
    try {
      const parsed = expenseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid expense payload', details: parsed.error.flatten() });
        return;
      }

      const expenseCode = await generateExpenseCode();
      const d = parsed.data;

      let vendorId = d.vendorId || null;
      if (!vendorId && d.vendorName) {
        const vendor = await VendorModel.findOneAndUpdate(
          { name: d.vendorName.trim() },
          { $setOnInsert: { name: d.vendorName.trim() } },
          { upsert: true, new: true }
        );
        vendorId = vendor._id.toString();
      }

      const expense = await ExpenseModel.create({
        expenseCode,
        category: d.category as ExpenseCategory,
        description: d.description,
        amount: toDecimal128(d.amount),
        paymentDate: parseDateOnly(d.paymentDate),
        paymentMethod: d.paymentMethod as PaymentMethod,
        vendorId,
        vendorName: d.vendorName.trim(),
        notes: d.notes || undefined,
        attachmentUrl: d.attachmentUrl || undefined,
        recordedById: req.user?.id || null,
      });

      await recordAudit({
        userId: req.user?.id,
        userName: req.user?.name,
        userRole: req.user?.roleCode,
        action: 'EXPENSE_CREATED',
        entityType: 'Expense',
        entityId: expense._id.toString(),
        summary: `Recorded expense ${expense.expenseCode} (INR ${toNumber(expense.amount)}) for ${expense.description}`,
      });

      res.status(201).json({
        expense: {
          ...expense.toJSON(),
          paymentDate: formatDateOnly(expense.paymentDate),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id',
  requirePermission(PERMISSIONS.EXPENSES_MANAGE),
  async (req, res, next) => {
    try {
      const parsed = expenseSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid expense update' });
        return;
      }

      const expense = await ExpenseModel.findById(String(req.params.id));
      if (!expense) {
        res.status(404).json({ error: 'Expense not found' });
        return;
      }

      if (parsed.data.category !== undefined) expense.category = parsed.data.category;
      if (parsed.data.description !== undefined)
        expense.description = parsed.data.description;
      if (parsed.data.amount !== undefined)
        expense.amount = toDecimal128(parsed.data.amount);
      if (parsed.data.paymentDate !== undefined)
        expense.paymentDate = parseDateOnly(parsed.data.paymentDate);
      if (parsed.data.paymentMethod !== undefined)
        expense.paymentMethod = parsed.data.paymentMethod;
      if (parsed.data.vendorName !== undefined)
        expense.vendorName = parsed.data.vendorName;
      if (parsed.data.notes !== undefined) expense.notes = parsed.data.notes || undefined;
      if (parsed.data.attachmentUrl !== undefined)
        expense.attachmentUrl = parsed.data.attachmentUrl || undefined;

      await expense.save();

      res.json({
        expense: {
          ...expense.toJSON(),
          paymentDate: formatDateOnly(expense.paymentDate),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id',
  requirePermission(PERMISSIONS.EXPENSES_MANAGE),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      await ExpenseModel.findByIdAndDelete(id);
      await recordAudit({
        userId: req.user?.id,
        userName: req.user?.name,
        userRole: req.user?.roleCode,
        action: 'EXPENSE_DELETED',
        entityType: 'Expense',
        entityId: id,
        summary: `Deleted expense record ${id}`,
      });
      res.json({ message: 'Expense deleted' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
