"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const exceljs_1 = __importDefault(require("exceljs"));
const models_1 = require("../models");
const auth_1 = require("../middleware/auth");
const permissions_1 = require("../lib/permissions");
const money_1 = require("../lib/money");
const slots_1 = require("../lib/slots");
const pdfService_1 = require("../services/pdfService");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
async function generateReportData(reportType, fromStr, toStr, hallId) {
    const now = new Date();
    const defaultFrom = (0, slots_1.formatDateOnly)(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
    const defaultTo = (0, slots_1.formatDateOnly)(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 0)));
    const from = (0, slots_1.parseDateOnly)(fromStr || defaultFrom);
    const to = (0, slots_1.parseDateOnly)(toStr || defaultTo);
    const toPlusOne = new Date(to);
    toPlusOne.setUTCDate(toPlusOne.getUTCDate() + 1);
    const subtitle = `Period: ${(0, slots_1.formatDateOnly)(from)} to ${(0, slots_1.formatDateOnly)(to)}`;
    switch (reportType) {
        case 'daily-booking':
        case 'monthly-booking': {
            const bookings = await models_1.BookingModel.find({
                eventDate: { $gte: from, $lte: to },
                ...(hallId ? { hallId } : {}),
            })
                .populate('customerId', 'fullName')
                .populate('hallId', 'name')
                .sort({ eventDate: 1, startTime: 1 });
            const totalValue = bookings
                .filter((b) => b.status !== 'CANCELLED')
                .reduce((s, b) => s + (0, money_1.toNumber)(b.grandTotal), 0);
            return {
                title: reportType === 'daily-booking'
                    ? 'Daily Booking Report'
                    : 'Monthly Booking Report',
                subtitle,
                columns: [
                    'Booking ID',
                    'Event Date',
                    'Hall',
                    'Slot',
                    'Customer',
                    'Event Type',
                    'Guests',
                    'Status',
                    'Grand Total (INR)',
                    'Balance (INR)',
                ],
                rows: bookings.map((b) => {
                    const cust = b.customerId;
                    const hall = b.hallId;
                    return [
                        b.bookingNumber,
                        (0, slots_1.formatDateOnly)(b.eventDate),
                        hall?.name || '-',
                        b.slotType.replace('_', ' '),
                        cust?.fullName || '-',
                        b.eventType,
                        b.guestCount,
                        b.status,
                        (0, money_1.toNumber)(b.grandTotal),
                        (0, money_1.toNumber)(b.balanceAmount),
                    ];
                }),
                summary: {
                    'Total Bookings': bookings.length,
                    'Active Booking Value': (0, money_1.formatINR)(totalValue),
                },
            };
        }
        case 'hall-occupancy': {
            const [halls, bookings] = await Promise.all([
                models_1.HallModel.find(hallId ? { _id: hallId } : {}),
                models_1.BookingModel.find({
                    eventDate: { $gte: from, $lte: to },
                    ...(hallId ? { hallId } : {}),
                    status: { $in: ['CONFIRMED', 'COMPLETED'] },
                }),
            ]);
            const days = Math.max(1, Math.round((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24)) + 1);
            return {
                title: 'Hall Occupancy Report',
                subtitle,
                columns: [
                    'Hall Code',
                    'Hall Name',
                    'Capacity',
                    'Confirmed Events',
                    'Booked Days',
                    'Occupancy %',
                    'Revenue Value (INR)',
                ],
                rows: halls.map((h) => {
                    const hBookings = bookings.filter((b) => b.hallId.toString() === h._id.toString());
                    const uniqueDays = new Set(hBookings.map((b) => (0, slots_1.formatDateOnly)(b.eventDate))).size;
                    const occPct = Math.min(100, Math.round((uniqueDays / days) * 100));
                    const rev = hBookings.reduce((s, b) => s + (0, money_1.toNumber)(b.grandTotal), 0);
                    return [
                        h.hallCode,
                        h.name,
                        h.seatingCapacity,
                        hBookings.length,
                        uniqueDays,
                        `${occPct}%`,
                        rev,
                    ];
                }),
                summary: {
                    'Halls Analyzed': halls.length,
                    'Days in Period': days,
                },
            };
        }
        case 'revenue': {
            const bookings = await models_1.BookingModel.find({
                eventDate: { $gte: from, $lte: to },
                ...(hallId ? { hallId } : {}),
                status: { $in: ['CONFIRMED', 'COMPLETED'] },
            })
                .populate('hallId', 'name')
                .populate('customerId', 'fullName')
                .sort({ eventDate: 1 });
            const gross = bookings.reduce((s, b) => s + (0, money_1.toNumber)(b.grandTotal), 0);
            const collected = bookings.reduce((s, b) => s + (0, money_1.toNumber)(b.totalPaid), 0);
            return {
                title: 'Revenue Report',
                subtitle,
                columns: [
                    'Booking ID',
                    'Event Date',
                    'Hall',
                    'Customer',
                    'Hall Rent',
                    'Services & Extras',
                    'Tax',
                    'Grand Total',
                    'Paid',
                ],
                rows: bookings.map((b) => {
                    const hall = b.hallId;
                    const cust = b.customerId;
                    return [
                        b.bookingNumber,
                        (0, slots_1.formatDateOnly)(b.eventDate),
                        hall?.name || '-',
                        cust?.fullName || '-',
                        (0, money_1.toNumber)(b.hallRent),
                        (0, money_1.toNumber)(b.servicesTotal) +
                            (0, money_1.toNumber)(b.decorationCharges) +
                            (0, money_1.toNumber)(b.cateringCharges) +
                            (0, money_1.toNumber)(b.otherCharges) -
                            (0, money_1.toNumber)(b.discount),
                        (0, money_1.toNumber)(b.taxAmount),
                        (0, money_1.toNumber)(b.grandTotal),
                        (0, money_1.toNumber)(b.totalPaid),
                    ];
                }),
                summary: {
                    'Total Billed Revenue': (0, money_1.formatINR)(gross),
                    'Total Collected': (0, money_1.formatINR)(collected),
                },
            };
        }
        case 'pending-payment': {
            const allActive = await models_1.BookingModel.find({
                ...(hallId ? { hallId } : {}),
                status: { $in: ['CONFIRMED', 'TENTATIVE', 'COMPLETED'] },
            })
                .populate('customerId', 'fullName mobile')
                .populate('hallId', 'name')
                .sort({ eventDate: 1 });
            const bookings = allActive.filter((b) => (0, money_1.toNumber)(b.balanceAmount) > 0);
            const totalDue = bookings.reduce((s, b) => s + (0, money_1.toNumber)(b.balanceAmount), 0);
            return {
                title: 'Pending Payment Report',
                subtitle: 'All Active Bookings with Outstanding Balance',
                columns: [
                    'Booking ID',
                    'Event Date',
                    'Hall',
                    'Customer',
                    'Mobile',
                    'Grand Total',
                    'Paid',
                    'Pending Balance',
                ],
                rows: bookings.map((b) => {
                    const cust = b.customerId;
                    const hall = b.hallId;
                    return [
                        b.bookingNumber,
                        (0, slots_1.formatDateOnly)(b.eventDate),
                        hall?.name || '-',
                        cust?.fullName || '-',
                        cust?.mobile || '-',
                        (0, money_1.toNumber)(b.grandTotal),
                        (0, money_1.toNumber)(b.totalPaid),
                        (0, money_1.toNumber)(b.balanceAmount),
                    ];
                }),
                summary: {
                    'Pending Accounts': bookings.length,
                    'Total Outstanding': (0, money_1.formatINR)(totalDue),
                },
            };
        }
        case 'customer': {
            const [customers, bookings] = await Promise.all([
                models_1.CustomerModel.find().sort({ createdAt: -1 }),
                models_1.BookingModel.find({}, 'customerId status totalPaid balanceAmount'),
            ]);
            return {
                title: 'Customer CRM Report',
                subtitle: 'Lifetime Value & Outstanding Balances',
                columns: [
                    'Customer ID',
                    'Full Name',
                    'Mobile',
                    'City',
                    'Bookings',
                    'Total Paid (INR)',
                    'Pending Balance (INR)',
                ],
                rows: customers.map((c) => {
                    const cBookings = bookings.filter((b) => b.customerId.toString() === c._id.toString());
                    return [
                        c.customerCode,
                        c.fullName,
                        c.mobile,
                        c.city || '-',
                        cBookings.length,
                        cBookings.reduce((s, b) => s + (0, money_1.toNumber)(b.totalPaid), 0),
                        cBookings
                            .filter((b) => b.status !== 'CANCELLED')
                            .reduce((s, b) => s + (0, money_1.toNumber)(b.balanceAmount), 0),
                    ];
                }),
                summary: {
                    'Total Customers': customers.length,
                },
            };
        }
        case 'inventory-utilization': {
            const [items, allocations] = await Promise.all([
                models_1.InventoryItemModel.find().sort({ name: 1 }),
                models_1.InventoryAllocationModel.find({
                    eventDate: { $gte: from, $lte: to },
                    status: { $in: ['ALLOCATED', 'RETURNED'] },
                }),
            ]);
            return {
                title: 'Inventory Utilization Report',
                subtitle,
                columns: [
                    'Item Code',
                    'Item Name',
                    'Category',
                    'Total Stock',
                    'Damaged',
                    'Maintenance',
                    'Times Allocated',
                    'Total Units Allocated',
                ],
                rows: items.map((i) => {
                    const iAllocs = allocations.filter((a) => a.itemId.toString() === i._id.toString());
                    return [
                        i.itemCode,
                        i.name,
                        i.category.replace('_', ' '),
                        i.totalQuantity,
                        i.damagedQuantity,
                        i.underMaintenanceQuantity,
                        iAllocs.length,
                        iAllocs.reduce((s, a) => s + a.quantity, 0),
                    ];
                }),
                summary: {
                    'Total Asset Types': items.length,
                },
            };
        }
        case 'expense': {
            const expenses = await models_1.ExpenseModel.find({
                paymentDate: { $gte: from, $lte: to },
            }).sort({ paymentDate: -1 });
            const total = expenses.reduce((s, e) => s + (0, money_1.toNumber)(e.amount), 0);
            return {
                title: 'Expense Report',
                subtitle,
                columns: [
                    'Expense ID',
                    'Date',
                    'Category',
                    'Vendor',
                    'Description',
                    'Method',
                    'Amount (INR)',
                ],
                rows: expenses.map((e) => [
                    e.expenseCode,
                    (0, slots_1.formatDateOnly)(e.paymentDate),
                    e.category.replace('_', ' '),
                    e.vendorName,
                    e.description,
                    e.paymentMethod.replace('_', ' '),
                    (0, money_1.toNumber)(e.amount),
                ]),
                summary: {
                    'Expense Entries': expenses.length,
                    'Total Expenses': (0, money_1.formatINR)(total),
                },
            };
        }
        case 'profit-loss': {
            const [payments, expenses] = await Promise.all([
                models_1.PaymentModel.find({ paymentDate: { $gte: from, $lt: toPlusOne } }),
                models_1.ExpenseModel.find({ paymentDate: { $gte: from, $lte: to } }),
            ]);
            const grossReceipts = payments
                .filter((p) => p.transactionType === 'PAYMENT')
                .reduce((s, p) => s + (0, money_1.toNumber)(p.amount), 0);
            const refunds = payments
                .filter((p) => p.transactionType === 'REFUND')
                .reduce((s, p) => s + (0, money_1.toNumber)(p.amount), 0);
            const netRevenue = grossReceipts - refunds;
            const totalExpense = expenses.reduce((s, e) => s + (0, money_1.toNumber)(e.amount), 0);
            const netProfit = netRevenue - totalExpense;
            return {
                title: 'Profit & Loss Summary',
                subtitle,
                columns: ['Line Item', 'Category', 'Amount (INR)'],
                rows: [
                    ['Gross Booking Collections', 'Income', grossReceipts],
                    ['Customer Refunds Issued', 'Deduction', -refunds],
                    ['Net Operating Revenue', 'Income Subtotal', netRevenue],
                    ['Operating Expenses', 'Expense', -totalExpense],
                    ['Net Profit / (Loss)', 'Bottom Line', netProfit],
                ],
                summary: {
                    'Net Revenue': (0, money_1.formatINR)(netRevenue),
                    'Total Expenses': (0, money_1.formatINR)(totalExpense),
                    'Net Profit': (0, money_1.formatINR)(netProfit),
                },
            };
        }
        case 'cancellation': {
            const cancelled = await models_1.BookingModel.find({
                status: 'CANCELLED',
                ...(hallId ? { hallId } : {}),
                eventDate: { $gte: from, $lte: to },
            })
                .populate('customerId', 'fullName')
                .populate('hallId', 'name')
                .sort({ cancelledAt: -1 });
            return {
                title: 'Cancellation Report',
                subtitle,
                columns: [
                    'Booking ID',
                    'Event Date',
                    'Hall',
                    'Customer',
                    'Booking Value',
                    'Paid Retained',
                    'Refunded',
                    'Reason',
                ],
                rows: cancelled.map((b) => {
                    const hall = b.hallId;
                    const cust = b.customerId;
                    return [
                        b.bookingNumber,
                        (0, slots_1.formatDateOnly)(b.eventDate),
                        hall?.name || '-',
                        cust?.fullName || '-',
                        (0, money_1.toNumber)(b.grandTotal),
                        (0, money_1.toNumber)(b.totalPaid),
                        (0, money_1.toNumber)(b.totalRefunded),
                        b.cancellationReason || '-',
                    ];
                }),
                summary: {
                    'Cancelled Bookings': cancelled.length,
                },
            };
        }
        case 'payment-collection':
        default: {
            const payments = await models_1.PaymentModel.find({
                paymentDate: { $gte: from, $lt: toPlusOne },
            })
                .populate('customerId', 'fullName')
                .populate('bookingId', 'bookingNumber hallId')
                .sort({ paymentDate: -1 });
            const filtered = hallId
                ? payments.filter((p) => {
                    const b = p.bookingId;
                    return b?.hallId?.toString() === hallId;
                })
                : payments;
            const receipts = await models_1.ReceiptModel.find({
                paymentId: { $in: filtered.map((p) => p._id) },
            });
            const rcpMap = new Map(receipts.map((r) => [r.paymentId.toString(), r.receiptNumber]));
            const collected = filtered
                .filter((p) => p.transactionType === 'PAYMENT')
                .reduce((s, p) => s + (0, money_1.toNumber)(p.amount), 0);
            return {
                title: 'Payment Collection Report',
                subtitle,
                columns: [
                    'Txn Code',
                    'Receipt No',
                    'Date',
                    'Booking ID',
                    'Customer',
                    'Type',
                    'Method',
                    'Amount (INR)',
                ],
                rows: filtered.map((p) => {
                    const cust = p.customerId;
                    const bk = p.bookingId;
                    return [
                        p.transactionCode,
                        rcpMap.get(p._id.toString()) || '-',
                        (0, slots_1.formatDateOnly)(p.paymentDate),
                        bk?.bookingNumber || '-',
                        cust?.fullName || '-',
                        p.transactionType,
                        p.paymentMethod.replace('_', ' '),
                        (0, money_1.toNumber)(p.amount),
                    ];
                }),
                summary: {
                    Transactions: filtered.length,
                    'Total Collected': (0, money_1.formatINR)(collected),
                },
            };
        }
    }
}
router.get('/:type', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.REPORTS_VIEW), async (req, res, next) => {
    try {
        const report = await generateReportData(String(req.params.type), req.query.from ? String(req.query.from) : undefined, req.query.to ? String(req.query.to) : undefined, req.query.hallId ? String(req.query.hallId) : undefined);
        res.json(report);
    }
    catch (err) {
        next(err);
    }
});
router.get('/:type/export', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.REPORTS_EXPORT), async (req, res, next) => {
    try {
        const format = req.query.format === 'pdf' ? 'pdf' : 'xlsx';
        const report = await generateReportData(String(req.params.type), req.query.from ? String(req.query.from) : undefined, req.query.to ? String(req.query.to) : undefined, req.query.hallId ? String(req.query.hallId) : undefined);
        if (format === 'pdf') {
            const settings = await models_1.BusinessSettingsModel.findById('default');
            const buffer = await (0, pdfService_1.buildReportPdfBuffer)(report.title, report.subtitle, report.columns, report.rows, settings?.businessName || 'BTM Mahal A/c');
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename="${String(req.params.type)}-report.pdf"`);
            res.send(buffer);
            return;
        }
        const workbook = new exceljs_1.default.Workbook();
        const sheet = workbook.addWorksheet(report.title.slice(0, 30));
        sheet.addRow([report.title]);
        sheet.addRow([report.subtitle]);
        sheet.addRow([]);
        const headerRow = sheet.addRow(report.columns);
        headerRow.font = { bold: true };
        report.rows.forEach((r) => sheet.addRow(r));
        sheet.columns.forEach((col) => {
            col.width = 20;
        });
        const buffer = await workbook.xlsx.writeBuffer();
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${String(req.params.type)}-report.xlsx"`);
        res.send(Buffer.from(buffer));
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
