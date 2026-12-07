import { Router } from 'express';
import { z } from 'zod';
import { BookingModel, HallModel, HallStatus, SlotType } from '../models';
import { authenticate, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../lib/permissions';
import { toDecimal128, toNumber } from '../lib/money';
import { ALL_SLOT_TYPES, DEFAULT_SLOTS, formatDateOnly, parseDateOnly } from '../lib/slots';
import { generateHallCode } from '../lib/codes';
import { recordAudit } from '../lib/audit';

const router = Router();
router.use(authenticate);

const hallSchema = z.object({
  name: z.string().min(2),
  location: z.string().min(2),
  seatingCapacity: z.coerce.number().int().min(10),
  description: z.string().optional(),
  images: z.array(z.string()).optional(),
  isAc: z.boolean().default(true),
  facilities: z.array(z.string()).optional(),
  baseRentalPrice: z.coerce.number().min(0),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
  slots: z
    .array(
      z.object({
        slotType: z.enum(['MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY']),
        label: z.string().min(1),
        startTime: z.string().min(4),
        endTime: z.string().min(4),
        priceOverride: z.coerce.number().nullable().optional(),
        isActive: z.boolean().default(true),
      })
    )
    .optional(),
});

router.get('/', requirePermission(PERMISSIONS.HALLS_VIEW), async (req, res, next) => {
  try {
    const status = req.query.status ? String(req.query.status) : undefined;
    const halls = await HallModel.find(
      status ? { status: status as HallStatus } : {}
    ).sort({ hallCode: 1 });

    const counts = await BookingModel.aggregate([
      { $match: { status: { $in: ['CONFIRMED', 'TENTATIVE'] } } },
      { $group: { _id: '$hallId', count: { $sum: 1 } } },
    ]);
    const countMap = new Map(counts.map((c) => [c._id.toString(), c.count]));

    res.json({
      halls: halls.map((h) => ({
        ...h.toJSON(),
        slots: h.slots.map((s) => ({
          ...s.toJSON(),
          priceOverride: s.priceOverride ? toNumber(s.priceOverride) : null,
        })),
        _count: { bookings: countMap.get(h._id.toString()) || 0 },
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requirePermission(PERMISSIONS.HALLS_VIEW), async (req, res, next) => {
  try {
    const hall = await HallModel.findById(String(req.params.id));
    if (!hall) {
      res.status(404).json({ error: 'Hall not found' });
      return;
    }

    const bookings = await BookingModel.find({ hallId: hall._id })
      .sort({ eventDate: -1 })
      .limit(25)
      .populate('customerId', 'fullName mobile');

    res.json({
      hall: {
        ...hall.toJSON(),
        slots: hall.slots.map((s) => ({
          ...s.toJSON(),
          priceOverride: s.priceOverride ? toNumber(s.priceOverride) : null,
        })),
        bookings: bookings.map((b) => ({
          ...b.toJSON(),
          eventDate: formatDateOnly(b.eventDate),
          customer: b.customerId,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get(
  '/:id/calendar',
  requirePermission(PERMISSIONS.HALLS_VIEW),
  async (req, res, next) => {
    try {
      const from = req.query.from ? parseDateOnly(String(req.query.from)) : undefined;
      const to = req.query.to ? parseDateOnly(String(req.query.to)) : undefined;

      const filter: Record<string, unknown> = {
        hallId: String(req.params.id),
        status: { $ne: 'CANCELLED' },
      };
      if (from && to) filter.eventDate = { $gte: from, $lte: to };
      else if (from) filter.eventDate = { $gte: from };

      const bookings = await BookingModel.find(filter)
        .populate('customerId', 'fullName mobile')
        .sort({ eventDate: 1, startTime: 1 });

      res.json({
        bookings: bookings.map((b) => ({
          ...b.toJSON(),
          eventDate: formatDateOnly(b.eventDate),
          customer: b.customerId,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/', requirePermission(PERMISSIONS.HALLS_MANAGE), async (req, res, next) => {
  try {
    const parsed = hallSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid hall payload', details: parsed.error.flatten() });
      return;
    }

    const hallCode = await generateHallCode();
    const slotInputs = parsed.data.slots?.length
      ? parsed.data.slots
      : ALL_SLOT_TYPES.map((st: SlotType) => ({
          slotType: st,
          label: DEFAULT_SLOTS[st].label,
          startTime: DEFAULT_SLOTS[st].startTime,
          endTime: DEFAULT_SLOTS[st].endTime,
          priceOverride: null,
          isActive: true,
        }));

    const hall = await HallModel.create({
      hallCode,
      name: parsed.data.name,
      location: parsed.data.location,
      seatingCapacity: parsed.data.seatingCapacity,
      description: parsed.data.description,
      images: parsed.data.images ?? [],
      isAc: parsed.data.isAc,
      facilities: parsed.data.facilities ?? [],
      baseRentalPrice: toDecimal128(parsed.data.baseRentalPrice),
      status: parsed.data.status,
      slots: slotInputs.map((s) => ({
        slotType: s.slotType,
        label: s.label,
        startTime: s.startTime,
        endTime: s.endTime,
        priceOverride: s.priceOverride != null ? toDecimal128(s.priceOverride) : null,
        isActive: s.isActive,
      })),
    });

    await recordAudit({
      userId: req.user?.id,
      userName: req.user?.name,
      userRole: req.user?.roleCode,
      action: 'HALL_CREATED',
      entityType: 'Hall',
      entityId: hall._id.toString(),
      summary: `Created hall ${hall.name} (${hall.hallCode})`,
    });

    res.status(201).json({ hall: hall.toJSON() });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', requirePermission(PERMISSIONS.HALLS_MANAGE), async (req, res, next) => {
  try {
    const parsed = hallSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid hall update', details: parsed.error.flatten() });
      return;
    }

    const hall = await HallModel.findById(String(req.params.id));
    if (!hall) {
      res.status(404).json({ error: 'Hall not found' });
      return;
    }

    if (parsed.data.name !== undefined) hall.name = parsed.data.name;
    if (parsed.data.location !== undefined) hall.location = parsed.data.location;
    if (parsed.data.seatingCapacity !== undefined)
      hall.seatingCapacity = parsed.data.seatingCapacity;
    if (parsed.data.description !== undefined)
      hall.description = parsed.data.description;
    if (parsed.data.images !== undefined) hall.images = parsed.data.images;
    if (parsed.data.isAc !== undefined) hall.isAc = parsed.data.isAc;
    if (parsed.data.facilities !== undefined) hall.facilities = parsed.data.facilities;
    if (parsed.data.baseRentalPrice !== undefined)
      hall.baseRentalPrice = toDecimal128(parsed.data.baseRentalPrice);
    if (parsed.data.status !== undefined) hall.status = parsed.data.status;

    if (parsed.data.slots) {
      hall.slots.splice(0, hall.slots.length);
      for (const s of parsed.data.slots) {
        hall.slots.push({
          slotType: s.slotType,
          label: s.label,
          startTime: s.startTime,
          endTime: s.endTime,
          priceOverride: s.priceOverride != null ? toDecimal128(s.priceOverride) : null,
          isActive: s.isActive,
        });
      }
    }

    await hall.save();

    await recordAudit({
      userId: req.user?.id,
      userName: req.user?.name,
      userRole: req.user?.roleCode,
      action: 'HALL_UPDATED',
      entityType: 'Hall',
      entityId: hall._id.toString(),
      summary: `Updated hall ${hall.name}`,
    });

    res.json({
      hall: {
        ...hall.toJSON(),
        slots: hall.slots.map((s) => ({
          ...s.toJSON(),
          priceOverride: s.priceOverride ? toNumber(s.priceOverride) : null,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
