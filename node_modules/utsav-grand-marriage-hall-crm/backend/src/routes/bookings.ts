import { Router } from 'express';
import { z } from 'zod';
import {
  BookingModel,
  BookingStatus,
  CustomerModel,
  InventoryAllocationModel,
  PaymentMethod,
  PaymentModel,
  PricingType,
  ReceiptModel,
  SlotType,
} from '../models';
import { authenticate, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../lib/permissions';
import { calculateBookingTotals, round2, toDecimal128, toNumber } from '../lib/money';
import { formatDateOnly, parseDateOnly } from '../lib/slots';
import {
  createBooking,
  getHallAvailabilityForDate,
  transitionBookingStatus,
  updateBookingAllocations,
} from '../services/bookingService';
import { recordAudit } from '../lib/audit';

const router = Router();
router.use(authenticate);

router.get(
  '/availability',
  requirePermission(PERMISSIONS.BOOKINGS_VIEW),
  async (req, res, next) => {
    try {
      const hallId = String(req.query.hallId || '');
      const date = String(req.query.date || '');
      const excludeBookingId = req.query.excludeBookingId
        ? String(req.query.excludeBookingId)
        : undefined;

      if (!hallId || !date) {
        res.status(400).json({ error: 'hallId and date query params are required' });
        return;
      }

      const result = await getHallAvailabilityForDate(hallId, date, excludeBookingId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/calendar',
  requirePermission(PERMISSIONS.BOOKINGS_VIEW),
  async (req, res, next) => {
    try {
      const fromStr = String(req.query.from || '');
      const toStr = String(req.query.to || '');
      const hallId = req.query.hallId ? String(req.query.hallId) : undefined;

      if (!fromStr || !toStr) {
        res.status(400).json({ error: 'from and to dates are required' });
        return;
      }

      const fromDate = parseDateOnly(fromStr);
      const toDate = parseDateOnly(toStr);
      const bookings = await BookingModel.find({
        ...(hallId ? { hallId } : {}),
        $or: [
          { eventDate: { $gte: fromDate, $lte: toDate } },
          { eventDate: { $lte: toDate }, endDate: { $gte: fromDate } },
        ],
      })
        .populate('customerId', 'fullName mobile')
        .populate('hallId', 'name hallCode')
        .sort({ eventDate: 1, startTime: 1 });

      res.json({
        bookings: bookings.map((b) => ({
          ...b.toJSON(),
          eventDate: formatDateOnly(b.eventDate),
          endDate: formatDateOnly(b.endDate ?? b.eventDate),
          customer: b.customerId,
          hall: b.hallId,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/', requirePermission(PERMISSIONS.BOOKINGS_VIEW), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 15)));
    const search = req.query.search ? String(req.query.search).trim() : '';
    const status = req.query.status ? String(req.query.status) : undefined;
    const hallId = req.query.hallId ? String(req.query.hallId) : undefined;
    const from = req.query.from ? parseDateOnly(String(req.query.from)) : undefined;
    const to = req.query.to ? parseDateOnly(String(req.query.to)) : undefined;
    const sortBy = String(req.query.sortBy || 'eventDate');
    const sortDir = String(req.query.sortDir || 'desc') === 'asc' ? 1 : -1;

    const filter: Record<string, unknown> = {};
    if (status) filter.status = status as BookingStatus;
    if (hallId) filter.hallId = hallId;
    if (from && to) filter.eventDate = { $gte: from, $lte: to };

    if (search) {
      const regex = new RegExp(search, 'i');
      const matchingCustomers = await CustomerModel.find({
        $or: [{ fullName: regex }, { mobile: regex }],
      }).select('_id');
      const custIds = matchingCustomers.map((c) => c._id);

      filter.$or = [
        { bookingNumber: regex },
        { eventTitle: regex },
        { eventType: regex },
        ...(custIds.length > 0 ? [{ customerId: { $in: custIds } }] : []),
      ];
    }

    const allowedSorts = ['eventDate', 'createdAt', 'grandTotal', 'balanceAmount', 'bookingNumber'];
    const orderKey = allowedSorts.includes(sortBy) ? sortBy : 'eventDate';

    const [total, rows] = await Promise.all([
      BookingModel.countDocuments(filter),
      BookingModel.find(filter)
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .sort({ [orderKey]: sortDir })
        .populate('customerId', 'customerCode fullName mobile')
        .populate('hallId', 'hallCode name'),
    ]);

    res.json({
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
      bookings: rows.map((b) => ({
        ...b.toJSON(),
        eventDate: formatDateOnly(b.eventDate),
        endDate: formatDateOnly(b.endDate ?? b.eventDate),
        customer: b.customerId,
        hall: b.hallId,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requirePermission(PERMISSIONS.BOOKINGS_VIEW), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const booking = await BookingModel.findById(id)
      .populate('customerId')
      .populate('hallId')
      .populate('createdById', 'name email');

    if (!booking) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }

    const [payments, receipts, allocations] = await Promise.all([
      PaymentModel.find({ bookingId: booking._id })
        .populate('recordedById', 'name')
        .sort({ paymentDate: -1 }),
      ReceiptModel.find({ bookingId: booking._id }).sort({ issuedAt: -1 }),
      InventoryAllocationModel.find({ bookingId: booking._id }).populate('itemId'),
    ]);

    const receiptByPayment = new Map(
      receipts.map((r) => [
        r.paymentId.toString(),
        { ...r.toJSON(), eventDateSnap: formatDateOnly(r.eventDateSnap) },
      ])
    );

    res.json({
      booking: {
        ...booking.toJSON(),
        eventDate: formatDateOnly(booking.eventDate),
        endDate: formatDateOnly(booking.endDate ?? booking.eventDate),
        customer: booking.customerId,
        hall: booking.hallId,
        bookingServices: booking.services.map((s) => s.toJSON()),
        payments: payments.map((p) => ({
          ...p.toJSON(),
          receipt: receiptByPayment.get(p._id.toString()) || null,
        })),
        receipts: receipts.map((r) => ({
          ...r.toJSON(),
          eventDateSnap: formatDateOnly(r.eventDateSnap),
        })),
        inventoryAllocations: allocations.map((a) => ({
          ...a.toJSON(),
          eventDate: formatDateOnly(a.eventDate),
          item: a.itemId,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

const createBookingSchema = z.object({
  customerId: z.string().optional(),
  customer: z
    .object({
      fullName: z.string().min(2),
      mobile: z.string().min(10),
      alternateMobile: z.string().optional(),
      email: z.string().email().optional().or(z.literal('')),
      address: z.string().optional(),
      city: z.string().optional(),
    })
    .optional(),
  hallId: z.string().min(1),
  eventType: z.string().min(2),
  eventTitle: z.string().optional(),
  brideName: z.string().optional(),
  groomName: z.string().optional(),
  eventDate: z.string().min(10),
  endDate: z.string().min(10).optional(),
  slotType: z.enum(['MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY']),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  guestCount: z.coerce.number().int().min(1),
  expectedChairs: z.coerce.number().int().min(0).optional(),
  expectedTables: z.coerce.number().int().min(0).optional(),
  additionalRequirements: z.string().optional(),
  status: z.enum(['ENQUIRY', 'TENTATIVE', 'CONFIRMED', 'CANCELLED', 'COMPLETED']).default('CONFIRMED'),
  tentativeExpiryHours: z.coerce.number().int().min(1).optional(),
  hallRent: z.coerce.number().min(0).optional(),
  decorationCharges: z.coerce.number().min(0).optional(),
  cateringCharges: z.coerce.number().min(0).optional(),
  otherCharges: z.coerce.number().min(0).optional(),
  discount: z.coerce.number().min(0).optional(),
  taxRate: z.coerce.number().min(0).max(50).optional(),
  services: z
    .array(
      z.object({
        serviceId: z.string().optional(),
        serviceName: z.string().min(1),
        pricingType: z.enum(['FIXED', 'PER_GUEST', 'PER_HOUR', 'CUSTOM']).optional(),
        quantity: z.coerce.number().int().min(1).optional(),
        unitPrice: z.coerce.number().min(0),
        notes: z.string().optional(),
      })
    )
    .optional(),
  inventoryAllocations: z
    .array(
      z.object({
        itemId: z.string().min(1),
        quantity: z.coerce.number().int().min(0),
        notes: z.string().optional(),
      })
    )
    .optional(),
  advancePayment: z
    .object({
      amount: z.coerce.number().min(0),
      paymentMethod: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE']),
      referenceNumber: z.string().optional(),
      notes: z.string().optional(),
    })
    .optional(),
});

router.post(
  '/',
  requirePermission(PERMISSIONS.BOOKINGS_MANAGE),
  async (req, res, next) => {
    try {
      const parsed = createBookingSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid booking data',
          details: parsed.error.flatten(),
        });
        return;
      }

      const result = await createBooking(
        {
          ...parsed.data,
          slotType: parsed.data.slotType as SlotType,
          status: parsed.data.status as BookingStatus,
          services: parsed.data.services?.map((s) => ({
            ...s,
            pricingType: s.pricingType as PricingType | undefined,
          })),
          advancePayment: parsed.data.advancePayment
            ? {
                ...parsed.data.advancePayment,
                paymentMethod: parsed.data.advancePayment.paymentMethod as PaymentMethod,
              }
            : undefined,
        },
        req.user
      );

      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id',
  requirePermission(PERMISSIONS.BOOKINGS_MANAGE),
  async (req, res, next) => {
    try {
      const schema = z.object({
        eventType: z.string().min(2).optional(),
        eventTitle: z.string().optional(),
        brideName: z.string().optional(),
        groomName: z.string().optional(),
        guestCount: z.coerce.number().int().min(1).optional(),
        expectedChairs: z.coerce.number().int().min(0).optional(),
        expectedTables: z.coerce.number().int().min(0).optional(),
        additionalRequirements: z.string().optional(),
        hallRent: z.coerce.number().min(0).optional(),
        decorationCharges: z.coerce.number().min(0).optional(),
        cateringCharges: z.coerce.number().min(0).optional(),
        otherCharges: z.coerce.number().min(0).optional(),
        discount: z.coerce.number().min(0).optional(),
        taxRate: z.coerce.number().min(0).max(50).optional(),
        services: z
          .array(
            z.object({
              serviceId: z.string().optional(),
              serviceName: z.string().min(1),
              pricingType: z.enum(['FIXED', 'PER_GUEST', 'PER_HOUR', 'CUSTOM']).optional(),
              quantity: z.coerce.number().int().min(1).optional(),
              unitPrice: z.coerce.number().min(0),
              notes: z.string().optional(),
            })
          )
          .optional(),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid update payload', details: parsed.error.flatten() });
        return;
      }

      const existing = await BookingModel.findById(String(req.params.id));
      if (!existing) {
        res.status(404).json({ error: 'Booking not found' });
        return;
      }

      let servicesTotal = toNumber(existing.servicesTotal);
      if (parsed.data.services) {
        existing.services.splice(0, existing.services.length);
        servicesTotal = 0;
        for (const s of parsed.data.services) {
          const qty = Math.max(1, s.quantity ?? 1);
          const unit = round2(s.unitPrice);
          const total = round2(unit * qty);
          servicesTotal = round2(servicesTotal + total);
          existing.services.push({
            serviceId: s.serviceId || null,
            serviceName: s.serviceName,
            pricingType: (s.pricingType ?? 'FIXED') as PricingType,
            quantity: qty,
            unitPrice: toDecimal128(unit),
            totalPrice: toDecimal128(total),
            notes: s.notes,
          });
        }
      }

      const financials = calculateBookingTotals({
        hallRent: parsed.data.hallRent ?? existing.hallRent,
        servicesTotal,
        decorationCharges: parsed.data.decorationCharges ?? existing.decorationCharges,
        cateringCharges: parsed.data.cateringCharges ?? existing.cateringCharges,
        otherCharges: parsed.data.otherCharges ?? existing.otherCharges,
        discount: parsed.data.discount ?? existing.discount,
        taxRate: parsed.data.taxRate ?? existing.taxRate,
        totalPaid: existing.totalPaid,
      });

      if (parsed.data.eventType !== undefined) existing.eventType = parsed.data.eventType;
      if (parsed.data.eventTitle !== undefined) existing.eventTitle = parsed.data.eventTitle;
      if (parsed.data.brideName !== undefined) existing.brideName = parsed.data.brideName;
      if (parsed.data.groomName !== undefined) existing.groomName = parsed.data.groomName;
      if (parsed.data.guestCount !== undefined) existing.guestCount = parsed.data.guestCount;
      if (parsed.data.expectedChairs !== undefined)
        existing.expectedChairs = parsed.data.expectedChairs;
      if (parsed.data.expectedTables !== undefined)
        existing.expectedTables = parsed.data.expectedTables;
      if (parsed.data.additionalRequirements !== undefined)
        existing.additionalRequirements = parsed.data.additionalRequirements;

      existing.hallRent = toDecimal128(financials.hallRent);
      existing.servicesTotal = toDecimal128(financials.servicesTotal);
      existing.decorationCharges = toDecimal128(financials.decorationCharges);
      existing.cateringCharges = toDecimal128(financials.cateringCharges);
      existing.otherCharges = toDecimal128(financials.otherCharges);
      existing.discount = toDecimal128(financials.discount);
      existing.taxRate = toDecimal128(financials.taxRate);
      existing.taxAmount = toDecimal128(financials.taxAmount);
      existing.grandTotal = toDecimal128(financials.grandTotal);
      existing.balanceAmount = toDecimal128(financials.balanceAmount);

      await existing.save();

      await recordAudit({
        userId: req.user?.id,
        userName: req.user?.name,
        userRole: req.user?.roleCode,
        action: 'BOOKING_UPDATED',
        entityType: 'Booking',
        entityId: existing._id.toString(),
        summary: `Updated charges/details for booking ${existing.bookingNumber}`,
      });

      res.json({
        booking: {
          ...existing.toJSON(),
          eventDate: formatDateOnly(existing.eventDate),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.BOOKINGS_MANAGE),
  async (req, res, next) => {
    try {
      const schema = z.object({
        status: z.enum(['ENQUIRY', 'TENTATIVE', 'CONFIRMED', 'CANCELLED', 'COMPLETED']),
        reason: z.string().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Valid status is required' });
        return;
      }

      if (
        parsed.data.status === 'CANCELLED' &&
        req.user?.roleCode !== 'SUPER_ADMIN' &&
        !req.user?.permissions.includes(PERMISSIONS.BOOKINGS_CANCEL)
      ) {
        res.status(403).json({ error: 'Permission denied to cancel bookings' });
        return;
      }

      const booking = await transitionBookingStatus(
        String(req.params.id),
        parsed.data.status as BookingStatus,
        parsed.data.reason,
        req.user
      );

      res.json({ booking });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id/allocations',
  requirePermission(PERMISSIONS.INVENTORY_ALLOCATE),
  async (req, res, next) => {
    try {
      const schema = z.object({
        items: z.array(
          z.object({
            itemId: z.string().min(1),
            quantity: z.coerce.number().int().min(0),
            notes: z.string().optional(),
          })
        ),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid allocations list' });
        return;
      }

      const allocations = await updateBookingAllocations(
        String(req.params.id),
        parsed.data.items,
        req.user
      );
      res.json({ allocations });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
