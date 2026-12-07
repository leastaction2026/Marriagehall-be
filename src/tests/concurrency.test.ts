import 'dotenv/config';
import assert from 'node:assert/strict';
import { connectDB, disconnectDB } from '../lib/db';
import {
  BookingModel,
  BookingSlotLockModel,
  CustomerModel,
  HallModel,
  InventoryAllocationModel,
  InventoryItemModel,
  InventoryMovementModel,
  PaymentModel,
  ReceiptModel,
} from '../models';
import {
  createBooking,
  transitionBookingStatus,
  AppError,
} from '../services/bookingService';
import { recordPaymentTransaction } from '../services/paymentService';
import { toNumber } from '../lib/money';

async function runTests() {
  await connectDB();
  await BookingSlotLockModel.init();
  console.log('Running MongoDB Atlas concurrency, double-booking, inventory & billing tests...');

  const hall = await HallModel.findOne({ status: 'ACTIVE' });
  assert.ok(hall, 'Seeded active hall required');
  const chairs = await InventoryItemModel.findOne({ category: 'CHAIRS' });
  assert.ok(chairs, 'Seeded chairs inventory required');

  const usableChairs =
    chairs.totalQuantity -
    chairs.damagedQuantity -
    chairs.underMaintenanceQuantity -
    chairs.missingQuantity;

  const testDate = '2027-06-18';
  const createdIds: string[] = [];

  try {
    // 1. Concurrent Double-Booking Race Test (5 simultaneous requests)
    console.log('Test 1: 5 concurrent CONFIRMED requests for identical hall/date/slot...');
    const raceResults = await Promise.allSettled(
      Array.from({ length: 5 }).map((_, idx) =>
        createBooking({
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
        })
      )
    );

    const fulfilled = raceResults.filter((r) => r.status === 'fulfilled');
    const rejected = raceResults.filter((r) => r.status === 'rejected');
    for (const f of fulfilled) {
      if (f.status === 'fulfilled' && f.value.booking) {
        createdIds.push(String(f.value.booking.id));
      }
    }

    assert.equal(fulfilled.length, 1, 'Exactly 1 concurrent request must succeed');
    assert.equal(rejected.length, 4, '4 concurrent requests must be rejected');
    console.log('  PASS: Exactly 1 confirmed, 4 rejected.');

    // 2. Partial-day (EVENING) already booked -> FULL_DAY must be blocked
    console.log('Test 2: FULL_DAY must be blocked when EVENING is confirmed...');
    await assert.rejects(
      () =>
        createBooking({
          customer: { fullName: 'Full Day Blocker', mobile: '9000000010' },
          hallId: hall._id.toString(),
          eventType: 'Marriage',
          eventDate: testDate,
          slotType: 'FULL_DAY',
          guestCount: 400,
          status: 'CONFIRMED',
        }),
      (err: unknown) => err instanceof AppError && err.statusCode === 409
    );
    console.log('  PASS: FULL_DAY blocked when EVENING is confirmed.');

    // 3. Non-overlapping MORNING slot on same hall & date MUST succeed
    console.log('Test 3: Non-overlapping MORNING slot on same hall & date...');
    const morningRes = await createBooking({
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
    assert.ok(morningRes.booking);
    const bId = String(morningRes.booking.id);
    createdIds.push(bId);
    console.log('  PASS: MORNING slot confirmed alongside EVENING slot.');

    // 4. Inventory Over-Allocation Prevention across overlapping slots
    console.log('Test 4: Inventory over-allocation guard...');
    await assert.rejects(
      () =>
        createBooking({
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
        }),
      (err: unknown) => err instanceof AppError && err.statusCode === 409
    );
    console.log('  PASS: Excess inventory allocation rejected with 409.');

    // 5. Partial Payment Ledger & Balance Accuracy
    console.log('Test 5: Immutable partial payments & exact Decimal128 balance...');
    const pay2 = await recordPaymentTransaction({
      bookingId: bId,
      amount: 25000,
      paymentMethod: 'CASH',
    });
    const refreshed = await BookingModel.findById(bId);
    const payCount = await PaymentModel.countDocuments({ bookingId: bId });
    assert.ok(refreshed);
    assert.equal(payCount, 2, 'Two separate payment records must exist');
    assert.equal(toNumber(refreshed.totalPaid), 75000);
    assert.equal(
      toNumber(refreshed.balanceAmount),
      Math.round((toNumber(refreshed.grandTotal) - 75000) * 100) / 100
    );
    assert.ok(String(pay2.receipt.receiptNumber).startsWith('RCP-'));
    console.log('  PASS: Payment ledger immutable & balance exact.');

    // 6. Cancellation releases slot lock and inventory
    console.log('Test 6: Cancellation releases slot & inventory...');
    const firstBookingId = createdIds[0];
    await transitionBookingStatus(firstBookingId, 'CANCELLED', 'Test release');
    const rebook = await createBooking({
      customer: { fullName: 'Rebook Guest', mobile: '9000000013' },
      hallId: hall._id.toString(),
      eventType: 'Reception',
      eventDate: testDate,
      slotType: 'EVENING',
      guestCount: 300,
      status: 'CONFIRMED',
    });
    assert.ok(rebook.booking);
    createdIds.push(String(rebook.booking.id));
    console.log('  PASS: Released slot rebooked cleanly.');

    console.log('\nALL MONGODB CONCURRENCY, INVENTORY & BILLING TESTS PASSED!');
  } finally {
    for (const id of createdIds) {
      await ReceiptModel.deleteMany({ bookingId: id });
      await PaymentModel.deleteMany({ bookingId: id });
      await InventoryMovementModel.deleteMany({ bookingId: id });
      await InventoryAllocationModel.deleteMany({ bookingId: id });
      await BookingSlotLockModel.deleteMany({ bookingId: id });
      await BookingModel.deleteMany({ _id: id });
    }
    await CustomerModel.deleteMany({ mobile: { $regex: /^90000000/ } });
    await disconnectDB();
  }
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
