import 'dotenv/config';
import bcrypt from 'bcryptjs';
import {
  BookingStatus,
  ExpenseCategory,
  HallStatus,
  InventoryCategory,
  PaymentMethod,
  Prisma,
  PricingType,
  RoleCode,
  SlotType,
} from '@prisma/client';
import { prisma } from '../src/lib/prisma';
import { PERMISSIONS, ROLE_PERMISSION_MAP } from '../src/lib/permissions';
import { calculateBookingTotals, dec, round2 } from '../src/lib/money';
import { DEFAULT_SLOTS, getRequiredLockSlots, parseDateOnly } from '../src/lib/slots';

function addDaysStr(offsetDays: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

async function main() {
  console.log('Seeding Utsav Grand Marriage Hall CRM...');

  // Clean slate for idempotent re-seeding
  await prisma.auditLog.deleteMany();
  await prisma.receipt.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.inventoryMovement.deleteMany();
  await prisma.inventoryAllocation.deleteMany();
  await prisma.bookingService.deleteMany();
  await prisma.bookingSlotLock.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.hallSlot.deleteMany();
  await prisma.hall.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.inventoryItem.deleteMany();
  await prisma.additionalService.deleteMany();
  await prisma.expense.deleteMany();
  await prisma.vendor.deleteMany();
  await prisma.user.deleteMany();
  await prisma.rolePermission.deleteMany();
  await prisma.permission.deleteMany();
  await prisma.role.deleteMany();

  // 1. Business Settings
  await prisma.businessSettings.upsert({
    where: { id: 'default' },
    create: { id: 'default' },
    update: {},
  });

  // 2. Permissions & Roles
  const permRecords = new Map<string, string>();
  for (const code of Object.values(PERMISSIONS)) {
    const [module] = code.split(':');
    const p = await prisma.permission.create({
      data: { code, module, description: `Permission to ${code.replace(':', ' ')}` },
    });
    permRecords.set(code, p.id);
  }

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
    const role = await prisma.role.create({
      data: {
        code,
        name: roleMeta[code].name,
        description: roleMeta[code].desc,
      },
    });
    roleMap.set(code, role.id);

    const perms = ROLE_PERMISSION_MAP[code];
    await prisma.rolePermission.createMany({
      data: perms.map((pCode) => ({
        roleId: role.id,
        permissionId: permRecords.get(pCode)!,
      })),
    });
  }

  // 3. Demo Staff Users (Password: Admin@123)
  const passwordHash = await bcrypt.hash('Admin@123', 10);
  const demoUsers = [
    {
      name: 'Vikramaditya Rao',
      email: 'admin@utsavgrand.in',
      phone: '9876543210',
      roleCode: RoleCode.SUPER_ADMIN,
    },
    {
      name: 'Ananya Deshmukh',
      email: 'manager@utsavgrand.in',
      phone: '9876543211',
      roleCode: RoleCode.MANAGER,
    },
    {
      name: 'Priya Nair',
      email: 'reception@utsavgrand.in',
      phone: '9876543212',
      roleCode: RoleCode.RECEPTIONIST,
    },
    {
      name: 'Rajeshwari Iyer',
      email: 'accounts@utsavgrand.in',
      phone: '9876543213',
      roleCode: RoleCode.ACCOUNTANT,
    },
    {
      name: 'Karthik Reddy',
      email: 'inventory@utsavgrand.in',
      phone: '9876543214',
      roleCode: RoleCode.INVENTORY_MANAGER,
    },
  ];

  const createdUsers: Array<{ id: string; name: string; roleCode: RoleCode }> = [];
  for (const u of demoUsers) {
    const created = await prisma.user.create({
      data: {
        name: u.name,
        email: u.email,
        phone: u.phone,
        passwordHash,
        roleId: roleMap.get(u.roleCode)!,
      },
    });
    createdUsers.push({ id: created.id, name: created.name, roleCode: u.roleCode });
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
      status: HallStatus.ACTIVE,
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
      status: HallStatus.ACTIVE,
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
      status: HallStatus.ACTIVE,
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
      status: HallStatus.ACTIVE,
    },
  ];

  const halls = [];
  for (const h of hallSpecs) {
    const createdHall = await prisma.hall.create({
      data: {
        ...h,
        baseRentalPrice: dec(h.baseRentalPrice),
        slots: {
          create: (Object.keys(DEFAULT_SLOTS) as SlotType[]).map((st) => ({
            slotType: st,
            label: DEFAULT_SLOTS[st].label,
            startTime: DEFAULT_SLOTS[st].startTime,
            endTime: DEFAULT_SLOTS[st].endTime,
            priceOverride:
              st === 'FULL_DAY'
                ? dec(Math.round(h.baseRentalPrice * 1.45))
                : st === 'AFTERNOON'
                  ? dec(Math.round(h.baseRentalPrice * 0.8))
                  : dec(h.baseRentalPrice),
            isActive: true,
          })),
        },
      },
      include: { slots: true },
    });
    halls.push(createdHall);
  }

  // 5. Additional Services
  const serviceSpecs = [
    {
      name: 'Royal Floral Mandap Decoration',
      description: 'Fresh marigold, orchid & jasmine mandap setup with entrance floral arch',
      pricingType: PricingType.FIXED,
      defaultPrice: 65000,
    },
    {
      name: 'Grand Vegetarian Banquet Catering',
      description: 'Multi-cuisine royal thali & live chaat counters (price per plate)',
      pricingType: PricingType.PER_GUEST,
      defaultPrice: 950,
    },
    {
      name: 'Line-Array DJ & Shehnai Sound',
      description: 'Full concert audio rig, wireless mics, and live traditional shehnai',
      pricingType: PricingType.FIXED,
      defaultPrice: 28000,
    },
    {
      name: 'Candid Photography & 4K Drone',
      description: '3-camera cinematic wedding film + drone coverage + edited album',
      pricingType: PricingType.FIXED,
      defaultPrice: 55000,
    },
    {
      name: '250kVA Silent Generator Backup',
      description: 'Dedicated uninterrupted power backup with fuel for entire slot',
      pricingType: PricingType.FIXED,
      defaultPrice: 18000,
    },
    {
      name: 'Architectural Stage & Facade Lighting',
      description: 'Warm amber LED uplighting, truss spots & fairy canopy',
      pricingType: PricingType.FIXED,
      defaultPrice: 24000,
    },
    {
      name: 'Valet Parking & Traffic Marshals',
      description: '8 uniformed valet drivers and gate traffic coordinators',
      pricingType: PricingType.FIXED,
      defaultPrice: 12000,
    },
    {
      name: 'Dedicated Housekeeping Crew',
      description: 'Continuous venue sanitization, washroom attendant & post-event cleanup',
      pricingType: PricingType.FIXED,
      defaultPrice: 9500,
    },
  ];

  const services = [];
  for (const s of serviceSpecs) {
    services.push(
      await prisma.additionalService.create({
        data: { ...s, defaultPrice: dec(s.defaultPrice) },
      })
    );
  }

  // 6. Inventory Items (Chairs, Tables, AC Units, Stage, Sound, Lighting, etc.)
  const inventorySpecs = [
    {
      itemCode: 'INV-0001',
      name: 'Gold Chiavari Banquet Chairs',
      category: InventoryCategory.CHAIRS,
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
      category: InventoryCategory.CHAIRS,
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
      category: InventoryCategory.TABLES,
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
      category: InventoryCategory.DINING_TABLES,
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
      category: InventoryCategory.SOFAS,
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
      category: InventoryCategory.AC_UNITS,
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
      category: InventoryCategory.FANS,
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
      category: InventoryCategory.PROJECTORS,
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
      category: InventoryCategory.SOUND_SYSTEMS,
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
      category: InventoryCategory.STAGE_EQUIPMENT,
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
      category: InventoryCategory.LIGHTING_EQUIPMENT,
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
      category: InventoryCategory.OTHER_ASSETS,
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
    const created = await prisma.inventoryItem.create({
      data: {
        ...item,
        unitPrice: dec(item.unitPrice),
        movements: {
          create: {
            movementType: 'STOCK_IN',
            quantity: item.totalQuantity,
            previousTotal: 0,
            newTotal: item.totalQuantity,
            reason: 'Opening inventory stock',
            performedById: adminUser.id,
          },
        },
      },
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
    customers.push(await prisma.customer.create({ data: c }));
  }

  // 8. Realistic Bookings across past 4 months, today, and upcoming 45 days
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
    // TODAY'S EVENTS (2 halls booked today!)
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
    // UPCOMING EVENTS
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
        ? Number(hall.baseRentalPrice) * 1.45
        : Number(hall.baseRentalPrice);

    const svcSound = services[2];
    const svcLight = services[5];
    const servicesTotal = Number(svcSound.defaultPrice) + Number(svcLight.defaultPrice);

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

    const paidTarget = round2(totals.grandTotal.times(seed.paidFraction));
    const balance =
      seed.status === 'CANCELLED'
        ? new Prisma.Decimal(0)
        : round2(totals.grandTotal.minus(paidTarget));

    const booking = await prisma.booking.create({
      data: {
        bookingNumber: seed.bookingNumber,
        customerId: customer.id,
        hallId: hall.id,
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
        hallRent: totals.hallRent,
        servicesTotal: totals.servicesTotal,
        decorationCharges: totals.decorationCharges,
        cateringCharges: totals.cateringCharges,
        otherCharges: totals.otherCharges,
        discount: totals.discount,
        taxRate: totals.taxRate,
        taxAmount: totals.taxAmount,
        grandTotal: totals.grandTotal,
        totalPaid: paidTarget,
        totalRefunded: dec(seed.refund || 0),
        balanceAmount: balance,
        createdById: adminUser.id,
        bookingServices: {
          create: [
            {
              serviceId: svcSound.id,
              serviceName: svcSound.name,
              pricingType: svcSound.pricingType,
              quantity: 1,
              unitPrice: svcSound.defaultPrice,
              totalPrice: svcSound.defaultPrice,
            },
            {
              serviceId: svcLight.id,
              serviceName: svcLight.name,
              pricingType: svcLight.pricingType,
              quantity: 1,
              unitPrice: svcLight.defaultPrice,
              totalPrice: svcLight.defaultPrice,
            },
          ],
        },
      },
    });

    if (seed.status === 'CONFIRMED' || seed.status === 'COMPLETED') {
      await prisma.bookingSlotLock.createMany({
        data: getRequiredLockSlots(seed.slotType).map((st) => ({
          hallId: hall.id,
          eventDate,
          slotType: st,
          bookingId: booking.id,
        })),
      });
    }

    if (seed.allocChairs > 0) {
      await prisma.inventoryAllocation.create({
        data: {
          bookingId: booking.id,
          itemId: invItems[0].id,
          eventDate,
          slotType: seed.slotType,
          quantity: seed.allocChairs,
          status: 'ALLOCATED',
        },
      });
    }
    if (seed.allocTables > 0) {
      await prisma.inventoryAllocation.create({
        data: {
          bookingId: booking.id,
          itemId: invItems[2].id,
          eventDate,
          slotType: seed.slotType,
          quantity: seed.allocTables,
          status: 'ALLOCATED',
        },
      });
    }

    if (paidTarget.greaterThan(0)) {
      const paymentDate =
        seed.dateOffset < 0
          ? new Date(eventDate.getTime() - 7 * 86400000)
          : new Date();
      const payment = await prisma.payment.create({
        data: {
          transactionCode: `TXN-2026-${txnCounter++}`,
          bookingId: booking.id,
          customerId: customer.id,
          transactionType: 'PAYMENT',
          amount: paidTarget,
          paymentMethod:
            seed.customerIdx % 2 === 0 ? PaymentMethod.UPI : PaymentMethod.BANK_TRANSFER,
          paymentDate,
          referenceNumber: `UTR${Math.floor(10000000 + Math.random() * 89999999)}`,
          isAdvance: seed.paidFraction < 1,
          notes:
            seed.paidFraction === 1
              ? 'Full & final settlement'
              : 'Advance booking payment',
          recordedById: adminUser.id,
        },
      });

      await prisma.receipt.create({
        data: {
          receiptNumber: `RCP-2026-${rcpCounter++}`,
          paymentId: payment.id,
          bookingId: booking.id,
          issuedAt: paymentDate,
          amountPaid: paidTarget,
          balanceAfter: balance,
          isFinalSettlement: balance.equals(0) && seed.status !== 'CANCELLED',
          customerNameSnap: customer.fullName,
          customerMobileSnap: customer.mobile,
          hallNameSnap: hall.name,
          eventDateSnap: eventDate,
        },
      });
    }

    if (seed.refund && seed.refund > 0) {
      const refundPay = await prisma.payment.create({
        data: {
          transactionCode: `TXN-2026-${txnCounter++}`,
          bookingId: booking.id,
          customerId: customer.id,
          transactionType: 'REFUND',
          amount: dec(seed.refund),
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          paymentDate: new Date(),
          referenceNumber: 'NEFT-REF-9912',
          notes: 'Partial cancellation refund issued',
          recordedById: adminUser.id,
        },
      });
      await prisma.receipt.create({
        data: {
          receiptNumber: `RCP-2026-${rcpCounter++}`,
          paymentId: refundPay.id,
          bookingId: booking.id,
          amountPaid: dec(seed.refund),
          balanceAfter: new Prisma.Decimal(0),
          isFinalSettlement: false,
          customerNameSnap: customer.fullName,
          customerMobileSnap: customer.mobile,
          hallNameSnap: hall.name,
          eventDateSnap: eventDate,
          notes: 'Cancellation refund voucher',
        },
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
    vendors.push(await prisma.vendor.create({ data: { name } }));
  }

  const expenseSeeds = [
    {
      expenseCode: 'EXP-2026-1001',
      category: ExpenseCategory.ELECTRICITY,
      description: 'Monthly HT Commercial Electricity Bill',
      amount: 112500,
      dateOffset: -18,
      method: PaymentMethod.BANK_TRANSFER,
      vendorIdx: 0,
    },
    {
      expenseCode: 'EXP-2026-1002',
      category: ExpenseCategory.STAFF_SALARY,
      description: 'Venue Hospitality & Security Staff Payroll',
      amount: 185000,
      dateOffset: -10,
      method: PaymentMethod.BANK_TRANSFER,
      vendorIdx: 1,
    },
    {
      expenseCode: 'EXP-2026-1003',
      category: ExpenseCategory.MAINTENANCE,
      description: 'Chiller Plant & Central AC Servicing',
      amount: 34500,
      dateOffset: -5,
      method: PaymentMethod.UPI,
      vendorIdx: 2,
    },
    {
      expenseCode: 'EXP-2026-1004',
      category: ExpenseCategory.CLEANING,
      description: 'Chandelier Polishing & Carpet Steam Cleaning',
      amount: 22000,
      dateOffset: -2,
      method: PaymentMethod.CASH,
      vendorIdx: 1,
    },
    {
      expenseCode: 'EXP-2026-1005',
      category: ExpenseCategory.WATER,
      description: 'Tanker & Municipal Water Supply Charges',
      amount: 16800,
      dateOffset: 0,
      method: PaymentMethod.UPI,
      vendorIdx: 3,
    },
  ];

  for (const exp of expenseSeeds) {
    await prisma.expense.create({
      data: {
        expenseCode: exp.expenseCode,
        category: exp.category,
        description: exp.description,
        amount: dec(exp.amount),
        paymentDate: parseDateOnly(addDaysStr(exp.dateOffset)),
        paymentMethod: exp.method,
        vendorId: vendors[exp.vendorIdx].id,
        vendorName: vendors[exp.vendorIdx].name,
        recordedById: adminUser.id,
      },
    });
  }

  // Advance sequences so new records start cleanly after seed IDs
  await prisma.$executeRawUnsafe(`CREATE SEQUENCE IF NOT EXISTS "seq_booking_2026" START 1050`);
  await prisma.$executeRawUnsafe(`SELECT setval('"seq_booking_2026"', 1050, true)`);
  await prisma.$executeRawUnsafe(`CREATE SEQUENCE IF NOT EXISTS "seq_receipt_2026" START 1050`);
  await prisma.$executeRawUnsafe(`SELECT setval('"seq_receipt_2026"', 1050, true)`);
  await prisma.$executeRawUnsafe(`CREATE SEQUENCE IF NOT EXISTS "seq_txn_2026" START 1050`);
  await prisma.$executeRawUnsafe(`SELECT setval('"seq_txn_2026"', 1050, true)`);
  await prisma.$executeRawUnsafe(`CREATE SEQUENCE IF NOT EXISTS "seq_customer" START 1050`);
  await prisma.$executeRawUnsafe(`SELECT setval('"seq_customer"', 1050, true)`);
  await prisma.$executeRawUnsafe(`CREATE SEQUENCE IF NOT EXISTS "seq_hall" START 10`);
  await prisma.$executeRawUnsafe(`SELECT setval('"seq_hall"', 10, true)`);
  await prisma.$executeRawUnsafe(`CREATE SEQUENCE IF NOT EXISTS "seq_inventory" START 50`);
  await prisma.$executeRawUnsafe(`SELECT setval('"seq_inventory"', 50, true)`);
  await prisma.$executeRawUnsafe(`CREATE SEQUENCE IF NOT EXISTS "seq_expense_2026" START 1050`);
  await prisma.$executeRawUnsafe(`SELECT setval('"seq_expense_2026"', 1050, true)`);

  await prisma.auditLog.create({
    data: {
      userId: adminUser.id,
      userName: adminUser.name,
      userRole: adminUser.roleCode,
      action: 'SYSTEM_SEEDED',
      entityType: 'System',
      summary: 'Initialized Utsav Grand Marriage Hall CRM with realistic demo data',
    },
  });

  console.log('Seed completed successfully! Demo password for all accounts: Admin@123');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
