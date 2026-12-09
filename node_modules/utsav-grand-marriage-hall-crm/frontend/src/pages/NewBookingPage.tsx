import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  UserCheck,
  Building2,
  Calendar,
  Clock,
  Boxes,
  Sparkles,
  IndianRupee,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { calculateRailwayTotalHours, formatINR } from '../lib/format';
import { Button, Card, Input, Select, StatusBadge } from '../components/ui/Primitives';
import { useToast } from '../components/ui/Toast';
import { ReceiptViewerModal } from '../components/ReceiptViewerModal';

interface Hall {
  id: string;
  hallCode: string;
  name: string;
  location: string;
  seatingCapacity: number;
  baseRentalPrice: number;
  isAc: boolean;
  status: string;
}

interface SlotOption {
  slotType: 'MORNING' | 'AFTERNOON' | 'EVENING' | 'FULL_DAY';
  label: string;
  startTime: string;
  endTime: string;
  price: number;
  status: 'AVAILABLE' | 'CONFIRMED' | 'TENTATIVE' | 'BLOCKED' | 'INACTIVE';
  bookingNumber?: string;
  customerName?: string;
  blockedReason?: string;
}

interface InventoryOption {
  id: string;
  itemCode: string;
  name: string;
  category: string;
  availableForSlot: number;
  usableTotal: number;
}

interface ServiceCatalog {
  id: string;
  name: string;
  pricingType: 'FIXED' | 'PER_GUEST' | 'PER_HOUR' | 'CUSTOM';
  defaultPrice: number;
}

export function NewBookingPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();

  const [halls, setHalls] = useState<Hall[]>([]);
  const [servicesCatalog, setServicesCatalog] = useState<ServiceCatalog[]>([]);
  const [defaultTaxRate, setDefaultTaxRate] = useState(18);

  // Customer state
  const [mobile, setMobile] = useState('');
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [alternateMobile, setAlternateMobile] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [matchedCustomerMsg, setMatchedCustomerMsg] = useState('');

  // Hall, Date & Slot
  const [hallId, setHallId] = useState(searchParams.get('hallId') || '');
  const initialDate = searchParams.get('date') || new Date().toISOString().slice(0, 10);
  const [eventDate, setEventDate] = useState(initialDate);
  const [endDate, setEndDate] = useState(initialDate);
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotType, setSlotType] = useState<'MORNING' | 'AFTERNOON' | 'EVENING' | 'FULL_DAY'>('EVENING');
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('23:30');

  // Event Details
  const [eventType, setEventType] = useState('Marriage');
  const [eventTitle, setEventTitle] = useState('');
  const [brideName, setBrideName] = useState('');
  const [groomName, setGroomName] = useState('');
  const [guestCount, setGuestCount] = useState(500);
  const [expectedChairs, setExpectedChairs] = useState(350);
  const [expectedTables, setExpectedTables] = useState(40);
  const [additionalRequirements, setAdditionalRequirements] = useState('');
  const [bookingStatus, setBookingStatus] = useState<'CONFIRMED' | 'TENTATIVE' | 'ENQUIRY'>('CONFIRMED');

  // Inventory
  const [inventoryList, setInventoryList] = useState<InventoryOption[]>([]);
  const [allocations, setAllocations] = useState<Record<string, number>>({});

  // Services & Charges
  const [selectedServices, setSelectedServices] = useState<
    Array<{
      serviceId?: string;
      serviceName: string;
      pricingType: 'FIXED' | 'PER_GUEST' | 'PER_HOUR' | 'CUSTOM';
      quantity: number;
      unitPrice: number;
    }>
  >([]);
  const [hallRent, setHallRent] = useState(0);
  const [decorationCharges, setDecorationCharges] = useState(0);
  const [cateringCharges, setCateringCharges] = useState(0);
  const [otherCharges, setOtherCharges] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [taxRate, setTaxRate] = useState(18);

  // Advance Payment
  const [advanceAmount, setAdvanceAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receiptId, setReceiptId] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<{ halls: Hall[] }>('/api/halls?status=ACTIVE'),
      apiFetch<{ services: ServiceCatalog[] }>('/api/services?activeOnly=true'),
      apiFetch<{ settings: { defaultTaxRate: number } }>('/api/settings'),
    ]).then(([hRes, sRes, setRes]) => {
      setHalls(hRes.halls);
      if (!hallId && hRes.halls.length > 0) {
        setHallId(hRes.halls[0].id);
      }
      setServicesCatalog(sRes.services);
      const tRate = setRes.settings.defaultTaxRate ?? 18;
      setDefaultTaxRate(tRate);
      setTaxRate(tRate);
    });
  }, []);

  // Mobile lookup for deduplication
  useEffect(() => {
    const clean = mobile.replace(/\D/g, '');
    if (clean.length < 10) {
      setCustomerId(null);
      setMatchedCustomerMsg('');
      return;
    }
    apiFetch<{
      customer: {
        id: string;
        customerCode: string;
        fullName: string;
        alternateMobile?: string;
        email?: string;
        address?: string;
        city?: string;
      } | null;
    }>(`/api/customers/lookup-mobile/${clean}`)
      .then((res) => {
        if (res.customer) {
          setCustomerId(res.customer.id);
          setFullName(res.customer.fullName);
          setAlternateMobile(res.customer.alternateMobile || '');
          setEmail(res.customer.email || '');
          setAddress(res.customer.address || '');
          setCity(res.customer.city || '');
          setMatchedCustomerMsg(
            `Existing CRM profile matched (${res.customer.customerCode})`
          );
        } else {
          setCustomerId(null);
          setMatchedCustomerMsg('New customer profile will be created');
        }
      })
      .catch(() => {});
  }, [mobile]);

  // Fetch Hall Slot Availability whenever hallId or eventDate changes
  useEffect(() => {
    if (!hallId || !eventDate) return;
    setSlotsLoading(true);
    apiFetch<{ slots: SlotOption[] }>(
      `/api/bookings/availability?hallId=${hallId}&date=${eventDate}`
    )
      .then((res) => {
        setSlots(res.slots);
        const current = res.slots.find((s) => s.slotType === slotType);
        const firstAvailable = res.slots.find((s) => s.status === 'AVAILABLE');
        if (current && current.status === 'AVAILABLE') {
          setHallRent(current.price);
          setStartTime(current.startTime);
          setEndTime(current.endTime);
        } else if (firstAvailable) {
          setSlotType(firstAvailable.slotType);
          setHallRent(firstAvailable.price);
          setStartTime(firstAvailable.startTime);
          setEndTime(firstAvailable.endTime);
        } else if (current) {
          setStartTime(current.startTime);
          setEndTime(current.endTime);
        }
      })
      .finally(() => setSlotsLoading(false));
  }, [hallId, eventDate]);

  // Update hall rent and railway times when slot changes
  useEffect(() => {
    const chosen = slots.find((s) => s.slotType === slotType);
    if (chosen) {
      setHallRent(chosen.price);
      setStartTime(chosen.startTime);
      setEndTime(chosen.endTime);
    }
  }, [slotType]);

  // Fetch Inventory Availability whenever eventDate or slotType changes
  useEffect(() => {
    if (!eventDate || !slotType) return;
    apiFetch<{ items: InventoryOption[] }>(
      `/api/inventory/availability?date=${eventDate}&slotType=${slotType}`
    ).then((res) => {
      setInventoryList(res.items);
    });
  }, [eventDate, slotType]);

  const financials = useMemo(() => {
    const servicesTotal = selectedServices.reduce(
      (s, item) => s + item.quantity * item.unitPrice,
      0
    );
    const subtotal =
      Number(hallRent) +
      servicesTotal +
      Number(decorationCharges) +
      Number(cateringCharges) +
      Number(otherCharges);
    const taxable = Math.max(0, subtotal - Number(discount));
    const taxAmount = Math.round(taxable * (Number(taxRate) / 100) * 100) / 100;
    const grandTotal = Math.round((taxable + taxAmount) * 100) / 100;
    const balance = Math.max(0, Math.round((grandTotal - Number(advanceAmount)) * 100) / 100);
    return { servicesTotal, subtotal, taxAmount, grandTotal, balance };
  }, [
    hallRent,
    selectedServices,
    decorationCharges,
    cateringCharges,
    otherCharges,
    discount,
    taxRate,
    advanceAmount,
  ]);

  const duration = useMemo(
    () => calculateRailwayTotalHours(eventDate, startTime, endDate, endTime),
    [eventDate, startTime, endDate, endTime]
  );

  const selectedSlotObj = slots.find((s) => s.slotType === slotType);
  const isSlotBlocked =
    bookingStatus === 'CONFIRMED' &&
    selectedSlotObj &&
    (selectedSlotObj.status === 'CONFIRMED' || selectedSlotObj.status === 'BLOCKED');

  const handleAddService = (svcId: string) => {
    const found = servicesCatalog.find((s) => s.id === svcId);
    if (!found) return;
    const qty = found.pricingType === 'PER_GUEST' ? guestCount : 1;
    setSelectedServices((prev) => [
      ...prev,
      {
        serviceId: found.id,
        serviceName: found.name,
        pricingType: found.pricingType,
        quantity: qty,
        unitPrice: found.defaultPrice,
      },
    ]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!duration.isValid) {
      toast({
        title: 'Invalid Date / Timing',
        description: 'End date and railway end time must be after start date and start time.',
        variant: 'error',
      });
      return;
    }
    if (isSlotBlocked) {
      toast({
        title: 'Slot Unavailable',
        description: 'Selected hall & slot is already confirmed or blocked.',
        variant: 'error',
      });
      return;
    }

    setSubmitting(true);
    try {
      const inventoryAllocations = Object.entries(allocations)
        .filter(([, qty]) => qty > 0)
        .map(([itemId, quantity]) => ({ itemId, quantity }));

      const payload = {
        customerId: customerId || undefined,
        customer: customerId
          ? undefined
          : { fullName, mobile, alternateMobile, email, address, city },
        hallId,
        eventType,
        eventTitle: eventTitle || `${fullName} - ${eventType}`,
        brideName: brideName || undefined,
        groomName: groomName || undefined,
        eventDate,
        endDate,
        slotType,
        startTime,
        endTime,
        guestCount,
        expectedChairs,
        expectedTables,
        additionalRequirements,
        status: bookingStatus,
        hallRent,
        decorationCharges,
        cateringCharges,
        otherCharges,
        discount,
        taxRate,
        services: selectedServices,
        inventoryAllocations,
        advancePayment:
          advanceAmount > 0
            ? {
                amount: advanceAmount,
                paymentMethod,
                referenceNumber: referenceNumber || undefined,
              }
            : undefined,
      };

      const res = await apiFetch<{
        booking: { id: string; bookingNumber: string };
        initialReceipt: { id: string; receiptNumber: string } | null;
      }>('/api/bookings', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      toast({
        title: `Booking ${res.booking.bookingNumber} Created`,
        description: res.initialReceipt
          ? `Slot reserved & receipt ${res.initialReceipt.receiptNumber} issued.`
          : 'Booking saved successfully.',
        variant: 'success',
      });

      if (bookingStatus === 'CONFIRMED') {
        if (res.initialReceipt) {
          navigate(`/billing?receiptId=${res.initialReceipt.id}`);
        } else {
          navigate(`/billing?bookingId=${res.booking.id}&collect=1`);
        }
      } else if (res.initialReceipt) {
        setReceiptId(res.initialReceipt.id);
      } else {
        navigate('/bookings');
      }
    } catch (err) {
      toast({
        title: 'Booking failed',
        description: (err as Error).message,
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const slotColor = (status: SlotOption['status'], active: boolean) => {
    if (status === 'CONFIRMED' || status === 'BLOCKED') {
      return 'border-rose-300 bg-rose-50/80 text-rose-800 opacity-80 cursor-not-allowed';
    }
    if (status === 'TENTATIVE') {
      return active
        ? 'border-amber-500 bg-amber-50 ring-2 ring-amber-400/40'
        : 'border-amber-300 bg-amber-50/70 hover:border-amber-500';
    }
    if (status === 'INACTIVE') {
      return 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed';
    }
    return active
      ? 'border-gold-500 bg-gold-50 ring-2 ring-gold-500/30 shadow-sm'
      : 'border-emerald-200 bg-emerald-50/40 hover:border-emerald-400';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-navy-900">
            Create New Hall Booking
          </h1>
          <p className="text-sm text-slate-500">
            Atomic slot locking, CRM deduplication, inventory check, and instant receipt generation.
          </p>
        </div>
        <Button variant="outline" onClick={() => navigate('/bookings')}>
          Back to Bookings
        </Button>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Left 2 Columns: Wizard Steps */}
        <div className="xl:col-span-2 space-y-6">
          {/* 1. Customer Search / Create */}
          <Card className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-navy-900 flex items-center gap-2">
                <UserCheck className="h-5 w-5 text-gold-600" />
                1. Customer Details (Auto-Deduplication)
              </h2>
              {matchedCustomerMsg && (
                <span
                  className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                    customerId
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-sky-50 text-sky-700 border border-sky-200'
                  }`}
                >
                  {matchedCustomerMsg}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label="Mobile Number *"
                placeholder="10-digit mobile"
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
              />
              <Input
                label="Customer Full Name *"
                placeholder="e.g., Raghavendra Sharma"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
              <Input
                label="Alternate Mobile"
                placeholder="Optional"
                value={alternateMobile}
                onChange={(e) => setAlternateMobile(e.target.value)}
              />
              <Input
                label="Email"
                type="email"
                placeholder="Optional"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Input
                label="City"
                placeholder="e.g., Hyderabad"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
              <Input
                label="Address"
                placeholder="Street / Locality"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>
          </Card>

          {/* 2. Hall, Date & Real-Time Slot Availability */}
          <Card className="p-6 space-y-4">
            <h2 className="text-base font-bold text-navy-900 flex items-center gap-2">
              <Building2 className="h-5 w-5 text-gold-600" />
              2. Select Hall, Date &amp; Time Slot
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Select
                label="Marriage Hall *"
                value={hallId}
                onChange={(e) => setHallId(e.target.value)}
              >
                {halls.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} (Cap: {h.seatingCapacity} · {h.isAc ? 'AC' : 'Open Air'})
                  </option>
                ))}
              </Select>
              <Input
                label="Start Date *"
                type="date"
                required
                value={eventDate}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  setEventDate(nextStart);
                  if (!endDate || endDate < nextStart) {
                    setEndDate(nextStart);
                  }
                }}
              />
              <Input
                label="End Date *"
                type="date"
                required
                min={eventDate}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
              <Input
                label="Start Time (24h Railway) *"
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
              <Input
                label="End Time (24h Railway) *"
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
              <div className="flex flex-col justify-end">
                <div
                  className={`px-3.5 py-2.5 rounded-xl border text-xs ${
                    duration.isValid
                      ? 'bg-ivory-100 border-gold-400/50 text-navy-900'
                      : 'bg-rose-50 border-rose-300 text-rose-700'
                  }`}
                >
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Total Hours (Railway Timing)
                  </p>
                  <p className="font-bold text-sm mt-0.5">
                    {duration.isValid
                      ? `${duration.totalHours} hrs (${duration.hoursPart}h ${duration.minutesPart}m)`
                      : 'Invalid range'}
                  </p>
                  <p className="text-[11px] text-slate-600">
                    {startTime || '--:--'} – {endTime || '--:--'} hrs
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
              {slotsLoading
                ? Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-24 rounded-xl bg-ivory-200 animate-pulse" />
                  ))
                : slots.map((s) => {
                    const isSelected = slotType === s.slotType;
                    const disabled = s.status === 'INACTIVE';
                    return (
                      <button
                        type="button"
                        key={s.slotType}
                        disabled={disabled}
                        onClick={() => setSlotType(s.slotType)}
                        className={`text-left p-3.5 rounded-xl border transition-all ${slotColor(
                          s.status,
                          isSelected
                        )}`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xs font-bold text-navy-900">
                            {s.label}
                          </span>
                          <StatusBadge status={s.status} />
                        </div>
                        <p className="text-[11px] text-slate-600 flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {s.startTime} – {s.endTime}
                        </p>
                        <p className="text-xs font-bold text-navy-900 mt-1.5">
                          {formatINR(s.price)}
                        </p>
                        {(s.customerName || s.blockedReason) && (
                          <p className="text-[10px] text-rose-700 mt-1 truncate">
                            {s.customerName || s.blockedReason}
                          </p>
                        )}
                      </button>
                    );
                  })}
            </div>

            {isSlotBlocked && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                This slot is already booked or blocked for confirmed reservations. Select another available slot or save as Enquiry.
              </div>
            )}
          </Card>

          {/* 3. Event Details */}
          <Card className="p-6 space-y-4">
            <h2 className="text-base font-bold text-navy-900 flex items-center gap-2">
              <Calendar className="h-5 w-5 text-gold-600" />
              3. Event Details &amp; Booking Status
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Select
                label="Event Type *"
                value={eventType}
                onChange={(e) => setEventType(e.target.value)}
              >
                <option value="Marriage">Marriage</option>
                <option value="Reception">Reception</option>
                <option value="Engagement">Engagement</option>
                <option value="Sangeet / Mehendi">Sangeet / Mehendi</option>
                <option value="Birthday">Birthday</option>
                <option value="Ear Piercing">Ear Piercing</option>
                <option value="Puberty Function">Puberty Function</option>
                <option value="Corporate Event">Corporate Event</option>
                <option value="Other Celebration">Other Celebration</option>
              </Select>
              <Input
                label="Event Title"
                placeholder="e.g., Sharma Royal Wedding"
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
              />
              <Select
                label="Booking Status *"
                value={bookingStatus}
                onChange={(e) =>
                  setBookingStatus(e.target.value as 'CONFIRMED' | 'TENTATIVE' | 'ENQUIRY')
                }
              >
                <option value="CONFIRMED">Confirmed (Locks Slot)</option>
                <option value="TENTATIVE">Tentative (48h Hold)</option>
                <option value="ENQUIRY">Enquiry Only</option>
              </Select>
              <Input
                label="Expected Guests *"
                type="number"
                min={1}
                value={guestCount}
                onChange={(e) => setGuestCount(Number(e.target.value))}
              />
              <Input
                label="Expected Chairs"
                type="number"
                min={0}
                value={expectedChairs}
                onChange={(e) => setExpectedChairs(Number(e.target.value))}
              />
              <Input
                label="Expected Tables"
                type="number"
                min={0}
                value={expectedTables}
                onChange={(e) => setExpectedTables(Number(e.target.value))}
              />
              <Input
                label="Bride Name"
                placeholder="e.g., Ananya Sharma"
                value={brideName}
                onChange={(e) => setBrideName(e.target.value)}
              />
              <Input
                label="Groom Name"
                placeholder="e.g., Vikram Verma"
                value={groomName}
                onChange={(e) => setGroomName(e.target.value)}
              />
            </div>
            <Input
              label="Additional Requirements / Special Notes"
              placeholder="Stage positioning, dietary notes, generator backup timing..."
              value={additionalRequirements}
              onChange={(e) => setAdditionalRequirements(e.target.value)}
            />
          </Card>

          {/* 4. Inventory Allocation */}
          <Card className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-navy-900 flex items-center gap-2">
                <Boxes className="h-5 w-5 text-gold-600" />
                4. Allocate Physical Inventory (Date &amp; Slot Checked)
              </h2>
              <span className="text-xs text-slate-500">
                Live stock for {eventDate} ({slotType.replace('_', ' ')})
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-72 overflow-y-auto pr-1">
              {inventoryList.map((item) => {
                const val = allocations[item.id] || 0;
                return (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl border border-ivory-300 bg-ivory-50/70 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-navy-900 truncate">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Available: <strong className="text-emerald-700">{item.availableForSlot}</strong> / {item.usableTotal}
                      </p>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={item.availableForSlot}
                      value={val}
                      onChange={(e) => {
                        const qty = Math.min(
                          item.availableForSlot,
                          Math.max(0, Number(e.target.value))
                        );
                        setAllocations((prev) => ({ ...prev, [item.id]: qty }));
                      }}
                      className="w-20 rounded-lg border border-ivory-300 bg-white px-2.5 py-1.5 text-xs font-bold text-right"
                    />
                  </div>
                );
              })}
            </div>
          </Card>

          {/* 5. Additional Services */}
          <Card className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-navy-900 flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-gold-600" />
                5. Additional Services
              </h2>
              <Select
                className="w-64"
                value=""
                onChange={(e) => {
                  if (e.target.value) handleAddService(e.target.value);
                }}
              >
                <option value="">+ Add Service to Booking...</option>
                {servicesCatalog.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({formatINR(s.defaultPrice)})
                  </option>
                ))}
              </Select>
            </div>

            {selectedServices.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                No add-on services selected yet. Choose from the dropdown above.
              </p>
            ) : (
              <div className="space-y-2">
                {selectedServices.map((svc, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-ivory-50 border border-ivory-300 text-xs"
                  >
                    <div className="col-span-5 font-semibold text-navy-900">
                      {svc.serviceName}
                    </div>
                    <div className="col-span-2">
                      <input
                        type="number"
                        min={1}
                        value={svc.quantity}
                        onChange={(e) => {
                          const qty = Math.max(1, Number(e.target.value));
                          setSelectedServices((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, quantity: qty } : item
                            )
                          );
                        }}
                        className="w-full rounded-lg border border-ivory-300 px-2 py-1"
                      />
                    </div>
                    <div className="col-span-3">
                      <input
                        type="number"
                        min={0}
                        value={svc.unitPrice}
                        onChange={(e) => {
                          const price = Math.max(0, Number(e.target.value));
                          setSelectedServices((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, unitPrice: price } : item
                            )
                          );
                        }}
                        className="w-full rounded-lg border border-ivory-300 px-2 py-1"
                      />
                    </div>
                    <div className="col-span-1 font-bold text-right">
                      {formatINR(svc.quantity * svc.unitPrice)}
                    </div>
                    <div className="col-span-1 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedServices((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        className="text-rose-500 hover:text-rose-700"
                      >
                        <Trash2 className="h-4 w-4 inline" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Right Sticky Column: Live Financial Summary & Advance Payment */}
        <div className="space-y-6">
          <Card className="p-6 sticky top-20 space-y-5 border-gold-400/60">
            <div className="flex items-center gap-2 border-b border-ivory-200 pb-3">
              <IndianRupee className="h-5 w-5 text-gold-600" />
              <h2 className="text-base font-bold text-navy-900">
                Billing &amp; Advance Summary
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Hall Rent (₹)"
                type="number"
                min={0}
                value={hallRent}
                onChange={(e) => setHallRent(Number(e.target.value))}
              />
              <Input
                label="Decoration (₹)"
                type="number"
                min={0}
                value={decorationCharges}
                onChange={(e) => setDecorationCharges(Number(e.target.value))}
              />
              <Input
                label="Catering (₹)"
                type="number"
                min={0}
                value={cateringCharges}
                onChange={(e) => setCateringCharges(Number(e.target.value))}
              />
              <Input
                label="Other Charges (₹)"
                type="number"
                min={0}
                value={otherCharges}
                onChange={(e) => setOtherCharges(Number(e.target.value))}
              />
              <Input
                label="Discount (₹)"
                type="number"
                min={0}
                value={discount}
                onChange={(e) => setDiscount(Number(e.target.value))}
              />
              <Input
                label={`GST % (Default ${defaultTaxRate}%)`}
                type="number"
                min={0}
                max={50}
                value={taxRate}
                onChange={(e) => setTaxRate(Number(e.target.value))}
              />
            </div>

            <div className="p-4 rounded-2xl bg-navy-900 text-white space-y-2 text-xs">
              <div className="flex justify-between text-slate-300">
                <span>Services Total</span>
                <span>{formatINR(financials.servicesTotal)}</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Subtotal (pre-tax)</span>
                <span>{formatINR(financials.subtotal - discount)}</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>GST ({taxRate}%)</span>
                <span>{formatINR(financials.taxAmount)}</span>
              </div>
              <div className="flex justify-between text-base font-extrabold text-gold-400 pt-2 border-t border-white/10">
                <span>Grand Total</span>
                <span>{formatINR(financials.grandTotal)}</span>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <p className="text-xs font-bold uppercase tracking-wider text-navy-800">
                Advance Payment (Optional)
              </p>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Advance Amount (₹)"
                  type="number"
                  min={0}
                  max={financials.grandTotal}
                  value={advanceAmount}
                  onChange={(e) => setAdvanceAmount(Number(e.target.value))}
                />
                <Select
                  label="Payment Mode"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                >
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="CARD">Card</option>
                  <option value="CHEQUE">Cheque</option>
                </Select>
              </div>
              {advanceAmount > 0 && (
                <Input
                  label="UTR / Reference No."
                  placeholder="Optional reference"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                />
              )}
              <div className="flex justify-between items-center p-3 rounded-xl bg-ivory-100 border border-ivory-300 text-xs">
                <span className="font-semibold text-slate-600">
                  Remaining Balance
                </span>
                <span className="font-extrabold text-sm text-navy-900">
                  {formatINR(financials.balance)}
                </span>
              </div>
            </div>

            <Button
              type="submit"
              variant="gold"
              size="lg"
              className="w-full"
              disabled={submitting || Boolean(isSlotBlocked)}
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting
                ? 'Confirming Reservation...'
                : bookingStatus === 'CONFIRMED'
                  ? 'Confirm Booking & Lock Slot'
                  : `Save as ${bookingStatus}`}
            </Button>
          </Card>
        </div>
      </form>

      <ReceiptViewerModal
        receiptId={receiptId}
        onClose={() => {
          setReceiptId(null);
          navigate('/bookings');
        }}
      />
    </div>
  );
}
