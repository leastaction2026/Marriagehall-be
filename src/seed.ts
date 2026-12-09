import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { connectDB, disconnectDB } from './lib/db';
import {
  AdditionalServiceModel,
  AuditLogModel,
  BookingModel,
  BookingSlotLockModel,
  BookingStatus,
  BusinessSettingsModel,
  CounterModel,
  CustomerModel,
  ExpenseCategory,
  ExpenseModel,
  HallModel,
  HallStatus,
  InventoryAllocationModel,
  InventoryCategory,
  InventoryItemModel,
  InventoryMovementModel,
  PaymentMethod,
  PaymentModel,
  PricingType,
  ReceiptModel,
  RoleCode,
  RoleModel,
  SlotType,
  UserModel,
  VendorModel,
} from './models';
import { ROLE_PERMISSION_MAP } from './lib/permissions';
import { calculateBookingTotals, round2, toDecimal128, toNumber } from './lib/money';
import { DEFAULT_SLOTS, getRequiredLockSlots, parseDateOnly } from './lib/slots';

function addDaysStr(offsetDays: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

async function main() {
  console.log('Connecting to MongoDB...');
  await connectDB();
  console.log('Seeding Utsav Grand Marriage Hall CRM (MERN)...');

  // Ensure indexes exist (critical for BookingSlotLock unique constraint)
  await Promise.all([
    RoleModel.init(),
    UserModel.init(),
    CustomerModel.init(),
    HallModel.init(),
    BookingModel.init(),
    BookingSlotLockModel.init(),
    AdditionalServiceModel.init(),
    PaymentModel.init(),
    ReceiptModel.init(),
    InventoryItemModel.init(),
    InventoryAllocationModel.init(),
    VendorModel.init(),
    ExpenseModel.init(),
  ]);

  // Clean slate for idempotent re-seeding
  await Promise.all([
    AuditLogModel.deleteMany({}),
    ReceiptModel.deleteMany({}),
    PaymentModel.deleteMany({}),
    InventoryMovementModel.deleteMany({}),
    InventoryAllocationModel.deleteMany({}),
    BookingSlotLockModel.deleteMany({}),
    BookingModel.deleteMany({}),
    HallModel.deleteMany({}),
    CustomerModel.deleteMany({}),
    InventoryItemModel.deleteMany({}),
    AdditionalServiceModel.deleteMany({}),
    ExpenseModel.deleteMany({}),
    VendorModel.deleteMany({}),
    UserModel.deleteMany({}),
    RoleModel.deleteMany({}),
    CounterModel.deleteMany({}),
  ]);

  // 1. Business Settings
  await BusinessSettingsModel.findOneAndUpdate(
    { _id: 'default' },
    { $setOnInsert: { _id: 'default' } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  // 2. Roles & Permissions
  const roleMeta: Record<RoleCode, { name: string; desc: string }> = {
    SUPER_ADMIN: {
      name: 'Super Admin',
      desc: 'Unrestricted access across all modules, settings, and users',
    },
    MANAGER: {
      name: 'Hall Manager',
      desc: 'Operations, bookings, halls, services, and reports',
    },
    RECEPTIONIST: {
      name: 'Front Desk Receptionist',
      desc: 'Customer CRM, new bookings, slot checks, and advance receipts',
    },
    ACCOUNTANT: {
      name: 'Senior Accountant',
      desc: 'Payments, receipts, refunds, expenses, and P&L reporting',
    },
    INVENTORY_MANAGER: {
      name: 'Inventory Manager',
      desc: 'Asset stock, maintenance, damage tracking, and event allocations',
    },
  };

  const roleMap = new Map<RoleCode, string>();
  for (const code of Object.keys(roleMeta) as RoleCode[]) {
    const role = await RoleModel.create({
      code,
      name: roleMeta[code].name,
      description: roleMeta[code].desc,
      permissions: ROLE_PERMISSION_MAP[code],
    });
    roleMap.set(code, role._id.toString());
  }

  // 3. Demo Staff Users (Super Admin: admin@2026, Staff: Admin@123)
  const superAdminPasswordHash = await bcrypt.hash('admin@2026', 10);
  const passwordHash = await bcrypt.hash('Admin@123', 10);
  const demoUsers = [
    {
      name: 'Vikramaditya Rao',
      email: 'admin@utsavgrand.in',
      phone: '9876543210',
      roleCode: 'SUPER_ADMIN' as RoleCode,
    },
    {
      name: 'Ananya Deshmukh',
      email: 'manager@utsavgrand.in',
      phone: '9876543211',
      roleCode: 'MANAGER' as RoleCode,
    },
    {
      name: 'Priya Nair',
      email: 'reception@utsavgrand.in',
      phone: '9876543212',
      roleCode: 'RECEPTIONIST' as RoleCode,
    },
    {
      name: 'Rajeshwari Iyer',
      email: 'accounts@utsavgrand.in',
      phone: '9876543213',
      roleCode: 'ACCOUNTANT' as RoleCode,
    },
    {
      name: 'Karthik Reddy',
      email: 'inventory@utsavgrand.in',
      phone: '9876543214',
      roleCode: 'INVENTORY_MANAGER' as RoleCode,
    },
  ];

  const createdUsers = [];
  for (const u of demoUsers) {
    const created = await UserModel.create({
      name: u.name,
      email: u.email,
      phone: u.phone,
      passwordHash:
        u.roleCode === 'SUPER_ADMIN' ? superAdminPasswordHash : passwordHash,
      roleId: roleMap.get(u.roleCode)!,
    });
    createdUsers.push({ id: created._id, name: created.name, roleCode: u.roleCode });
  }
  const adminUser = createdUsers[0];

  // 4. Marriage Halls & Slots
  const hallSpecs = [
    {
      hallCode: 'HALL-001',
      name: 'Royal Durbar Grand Ballroom',
      location: 'Main Palace Wing, Ground Floor',
      seatingCapacity: 1200,
      description:
        'Pillarless heritage ballroom featuring Belgian crystal chandeliers, acoustic wood paneling, bridal suite, and grand ceremonial stage.',
      images: [
        'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=1200&q=80',
      ],
      isAc: true,
      facilities: [
        'Central AC',
        'Bridal & Groom Suites',
        'Valet Parking (250 Cars)',
        'Acoustic Ceiling',
        'VIP Dining Lounge',
        'Wheelchair Access',
      ],
      baseRentalPrice: 225000,
      status: 'ACTIVE' as HallStatus,
    },
    {
      hallCode: 'HALL-002',
      name: 'Maharaja Crystal Pavilion',
      location: 'East Heritage Courtyard, Level 1',
      seatingCapacity: 750,
      description:
        'Elegant mid-sized banquet hall ideal for weddings, sangeet nights, and grand receptions with dedicated pre-function foyer.',
      images: [
        'https://images.unsplash.com/photo-1464366400600-7168b8af9bc3?auto=format&fit=crop&w=1200&q=80',
      ],
      isAc: true,
      facilities: [
        'Central AC',
        'Pre-Function Foyer',
        '2 Green Rooms',
        'Elevator Access',
        'Dedicated Buffet Hall',
      ],
      baseRentalPrice: 145000,
      status: 'ACTIVE' as HallStatus,
    },
    {
      hallCode: 'HALL-003',
      name: 'Nizam Heritage Lawn & Mandapam',
      location: 'Royal Garden Estate, North Gate',
      seatingCapacity: 1500,
      description:
        'Expansive manicured open-air wedding lawn with permanent sandstone mandapam canopy and starlight ambience.',
      images: [
        'https://images.unsplash.com/photo-1511795409834-ef04bbd61622?auto=format&fit=crop&w=1200&q=80',
      ],
      isAc: false,
      facilities: [
        'Open-Air Lawn',
        'Permanent Mandapam',
        'Mist Cooling Support',
        'Rain Backup Canopy',
        'Fireworks Clearance',
      ],
      baseRentalPrice: 185000,
      status: 'ACTIVE' as HallStatus,
    },
    {
      hallCode: 'HALL-004',
      name: 'Lotus Boutique Banquet',
      location: 'West Atrium, Level 2',
      seatingCapacity: 350,
      description:
        'Intimate luxury hall tailored for engagements, haldi/mehendi ceremonies, naming ceremonies, and corporate conferences.',
      images: [
        'https://images.unsplash.com/photo-1505236858219-8359eb29e329?auto=format&fit=crop&w=1200&q=80',
      ],
      isAc: true,
      facilities: [
        'Split & Ductable AC',
        'Built-in AV Screen',
        '1 VIP Suite',
        'Attached Terrace',
      ],
      baseRentalPrice: 75000,
      status: 'ACTIVE' as HallStatus,
    },
  ];

  const halls = [];
  for (const h of hallSpecs) {
    const createdHall = await HallModel.create({
      ...h,
      baseRentalPrice: toDecimal128(h.baseRentalPrice),
      slots: (Object.keys(DEFAULT_SLOTS) as SlotType[]).map((st) => ({
        slotType: st,
        label: DEFAULT_SLOTS[st].label,
        startTime: DEFAULT_SLOTS[st].startTime,
        endTime: DEFAULT_SLOTS[st].endTime,
        priceOverride:
          st === 'FULL_DAY'
            ? toDecimal128(Math.round(h.baseRentalPrice * 1.45))
            : st === 'AFTERNOON'
              ? toDecimal128(Math.round(h.baseRentalPrice * 0.8))
              : toDecimal128(h.baseRentalPrice),
        isActive: true,
      })),
    });
    halls.push(createdHall);
  }

  // 5. Additional Services
  const serviceSpecs = [
    {
      name: 'Royal Floral Mandap Decoration',
      description: 'Fresh marigold, orchid & jasmine mandap setup with entrance floral arch',
      pricingType: 'FIXED' as PricingType,
      defaultPrice: 65000,
    },
    {
      name: 'Grand Vegetarian Banquet Catering',
      description: 'Multi-cuisine royal thali & live chaat counters (price per plate)',
      pricingType: 'PER_GUEST' as PricingType,
      defaultPrice: 950,
    },
    {
      name: 'Line-Array DJ & Shehnai Sound',
      description: 'Full concert audio rig, wireless mics, and live traditional shehnai',
      pricingType: 'FIXED' as PricingType,
      defaultPrice: 28000,
    },
    {
      name: 'Candid Photography & 4K Drone',
      description: '3-camera cinematic wedding film + drone coverage + edited album',
      pricingType: 'FIXED' as PricingType,
      defaultPrice: 55000,
    },
    {
      name: '250kVA Silent Generator Backup',
      description: 'Dedicated uninterrupted power backup with fuel for entire slot',
      pricingType: 'FIXED' as PricingType,
      defaultPrice: 18000,
    },
    {
      name: 'Architectural Stage & Facade Lighting',
      description: 'Warm amber LED uplighting, truss spots & fairy canopy',
      pricingType: 'FIXED' as PricingType,
      defaultPrice: 24000,
    },
    {
      name: 'Valet Parking & Traffic Marshals',
      description: '8 uniformed valet drivers and gate traffic coordinators',
      pricingType: 'FIXED' as PricingType,
      defaultPrice: 12000,
    },
    {
      name: 'Dedicated Housekeeping Crew',
      description: 'Continuous venue sanitization, washroom attendant & post-event cleanup',
      pricingType: 'FIXED' as PricingType,
      defaultPrice: 9500,
    },
  ];

  const services = [];
  for (const s of serviceSpecs) {
    services.push(
      await AdditionalServiceModel.create({
        ...s,
        defaultPrice: toDecimal128(s.defaultPrice),
      })
    );
  }

  // 6. Inventory Items
  const inventorySpecs = [
    {
      itemCode: 'INV-0001',
      name: 'Gold Chiavari Banquet Chairs',
      category: 'CHAIRS' as InventoryCategory,
      totalQuantity: 1000,
      damagedQuantity: 15,
      underMaintenanceQuantity: 10,
      minimumStockAlert: 150,
      unitPrice: 1200,
      storageLocation: 'Warehouse Bay A',
    },
    {
      itemCode: 'INV-0002',
      name: 'Cushioned VIP Velvet Chairs',
      category: 'CHAIRS' as InventoryCategory,
      totalQuantity: 300,
      damagedQuantity: 4,
      underMaintenanceQuantity: 6,
      minimumStockAlert: 50,
      unitPrice: 2400,
      storageLocation: 'Warehouse Bay A',
    },
    {
      itemCode: 'INV-0003',
      name: '8-Seater Round Banquet Tables',
      category: 'TABLES' as InventoryCategory,
      totalQuantity: 160,
      damagedQuantity: 3,
      underMaintenanceQuantity: 2,
      minimumStockAlert: 25,
      unitPrice: 4500,
      storageLocation: 'Warehouse Bay B',
    },
    {
      itemCode: 'INV-0004',
      name: 'Stainless Steel Buffet Dining Tables',
      category: 'DINING_TABLES' as InventoryCategory,
      totalQuantity: 120,
      damagedQuantity: 2,
      underMaintenanceQuantity: 0,
      minimumStockAlert: 20,
      unitPrice: 3800,
      storageLocation: 'Catering Store',
    },
    {
      itemCode: 'INV-0005',
      name: 'Maharaja Bridal Velvet Sofas',
      category: 'SOFAS' as InventoryCategory,
      totalQuantity: 24,
      damagedQuantity: 0,
      underMaintenanceQuantity: 2,
      minimumStockAlert: 4,
      unitPrice: 18500,
      storageLocation: 'VIP Decor Loft',
    },
    {
      itemCode: 'INV-0006',
      name: 'Portable 4-Ton Tower AC Units',
      category: 'AC_UNITS' as InventoryCategory,
      totalQuantity: 18,
      damagedQuantity: 1,
      underMaintenanceQuantity: 1,
      minimumStockAlert: 4,
      unitPrice: 68000,
      storageLocation: 'Electrical Room',
    },
    {
      itemCode: 'INV-0007',
      name: 'Heavy-Duty Mist Pedestal Fans',
      category: 'FANS' as InventoryCategory,
      totalQuantity: 40,
      damagedQuantity: 2,
      underMaintenanceQuantity: 2,
      minimumStockAlert: 8,
      unitPrice: 7500,
      storageLocation: 'Lawn Shed',
    },
    {
      itemCode: 'INV-0008',
      name: '4K Laser Event Projectors',
      category: 'PROJECTORS' as InventoryCategory,
      totalQuantity: 6,
      damagedQuantity: 0,
      underMaintenanceQuantity: 1,
      minimumStockAlert: 2,
      unitPrice: 95000,
      storageLocation: 'AV Vault',
    },
    {
      itemCode: 'INV-0009',
      name: 'JBL Line-Array Sound System Sets',
      category: 'SOUND_SYSTEMS' as InventoryCategory,
      totalQuantity: 5,
      damagedQuantity: 0,
      underMaintenanceQuantity: 0,
      minimumStockAlert: 1,
      unitPrice: 145000,
      storageLocation: 'AV Vault',
    },
    {
      itemCode: 'INV-0010',
      name: 'Modular Aluminium Stage Risers (8x4 ft)',
      category: 'STAGE_EQUIPMENT' as InventoryCategory,
      totalQuantity: 36,
      damagedQuantity: 1,
      underMaintenanceQuantity: 0,
      minimumStockAlert: 6,
      unitPrice: 11000,
      storageLocation: 'Backstage Dock',
    },
    {
      itemCode: 'INV-0011',
      name: 'Warm Gold Par-LED Wash Lights',
      category: 'LIGHTING_EQUIPMENT' as InventoryCategory,
      totalQuantity: 80,
      damagedQuantity: 3,
      underMaintenanceQuantity: 2,
      minimumStockAlert: 15,
      unitPrice: 3200,
      storageLocation: 'AV Vault',
    },
    {
      itemCode: 'INV-0012',
      name: 'Traditional Brass Kuthuvilakku Lamps',
      category: 'OTHER_ASSETS' as InventoryCategory,
      totalQuantity: 20,
      damagedQuantity: 0,
      underMaintenanceQuantity: 0,
      minimumStockAlert: 4,
      unitPrice: 6500,
      storageLocation: 'Heritage Store',
    },
  ];

  const invItems = [];
  for (const item of inventorySpecs) {
    const created = await InventoryItemModel.create({
      ...item,
      unitPrice: toDecimal128(item.unitPrice),
    });
    await InventoryMovementModel.create({
      itemId: created._id,
      movementType: 'STOCK_IN',
      quantity: item.totalQuantity,
      previousTotal: 0,
      newTotal: item.totalQuantity,
      reason: 'Opening inventory stock',
      performedById: adminUser.id,
    });
    invItems.push(created);
  }

  // 7. Customers
  const customerSpecs = [
    {
      customerCode: 'CUST-1001',
      fullName: 'Raghavendra Sharma',
      mobile: '9849012345',
      alternateMobile: '9849012346',
      email: 'raghavendra.sharma@example.in',
      address: 'Road No. 12, Banjara Hills',
      city: 'Hyderabad',
      notes: 'VIP referral from Agarwal family. Prefers traditional brass decor.',
    },
    {
      customerCode: 'CUST-1002',
      fullName: 'Meenakshi Sundaram',
      mobile: '9848054321',
      email: 'meenakshi.s@example.in',
      address: '24-B Jubilee Enclave, Madhapur',
      city: 'Hyderabad',
      notes: 'Booking daughter’s wedding & reception.',
    },
    {
      customerCode: 'CUST-1003',
      fullName: 'Arvindhan Reddy',
      mobile: '9989077889',
      email: 'arvind.reddy@example.in',
      address: 'Plot 88, Film Nagar',
      city: 'Hyderabad',
    },
    {
      customerCode: 'CUST-1004',
      fullName: 'Farhan Siddiqui',
      mobile: '9701122334',
      email: 'farhan.siddiqui@example.in',
      address: 'Begumpet Greenlands',
      city: 'Secunderabad',
      notes: 'Requires valet parking and extra round tables.',
    },
    {
      customerCode: 'CUST-1005',
      fullName: 'Siddharth Malhotra',
      mobile: '9811234567',
      email: 'siddharth.m@example.in',
      address: 'Hitech City Corporate Towers',
      city: 'Hyderabad',
      notes: 'Annual corporate gala coordinator.',
    },
    {
      customerCode: 'CUST-1006',
      fullName: 'Kavitha Deshpande',
      mobile: '9822334455',
      email: 'kavitha.d@example.in',
      address: 'Kothapet Main Road',
      city: 'Hyderabad',
    },
    {
      customerCode: 'CUST-1007',
      fullName: 'Harishankar Agarwal',
      mobile: '9849988776',
      email: 'harish.agarwal@example.in',
      address: 'Somajiguda Circle',
      city: 'Hyderabad',
    },
    {
      customerCode: 'CUST-1008',
      fullName: 'Deepika Kulkarni',
      mobile: '9866554433',
      email: 'deepika.k@example.in',
      address: 'Gachibowli Phase 2',
      city: 'Hyderabad',
    },
  ];

  const customers = [];
  for (const c of customerSpecs) {
    customers.push(await CustomerModel.create(c));
  }

  // 8. Bookings
  const bookingSeeds: Array<{
    bookingNumber: string;
    customerIdx: number;
    hallIdx: number;
    eventType: string;
    eventTitle: string;
    dateOffset: number;
    slotType: SlotType;
    guestCount: number;
    status: BookingStatus;
    decoration: number;
    catering: number;
    discount: number;
    paidFraction: number;
    allocChairs: number;
    allocTables: number;
    refund?: number;
    cancelReason?: string;
  }> = [
    {
      bookingNumber: 'BK-2026-1001',
      customerIdx: 6,
      hallIdx: 0,
      eventType: 'Marriage',
      eventTitle: 'Agarwal Royal Wedding',
      dateOffset: -95,
      slotType: 'FULL_DAY',
      guestCount: 950,
      status: 'COMPLETED',
      decoration: 65000,
      catering: 420000,
      discount: 15000,
      paidFraction: 1,
      allocChairs: 0,
      allocTables: 0,
    },
    {
      bookingNumber: 'BK-2026-1002',
      customerIdx: 4,
      hallIdx: 1,
      eventType: 'Corporate Event',
      eventTitle: 'Deccan FinTech Annual Summit',
      dateOffset: -62,
      slotType: 'EVENING',
      guestCount: 450,
      status: 'COMPLETED',
      decoration: 25000,
      catering: 180000,
      discount: 0,
      paidFraction: 1,
      allocChairs: 0,
      allocTables: 0,
    },
    {
      bookingNumber: 'BK-2026-1003',
      customerIdx: 3,
      hallIdx: 2,
      eventType: 'Reception',
      eventTitle: 'Siddiqui Grand Walima',
      dateOffset: -30,
      slotType: 'EVENING',
      guestCount: 1100,
      status: 'COMPLETED',
      decoration: 75000,
      catering: 390000,
      discount: 10000,
      paidFraction: 1,
      allocChairs: 0,
      allocTables: 0,
    },
    {
      bookingNumber: 'BK-2026-1004',
      customerIdx: 7,
      hallIdx: 3,
      eventType: 'Engagement',
      eventTitle: 'Kulkarni Ring Ceremony',
      dateOffset: -14,
      slotType: 'MORNING',
      guestCount: 250,
      status: 'COMPLETED',
      decoration: 30000,
      catering: 95000,
      discount: 5000,
      paidFraction: 0.85,
      allocChairs: 0,
      allocTables: 0,
    },
    {
      bookingNumber: 'BK-2026-1005',
      customerIdx: 0,
      hallIdx: 0,
      eventType: 'Marriage',
      eventTitle: 'Sharma - Verma Muhurtham',
      dateOffset: 0,
      slotType: 'MORNING',
      guestCount: 850,
      status: 'CONFIRMED',
      decoration: 65000,
      catering: 380000,
      discount: 15000,
      paidFraction: 0.7,
      allocChairs: 550,
      allocTables: 65,
    },
    {
      bookingNumber: 'BK-2026-1006',
      customerIdx: 1,
      hallIdx: 1,
      eventType: 'Reception',
      eventTitle: 'Sundaram Evening Reception',
      dateOffset: 0,
      slotType: 'EVENING',
      guestCount: 600,
      status: 'CONFIRMED',
      decoration: 48000,
      catering: 260000,
      discount: 0,
      paidFraction: 0.5,
      allocChairs: 300,
      allocTables: 45,
    },
    {
      bookingNumber: 'BK-2026-1007',
      customerIdx: 2,
      hallIdx: 2,
      eventType: 'Marriage',
      eventTitle: 'Reddy Heritage Lawn Wedding',
      dateOffset: 4,
      slotType: 'FULL_DAY',
      guestCount: 1250,
      status: 'CONFIRMED',
      decoration: 95000,
      catering: 520000,
      discount: 20000,
      paidFraction: 0.55,
      allocChairs: 700,
      allocTables: 90,
    },
    {
      bookingNumber: 'BK-2026-1008',
      customerIdx: 5,
      hallIdx: 3,
      eventType: 'Birthday',
      eventTitle: 'Deshpande Golden Jubilee',
      dateOffset: 6,
      slotType: 'EVENING',
      guestCount: 280,
      status: 'TENTATIVE',
      decoration: 22000,
      catering: 85000,
      discount: 0,
      paidFraction: 0.15,
      allocChairs: 200,
      allocTables: 25,
    },
    {
      bookingNumber: 'BK-2026-1009',
      customerIdx: 3,
      hallIdx: 0,
      eventType: 'Reception',
      eventTitle: 'Siddiqui Family Reception',
      dateOffset: 10,
      slotType: 'EVENING',
      guestCount: 900,
      status: 'CONFIRMED',
      decoration: 55000,
      catering: 310000,
      discount: 10000,
      paidFraction: 0.4,
      allocChairs: 600,
      allocTables: 75,
    },
    {
      bookingNumber: 'BK-2026-1010',
      customerIdx: 0,
      hallIdx: 1,
      eventType: 'Engagement',
      eventTitle: 'Sharma Sangeet & Mehendi',
      dateOffset: 15,
      slotType: 'AFTERNOON',
      guestCount: 400,
      status: 'ENQUIRY',
      decoration: 35000,
      catering: 0,
      discount: 0,
      paidFraction: 0,
      allocChairs: 0,
      allocTables: 0,
    },
    {
      bookingNumber: 'BK-2026-1011',
      customerIdx: 6,
      hallIdx: 2,
      eventType: 'Marriage',
      eventTitle: 'Agarwal Winter Gala',
      dateOffset: 22,
      slotType: 'FULL_DAY',
      guestCount: 1100,
      status: 'CONFIRMED',
      decoration: 85000,
      catering: 460000,
      discount: 25000,
      paidFraction: 0.35,
      allocChairs: 650,
      allocTables: 80,
    },
    {
      bookingNumber: 'BK-2026-1012',
      customerIdx: 7,
      hallIdx: 1,
      eventType: 'Birthday',
      eventTitle: 'Kulkarni Anniversary (Cancelled)',
      dateOffset: 12,
      slotType: 'MORNING',
      guestCount: 300,
      status: 'CANCELLED',
      decoration: 20000,
      catering: 0,
      discount: 0,
      paidFraction: 0.25,
      allocChairs: 0,
      allocTables: 0,
      refund: 25000,
      cancelReason: 'Family rescheduled date to next quarter',
    },
  ];

  let rcpCounter = 1001;
  let txnCounter = 1001;

  for (const seed of bookingSeeds) {
    const hall = halls[seed.hallIdx];
    const customer = customers[seed.customerIdx];
    const eventDate = parseDateOnly(addDaysStr(seed.dateOffset));
    const slotInfo = DEFAULT_SLOTS[seed.slotType];
    const baseRent =
      seed.slotType === 'FULL_DAY'
        ? toNumber(hall.baseRentalPrice) * 1.45
        : toNumber(hall.baseRentalPrice);

    const svcSound = services[2];
    const svcLight = services[5];
    const servicesTotal =
      toNumber(svcSound.defaultPrice) + toNumber(svcLight.defaultPrice);

    const totals = calculateBookingTotals({
      hallRent: baseRent,
      servicesTotal,
      decorationCharges: seed.decoration,
      cateringCharges: seed.catering,
      otherCharges: 0,
      discount: seed.discount,
      taxRate: 18,
      totalPaid: 0,
    });

    const paidTarget = round2(totals.grandTotal * seed.paidFraction);
    const balance =
      seed.status === 'CANCELLED' ? 0 : round2(totals.grandTotal - paidTarget);

    const booking = await BookingModel.create({
      bookingNumber: seed.bookingNumber,
      customerId: customer._id,
      hallId: hall._id,
      eventType: seed.eventType,
      eventTitle: seed.eventTitle,
      eventDate,
      slotType: seed.slotType,
      startTime: slotInfo.startTime,
      endTime: slotInfo.endTime,
      guestCount: seed.guestCount,
      expectedChairs: seed.allocChairs || Math.round(seed.guestCount * 0.7),
      expectedTables: seed.allocTables || Math.round(seed.guestCount / 10),
      status: seed.status,
      tentativeExpiresAt:
        seed.status === 'TENTATIVE'
          ? new Date(Date.now() + 48 * 3600 * 1000)
          : null,
      confirmedAt:
        seed.status === 'CONFIRMED' || seed.status === 'COMPLETED'
          ? new Date()
          : null,
      cancelledAt: seed.status === 'CANCELLED' ? new Date() : null,
      cancellationReason: seed.cancelReason || null,
      hallRent: toDecimal128(totals.hallRent),
      servicesTotal: toDecimal128(totals.servicesTotal),
      decorationCharges: toDecimal128(totals.decorationCharges),
      cateringCharges: toDecimal128(totals.cateringCharges),
      otherCharges: toDecimal128(totals.otherCharges),
      discount: toDecimal128(totals.discount),
      taxRate: toDecimal128(totals.taxRate),
      taxAmount: toDecimal128(totals.taxAmount),
      grandTotal: toDecimal128(totals.grandTotal),
      totalPaid: toDecimal128(paidTarget),
      totalRefunded: toDecimal128(seed.refund || 0),
      balanceAmount: toDecimal128(balance),
      createdById: adminUser.id,
      services: [
        {
          serviceId: svcSound._id,
          serviceName: svcSound.name,
          pricingType: svcSound.pricingType,
          quantity: 1,
          unitPrice: svcSound.defaultPrice,
          totalPrice: svcSound.defaultPrice,
        },
        {
          serviceId: svcLight._id,
          serviceName: svcLight.name,
          pricingType: svcLight.pricingType,
          quantity: 1,
          unitPrice: svcLight.defaultPrice,
          totalPrice: svcLight.defaultPrice,
        },
      ],
    });

    if (seed.status === 'CONFIRMED' || seed.status === 'COMPLETED') {
      await BookingSlotLockModel.insertMany(
        getRequiredLockSlots(seed.slotType).map((st) => ({
          hallId: hall._id,
          eventDate,
          slotType: st,
          bookingId: booking._id,
        }))
      );
    }

    if (seed.allocChairs > 0) {
      await InventoryAllocationModel.create({
        bookingId: booking._id,
        itemId: invItems[0]._id,
        eventDate,
        slotType: seed.slotType,
        quantity: seed.allocChairs,
        status: 'ALLOCATED',
      });
    }
    if (seed.allocTables > 0) {
      await InventoryAllocationModel.create({
        bookingId: booking._id,
        itemId: invItems[2]._id,
        eventDate,
        slotType: seed.slotType,
        quantity: seed.allocTables,
        status: 'ALLOCATED',
      });
    }

    if (paidTarget > 0) {
      const paymentDate =
        seed.dateOffset < 0
          ? new Date(eventDate.getTime() - 7 * 86400000)
          : new Date();
      const payment = await PaymentModel.create({
        transactionCode: `TXN-2026-${txnCounter++}`,
        bookingId: booking._id,
        customerId: customer._id,
        transactionType: 'PAYMENT',
        amount: toDecimal128(paidTarget),
        paymentMethod: seed.customerIdx % 2 === 0 ? 'UPI' : 'BANK_TRANSFER',
        paymentDate,
        referenceNumber: `UTR${Math.floor(10000000 + Math.random() * 89999999)}`,
        isAdvance: seed.paidFraction < 1,
        notes:
          seed.paidFraction === 1
            ? 'Full & final settlement'
            : 'Advance booking payment',
        recordedById: adminUser.id,
      });

      await ReceiptModel.create({
        receiptNumber: `RCP-2026-${rcpCounter++}`,
        paymentId: payment._id,
        bookingId: booking._id,
        issuedAt: paymentDate,
        amountPaid: toDecimal128(paidTarget),
        balanceAfter: toDecimal128(balance),
        isFinalSettlement: balance === 0 && seed.status !== 'CANCELLED',
        customerNameSnap: customer.fullName,
        customerMobileSnap: customer.mobile,
        hallNameSnap: hall.name,
        eventDateSnap: eventDate,
      });
    }

    if (seed.refund && seed.refund > 0) {
      const refundPay = await PaymentModel.create({
        transactionCode: `TXN-2026-${txnCounter++}`,
        bookingId: booking._id,
        customerId: customer._id,
        transactionType: 'REFUND',
        amount: toDecimal128(seed.refund),
        paymentMethod: 'BANK_TRANSFER',
        paymentDate: new Date(),
        referenceNumber: 'NEFT-REF-9912',
        notes: 'Partial cancellation refund issued',
        recordedById: adminUser.id,
      });
      await ReceiptModel.create({
        receiptNumber: `RCP-2026-${rcpCounter++}`,
        paymentId: refundPay._id,
        bookingId: booking._id,
        amountPaid: toDecimal128(seed.refund),
        balanceAfter: toDecimal128(0),
        isFinalSettlement: false,
        customerNameSnap: customer.fullName,
        customerMobileSnap: customer.mobile,
        hallNameSnap: hall.name,
        eventDateSnap: eventDate,
        notes: 'Cancellation refund voucher',
      });
    }
  }

  // 9. Vendors & Expenses
  const vendorNames = [
    'Southern Power Distribution (TSSPDCL)',
    'Deccan Facility & Housekeeping Co.',
    'Royal HVAC Maintenance Engineers',
    'Hyderabad Water Works',
  ];
  const vendors = [];
  for (const name of vendorNames) {
    vendors.push(await VendorModel.create({ name }));
  }

  const expenseSeeds = [
    {
      expenseCode: 'EXP-2026-1001',
      category: 'ELECTRICITY' as ExpenseCategory,
      description: 'Monthly HT Commercial Electricity Bill',
      amount: 112500,
      dateOffset: -18,
      method: 'BANK_TRANSFER' as PaymentMethod,
      vendorIdx: 0,
    },
    {
      expenseCode: 'EXP-2026-1002',
      category: 'STAFF_SALARY' as ExpenseCategory,
      description: 'Venue Hospitality & Security Staff Payroll',
      amount: 185000,
      dateOffset: -10,
      method: 'BANK_TRANSFER' as PaymentMethod,
      vendorIdx: 1,
    },
    {
      expenseCode: 'EXP-2026-1003',
      category: 'MAINTENANCE' as ExpenseCategory,
      description: 'Chiller Plant & Central AC Servicing',
      amount: 34500,
      dateOffset: -5,
      method: 'UPI' as PaymentMethod,
      vendorIdx: 2,
    },
    {
      expenseCode: 'EXP-2026-1004',
      category: 'CLEANING' as ExpenseCategory,
      description: 'Chandelier Polishing & Carpet Steam Cleaning',
      amount: 22000,
      dateOffset: -2,
      method: 'CASH' as PaymentMethod,
      vendorIdx: 1,
    },
    {
      expenseCode: 'EXP-2026-1005',
      category: 'WATER' as ExpenseCategory,
      description: 'Tanker & Municipal Water Supply Charges',
      amount: 16800,
      dateOffset: 0,
      method: 'UPI' as PaymentMethod,
      vendorIdx: 3,
    },
  ];

  for (const exp of expenseSeeds) {
    await ExpenseModel.create({
      expenseCode: exp.expenseCode,
      category: exp.category,
      description: exp.description,
      amount: toDecimal128(exp.amount),
      paymentDate: parseDateOnly(addDaysStr(exp.dateOffset)),
      paymentMethod: exp.method,
      vendorId: vendors[exp.vendorIdx]._id,
      vendorName: vendors[exp.vendorIdx].name,
      recordedById: adminUser.id,
    });
  }

  // Initialize atomic counters cleanly above seeded IDs
  const counters = [
    ['seq_booking_2026', 1050],
    ['seq_receipt_2026', 1050],
    ['seq_txn_2026', 1050],
    ['seq_customer', 1050],
    ['seq_hall', 10],
    ['seq_inventory', 50],
    ['seq_expense_2026', 1050],
  ] as const;
  for (const [_id, seq] of counters) {
    await CounterModel.findOneAndUpdate(
      { _id },
      { $set: { seq } },
      { upsert: true }
    );
  }

  await AuditLogModel.create({
    userId: adminUser.id,
    userName: adminUser.name,
    userRole: adminUser.roleCode,
    action: 'SYSTEM_SEEDED',
    entityType: 'System',
    summary: 'Initialized Utsav Grand Marriage Hall CRM on MongoDB Atlas with realistic demo data',
  });

  console.log('MongoDB Seed completed successfully! Demo password: Admin@123');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await disconnectDB();
  });
