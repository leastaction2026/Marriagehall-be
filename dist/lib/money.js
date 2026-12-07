"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.toNumber = toNumber;
exports.round2 = round2;
exports.toDecimal128 = toDecimal128;
exports.formatINR = formatINR;
exports.calculateBookingTotals = calculateBookingTotals;
const mongoose_1 = __importDefault(require("mongoose"));
function toNumber(value) {
    if (value === null || value === undefined || value === '')
        return 0;
    if (typeof value === 'number')
        return Math.round(value * 100) / 100;
    const num = Number(value.toString());
    return Number.isNaN(num) ? 0 : Math.round(num * 100) / 100;
}
function round2(value) {
    return Math.round((value + Number.EPSILON) * 100) / 100;
}
function toDecimal128(value) {
    const num = toNumber(value);
    return mongoose_1.default.Types.Decimal128.fromString(num.toFixed(2));
}
function formatINR(value) {
    const num = toNumber(value);
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(num);
}
// Exact integer-paise arithmetic to avoid IEEE-754 floating point drift
function calculateBookingTotals(input) {
    const toPaise = (v) => Math.round(toNumber(v) * 100);
    const fromPaise = (p) => round2(p / 100);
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
