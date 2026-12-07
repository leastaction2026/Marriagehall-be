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
const expenseSchema = zod_1.z.object({
    category: zod_1.z.enum([
        'ELECTRICITY',
        'STAFF_SALARY',
        'MAINTENANCE',
        'CLEANING',
        'REPAIRS',
        'WATER',
        'OTHER',
    ]),
    description: zod_1.z.string().min(2),
    amount: zod_1.z.coerce.number().positive(),
    paymentDate: zod_1.z.string().min(10),
    paymentMethod: zod_1.z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE']),
    vendorId: zod_1.z.string().optional().nullable(),
    vendorName: zod_1.z.string().min(2),
    notes: zod_1.z.string().optional().nullable(),
    attachmentUrl: zod_1.z.string().optional().nullable(),
});
router.get('/vendors', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.EXPENSES_VIEW), async (_req, res, next) => {
    try {
        const vendors = await models_1.VendorModel.find().sort({ name: 1 });
        res.json({ vendors: vendors.map((v) => v.toJSON()) });
    }
    catch (err) {
        next(err);
    }
});
router.post('/vendors', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.EXPENSES_MANAGE), async (req, res, next) => {
    try {
        const schema = zod_1.z.object({
            name: zod_1.z.string().min(2),
            phone: zod_1.z.string().optional(),
            email: zod_1.z.string().optional(),
            category: zod_1.z.string().optional(),
            gstin: zod_1.z.string().optional(),
            address: zod_1.z.string().optional(),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid vendor payload' });
            return;
        }
        const vendor = await models_1.VendorModel.create(parsed.data);
        res.status(201).json({ vendor: vendor.toJSON() });
    }
    catch (err) {
        next(err);
    }
});
router.get('/', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.EXPENSES_VIEW), async (req, res, next) => {
    try {
        const category = req.query.category ? String(req.query.category) : undefined;
        const from = req.query.from ? (0, slots_1.parseDateOnly)(String(req.query.from)) : undefined;
        const to = req.query.to ? (0, slots_1.parseDateOnly)(String(req.query.to)) : undefined;
        const search = req.query.search ? String(req.query.search).trim() : '';
        const filter = {};
        if (category)
            filter.category = category;
        if (from && to)
            filter.paymentDate = { $gte: from, $lte: to };
        if (search) {
            const regex = new RegExp(search, 'i');
            filter.$or = [
                { expenseCode: regex },
                { description: regex },
                { vendorName: regex },
            ];
        }
        const expenses = await models_1.ExpenseModel.find(filter)
            .sort({ paymentDate: -1 })
            .populate('vendorId')
            .populate('recordedById', 'name');
        const byCategory = new Map();
        let totalExpenses = 0;
        for (const e of expenses) {
            const amt = (0, money_1.toNumber)(e.amount);
            totalExpenses += amt;
            byCategory.set(e.category, (byCategory.get(e.category) || 0) + amt);
        }
        res.json({
            expenses: expenses.map((e) => ({
                ...e.toJSON(),
                paymentDate: (0, slots_1.formatDateOnly)(e.paymentDate),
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
    }
    catch (err) {
        next(err);
    }
});
router.post('/', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.EXPENSES_MANAGE), async (req, res, next) => {
    try {
        const parsed = expenseSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid expense payload', details: parsed.error.flatten() });
            return;
        }
        const expenseCode = await (0, codes_1.generateExpenseCode)();
        const d = parsed.data;
        let vendorId = d.vendorId || null;
        if (!vendorId && d.vendorName) {
            const vendor = await models_1.VendorModel.findOneAndUpdate({ name: d.vendorName.trim() }, { $setOnInsert: { name: d.vendorName.trim() } }, { upsert: true, new: true });
            vendorId = vendor._id.toString();
        }
        const expense = await models_1.ExpenseModel.create({
            expenseCode,
            category: d.category,
            description: d.description,
            amount: (0, money_1.toDecimal128)(d.amount),
            paymentDate: (0, slots_1.parseDateOnly)(d.paymentDate),
            paymentMethod: d.paymentMethod,
            vendorId,
            vendorName: d.vendorName.trim(),
            notes: d.notes || undefined,
            attachmentUrl: d.attachmentUrl || undefined,
            recordedById: req.user?.id || null,
        });
        await (0, audit_1.recordAudit)({
            userId: req.user?.id,
            userName: req.user?.name,
            userRole: req.user?.roleCode,
            action: 'EXPENSE_CREATED',
            entityType: 'Expense',
            entityId: expense._id.toString(),
            summary: `Recorded expense ${expense.expenseCode} (INR ${(0, money_1.toNumber)(expense.amount)}) for ${expense.description}`,
        });
        res.status(201).json({
            expense: {
                ...expense.toJSON(),
                paymentDate: (0, slots_1.formatDateOnly)(expense.paymentDate),
            },
        });
    }
    catch (err) {
        next(err);
    }
});
router.put('/:id', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.EXPENSES_MANAGE), async (req, res, next) => {
    try {
        const parsed = expenseSchema.partial().safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid expense update' });
            return;
        }
        const expense = await models_1.ExpenseModel.findById(String(req.params.id));
        if (!expense) {
            res.status(404).json({ error: 'Expense not found' });
            return;
        }
        if (parsed.data.category !== undefined)
            expense.category = parsed.data.category;
        if (parsed.data.description !== undefined)
            expense.description = parsed.data.description;
        if (parsed.data.amount !== undefined)
            expense.amount = (0, money_1.toDecimal128)(parsed.data.amount);
        if (parsed.data.paymentDate !== undefined)
            expense.paymentDate = (0, slots_1.parseDateOnly)(parsed.data.paymentDate);
        if (parsed.data.paymentMethod !== undefined)
            expense.paymentMethod = parsed.data.paymentMethod;
        if (parsed.data.vendorName !== undefined)
            expense.vendorName = parsed.data.vendorName;
        if (parsed.data.notes !== undefined)
            expense.notes = parsed.data.notes || undefined;
        if (parsed.data.attachmentUrl !== undefined)
            expense.attachmentUrl = parsed.data.attachmentUrl || undefined;
        await expense.save();
        res.json({
            expense: {
                ...expense.toJSON(),
                paymentDate: (0, slots_1.formatDateOnly)(expense.paymentDate),
            },
        });
    }
    catch (err) {
        next(err);
    }
});
router.delete('/:id', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.EXPENSES_MANAGE), async (req, res, next) => {
    try {
        const id = String(req.params.id);
        await models_1.ExpenseModel.findByIdAndDelete(id);
        await (0, audit_1.recordAudit)({
            userId: req.user?.id,
            userName: req.user?.name,
            userRole: req.user?.roleCode,
            action: 'EXPENSE_DELETED',
            entityType: 'Expense',
            entityId: id,
            summary: `Deleted expense record ${id}`,
        });
        res.json({ message: 'Expense deleted' });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
