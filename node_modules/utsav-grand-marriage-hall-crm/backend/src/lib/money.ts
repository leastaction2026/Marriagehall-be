import mongoose from 'mongoose';

export type DecimalInput =
  | mongoose.Types.Decimal128
  | string
  | number
  | null
  | undefined;

export function toNumber(value: DecimalInput): number {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') return Math.round(value * 100) / 100;
  const num = Number(value.toString());
  return Number.isNaN(num) ? 0 : Math.round(num * 100) / 100;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function toDecimal128(value: DecimalInput): mongoose.Types.Decimal128 {
  const num = toNumber(value);
  return mongoose.Types.Decimal128.fromString(num.toFixed(2));
}

export function formatINR(value: DecimalInput): string {
  const num = toNumber(value);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export interface BookingFinancialInput {
  hallRent: DecimalInput;
  servicesTotal: DecimalInput;
  decorationCharges: DecimalInput;
  cateringCharges: DecimalInput;
  otherCharges: DecimalInput;
  discount: DecimalInput;
  taxRate: DecimalInput;
  totalPaid?: DecimalInput;
}

// Exact integer-paise arithmetic to avoid IEEE-754 floating point drift
export function calculateBookingTotals(input: BookingFinancialInput) {
  const toPaise = (v: DecimalInput) => Math.round(toNumber(v) * 100);
  const fromPaise = (p: number) => round2(p / 100);

  const hallRentP = toPaise(input.hallRent);
  const servicesP = toPaise(input.servicesTotal);
  const decoP = toPaise(input.decorationCharges);
  const cateringP = toPaise(input.cateringCharges);
  const otherP = toPaise(input.otherCharges);
  const discountP = toPaise(input.discount);
  const taxRate = toNumber(input.taxRate);

  const subtotalP = hallRentP + servicesP + decoP + cateringP + otherP;
  const taxableP = Math.max(0, subtotalP - discountP);
  const taxAmountP = Math.round((taxableP * taxRate) / 100);
  const grandTotalP = taxableP + taxAmountP;
  const totalPaidP = toPaise(input.totalPaid ?? 0);
  const balanceP = Math.max(0, grandTotalP - totalPaidP);

  return {
    hallRent: fromPaise(hallRentP),
    servicesTotal: fromPaise(servicesP),
    decorationCharges: fromPaise(decoP),
    cateringCharges: fromPaise(cateringP),
    otherCharges: fromPaise(otherP),
    discount: fromPaise(discountP),
    taxRate,
    taxAmount: fromPaise(taxAmountP),
    grandTotal: fromPaise(grandTotalP),
    totalPaid: fromPaise(totalPaidP),
    balanceAmount: fromPaise(balanceP),
  };
}
