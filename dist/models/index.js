"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.BusinessSettingsModel = exports.AuditLogModel = exports.ExpenseModel = exports.VendorModel = exports.InventoryMovementModel = exports.InventoryAllocationModel = exports.InventoryItemModel = exports.ReceiptModel = exports.PaymentModel = exports.AdditionalServiceModel = exports.BookingSlotLockModel = exports.BookingModel = exports.HallModel = exports.CustomerModel = exports.UserModel = exports.RoleModel = exports.CounterModel = void 0;
exports.isValidObjectId = isValidObjectId;
const mongoose_1 = __importStar(require("mongoose"));
const money_1 = require("../lib/money");
const baseJsonOptions = {
    virtuals: true,
    transform: (_doc, ret) => {
        if (ret._id) {
            ret.id = String(ret._id);
            delete ret._id;
        }
        delete ret.__v;
        // Convert any Decimal128 values to numbers on JSON serialization
        for (const key of Object.keys(ret)) {
            const val = ret[key];
            if (val instanceof mongoose_1.default.Types.Decimal128) {
                ret[key] = (0, money_1.toNumber)(val);
            }
        }
        return ret;
    },
};
const decimalField = (defaultVal = '0.00') => ({
    type: mongoose_1.Schema.Types.Decimal128,
    default: () => mongoose_1.default.Types.Decimal128.fromString(defaultVal),
});
// 1. Atomic Sequence Counter
const CounterSchema = new mongoose_1.Schema({
    _id: { type: String, required: true },
    seq: { type: Number, default: 1000 },
});
exports.CounterModel = mongoose_1.default.model('Counter', CounterSchema);
// 2. Role & Permissions
const RoleSchema = new mongoose_1.Schema({
    code: {
        type: String,
        enum: ['SUPER_ADMIN', 'MANAGER', 'RECEPTIONIST', 'ACCOUNTANT', 'INVENTORY_MANAGER'],
        unique: true,
        required: true,
    },
    name: { type: String, required: true },
    description: { type: String },
    permissions: [{ type: String }],
}, { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions });
exports.RoleModel = mongoose_1.default.model('Role', RoleSchema);
// 3. Users
const UserSchema = new mongoose_1.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String },
    passwordHash: { type: String, required: true },
    roleId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Role', required: true },
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date },
}, { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions });
exports.UserModel = mongoose_1.default.model('User', UserSchema);
// 4. Customers (CRM)
const CustomerSchema = new mongoose_1.Schema({
    customerCode: { type: String, required: true, unique: true },
    fullName: { type: String, required: true, index: true },
    mobile: { type: String, required: true, unique: true },
    alternateMobile: { type: String },
    email: { type: String },
    address: { type: String },
    city: { type: String },
    notes: { type: String },
}, { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions });
exports.CustomerModel = mongoose_1.default.model('Customer', CustomerSchema);
// 5. Halls & Embedded Slots
const HallSlotSubSchema = new mongoose_1.Schema({
    slotType: {
        type: String,
        enum: ['MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY'],
        required: true,
    },
    label: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    priceOverride: { type: mongoose_1.Schema.Types.Decimal128, default: null },
    isActive: { type: Boolean, default: true },
}, { toJSON: baseJsonOptions, toObject: baseJsonOptions });
const HallSchema = new mongoose_1.Schema({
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
}, { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions });
exports.HallModel = mongoose_1.default.model('Hall', HallSchema);
// 6. Bookings
const BookingServiceSubSchema = new mongoose_1.Schema({
    serviceId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'AdditionalService', default: null },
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
}, { toJSON: baseJsonOptions, toObject: baseJsonOptions });
const BookingSchema = new mongoose_1.Schema({
    bookingNumber: { type: String, required: true, unique: true },
    customerId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    hallId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Hall', required: true, index: true },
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
    createdById: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions });
BookingSchema.index({ eventDate: 1, hallId: 1 });
exports.BookingModel = mongoose_1.default.model('Booking', BookingSchema);
// 7. Database-Level Double-Booking Barrier (Unique Compound Index)
const BookingSlotLockSchema = new mongoose_1.Schema({
    hallId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Hall', required: true },
    eventDate: { type: Date, required: true },
    slotType: {
        type: String,
        enum: ['MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY'],
        required: true,
    },
    bookingId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
}, { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions });
BookingSlotLockSchema.index({ hallId: 1, eventDate: 1, slotType: 1 }, { unique: true });
exports.BookingSlotLockModel = mongoose_1.default.model('BookingSlotLock', BookingSlotLockSchema);
// 8. Additional Services
const AdditionalServiceSchema = new mongoose_1.Schema({
    name: { type: String, required: true, unique: true },
    description: { type: String },
    pricingType: {
        type: String,
        enum: ['FIXED', 'PER_GUEST', 'PER_HOUR', 'CUSTOM'],
        default: 'FIXED',
    },
    defaultPrice: decimalField('0.00'),
    isActive: { type: Boolean, default: true },
}, { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions });
exports.AdditionalServiceModel = mongoose_1.default.model('AdditionalService', AdditionalServiceSchema);
// 9. Payments & Receipts (Immutable Ledger)
const PaymentSchema = new mongoose_1.Schema({
    transactionCode: { type: String, required: true, unique: true },
    bookingId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
    customerId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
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
    recordedById: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions });
exports.PaymentModel = mongoose_1.default.model('Payment', PaymentSchema);
const ReceiptSchema = new mongoose_1.Schema({
    receiptNumber: { type: String, required: true, unique: true },
    paymentId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Payment', required: true, unique: true },
    bookingId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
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
}, { toJSON: baseJsonOptions, toObject: baseJsonOptions });
exports.ReceiptModel = mongoose_1.default.model('Receipt', ReceiptSchema);
// 10. Inventory Items, Allocations & Movements
const InventoryItemSchema = new mongoose_1.Schema({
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
}, { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions });
exports.InventoryItemModel = mongoose_1.default.model('InventoryItem', InventoryItemSchema);
const InventoryAllocationSchema = new mongoose_1.Schema({
    bookingId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Booking', required: true },
    itemId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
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
}, { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions });
InventoryAllocationSchema.index({ bookingId: 1, itemId: 1 }, { unique: true });
InventoryAllocationSchema.index({ itemId: 1, eventDate: 1, status: 1 });
exports.InventoryAllocationModel = mongoose_1.default.model('InventoryAllocation', InventoryAllocationSchema);
const InventoryMovementSchema = new mongoose_1.Schema({
    itemId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'InventoryItem', required: true, index: true },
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
    bookingId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Booking', default: null },
    reason: { type: String },
    performedById: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions });
exports.InventoryMovementModel = mongoose_1.default.model('InventoryMovement', InventoryMovementSchema);
// 11. Vendors & Expenses
const VendorSchema = new mongoose_1.Schema({
    name: { type: String, required: true, unique: true },
    phone: { type: String },
    email: { type: String },
    category: { type: String },
    gstin: { type: String },
    address: { type: String },
}, { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions });
exports.VendorModel = mongoose_1.default.model('Vendor', VendorSchema);
const ExpenseSchema = new mongoose_1.Schema({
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
    vendorId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Vendor', default: null },
    vendorName: { type: String, required: true },
    notes: { type: String },
    attachmentUrl: { type: String },
    recordedById: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions });
exports.ExpenseModel = mongoose_1.default.model('Expense', ExpenseSchema);
// 12. Audit Logs & Business Settings
const AuditLogSchema = new mongoose_1.Schema({
    userId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User', default: null },
    userName: { type: String },
    userRole: { type: String },
    action: { type: String, required: true },
    entityType: { type: String, required: true },
    entityId: { type: String },
    summary: { type: String, required: true },
    metadata: { type: mongoose_1.Schema.Types.Mixed },
}, { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions });
exports.AuditLogModel = mongoose_1.default.model('AuditLog', AuditLogSchema);
const BusinessSettingsSchema = new mongoose_1.Schema({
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
        type: mongoose_1.Schema.Types.Mixed,
        default: {
            MORNING: { label: 'Morning', startTime: '07:00', endTime: '13:00' },
            AFTERNOON: { label: 'Afternoon', startTime: '13:30', endTime: '17:30' },
            EVENING: { label: 'Evening', startTime: '18:00', endTime: '23:30' },
            FULL_DAY: { label: 'Full Day', startTime: '07:00', endTime: '23:30' },
        },
    },
    paymentTerms: {
        type: String,
        default: '50% advance required at booking confirmation. Remaining 50% balance must be settled 7 days prior to the event date.',
    },
    receiptFooter: {
        type: String,
        default: 'Thank you for celebrating your auspicious occasion with BTM Mahal A/c. This is a computer-generated receipt.',
    },
    whatsappContact: { type: String, default: '+919876543210' },
}, { timestamps: true, toJSON: baseJsonOptions, toObject: baseJsonOptions });
exports.BusinessSettingsModel = mongoose_1.default.model('BusinessSettings', BusinessSettingsSchema);
function isValidObjectId(id) {
    return mongoose_1.Types.ObjectId.isValid(id);
}
