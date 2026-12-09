import mongoose, { Schema, Types } from 'mongoose';
import { toNumber } from '../lib/money';

export type RoleCode =
  | 'SUPER_ADMIN'
  | 'MANAGER'
  | 'RECEPTIONIST'
  | 'ACCOUNTANT'
  | 'INVENTORY_MANAGER';

export type HallStatus = 'ACTIVE' | 'INACTIVE';
export type SlotType = 'MORNING' | 'AFTERNOON' | 'EVENING' | 'FULL_DAY';
export type BookingStatus =
  | 'ENQUIRY'
  | 'TENTATIVE'
  | 'CONFIRMED'
  | 'CANCELLED'
  | 'COMPLETED';
export type PaymentMethod =
  | 'CASH'
  | 'UPI'
  | 'BANK_TRANSFER'
  | 'CARD'
  | 'CHEQUE';
export type TransactionType = 'PAYMENT' | 'REFUND';
export type PricingType = 'FIXED' | 'PER_GUEST' | 'PER_HOUR' | 'CUSTOM';
export type InventoryCategory =
  | 'CHAIRS'
  | 'TABLES'
  | 'SOFAS'
  | 'DINING_TABLES'
  | 'FANS'
  | 'AC_UNITS'
  | 'PROJECTORS'
  | 'SOUND_SYSTEMS'
  | 'STAGE_EQUIPMENT'
  | 'LIGHTING_EQUIPMENT'
  | 'OTHER_ASSETS';
export type AllocationStatus = 'ALLOCATED' | 'RELEASED' | 'RETURNED';
export type MovementType =
  | 'STOCK_IN'
  | 'STOCK_OUT'
  | 'ALLOCATE'
  | 'RELEASE'
  | 'RETURN'
  | 'DAMAGED'
  | 'MAINTENANCE'
  | 'RESTORED'
  | 'MISSING'
  | 'ADJUSTMENT';
export type ExpenseCategory =
  | 'ELECTRICITY'
  | 'STAFF_SALARY'
  | 'MAINTENANCE'
  | 'CLEANING'
  | 'REPAIRS'
  | 'WATER'
  | 'OTHER';

const baseJsonOptions = {
  virtuals: true,
  transform: (_doc: unknown, ret: Record<string, unknown>) => {
    if (ret._id) {
      ret.id = String(ret._id);
      delete ret._id;
    }
    delete ret.__v;
    // Convert any Decimal128 values to numbers on JSON serialization
    for (const key of Object.keys(ret)) {
      const val = ret[key];
      if (val instanceof mongoose.Types.Decimal128) {
        ret[key] = toNumber(val);
      }
    }
    return ret;
  },
};

const decimalField = (defaultVal = '0.00') => ({
  type: Schema.Types.Decimal128,
  default: () => mongoose.Types.Decimal128.fromString(defaultVal),
});

// 1. Atomic Sequence Counter
const CounterSchema = new Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 1000 },
});
export const CounterModel = mongoose.model('Counter', CounterSchema);

// 2. Role & Permissions
const RoleSchema = new Schema(
  {
    code: {
      type: String,
      enum: ['SUPER_ADMIN', 'MANAGER', 'RECEPTIONIST', 'ACCOUNTANT', 'INVENTORY_MANAGER'],
      unique: true,
      required: true,
    },
    name: { type: String, required: true },
    description: { type: String },
    permissions: [{ type: String }],
  },
  { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions }
);
export const RoleModel = mongoose.model('Role', RoleSchema);

// 3. Users
const UserSchema = new Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String },
    passwordHash: { type: String, required: true },
    roleId: { type: Schema.Types.ObjectId, ref: 'Role', required: true },
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date },
  },
  { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions }
);
export const UserModel = mongoose.model('User', UserSchema);

// 4. Customers (CRM)
const CustomerSchema = new Schema(
  {
    customerCode: { type: String, required: true, unique: true },
    fullName: { type: String, required: true, index: true },
    mobile: { type: String, required: true, unique: true },
    alternateMobile: { type: String },
    email: { type: String },
    address: { type: String },
    city: { type: String },
    notes: { type: String },
  },
  { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions }
);
export const CustomerModel = mongoose.model('Customer', CustomerSchema);

// 5. Halls & Embedded Slots
const HallSlotSubSchema = new Schema(
  {
    slotType: {
      type: String,
      enum: ['MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY'],
      required: true,
    },
    label: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    priceOverride: { type: Schema.Types.Decimal128, default: null },
    isActive: { type: Boolean, default: true },
  },
  { toJSON: baseJsonOptions, toObject: baseJsonOptions }
);

const HallSchema = new Schema(
  {
    hallCode: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    location: { type: String, required: true },
    seatingCapacity: { type: Number, required: true },
    description: { type: String },
    images: { type: [String], default: [] },
    isAc: { type: Boolean, default: true },
    facilities: { type: [String], default: [] },
    baseRentalPrice: decimalField('0.00'),
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', index: true },
    slots: { type: [HallSlotSubSchema], default: [] },
  },
  { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions }
);
export const HallModel = mongoose.model('Hall', HallSchema);

// 6. Bookings
const BookingServiceSubSchema = new Schema(
  {
    serviceId: { type: Schema.Types.ObjectId, ref: 'AdditionalService', default: null },
    serviceName: { type: String, required: true },
    pricingType: {
      type: String,
      enum: ['FIXED', 'PER_GUEST', 'PER_HOUR', 'CUSTOM'],
      default: 'FIXED',
    },
    quantity: { type: Number, default: 1 },
    unitPrice: decimalField('0.00'),
    totalPrice: decimalField('0.00'),
    notes: { type: String },
  },
  { toJSON: baseJsonOptions, toObject: baseJsonOptions }
);

const BookingSchema = new Schema(
  {
    bookingNumber: { type: String, required: true, unique: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    hallId: { type: Schema.Types.ObjectId, ref: 'Hall', required: true, index: true },
    eventType: { type: String, required: true },
    eventTitle: { type: String },
    brideName: { type: String, trim: true },
    groomName: { type: String, trim: true },
    eventDate: { type: Date, required: true, index: true }, // Start Date (Normalized UTC midnight)
    endDate: { type: Date, index: true }, // End Date (Normalized UTC midnight, defaults to eventDate)
    slotType: {
      type: String,
      enum: ['MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY'],
      required: true,
    },
    startTime: { type: String, default: '08:00' },
    endTime: { type: String, default: '22:00' },
    totalHours: { type: Number, default: 0 },
    guestCount: { type: Number, default: 100 },
    expectedChairs: { type: Number, default: 0 },
    expectedTables: { type: Number, default: 0 },
    additionalRequirements: { type: String },
    status: {
      type: String,
      enum: ['ENQUIRY', 'TENTATIVE', 'CONFIRMED', 'CANCELLED', 'COMPLETED'],
      default: 'ENQUIRY',
      index: true,
    },
    tentativeExpiresAt: { type: Date, default: null },
    confirmedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancellationReason: { type: String, default: null },

    hallRent: decimalField('0.00'),
    servicesTotal: decimalField('0.00'),
    decorationCharges: decimalField('0.00'),
    cateringCharges: decimalField('0.00'),
    otherCharges: decimalField('0.00'),
    discount: decimalField('0.00'),
    taxRate: decimalField('18.00'),
    taxAmount: decimalField('0.00'),
    grandTotal: decimalField('0.00'),
    totalPaid: decimalField('0.00'),
    totalRefunded: decimalField('0.00'),
    balanceAmount: decimalField('0.00'),

    services: { type: [BookingServiceSubSchema], default: [] },
    createdById: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions }
);
BookingSchema.index({ eventDate: 1, hallId: 1 });
export const BookingModel = mongoose.model('Booking', BookingSchema);

// 7. Database-Level Double-Booking Barrier (Unique Compound Index)
const BookingSlotLockSchema = new Schema(
  {
    hallId: { type: Schema.Types.ObjectId, ref: 'Hall', required: true },
    eventDate: { type: Date, required: true },
    slotType: {
      type: String,
      enum: ['MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY'],
      required: true,
    },
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
  },
  { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions }
);
BookingSlotLockSchema.index({ hallId: 1, eventDate: 1, slotType: 1 }, { unique: true });
export const BookingSlotLockModel = mongoose.model('BookingSlotLock', BookingSlotLockSchema);

// 8. Additional Services
const AdditionalServiceSchema = new Schema(
  {
    name: { type: String, required: true, unique: true },
    description: { type: String },
    pricingType: {
      type: String,
      enum: ['FIXED', 'PER_GUEST', 'PER_HOUR', 'CUSTOM'],
      default: 'FIXED',
    },
    defaultPrice: decimalField('0.00'),
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions }
);
export const AdditionalServiceModel = mongoose.model('AdditionalService', AdditionalServiceSchema);

// 9. Payments & Receipts (Immutable Ledger)
const PaymentSchema = new Schema(
  {
    transactionCode: { type: String, required: true, unique: true },
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    transactionType: { type: String, enum: ['PAYMENT', 'REFUND'], default: 'PAYMENT' },
    amount: decimalField('0.00'),
    paymentMethod: {
      type: String,
      enum: ['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE'],
      required: true,
    },
    paymentDate: { type: Date, default: Date.now, index: true },
    referenceNumber: { type: String },
    isAdvance: { type: Boolean, default: false },
    acRooms: { type: Number, default: 0 },
    nonAcRooms: { type: Number, default: 0 },
    ebUnits: { type: Number, default: 0 },
    ebAmount: decimalField('0.00'),
    notes: { type: String },
    recordedById: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions }
);
export const PaymentModel = mongoose.model('Payment', PaymentSchema);

const ReceiptSchema = new Schema(
  {
    receiptNumber: { type: String, required: true, unique: true },
    paymentId: { type: Schema.Types.ObjectId, ref: 'Payment', required: true, unique: true },
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
    issuedAt: { type: Date, default: Date.now },
    amountPaid: decimalField('0.00'),
    balanceAfter: decimalField('0.00'),
    isFinalSettlement: { type: Boolean, default: false },
    customerNameSnap: { type: String, required: true },
    customerMobileSnap: { type: String, required: true },
    hallNameSnap: { type: String, required: true },
    eventDateSnap: { type: Date, required: true },
    acRooms: { type: Number, default: 0 },
    nonAcRooms: { type: Number, default: 0 },
    ebUnits: { type: Number, default: 0 },
    ebAmount: decimalField('0.00'),
    notes: { type: String },
  },
  { toJSON: baseJsonOptions, toObject: baseJsonOptions }
);
export const ReceiptModel = mongoose.model('Receipt', ReceiptSchema);

// 10. Inventory Items, Allocations & Movements
const InventoryItemSchema = new Schema(
  {
    itemCode: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    category: {
      type: String,
      enum: [
        'CHAIRS',
        'TABLES',
        'SOFAS',
        'DINING_TABLES',
        'FANS',
        'AC_UNITS',
        'PROJECTORS',
        'SOUND_SYSTEMS',
        'STAGE_EQUIPMENT',
        'LIGHTING_EQUIPMENT',
        'OTHER_ASSETS',
      ],
      required: true,
      index: true,
    },
    totalQuantity: { type: Number, required: true },
    damagedQuantity: { type: Number, default: 0 },
    underMaintenanceQuantity: { type: Number, default: 0 },
    missingQuantity: { type: Number, default: 0 },
    minimumStockAlert: { type: Number, default: 10 },
    unitPrice: decimalField('0.00'),
    storageLocation: { type: String },
    notes: { type: String },
  },
  { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions }
);
export const InventoryItemModel = mongoose.model('InventoryItem', InventoryItemSchema);

const InventoryAllocationSchema = new Schema(
  {
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true },
    itemId: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
    eventDate: { type: Date, required: true },
    slotType: {
      type: String,
      enum: ['MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY'],
      required: true,
    },
    quantity: { type: Number, required: true },
    status: {
      type: String,
      enum: ['ALLOCATED', 'RELEASED', 'RETURNED'],
      default: 'ALLOCATED',
    },
    notes: { type: String },
  },
  { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions }
);
InventoryAllocationSchema.index({ bookingId: 1, itemId: 1 }, { unique: true });
InventoryAllocationSchema.index({ itemId: 1, eventDate: 1, status: 1 });
export const InventoryAllocationModel = mongoose.model('InventoryAllocation', InventoryAllocationSchema);

const InventoryMovementSchema = new Schema(
  {
    itemId: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true, index: true },
    movementType: {
      type: String,
      enum: [
        'STOCK_IN',
        'STOCK_OUT',
        'ALLOCATE',
        'RELEASE',
        'RETURN',
        'DAMAGED',
        'MAINTENANCE',
        'RESTORED',
        'MISSING',
        'ADJUSTMENT',
      ],
      required: true,
    },
    quantity: { type: Number, required: true },
    previousTotal: { type: Number, required: true },
    newTotal: { type: Number, required: true },
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', default: null },
    reason: { type: String },
    performedById: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions }
);
export const InventoryMovementModel = mongoose.model('InventoryMovement', InventoryMovementSchema);

// 11. Vendors & Expenses
const VendorSchema = new Schema(
  {
    name: { type: String, required: true, unique: true },
    phone: { type: String },
    email: { type: String },
    category: { type: String },
    gstin: { type: String },
    address: { type: String },
  },
  { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions }
);
export const VendorModel = mongoose.model('Vendor', VendorSchema);

const ExpenseSchema = new Schema(
  {
    expenseCode: { type: String, required: true, unique: true },
    category: {
      type: String,
      enum: [
        'ELECTRICITY',
        'STAFF_SALARY',
        'MAINTENANCE',
        'CLEANING',
        'REPAIRS',
        'WATER',
        'OTHER',
      ],
      required: true,
      index: true,
    },
    description: { type: String, required: true },
    amount: decimalField('0.00'),
    paymentDate: { type: Date, required: true, index: true },
    paymentMethod: {
      type: String,
      enum: ['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE'],
      required: true,
    },
    vendorId: { type: Schema.Types.ObjectId, ref: 'Vendor', default: null },
    vendorName: { type: String, required: true },
    notes: { type: String },
    attachmentUrl: { type: String },
    recordedById: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions }
);
export const ExpenseModel = mongoose.model('Expense', ExpenseSchema);

// 12. Audit Logs & Business Settings
const AuditLogSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    userName: { type: String },
    userRole: { type: String },
    action: { type: String, required: true },
    entityType: { type: String, required: true },
    entityId: { type: String },
    summary: { type: String, required: true },
    metadata: { type: Schema.Types.Mixed },
  },
  { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions }
);
export const AuditLogModel = mongoose.model('AuditLog', AuditLogSchema);

const BusinessSettingsSchema = new Schema(
  {
    _id: { type: String, default: 'default' },
    businessName: {
      type: String,
      default: 'BTM Mahal A/c',
    },
    businessLogo: { type: String, default: null },
    address: {
      type: String,
      default: 'No 24, 1st West Cross Road, Gandhi Nagar (West), Vellore - 632006',
    },
    phone: { type: String, default: '+91 98765 43210' },
    email: { type: String, default: 'concierge@utsavgrand.in' },
    gstin: { type: String, default: '36AAACU1234F1Z5' },
    receiptPrefix: { type: String, default: 'RCP' },
    bookingPrefix: { type: String, default: 'BK' },
    defaultTaxRate: decimalField('18.00'),
    currency: { type: String, default: 'INR' },
    timezone: { type: String, default: 'Asia/Kolkata' },
    tentativeExpiryHours: { type: Number, default: 48 },
    slotConfig: {
      type: Schema.Types.Mixed,
      default: {
        MORNING: { label: 'Morning', startTime: '07:00', endTime: '13:00' },
        AFTERNOON: { label: 'Afternoon', startTime: '13:30', endTime: '17:30' },
        EVENING: { label: 'Evening', startTime: '18:00', endTime: '23:30' },
        FULL_DAY: { label: 'Full Day', startTime: '07:00', endTime: '23:30' },
      },
    },
    paymentTerms: {
      type: String,
      default:
        '50% advance required at booking confirmation. Remaining 50% balance must be settled 7 days prior to the event date.',
    },
    receiptFooter: {
      type: String,
      default:
        'Thank you for celebrating your auspicious occasion with BTM Mahal A/c. This is a computer-generated receipt.',
    },
    whatsappContact: { type: String, default: '+919876543210' },
  },
  { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions }
);
export const BusinessSettingsModel = mongoose.model('BusinessSettings', BusinessSettingsSchema);

export function isValidObjectId(id: string): boolean {
  return Types.ObjectId.isValid(id);
}
