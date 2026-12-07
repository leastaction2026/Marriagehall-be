import { Router } from 'express';
import {
  BookingModel,
  CustomerModel,
  HallModel,
  InventoryAllocationModel,
  InventoryItemModel,
  PaymentModel,
  ReceiptModel,
} from '../models';
import { authenticate, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../lib/permissions';
import { toNumber } from '../lib/money';
import { formatDateOnly, parseDateOnly } from '../lib/slots';

const router = Router();
router.use(authenticate);

function getDateWindow(range: string, fromStr?: string, toStr?: string) {
  const now = new Date();
  const todayStr = formatDateOnly(now);
  const today = parseDateOnly(todayStr);

  if (range === 'today') return { start: today, end: today };
  if (range === 'week') {
    const day = today.getUTCDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    const start = new Date(today);
    start.setUTCDate(start.getUTCDate() + diffToMon);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 6);
    return { start, end };
  }
  if (range === 'custom' && fromStr && toStr) {
    return { start: parseDateOnly(fromStr), end: parseDateOnly(toStr) };
  }
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0));
  return { start, end };
}

router.get(
  '/overview',
  requirePermission(PERMISSIONS.DASHBOARD_VIEW),
  async (req, res, next) => {
    try {
      const range = String(req.query.range || 'month');
      const fromStr = req.query.from ? String(req.query.from) : undefined;
      const toStr = req.query.to ? String(req.query.to) : undefined;
      const { start, end } = getDateWindow(range, fromStr, toStr);

      const today = parseDateOnly(formatDateOnly(new Date()));
      const endPlusOne = new Date(end);
      endPlusOne.setUTCDate(endPlusOne.getUTCDate() + 1);

      const [
        totalBookingsInRange,
        todaysEventsCount,
        upcomingEventsCount,
        activeHallsCount,
        totalHallsCount,
        todaysConfirmedBookings,
        paymentsInRange,
        allActiveBookingsWithBalance,
        totalCustomers,
        inventoryItems,
        todaysAllocations,
        recentBookings,
        recentPayments,
        upcomingCalendarBookings,
        allBookingsForTrends,
        allPaymentsForChart,
      ] = await Promise.all([
        BookingModel.countDocuments({
          eventDate: { $gte: start, $lte: end },
          status: { $ne: 'CANCELLED' },
        }),
        BookingModel.countDocuments({
          eventDate: today,
          status: { $in: ['CONFIRMED', 'COMPLETED'] },
        }),
        BookingModel.countDocuments({
          eventDate: { $gt: today },
          status: { $in: ['CONFIRMED', 'TENTATIVE'] },
        }),
        HallModel.countDocuments({ status: 'ACTIVE' }),
        HallModel.countDocuments(),
        BookingModel.find({
          eventDate: today,
          status: { $in: ['CONFIRMED', 'COMPLETED'] },
        }).distinct('hallId'),
        PaymentModel.find({
          paymentDate: { $gte: start, $lt: endPlusOne },
        }),
        BookingModel.find({
          status: { $in: ['CONFIRMED', 'TENTATIVE', 'COMPLETED'] },
        })
          .populate('customerId', 'fullName mobile')
          .populate('hallId', 'name')
          .sort({ eventDate: 1 }),
        CustomerModel.countDocuments(),
        InventoryItemModel.find().sort({ name: 1 }),
        InventoryAllocationModel.find({
          eventDate: today,
          status: 'ALLOCATED',
        }).populate('bookingId', 'status'),
        BookingModel.find()
          .sort({ createdAt: -1 })
          .limit(6)
          .populate('customerId', 'fullName mobile')
          .populate('hallId', 'name'),
        PaymentModel.find()
          .sort({ paymentDate: -1 })
          .limit(6)
          .populate('customerId', 'fullName')
          .populate('bookingId', 'bookingNumber'),
        BookingModel.find({
          eventDate: { $gte: today },
          status: { $in: ['CONFIRMED', 'TENTATIVE', 'ENQUIRY'] },
        })
          .sort({ eventDate: 1 })
          .limit(12)
          .populate('customerId', 'fullName')
          .populate('hallId', 'name'),
        BookingModel.find({}, 'eventDate status grandTotal'),
        PaymentModel.find({}, 'paymentDate transactionType amount'),
      ]);

      let netRevenue = 0;
      for (const p of paymentsInRange) {
        const amt = toNumber(p.amount);
        netRevenue += p.transactionType === 'PAYMENT' ? amt : -amt;
      }

      const pendingAlertsAll = allActiveBookingsWithBalance.filter(
        (b) => toNumber(b.balanceAmount) > 0
      );
      const pendingPaymentsSum = pendingAlertsAll.reduce(
        (s, b) => s + toNumber(b.balanceAmount),
        0
      );

      // Attach receipts for recentPayments
      const recentPaymentIds = recentPayments.map((p) => p._id);
      const recentReceipts = await ReceiptModel.find({
        paymentId: { $in: recentPaymentIds },
      });
      const receiptByPayment = new Map(
        recentReceipts.map((r) => [r.paymentId.toString(), r.toJSON()])
      );

      const validTodaysAllocs = todaysAllocations.filter((a) => {
        const b = a.bookingId as unknown as { status: string } | null;
        return b && ['CONFIRMED', 'TENTATIVE'].includes(b.status);
      });

      let usableInventoryUnits = 0;
      let allocatedTodayUnits = 0;
      let lowStockCount = 0;

      const inventorySummary = inventoryItems.map((item) => {
        const usable = Math.max(
          0,
          item.totalQuantity -
            item.damagedQuantity -
            item.underMaintenanceQuantity -
            item.missingQuantity
        );
        const allocatedToday = validTodaysAllocs
          .filter((a) => a.itemId.toString() === item._id.toString())
          .reduce((s, a) => s + a.quantity, 0);
        const availableToday = Math.max(0, usable - allocatedToday);

        usableInventoryUnits += usable;
        allocatedTodayUnits += allocatedToday;
        if (availableToday <= item.minimumStockAlert) lowStockCount += 1;

        return {
          id: item._id.toString(),
          name: item.name,
          category: item.category,
          totalQuantity: item.totalQuantity,
          usableQuantity: usable,
          allocatedToday,
          availableToday,
          minimumStockAlert: item.minimumStockAlert,
          isLowStock: availableToday <= item.minimumStockAlert,
        };
      });

      const inventoryAvailabilityPct =
        usableInventoryUnits > 0
          ? Math.round(
              ((usableInventoryUnits - allocatedTodayUnits) /
                usableInventoryUnits) *
                100
            )
          : 100;

      const monthBuckets = new Map<
        string,
        {
          month: string;
          revenue: number;
          bookings: number;
          confirmed: number;
          cancelled: number;
        }
      >();
      const baseDate = new Date();
      for (let offset = -5; offset <= 1; offset++) {
        const d = new Date(
          Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth() + offset, 1)
        );
        const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        const label = d.toLocaleDateString('en-IN', {
          month: 'short',
          year: '2-digit',
          timeZone: 'UTC',
        });
        monthBuckets.set(key, {
          month: label,
          revenue: 0,
          bookings: 0,
          confirmed: 0,
          cancelled: 0,
        });
      }

      for (const p of allPaymentsForChart) {
        const key = p.paymentDate.toISOString().slice(0, 7);
        const bucket = monthBuckets.get(key);
        if (bucket) {
          const amt = toNumber(p.amount);
          bucket.revenue += p.transactionType === 'PAYMENT' ? amt : -amt;
        }
      }

      for (const b of allBookingsForTrends) {
        const key = b.eventDate.toISOString().slice(0, 7);
        const bucket = monthBuckets.get(key);
        if (bucket) {
          bucket.bookings += 1;
          if (b.status === 'CONFIRMED' || b.status === 'COMPLETED') {
            bucket.confirmed += 1;
          } else if (b.status === 'CANCELLED') {
            bucket.cancelled += 1;
          }
        }
      }

      res.json({
        dateWindow: {
          range,
          from: formatDateOnly(start),
          to: formatDateOnly(end),
        },
        kpis: {
          totalBookings: totalBookingsInRange,
          todaysEvents: todaysEventsCount,
          upcomingEvents: upcomingEventsCount,
          availableHallsToday: Math.max(
            0,
            activeHallsCount - todaysConfirmedBookings.length
          ),
          activeHalls: activeHallsCount,
          totalHalls: totalHallsCount,
          totalRevenue: netRevenue,
          pendingPayments: pendingPaymentsSum,
          totalCustomers,
          inventoryAvailabilityPct,
          lowStockCount,
        },
        charts: {
          monthlyTrends: Array.from(monthBuckets.values()),
        },
        recentBookings: recentBookings.map((b) => ({
          ...b.toJSON(),
          eventDate: formatDateOnly(b.eventDate),
          customer: b.customerId,
          hall: b.hallId,
        })),
        recentPayments: recentPayments.map((p) => ({
          ...p.toJSON(),
          customer: p.customerId,
          booking: p.bookingId,
          receipt: receiptByPayment.get(p._id.toString()) || null,
        })),
        pendingBalanceAlerts: pendingAlertsAll.slice(0, 6).map((b) => ({
          ...b.toJSON(),
          eventDate: formatDateOnly(b.eventDate),
          customer: b.customerId,
          hall: b.hallId,
        })),
        upcomingCalendar: upcomingCalendarBookings.map((b) => {
          const cust = b.customerId as unknown as { fullName: string };
          const hall = b.hallId as unknown as { name: string };
          return {
            id: b._id.toString(),
            bookingNumber: b.bookingNumber,
            eventTitle: b.eventTitle || b.eventType,
            eventType: b.eventType,
            eventDate: formatDateOnly(b.eventDate),
            slotType: b.slotType,
            status: b.status,
            customerName: cust?.fullName,
            hallName: hall?.name,
          };
        }),
        inventorySummary: inventorySummary.slice(0, 8),
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
