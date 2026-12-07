"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const strict_1 = __importDefault(require("node:assert/strict"));
const db_1 = require("../lib/db");
const models_1 = require("../models");
const bookingService_1 = require("../services/bookingService");
const paymentService_1 = require("../services/paymentService");
const money_1 = require("../lib/money");
async function runTests() {
    await (0, db_1.connectDB)();
    await models_1.BookingSlotLockModel.init();
    console.log('Running MongoDB Atlas concurrency, double-booking, inventory & billing tests...');
    const hall = await models_1.HallModel.findOne({ status: 'ACTIVE' });
    strict_1.default.ok(hall, 'Seeded active hall required');
    const chairs = await models_1.InventoryItemModel.findOne({ category: 'CHAIRS' });
    strict_1.default.ok(chairs, 'Seeded chairs inventory required');
    const usableChairs = chairs.totalQuantity -
        chairs.damagedQuantity -
        chairs.underMaintenanceQuantity -
        chairs.missingQuantity;
    const testDate = '2027-06-18';
    const createdIds = [];
    try {
        // 1. Concurrent Double-Booking Race Test (5 simultaneous requests)
        console.log('Test 1: 5 concurrent CONFIRMED requests for identical hall/date/slot...');
        const raceResults = await Promise.allSettled(Array.from({ length: 5 }).map((_, idx) => (0, bookingService_1.createBooking)({
            customer: {
                fullName: `Race Guest ${idx}`,
                mobile: `900000000${idx}`,
            },
            hallId: hall._id.toString(),
            eventType: 'Marriage',
            eventDate: testDate,
            slotType: 'EVENING',
            guestCount: 300,
            status: 'CONFIRMED',
        })));
        const fulfilled = raceResults.filter((r) => r.status === 'fulfilled');
        const rejected = raceResults.filter((r) => r.status === 'rejected');
        for (const f of fulfilled) {
            if (f.status === 'fulfilled' && f.value.booking) {
                createdIds.push(String(f.value.booking.id));
            }
        }
        strict_1.default.equal(fulfilled.length, 1, 'Exactly 1 concurrent request must succeed');
        strict_1.default.equal(rejected.length, 4, '4 concurrent requests must be rejected');
        console.log('  PASS: Exactly 1 confirmed, 4 rejected.');
        // 2. Partial-day (EVENING) already booked -> FULL_DAY must be blocked
        console.log('Test 2: FULL_DAY must be blocked when EVENING is confirmed...');
        await strict_1.default.rejects(() => (0, bookingService_1.createBooking)({
            customer: { fullName: 'Full Day Blocker', mobile: '9000000010' },
            hallId: hall._id.toString(),
            eventType: 'Marriage',
            eventDate: testDate,
            slotType: 'FULL_DAY',
            guestCount: 400,
            status: 'CONFIRMED',
        }), (err) => err instanceof bookingService_1.AppError && err.statusCode === 409);
        console.log('  PASS: FULL_DAY blocked when EVENING is confirmed.');
        // 3. Non-overlapping MORNING slot on same hall & date MUST succeed
        console.log('Test 3: Non-overlapping MORNING slot on same hall & date...');
        const morningRes = await (0, bookingService_1.createBooking)({
            customer: { fullName: 'Morning Guest', mobile: '9000000011' },
            hallId: hall._id.toString(),
            eventType: 'Engagement',
            eventDate: testDate,
            slotType: 'MORNING',
            guestCount: 200,
            status: 'CONFIRMED',
            inventoryAllocations: [{ itemId: chairs._id.toString(), quantity: 200 }],
            advancePayment: { amount: 50000, paymentMethod: 'UPI' },
        });
        strict_1.default.ok(morningRes.booking);
        const bId = String(morningRes.booking.id);
        createdIds.push(bId);
        console.log('  PASS: MORNING slot confirmed alongside EVENING slot.');
        // 4. Inventory Over-Allocation Prevention across overlapping slots
        console.log('Test 4: Inventory over-allocation guard...');
        await strict_1.default.rejects(() => (0, bookingService_1.createBooking)({
            customer: { fullName: 'Over Stock Guest', mobile: '9000000012' },
            hallId: hall._id.toString(),
            eventType: 'Reception',
            eventDate: testDate,
            slotType: 'FULL_DAY',
            guestCount: 500,
            status: 'ENQUIRY',
            inventoryAllocations: [
                { itemId: chairs._id.toString(), quantity: usableChairs },
            ],
        }), (err) => err instanceof bookingService_1.AppError && err.statusCode === 409);
        console.log('  PASS: Excess inventory allocation rejected with 409.');
        // 5. Partial Payment Ledger & Balance Accuracy
        console.log('Test 5: Immutable partial payments & exact Decimal128 balance...');
        const pay2 = await (0, paymentService_1.recordPaymentTransaction)({
            bookingId: bId,
            amount: 25000,
            paymentMethod: 'CASH',
        });
        const refreshed = await models_1.BookingModel.findById(bId);
        const payCount = await models_1.PaymentModel.countDocuments({ bookingId: bId });
        strict_1.default.ok(refreshed);
        strict_1.default.equal(payCount, 2, 'Two separate payment records must exist');
        strict_1.default.equal((0, money_1.toNumber)(refreshed.totalPaid), 75000);
        strict_1.default.equal((0, money_1.toNumber)(refreshed.balanceAmount), Math.round(((0, money_1.toNumber)(refreshed.grandTotal) - 75000) * 100) / 100);
        strict_1.default.ok(String(pay2.receipt.receiptNumber).startsWith('RCP-'));
        console.log('  PASS: Payment ledger immutable & balance exact.');
        // 6. Cancellation releases slot lock and inventory
        console.log('Test 6: Cancellation releases slot & inventory...');
        const firstBookingId = createdIds[0];
        await (0, bookingService_1.transitionBookingStatus)(firstBookingId, 'CANCELLED', 'Test release');
        const rebook = await (0, bookingService_1.createBooking)({
            customer: { fullName: 'Rebook Guest', mobile: '9000000013' },
            hallId: hall._id.toString(),
            eventType: 'Reception',
            eventDate: testDate,
            slotType: 'EVENING',
            guestCount: 300,
            status: 'CONFIRMED',
        });
        strict_1.default.ok(rebook.booking);
        createdIds.push(String(rebook.booking.id));
        console.log('  PASS: Released slot rebooked cleanly.');
        console.log('\nALL MONGODB CONCURRENCY, INVENTORY & BILLING TESTS PASSED!');
    }
    finally {
        for (const id of createdIds) {
            await models_1.ReceiptModel.deleteMany({ bookingId: id });
            await models_1.PaymentModel.deleteMany({ bookingId: id });
            await models_1.InventoryMovementModel.deleteMany({ bookingId: id });
            await models_1.InventoryAllocationModel.deleteMany({ bookingId: id });
            await models_1.BookingSlotLockModel.deleteMany({ bookingId: id });
            await models_1.BookingModel.deleteMany({ _id: id });
        }
        await models_1.CustomerModel.deleteMany({ mobile: { $regex: /^90000000/ } });
        await (0, db_1.disconnectDB)();
    }
}
runTests().catch((err) => {
    console.error('TEST FAILED:', err);
    process.exit(1);
});
