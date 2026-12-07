"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppError = void 0;
exports.getHallAvailabilityForDate = getHallAvailabilityForDate;
exports.getInventoryAvailabilityForSlot = getInventoryAvailabilityForSlot;
exports.createBooking = createBooking;
exports.transitionBookingStatus = transitionBookingStatus;
exports.updateBookingAllocations = updateBookingAllocations;
const mongoose_1 = __importDefault(require("mongoose"));
const models_1 = require("../models");
const money_1 = require("../lib/money");
const slots_1 = require("../lib/slots");
const codes_1 = require("../lib/codes");
const audit_1 = require("../lib/audit");
class AppError extends Error {
    statusCode;
    details;
    constructor(message, statusCode = 400, details) {
        super(message);
        this.statusCode = statusCode;
        this.details = details;
    }
}
exports.AppError = AppError;
async function getHallAvailabilityForDate(hallId, dateStr, excludeBookingId) {
    const eventDate = (0, slots_1.parseDateOnly)(dateStr);
    const hall = await models_1.HallModel.findById(hallId);
    if (!hall) {
        throw new AppError('Hall not found', 404);
    }
    const now = new Date();
    const bookings = await models_1.BookingModel.find({
        hallId: hall._id,
        $or: [
            { eventDate: { $lte: eventDate }, endDate: { $gte: eventDate } },
            { eventDate },
        ],
        ...(excludeBookingId ? { _id: { $ne: excludeBookingId } } : {}),
        status: { $in: ['CONFIRMED', 'COMPLETED', 'TENTATIVE'] },
    }).populate('customerId', 'fullName');
    const activeBookings = bookings.filter((b) => {
        if (b.status === 'CONFIRMED' || b.status === 'COMPLETED')
            return true;
        if (b.status === 'TENTATIVE') {
            return !b.tentativeExpiresAt || b.tentativeExpiresAt > now;
        }
        return false;
    });
    const confirmedBookings = activeBookings.filter((b) => b.status === 'CONFIRMED' || b.status === 'COMPLETED');
    const tentativeBookings = activeBookings.filter((b) => b.status === 'TENTATIVE');
    const slots = slots_1.ALL_SLOT_TYPES.map((slotType) => {
        const customSlot = hall.slots.find((s) => s.slotType === slotType);
        const defaults = slots_1.DEFAULT_SLOTS[slotType];
        const label = customSlot?.label ?? defaults.label;
        const startTime = customSlot?.startTime ?? defaults.startTime;
        const endTime = customSlot?.endTime ?? defaults.endTime;
        const price = (0, money_1.toNumber)(customSlot?.priceOverride ?? hall.baseRentalPrice);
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
            const cust = directConfirmed.customerId;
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
        const overlappingConfirmed = confirmedBookings.find((b) => (0, slots_1.slotsOverlap)(b.slotType, slotType) ||
            (0, slots_1.timesOverlap)(b.startTime, b.endTime, startTime, endTime));
        if (overlappingConfirmed) {
            const cust = overlappingConfirmed.customerId;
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
        const tentative = tentativeBookings.find((b) => b.slotType === slotType ||
            (0, slots_1.slotsOverlap)(b.slotType, slotType) ||
            (0, slots_1.timesOverlap)(b.startTime, b.endTime, startTime, endTime));
        if (tentative) {
            const cust = tentative.customerId;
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
            baseRentalPrice: (0, money_1.toNumber)(hall.baseRentalPrice),
        },
        eventDate: (0, slots_1.formatDateOnly)(eventDate),
        slots,
    };
}
async function getInventoryAvailabilityForSlot(eventDate, slotType, excludeBookingId, session) {
    const items = await models_1.InventoryItemModel.find().sort({ name: 1 }).session(session ?? null);
    const allocations = await models_1.InventoryAllocationModel.find({
        eventDate,
        status: 'ALLOCATED',
        ...(excludeBookingId ? { bookingId: { $ne: excludeBookingId } } : {}),
    })
        .populate('bookingId', 'status tentativeExpiresAt slotType')
        .session(session ?? null);
    const now = new Date();
    return items.map((item) => {
        const usableTotal = Math.max(0, item.totalQuantity -
            item.damagedQuantity -
            item.underMaintenanceQuantity -
            item.missingQuantity);
        const overlappingAllocated = allocations
            .filter((alloc) => {
            if (alloc.itemId.toString() !== item._id.toString())
                return false;
            const b = alloc.bookingId;
            if (!b || !['CONFIRMED', 'TENTATIVE', 'COMPLETED'].includes(b.status)) {
                return false;
            }
            if (b.status === 'TENTATIVE' &&
                b.tentativeExpiresAt &&
                b.tentativeExpiresAt <= now) {
                return false;
            }
            return (0, slots_1.slotsOverlap)(alloc.slotType, slotType);
        })
            .reduce((sum, alloc) => sum + alloc.quantity, 0);
        const availableForSlot = Math.max(0, usableTotal - overlappingAllocated);
        return {
            ...item.toJSON(),
            unitPrice: (0, money_1.toNumber)(item.unitPrice),
            usableTotal,
            allocatedForSlot: overlappingAllocated,
            availableForSlot,
        };
    });
}
async function lockAndVerifySlotInTx(session, hallId, eventDate, endDate, slotType, startTime, endTime, bookingId) {
    const dates = (0, slots_1.getDateRange)(eventDate, endDate);
    const isMultiDay = dates.length > 1;
    // 1. Check explicit date/time-range overlap against existing confirmed/completed bookings
    const existingConfirmed = await models_1.BookingModel.find({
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
        if (isMultiDay ||
            bMultiDay ||
            (0, slots_1.slotsOverlap)(b.slotType, slotType) ||
            (0, slots_1.timesOverlap)(b.startTime, b.endTime, startTime, endTime)) {
            throw new AppError(`Double booking prevented: Hall is already confirmed for ${b.slotType.replace('_', ' ')} (${b.bookingNumber}) on ${(0, slots_1.formatDateOnly)(b.eventDate)}`, 409);
        }
    }
    // 2. Insert MongoDB unique-indexed slot lock documents for every date in range
    const lockDocs = [];
    for (const d of dates) {
        const requiredSlots = isMultiDay
            ? (0, slots_1.getRequiredLockSlots)('FULL_DAY')
            : (0, slots_1.getRequiredLockSlots)(slotType);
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
        await models_1.BookingSlotLockModel.insertMany(lockDocs, { session });
    }
    catch (err) {
        const mongoErr = err;
        if (mongoErr?.code === 11000) {
            throw new AppError(`Double booking prevented: Slot ${slotType.replace('_', ' ')} on ${(0, slots_1.formatDateOnly)(eventDate)} was just confirmed by another request.`, 409);
        }
        throw err;
    }
}
async function allocateInventoryInTx(session, bookingId, eventDate, slotType, requestedItems, user) {
    const validItems = requestedItems
        .filter((i) => i.quantity > 0)
        .sort((a, b) => a.itemId.localeCompare(b.itemId));
    await models_1.InventoryAllocationModel.deleteMany({ bookingId }, { session });
    if (validItems.length === 0)
        return;
    const now = new Date();
    for (const reqItem of validItems) {
        const item = await models_1.InventoryItemModel.findById(reqItem.itemId).session(session);
        if (!item) {
            throw new AppError(`Inventory item not found: ${reqItem.itemId}`, 404);
        }
        const usableTotal = Math.max(0, item.totalQuantity -
            item.damagedQuantity -
            item.underMaintenanceQuantity -
            item.missingQuantity);
        const existingAllocs = await models_1.InventoryAllocationModel.find({
            itemId: item._id,
            eventDate,
            status: 'ALLOCATED',
            bookingId: { $ne: bookingId },
        })
            .populate('bookingId', 'status tentativeExpiresAt slotType')
            .session(session);
        const overlappingUsed = existingAllocs
            .filter((a) => {
            const b = a.bookingId;
            if (!b || !['CONFIRMED', 'TENTATIVE', 'COMPLETED'].includes(b.status)) {
                return false;
            }
            if (b.status === 'TENTATIVE' &&
                b.tentativeExpiresAt &&
                b.tentativeExpiresAt <= now) {
                return false;
            }
            return (0, slots_1.slotsOverlap)(a.slotType, slotType);
        })
            .reduce((sum, a) => sum + a.quantity, 0);
        const available = Math.max(0, usableTotal - overlappingUsed);
        if (reqItem.quantity > available) {
            throw new AppError(`Insufficient stock for "${item.name}": requested ${reqItem.quantity}, only ${available} available for this date/slot.`, 409);
        }
        await models_1.InventoryAllocationModel.create([
            {
                bookingId,
                itemId: item._id,
                eventDate,
                slotType,
                quantity: reqItem.quantity,
                status: 'ALLOCATED',
                notes: reqItem.notes,
            },
        ], { session });
        await models_1.InventoryMovementModel.create([
            {
                itemId: item._id,
                movementType: 'ALLOCATE',
                quantity: reqItem.quantity,
                previousTotal: item.totalQuantity,
                newTotal: item.totalQuantity,
                bookingId,
                reason: `Allocated to booking for ${(0, slots_1.formatDateOnly)(eventDate)} (${slotType})`,
                performedById: user?.id || null,
            },
        ], { session });
    }
}
async function createBooking(input, user) {
    const eventDate = (0, slots_1.parseDateOnly)(input.eventDate);
    const endDate = input.endDate ? (0, slots_1.parseDateOnly)(input.endDate) : eventDate;
    if (endDate.getTime() < eventDate.getTime()) {
        throw new AppError('End date cannot be earlier than start date', 400);
    }
    if (input.status === 'CANCELLED' || input.status === 'COMPLETED') {
        throw new AppError('New bookings cannot start as CANCELLED or COMPLETED', 400);
    }
    const session = await mongoose_1.default.startSession();
    try {
        let resultData = { booking: null, initialReceipt: null };
        await session.withTransaction(async () => {
            const settings = await models_1.BusinessSettingsModel.findById('default').session(session);
            const hall = await models_1.HallModel.findById(input.hallId).session(session);
            if (!hall)
                throw new AppError('Selected hall not found', 404);
            if (hall.status !== 'ACTIVE') {
                throw new AppError('Selected hall is currently inactive', 400);
            }
            const hallSlot = hall.slots.find((s) => s.slotType === input.slotType);
            if (hallSlot && !hallSlot.isActive) {
                throw new AppError(`Slot ${input.slotType} is disabled for this hall`, 400);
            }
            const slotDefaults = slots_1.DEFAULT_SLOTS[input.slotType];
            const startTime = input.startTime || hallSlot?.startTime || slotDefaults.startTime;
            const endTime = input.endTime || hallSlot?.endTime || slotDefaults.endTime;
            const totalHours = (0, slots_1.calculateTotalHours)(eventDate, startTime, endDate, endTime);
            if (totalHours <= 0) {
                throw new AppError('End date & time must be after start date & time', 400);
            }
            // Resolve or deduplicate Customer by normalized mobile
            let customerDoc = input.customerId
                ? await models_1.CustomerModel.findById(input.customerId).session(session)
                : null;
            if (!customerDoc) {
                if (!input.customer?.fullName || !input.customer?.mobile) {
                    throw new AppError('Customer full name and mobile number are required', 400);
                }
                const normalized = (0, codes_1.normalizeMobile)(input.customer.mobile);
                if (normalized.length < 10) {
                    throw new AppError('Please provide a valid 10-digit mobile number', 400);
                }
                const existingCustomer = await models_1.CustomerModel.findOne({ mobile: normalized }).session(session);
                if (existingCustomer) {
                    existingCustomer.fullName = input.customer.fullName || existingCustomer.fullName;
                    existingCustomer.alternateMobile =
                        input.customer.alternateMobile ?? existingCustomer.alternateMobile;
                    existingCustomer.email = input.customer.email ?? existingCustomer.email;
                    existingCustomer.address = input.customer.address ?? existingCustomer.address;
                    existingCustomer.city = input.customer.city ?? existingCustomer.city;
                    await existingCustomer.save({ session });
                    customerDoc = existingCustomer;
                }
                else {
                    const customerCode = await (0, codes_1.generateCustomerCode)(session);
                    const [createdCust] = await models_1.CustomerModel.create([
                        {
                            customerCode,
                            fullName: input.customer.fullName,
                            mobile: normalized,
                            alternateMobile: input.customer.alternateMobile
                                ? (0, codes_1.normalizeMobile)(input.customer.alternateMobile)
                                : undefined,
                            email: input.customer.email,
                            address: input.customer.address,
                            city: input.customer.city,
                        },
                    ], { session });
                    customerDoc = createdCust;
                }
            }
            if (!customerDoc)
                throw new AppError('Customer not found', 404);
            const preparedServices = (input.services ?? []).map((svc) => {
                const qty = Math.max(1, svc.quantity ?? 1);
                const unit = (0, money_1.round2)(svc.unitPrice);
                const total = (0, money_1.round2)(unit * qty);
                return {
                    serviceId: svc.serviceId || null,
                    serviceName: svc.serviceName,
                    pricingType: svc.pricingType ?? 'FIXED',
                    quantity: qty,
                    unitPrice: (0, money_1.toDecimal128)(unit),
                    totalPrice: (0, money_1.toDecimal128)(total),
                    notes: svc.notes,
                };
            });
            const servicesTotal = preparedServices.reduce((acc, s) => (0, money_1.round2)(acc + (0, money_1.toNumber)(s.totalPrice)), 0);
            const defaultRent = (0, money_1.toNumber)(hallSlot?.priceOverride ?? hall.baseRentalPrice);
            const hallRent = input.hallRent !== undefined ? input.hallRent : defaultRent;
            const taxRate = input.taxRate !== undefined
                ? input.taxRate
                : (0, money_1.toNumber)(settings?.defaultTaxRate ?? 18);
            const financials = (0, money_1.calculateBookingTotals)({
                hallRent,
                servicesTotal,
                decorationCharges: input.decorationCharges ?? 0,
                cateringCharges: input.cateringCharges ?? 0,
                otherCharges: input.otherCharges ?? 0,
                discount: input.discount ?? 0,
                taxRate,
                totalPaid: 0,
            });
            const bookingNumber = await (0, codes_1.generateBookingNumber)(settings?.bookingPrefix ?? 'BK', session);
            const expiryHours = input.tentativeExpiryHours ?? settings?.tentativeExpiryHours ?? 48;
            const tentativeExpiresAt = input.status === 'TENTATIVE'
                ? new Date(Date.now() + expiryHours * 3600 * 1000)
                : null;
            const [bookingDoc] = await models_1.BookingModel.create([
                {
                    bookingNumber,
                    customerId: customerDoc._id,
                    hallId: hall._id,
                    eventType: input.eventType,
                    eventTitle: input.eventTitle || `${customerDoc.fullName} - ${input.eventType}`,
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
                    hallRent: (0, money_1.toDecimal128)(financials.hallRent),
                    servicesTotal: (0, money_1.toDecimal128)(financials.servicesTotal),
                    decorationCharges: (0, money_1.toDecimal128)(financials.decorationCharges),
                    cateringCharges: (0, money_1.toDecimal128)(financials.cateringCharges),
                    otherCharges: (0, money_1.toDecimal128)(financials.otherCharges),
                    discount: (0, money_1.toDecimal128)(financials.discount),
                    taxRate: (0, money_1.toDecimal128)(financials.taxRate),
                    taxAmount: (0, money_1.toDecimal128)(financials.taxAmount),
                    grandTotal: (0, money_1.toDecimal128)(financials.grandTotal),
                    totalPaid: (0, money_1.toDecimal128)(0),
                    totalRefunded: (0, money_1.toDecimal128)(0),
                    balanceAmount: (0, money_1.toDecimal128)(financials.grandTotal),
                    services: preparedServices,
                    createdById: user?.id || null,
                },
            ], { session });
            if (input.status === 'CONFIRMED') {
                await lockAndVerifySlotInTx(session, hall._id, eventDate, endDate, input.slotType, startTime, endTime, bookingDoc._id);
            }
            if (input.inventoryAllocations && input.inventoryAllocations.length > 0) {
                await allocateInventoryInTx(session, bookingDoc._id, eventDate, input.slotType, input.inventoryAllocations, user);
            }
            let initialReceipt = null;
            if (input.advancePayment && input.advancePayment.amount > 0) {
                const payAmount = (0, money_1.round2)(input.advancePayment.amount);
                if (payAmount > financials.grandTotal) {
                    throw new AppError('Advance payment cannot exceed Grand Total', 400);
                }
                const balanceAfter = (0, money_1.round2)(financials.grandTotal - payAmount);
                const transactionCode = await (0, codes_1.generateTransactionCode)(session);
                const receiptNumber = await (0, codes_1.generateReceiptNumber)(settings?.receiptPrefix ?? 'RCP', session);
                const [paymentDoc] = await models_1.PaymentModel.create([
                    {
                        transactionCode,
                        bookingId: bookingDoc._id,
                        customerId: customerDoc._id,
                        transactionType: 'PAYMENT',
                        amount: (0, money_1.toDecimal128)(payAmount),
                        paymentMethod: input.advancePayment.paymentMethod,
                        referenceNumber: input.advancePayment.referenceNumber,
                        isAdvance: true,
                        notes: input.advancePayment.notes || 'Advance payment at booking',
                        recordedById: user?.id || null,
                    },
                ], { session });
                const [receiptDoc] = await models_1.ReceiptModel.create([
                    {
                        receiptNumber,
                        paymentId: paymentDoc._id,
                        bookingId: bookingDoc._id,
                        amountPaid: (0, money_1.toDecimal128)(payAmount),
                        balanceAfter: (0, money_1.toDecimal128)(balanceAfter),
                        isFinalSettlement: balanceAfter === 0,
                        customerNameSnap: customerDoc.fullName,
                        customerMobileSnap: customerDoc.mobile,
                        hallNameSnap: hall.name,
                        eventDateSnap: eventDate,
                        notes: paymentDoc.notes,
                    },
                ], { session });
                bookingDoc.totalPaid = (0, money_1.toDecimal128)(payAmount);
                bookingDoc.balanceAmount = (0, money_1.toDecimal128)(balanceAfter);
                await bookingDoc.save({ session });
                initialReceipt = receiptDoc.toJSON();
            }
            await (0, audit_1.recordAudit)({
                userId: user?.id,
                userName: user?.name,
                userRole: user?.roleCode,
                action: 'BOOKING_CREATED',
                entityType: 'Booking',
                entityId: bookingDoc._id.toString(),
                summary: `Created ${input.status} booking ${bookingDoc.bookingNumber} for ${customerDoc.fullName} at ${hall.name} on ${(0, slots_1.formatDateOnly)(eventDate)} (${input.slotType})`,
                metadata: {
                    bookingNumber: bookingDoc.bookingNumber,
                    status: input.status,
                    grandTotal: financials.grandTotal,
                },
            }, session);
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
    }
    finally {
        await session.endSession();
    }
}
async function transitionBookingStatus(bookingId, newStatus, reason, user) {
    const session = await mongoose_1.default.startSession();
    try {
        let updatedBooking = null;
        await session.withTransaction(async () => {
            const booking = await models_1.BookingModel.findById(bookingId).session(session);
            if (!booking)
                throw new AppError('Booking not found', 404);
            if (booking.status === newStatus) {
                updatedBooking = booking.toJSON();
                return;
            }
            if (['CANCELLED', 'ENQUIRY', 'TENTATIVE'].includes(booking.status) &&
                newStatus === 'CONFIRMED') {
                await lockAndVerifySlotInTx(session, booking.hallId, booking.eventDate, booking.endDate ?? booking.eventDate, booking.slotType, booking.startTime, booking.endTime, booking._id);
            }
            if (newStatus === 'CANCELLED') {
                await models_1.BookingSlotLockModel.deleteMany({ bookingId: booking._id }, { session });
                const allocs = await models_1.InventoryAllocationModel.find({
                    bookingId: booking._id,
                    status: 'ALLOCATED',
                })
                    .populate('itemId')
                    .session(session);
                if (allocs.length > 0) {
                    await models_1.InventoryAllocationModel.updateMany({ bookingId: booking._id, status: 'ALLOCATED' }, { $set: { status: 'RELEASED' } }, { session });
                    for (const a of allocs) {
                        const item = a.itemId;
                        await models_1.InventoryMovementModel.create([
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
                        ], { session });
                    }
                }
            }
            if (newStatus === 'COMPLETED') {
                const allocs = await models_1.InventoryAllocationModel.find({
                    bookingId: booking._id,
                    status: 'ALLOCATED',
                })
                    .populate('itemId')
                    .session(session);
                if (allocs.length > 0) {
                    await models_1.InventoryAllocationModel.updateMany({ bookingId: booking._id, status: 'ALLOCATED' }, { $set: { status: 'RETURNED' } }, { session });
                    for (const a of allocs) {
                        const item = a.itemId;
                        await models_1.InventoryMovementModel.create([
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
                        ], { session });
                    }
                }
            }
            const prevStatus = booking.status;
            booking.status = newStatus;
            if (newStatus === 'CONFIRMED')
                booking.confirmedAt = new Date();
            if (newStatus === 'CONFIRMED' || newStatus === 'CANCELLED') {
                booking.tentativeExpiresAt = null;
            }
            if (newStatus === 'CANCELLED') {
                booking.cancelledAt = new Date();
                booking.cancellationReason = reason || 'Cancelled by staff';
            }
            else {
                booking.cancelledAt = null;
                booking.cancellationReason = null;
            }
            await booking.save({ session });
            await (0, audit_1.recordAudit)({
                userId: user?.id,
                userName: user?.name,
                userRole: user?.roleCode,
                action: `BOOKING_STATUS_${newStatus}`,
                entityType: 'Booking',
                entityId: booking._id.toString(),
                summary: `Changed booking ${booking.bookingNumber} status from ${prevStatus} to ${newStatus}${reason ? ` (${reason})` : ''}`,
            }, session);
            updatedBooking = booking.toJSON();
        });
        return updatedBooking;
    }
    finally {
        await session.endSession();
    }
}
async function updateBookingAllocations(bookingId, items, user) {
    const session = await mongoose_1.default.startSession();
    try {
        let result = [];
        await session.withTransaction(async () => {
            const booking = await models_1.BookingModel.findById(bookingId).session(session);
            if (!booking)
                throw new AppError('Booking not found', 404);
            if (booking.status === 'CANCELLED') {
                throw new AppError('Cannot allocate inventory to a cancelled booking', 400);
            }
            await allocateInventoryInTx(session, booking._id, booking.eventDate, booking.slotType, items, user);
            const allocs = await models_1.InventoryAllocationModel.find({ bookingId: booking._id })
                .populate('itemId')
                .session(session);
            result = allocs.map((a) => ({
                ...a.toJSON(),
                item: a.itemId,
            }));
        });
        return result;
    }
    finally {
        await session.endSession();
    }
}
