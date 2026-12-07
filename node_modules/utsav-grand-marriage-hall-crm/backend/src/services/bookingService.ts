import mongoose, { ClientSession } from 'mongoose';
import {
  BookingModel,
  BookingSlotLockModel,
  BookingStatus,
  BusinessSettingsModel,
  CustomerModel,
  HallModel,
  InventoryAllocationModel,
  InventoryItemModel,
  InventoryMovementModel,
  PaymentMethod,
  PaymentModel,
  PricingType,
  ReceiptModel,
  SlotType,
} from '../models';
import { calculateBookingTotals, round2, toDecimal128, toNumber } from '../lib/money';
import {
  ALL_SLOT_TYPES,
  calculateTotalHours,
  DEFAULT_SLOTS,
  formatDateOnly,
  getDateRange,
  getRequiredLockSlots,
  parseDateOnly,
  slotsOverlap,
  timesOverlap,
} from '../lib/slots';
import {
  generateBookingNumber,
  generateCustomerCode,
  generateReceiptNumber,
  generateTransactionCode,
  normalizeMobile,
} from '../lib/codes';
import { recordAudit } from '../lib/audit';
import { AuthUser } from '../middleware/auth';

export class AppError extends Error {
  statusCode: number;
  details?: unknown;
  constructor(message: string, statusCode = 400, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

export interface SlotAvailabilityItem {
  slotType: SlotType;
  label: string;
  startTime: string;
  endTime: string;
  price: number;
  status: 'AVAILABLE' | 'CONFIRMED' | 'TENTATIVE' | 'BLOCKED' | 'INACTIVE';
  bookingId?: string;
  bookingNumber?: string;
  eventTitle?: string;
  customerName?: string;
  tentativeExpiresAt?: string | null;
  blockedReason?: string;
}

export async function getHallAvailabilityForDate(
  hallId: string,
  dateStr: string,
  excludeBookingId?: string
): Promise<{
  hall: { id: string; name: string; status: string; baseRentalPrice: number };
  eventDate: string;
  slots: SlotAvailabilityItem[];
}> {
  const eventDate = parseDateOnly(dateStr);
  const hall = await HallModel.findById(hallId);
  if (!hall) {
    throw new AppError('Hall not found', 404);
  }

  const now = new Date();
  const bookings = await BookingModel.find({
    hallId: hall._id,
    $or: [
      { eventDate: { $lte: eventDate }, endDate: { $gte: eventDate } },
      { eventDate },
    ],
    ...(excludeBookingId ? { _id: { $ne: excludeBookingId } } : {}),
    status: { $in: ['CONFIRMED', 'COMPLETED', 'TENTATIVE'] },
  }).populate('customerId', 'fullName');

  const activeBookings = bookings.filter((b) => {
    if (b.status === 'CONFIRMED' || b.status === 'COMPLETED') return true;
    if (b.status === 'TENTATIVE') {
      return !b.tentativeExpiresAt || b.tentativeExpiresAt > now;
    }
    return false;
  });

  const confirmedBookings = activeBookings.filter(
    (b) => b.status === 'CONFIRMED' || b.status === 'COMPLETED'
  );
  const tentativeBookings = activeBookings.filter((b) => b.status === 'TENTATIVE');

  const slots: SlotAvailabilityItem[] = ALL_SLOT_TYPES.map((slotType) => {
    const customSlot = hall.slots.find((s) => s.slotType === slotType);
    const defaults = DEFAULT_SLOTS[slotType];
    const label = customSlot?.label ?? defaults.label;
    const startTime = customSlot?.startTime ?? defaults.startTime;
    const endTime = customSlot?.endTime ?? defaults.endTime;
    const price = toNumber(customSlot?.priceOverride ?? hall.baseRentalPrice);

    if (hall.status !== 'ACTIVE' || (customSlot && !customSlot.isActive)) {
      return {
        slotType,
        label,
        startTime,
        endTime,
        price,
        status: 'INACTIVE',
        blockedReason: hall.status !== 'ACTIVE' ? 'Hall is inactive' : 'Slot disabled',
      };
    }

    const directConfirmed = confirmedBookings.find((b) => b.slotType === slotType);
    if (directConfirmed) {
      const cust = directConfirmed.customerId as unknown as { fullName: string };
      return {
        slotType,
        label,
        startTime,
        endTime,
        price,
        status: 'CONFIRMED',
        bookingId: directConfirmed._id.toString(),
        bookingNumber: directConfirmed.bookingNumber,
        eventTitle: directConfirmed.eventTitle ?? directConfirmed.eventType,
        customerName: cust?.fullName,
      };
    }

    const overlappingConfirmed = confirmedBookings.find(
      (b) =>
        slotsOverlap(b.slotType as SlotType, slotType) ||
        timesOverlap(b.startTime, b.endTime, startTime, endTime)
    );
    if (overlappingConfirmed) {
      const cust = overlappingConfirmed.customerId as unknown as { fullName: string };
      return {
        slotType,
        label,
        startTime,
        endTime,
        price,
        status: 'BLOCKED',
        bookingId: overlappingConfirmed._id.toString(),
        bookingNumber: overlappingConfirmed.bookingNumber,
        eventTitle: overlappingConfirmed.eventTitle ?? overlappingConfirmed.eventType,
        customerName: cust?.fullName,
        blockedReason: `Blocked by ${overlappingConfirmed.slotType.replace('_', ' ')} booking (${overlappingConfirmed.bookingNumber})`,
      };
    }

    const tentative = tentativeBookings.find(
      (b) =>
        b.slotType === slotType ||
        slotsOverlap(b.slotType as SlotType, slotType) ||
        timesOverlap(b.startTime, b.endTime, startTime, endTime)
    );
    if (tentative) {
      const cust = tentative.customerId as unknown as { fullName: string };
      return {
        slotType,
        label,
        startTime,
        endTime,
        price,
        status: 'TENTATIVE',
        bookingId: tentative._id.toString(),
        bookingNumber: tentative.bookingNumber,
        eventTitle: tentative.eventTitle ?? tentative.eventType,
        customerName: cust?.fullName,
        tentativeExpiresAt: tentative.tentativeExpiresAt?.toISOString() ?? null,
      };
    }

    return {
      slotType,
      label,
      startTime,
      endTime,
      price,
      status: 'AVAILABLE',
    };
  });

  return {
    hall: {
      id: hall._id.toString(),
      name: hall.name,
      status: hall.status,
      baseRentalPrice: toNumber(hall.baseRentalPrice),
    },
    eventDate: formatDateOnly(eventDate),
    slots,
  };
}

export async function getInventoryAvailabilityForSlot(
  eventDate: Date,
  slotType: SlotType,
  excludeBookingId?: string,
  session?: ClientSession
) {
  const items = await InventoryItemModel.find().sort({ name: 1 }).session(session ?? null);

  const allocations = await InventoryAllocationModel.find({
    eventDate,
    status: 'ALLOCATED',
    ...(excludeBookingId ? { bookingId: { $ne: excludeBookingId } } : {}),
  })
    .populate('bookingId', 'status tentativeExpiresAt slotType')
    .session(session ?? null);

  const now = new Date();

  return items.map((item) => {
    const usableTotal = Math.max(
      0,
      item.totalQuantity -
        item.damagedQuantity -
        item.underMaintenanceQuantity -
        item.missingQuantity
    );

    const overlappingAllocated = allocations
      .filter((alloc) => {
        if (alloc.itemId.toString() !== item._id.toString()) return false;
        const b = alloc.bookingId as unknown as {
          status: string;
          tentativeExpiresAt?: Date | null;
        } | null;
        if (!b || !['CONFIRMED', 'TENTATIVE', 'COMPLETED'].includes(b.status)) {
          return false;
        }
        if (
          b.status === 'TENTATIVE' &&
          b.tentativeExpiresAt &&
          b.tentativeExpiresAt <= now
        ) {
          return false;
        }
        return slotsOverlap(alloc.slotType as SlotType, slotType);
      })
      .reduce((sum, alloc) => sum + alloc.quantity, 0);

    const availableForSlot = Math.max(0, usableTotal - overlappingAllocated);

    return {
      ...item.toJSON(),
      unitPrice: toNumber(item.unitPrice),
      usableTotal,
      allocatedForSlot: overlappingAllocated,
      availableForSlot,
    };
  });
}

async function lockAndVerifySlotInTx(
  session: ClientSession,
  hallId: mongoose.Types.ObjectId,
  eventDate: Date,
  endDate: Date,
  slotType: SlotType,
  startTime: string,
  endTime: string,
  bookingId: mongoose.Types.ObjectId
) {
  const dates = getDateRange(eventDate, endDate);
  const isMultiDay = dates.length > 1;

  // 1. Check explicit date/time-range overlap against existing confirmed/completed bookings
  const existingConfirmed = await BookingModel.find({
    hallId,
    $or: [
      { eventDate: { $lte: endDate }, endDate: { $gte: eventDate } },
      { eventDate: { $gte: eventDate, $lte: endDate } },
    ],
    _id: { $ne: bookingId },
    status: { $in: ['CONFIRMED', 'COMPLETED'] },
  }).session(session);

  for (const b of existingConfirmed) {
    const bEnd = b.endDate ?? b.eventDate;
    const bMultiDay = bEnd.getTime() > b.eventDate.getTime();
    if (
      isMultiDay ||
      bMultiDay ||
      slotsOverlap(b.slotType as SlotType, slotType) ||
      timesOverlap(b.startTime, b.endTime, startTime, endTime)
    ) {
      throw new AppError(
        `Double booking prevented: Hall is already confirmed for ${b.slotType.replace('_', ' ')} (${b.bookingNumber}) on ${formatDateOnly(b.eventDate)}`,
        409
      );
    }
  }

  // 2. Insert MongoDB unique-indexed slot lock documents for every date in range
  const lockDocs: Array<{
    hallId: mongoose.Types.ObjectId;
    eventDate: Date;
    slotType: SlotType;
    bookingId: mongoose.Types.ObjectId;
  }> = [];

  for (const d of dates) {
    const requiredSlots = isMultiDay
      ? getRequiredLockSlots('FULL_DAY')
      : getRequiredLockSlots(slotType);
    for (const st of requiredSlots) {
      lockDocs.push({
        hallId,
        eventDate: d,
        slotType: st,
        bookingId,
      });
    }
  }

  try {
    await BookingSlotLockModel.insertMany(lockDocs, { session });
  } catch (err: unknown) {
    const mongoErr = err as { code?: number };
    if (mongoErr?.code === 11000) {
      throw new AppError(
        `Double booking prevented: Slot ${slotType.replace('_', ' ')} on ${formatDateOnly(eventDate)} was just confirmed by another request.`,
        409
      );
    }
    throw err;
  }
}

async function allocateInventoryInTx(
  session: ClientSession,
  bookingId: mongoose.Types.ObjectId,
  eventDate: Date,
  slotType: SlotType,
  requestedItems: Array<{ itemId: string; quantity: number; notes?: string }>,
  user?: AuthUser
) {
  const validItems = requestedItems
    .filter((i) => i.quantity > 0)
    .sort((a, b) => a.itemId.localeCompare(b.itemId));

  await InventoryAllocationModel.deleteMany({ bookingId }, { session });
  if (validItems.length === 0) return;

  const now = new Date();

  for (const reqItem of validItems) {
    const item = await InventoryItemModel.findById(reqItem.itemId).session(session);
    if (!item) {
      throw new AppError(`Inventory item not found: ${reqItem.itemId}`, 404);
    }

    const usableTotal = Math.max(
      0,
      item.totalQuantity -
        item.damagedQuantity -
        item.underMaintenanceQuantity -
        item.missingQuantity
    );

    const existingAllocs = await InventoryAllocationModel.find({
      itemId: item._id,
      eventDate,
      status: 'ALLOCATED',
      bookingId: { $ne: bookingId },
    })
      .populate('bookingId', 'status tentativeExpiresAt slotType')
      .session(session);

    const overlappingUsed = existingAllocs
      .filter((a) => {
        const b = a.bookingId as unknown as {
          status: string;
          tentativeExpiresAt?: Date | null;
        } | null;
        if (!b || !['CONFIRMED', 'TENTATIVE', 'COMPLETED'].includes(b.status)) {
          return false;
        }
        if (
          b.status === 'TENTATIVE' &&
          b.tentativeExpiresAt &&
          b.tentativeExpiresAt <= now
        ) {
          return false;
        }
        return slotsOverlap(a.slotType as SlotType, slotType);
      })
      .reduce((sum, a) => sum + a.quantity, 0);

    const available = Math.max(0, usableTotal - overlappingUsed);
    if (reqItem.quantity > available) {
      throw new AppError(
        `Insufficient stock for "${item.name}": requested ${reqItem.quantity}, only ${available} available for this date/slot.`,
        409
      );
    }

    await InventoryAllocationModel.create(
      [
        {
          bookingId,
          itemId: item._id,
          eventDate,
          slotType,
          quantity: reqItem.quantity,
          status: 'ALLOCATED',
          notes: reqItem.notes,
        },
      ],
      { session }
    );

    await InventoryMovementModel.create(
      [
        {
          itemId: item._id,
          movementType: 'ALLOCATE',
          quantity: reqItem.quantity,
          previousTotal: item.totalQuantity,
          newTotal: item.totalQuantity,
          bookingId,
          reason: `Allocated to booking for ${formatDateOnly(eventDate)} (${slotType})`,
          performedById: user?.id || null,
        },
      ],
      { session }
    );
  }
}

export interface CreateBookingInput {
  customerId?: string;
  customer?: {
    fullName: string;
    mobile: string;
    alternateMobile?: string;
    email?: string;
    address?: string;
    city?: string;
  };
  hallId: string;
  eventType: string;
  eventTitle?: string;
  brideName?: string;
  groomName?: string;
  eventDate: string;
  endDate?: string;
  slotType: SlotType;
  startTime?: string;
  endTime?: string;
  guestCount: number;
  expectedChairs?: number;
  expectedTables?: number;
  additionalRequirements?: string;
  status: BookingStatus;
  tentativeExpiryHours?: number;
  hallRent?: number;
  decorationCharges?: number;
  cateringCharges?: number;
  otherCharges?: number;
  discount?: number;
  taxRate?: number;
  services?: Array<{
    serviceId?: string;
    serviceName: string;
    pricingType?: PricingType;
    quantity?: number;
    unitPrice: number;
    notes?: string;
  }>;
  inventoryAllocations?: Array<{
    itemId: string;
    quantity: number;
    notes?: string;
  }>;
  advancePayment?: {
    amount: number;
    paymentMethod: PaymentMethod;
    referenceNumber?: string;
    notes?: string;
  };
}

export async function createBooking(input: CreateBookingInput, user?: AuthUser) {
  const eventDate = parseDateOnly(input.eventDate);
  const endDate = input.endDate ? parseDateOnly(input.endDate) : eventDate;

  if (endDate.getTime() < eventDate.getTime()) {
    throw new AppError('End date cannot be earlier than start date', 400);
  }

  if (input.status === 'CANCELLED' || input.status === 'COMPLETED') {
    throw new AppError('New bookings cannot start as CANCELLED or COMPLETED', 400);
  }

  const session = await mongoose.startSession();
  try {
    let resultData: {
      booking: Record<string, unknown> | null;
      initialReceipt: Record<string, unknown> | null;
    } = { booking: null, initialReceipt: null };

    await session.withTransaction(async () => {
      const settings = await BusinessSettingsModel.findById('default').session(session);

      const hall = await HallModel.findById(input.hallId).session(session);
      if (!hall) throw new AppError('Selected hall not found', 404);
      if (hall.status !== 'ACTIVE') {
        throw new AppError('Selected hall is currently inactive', 400);
      }

      const hallSlot = hall.slots.find((s) => s.slotType === input.slotType);
      if (hallSlot && !hallSlot.isActive) {
        throw new AppError(`Slot ${input.slotType} is disabled for this hall`, 400);
      }

      const slotDefaults = DEFAULT_SLOTS[input.slotType];
      const startTime = input.startTime || hallSlot?.startTime || slotDefaults.startTime;
      const endTime = input.endTime || hallSlot?.endTime || slotDefaults.endTime;
      const totalHours = calculateTotalHours(eventDate, startTime, endDate, endTime);
      if (totalHours <= 0) {
        throw new AppError('End date & time must be after start date & time', 400);
      }

      // Resolve or deduplicate Customer by normalized mobile
      let customerDoc = input.customerId
        ? await CustomerModel.findById(input.customerId).session(session)
        : null;

      if (!customerDoc) {
        if (!input.customer?.fullName || !input.customer?.mobile) {
          throw new AppError('Customer full name and mobile number are required', 400);
        }
        const normalized = normalizeMobile(input.customer.mobile);
        if (normalized.length < 10) {
          throw new AppError('Please provide a valid 10-digit mobile number', 400);
        }
        const existingCustomer = await CustomerModel.findOne({ mobile: normalized }).session(
          session
        );
        if (existingCustomer) {
          existingCustomer.fullName = input.customer.fullName || existingCustomer.fullName;
          existingCustomer.alternateMobile =
            input.customer.alternateMobile ?? existingCustomer.alternateMobile;
          existingCustomer.email = input.customer.email ?? existingCustomer.email;
          existingCustomer.address = input.customer.address ?? existingCustomer.address;
          existingCustomer.city = input.customer.city ?? existingCustomer.city;
          await existingCustomer.save({ session });
          customerDoc = existingCustomer;
        } else {
          const customerCode = await generateCustomerCode(session);
          const [createdCust] = await CustomerModel.create(
            [
              {
                customerCode,
                fullName: input.customer.fullName,
                mobile: normalized,
                alternateMobile: input.customer.alternateMobile
                  ? normalizeMobile(input.customer.alternateMobile)
                  : undefined,
                email: input.customer.email,
                address: input.customer.address,
                city: input.customer.city,
              },
            ],
            { session }
          );
          customerDoc = createdCust;
        }
      }

      if (!customerDoc) throw new AppError('Customer not found', 404);

      const preparedServices = (input.services ?? []).map((svc) => {
        const qty = Math.max(1, svc.quantity ?? 1);
        const unit = round2(svc.unitPrice);
        const total = round2(unit * qty);
        return {
          serviceId: svc.serviceId || null,
          serviceName: svc.serviceName,
          pricingType: svc.pricingType ?? ('FIXED' as PricingType),
          quantity: qty,
          unitPrice: toDecimal128(unit),
          totalPrice: toDecimal128(total),
          notes: svc.notes,
        };
      });

      const servicesTotal = preparedServices.reduce(
        (acc, s) => round2(acc + toNumber(s.totalPrice)),
        0
      );

      const defaultRent = toNumber(hallSlot?.priceOverride ?? hall.baseRentalPrice);
      const hallRent = input.hallRent !== undefined ? input.hallRent : defaultRent;
      const taxRate =
        input.taxRate !== undefined
          ? input.taxRate
          : toNumber(settings?.defaultTaxRate ?? 18);

      const financials = calculateBookingTotals({
        hallRent,
        servicesTotal,
        decorationCharges: input.decorationCharges ?? 0,
        cateringCharges: input.cateringCharges ?? 0,
        otherCharges: input.otherCharges ?? 0,
        discount: input.discount ?? 0,
        taxRate,
        totalPaid: 0,
      });

      const bookingNumber = await generateBookingNumber(
        settings?.bookingPrefix ?? 'BK',
        session
      );

      const expiryHours =
        input.tentativeExpiryHours ?? settings?.tentativeExpiryHours ?? 48;
      const tentativeExpiresAt =
        input.status === 'TENTATIVE'
          ? new Date(Date.now() + expiryHours * 3600 * 1000)
          : null;

      const [bookingDoc] = await BookingModel.create(
        [
          {
            bookingNumber,
            customerId: customerDoc._id,
            hallId: hall._id,
            eventType: input.eventType,
            eventTitle:
              input.eventTitle || `${customerDoc.fullName} - ${input.eventType}`,
            brideName: input.brideName?.trim() || undefined,
            groomName: input.groomName?.trim() || undefined,
            eventDate,
            endDate,
            slotType: input.slotType,
            startTime,
            endTime,
            totalHours,
            guestCount: input.guestCount,
            expectedChairs: input.expectedChairs ?? 0,
            expectedTables: input.expectedTables ?? 0,
            additionalRequirements: input.additionalRequirements,
            status: input.status,
            tentativeExpiresAt,
            confirmedAt: input.status === 'CONFIRMED' ? new Date() : null,
            hallRent: toDecimal128(financials.hallRent),
            servicesTotal: toDecimal128(financials.servicesTotal),
            decorationCharges: toDecimal128(financials.decorationCharges),
            cateringCharges: toDecimal128(financials.cateringCharges),
            otherCharges: toDecimal128(financials.otherCharges),
            discount: toDecimal128(financials.discount),
            taxRate: toDecimal128(financials.taxRate),
            taxAmount: toDecimal128(financials.taxAmount),
            grandTotal: toDecimal128(financials.grandTotal),
            totalPaid: toDecimal128(0),
            totalRefunded: toDecimal128(0),
            balanceAmount: toDecimal128(financials.grandTotal),
            services: preparedServices,
            createdById: user?.id || null,
          },
        ],
        { session }
      );

      if (input.status === 'CONFIRMED') {
        await lockAndVerifySlotInTx(
          session,
          hall._id,
          eventDate,
          endDate,
          input.slotType,
          startTime,
          endTime,
          bookingDoc._id
        );
      }

      if (input.inventoryAllocations && input.inventoryAllocations.length > 0) {
        await allocateInventoryInTx(
          session,
          bookingDoc._id,
          eventDate,
          input.slotType,
          input.inventoryAllocations,
          user
        );
      }

      let initialReceipt: Record<string, unknown> | null = null;
      if (input.advancePayment && input.advancePayment.amount > 0) {
        const payAmount = round2(input.advancePayment.amount);
        if (payAmount > financials.grandTotal) {
          throw new AppError('Advance payment cannot exceed Grand Total', 400);
        }
        const balanceAfter = round2(financials.grandTotal - payAmount);
        const transactionCode = await generateTransactionCode(session);
        const receiptNumber = await generateReceiptNumber(
          settings?.receiptPrefix ?? 'RCP',
          session
        );

        const [paymentDoc] = await PaymentModel.create(
          [
            {
              transactionCode,
              bookingId: bookingDoc._id,
              customerId: customerDoc._id,
              transactionType: 'PAYMENT',
              amount: toDecimal128(payAmount),
              paymentMethod: input.advancePayment.paymentMethod,
              referenceNumber: input.advancePayment.referenceNumber,
              isAdvance: true,
              notes: input.advancePayment.notes || 'Advance payment at booking',
              recordedById: user?.id || null,
            },
          ],
          { session }
        );

        const [receiptDoc] = await ReceiptModel.create(
          [
            {
              receiptNumber,
              paymentId: paymentDoc._id,
              bookingId: bookingDoc._id,
              amountPaid: toDecimal128(payAmount),
              balanceAfter: toDecimal128(balanceAfter),
              isFinalSettlement: balanceAfter === 0,
              customerNameSnap: customerDoc.fullName,
              customerMobileSnap: customerDoc.mobile,
              hallNameSnap: hall.name,
              eventDateSnap: eventDate,
              notes: paymentDoc.notes,
            },
          ],
          { session }
        );

        bookingDoc.totalPaid = toDecimal128(payAmount);
        bookingDoc.balanceAmount = toDecimal128(balanceAfter);
        await bookingDoc.save({ session });

        initialReceipt = receiptDoc.toJSON() as Record<string, unknown>;
      }

      await recordAudit(
        {
          userId: user?.id,
          userName: user?.name,
          userRole: user?.roleCode,
          action: 'BOOKING_CREATED',
          entityType: 'Booking',
          entityId: bookingDoc._id.toString(),
          summary: `Created ${input.status} booking ${bookingDoc.bookingNumber} for ${customerDoc.fullName} at ${hall.name} on ${formatDateOnly(eventDate)} (${input.slotType})`,
          metadata: {
            bookingNumber: bookingDoc.bookingNumber,
            status: input.status,
            grandTotal: financials.grandTotal,
          },
        },
        session
      );

      resultData = {
        booking: {
          ...bookingDoc.toJSON(),
          customer: customerDoc.toJSON(),
          hall: hall.toJSON(),
        },
        initialReceipt,
      };
    });

    return resultData;
  } finally {
    await session.endSession();
  }
}

export async function transitionBookingStatus(
  bookingId: string,
  newStatus: BookingStatus,
  reason: string | undefined,
  user?: AuthUser
) {
  const session = await mongoose.startSession();
  try {
    let updatedBooking: Record<string, unknown> | null = null;

    await session.withTransaction(async () => {
      const booking = await BookingModel.findById(bookingId).session(session);
      if (!booking) throw new AppError('Booking not found', 404);

      if (booking.status === newStatus) {
        updatedBooking = booking.toJSON() as Record<string, unknown>;
        return;
      }

      if (
        ['CANCELLED', 'ENQUIRY', 'TENTATIVE'].includes(booking.status) &&
        newStatus === 'CONFIRMED'
      ) {
        await lockAndVerifySlotInTx(
          session,
          booking.hallId,
          booking.eventDate,
          booking.endDate ?? booking.eventDate,
          booking.slotType as SlotType,
          booking.startTime,
          booking.endTime,
          booking._id
        );
      }

      if (newStatus === 'CANCELLED') {
        await BookingSlotLockModel.deleteMany({ bookingId: booking._id }, { session });

        const allocs = await InventoryAllocationModel.find({
          bookingId: booking._id,
          status: 'ALLOCATED',
        })
          .populate('itemId')
          .session(session);

        if (allocs.length > 0) {
          await InventoryAllocationModel.updateMany(
            { bookingId: booking._id, status: 'ALLOCATED' },
            { $set: { status: 'RELEASED' } },
            { session }
          );

          for (const a of allocs) {
            const item = a.itemId as unknown as {
              _id: mongoose.Types.ObjectId;
              totalQuantity: number;
            };
            await InventoryMovementModel.create(
              [
                {
                  itemId: item._id,
                  movementType: 'RELEASE',
                  quantity: a.quantity,
                  previousTotal: item.totalQuantity,
                  newTotal: item.totalQuantity,
                  bookingId: booking._id,
                  reason: `Auto-released on cancellation of ${booking.bookingNumber}`,
                  performedById: user?.id || null,
                },
              ],
              { session }
            );
          }
        }
      }

      if (newStatus === 'COMPLETED') {
        const allocs = await InventoryAllocationModel.find({
          bookingId: booking._id,
          status: 'ALLOCATED',
        })
          .populate('itemId')
          .session(session);

        if (allocs.length > 0) {
          await InventoryAllocationModel.updateMany(
            { bookingId: booking._id, status: 'ALLOCATED' },
            { $set: { status: 'RETURNED' } },
            { session }
          );

          for (const a of allocs) {
            const item = a.itemId as unknown as {
              _id: mongoose.Types.ObjectId;
              totalQuantity: number;
            };
            await InventoryMovementModel.create(
              [
                {
                  itemId: item._id,
                  movementType: 'RETURN',
                  quantity: a.quantity,
                  previousTotal: item.totalQuantity,
                  newTotal: item.totalQuantity,
                  bookingId: booking._id,
                  reason: `Returned after completion of ${booking.bookingNumber}`,
                  performedById: user?.id || null,
                },
              ],
              { session }
            );
          }
        }
      }

      const prevStatus = booking.status;
      booking.status = newStatus;
      if (newStatus === 'CONFIRMED') booking.confirmedAt = new Date();
      if (newStatus === 'CONFIRMED' || newStatus === 'CANCELLED') {
        booking.tentativeExpiresAt = null;
      }
      if (newStatus === 'CANCELLED') {
        booking.cancelledAt = new Date();
        booking.cancellationReason = reason || 'Cancelled by staff';
      } else {
        booking.cancelledAt = null;
        booking.cancellationReason = null;
      }

      await booking.save({ session });

      await recordAudit(
        {
          userId: user?.id,
          userName: user?.name,
          userRole: user?.roleCode,
          action: `BOOKING_STATUS_${newStatus}`,
          entityType: 'Booking',
          entityId: booking._id.toString(),
          summary: `Changed booking ${booking.bookingNumber} status from ${prevStatus} to ${newStatus}${reason ? ` (${reason})` : ''}`,
        },
        session
      );

      updatedBooking = booking.toJSON() as Record<string, unknown>;
    });

    return updatedBooking;
  } finally {
    await session.endSession();
  }
}

export async function updateBookingAllocations(
  bookingId: string,
  items: Array<{ itemId: string; quantity: number; notes?: string }>,
  user?: AuthUser
) {
  const session = await mongoose.startSession();
  try {
    let result: unknown[] = [];
    await session.withTransaction(async () => {
      const booking = await BookingModel.findById(bookingId).session(session);
      if (!booking) throw new AppError('Booking not found', 404);
      if (booking.status === 'CANCELLED') {
        throw new AppError('Cannot allocate inventory to a cancelled booking', 400);
      }

      await allocateInventoryInTx(
        session,
        booking._id,
        booking.eventDate,
        booking.slotType as SlotType,
        items,
        user
      );

      const allocs = await InventoryAllocationModel.find({ bookingId: booking._id })
        .populate('itemId')
        .session(session);
      result = allocs.map((a) => ({
        ...a.toJSON(),
        item: a.itemId,
      }));
    });
    return result;
  } finally {
    await session.endSession();
  }
}
