"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.nextSequenceNumber = nextSequenceNumber;
exports.generateBookingNumber = generateBookingNumber;
exports.generateReceiptNumber = generateReceiptNumber;
exports.generateTransactionCode = generateTransactionCode;
exports.generateCustomerCode = generateCustomerCode;
exports.generateHallCode = generateHallCode;
exports.generateInventoryCode = generateInventoryCode;
exports.generateExpenseCode = generateExpenseCode;
exports.normalizeMobile = normalizeMobile;
const models_1 = require("../models");
async function nextSequenceNumber(seqName, session) {
    const key = `seq_${seqName.replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase()}`;
    const doc = await models_1.CounterModel.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { upsert: true, new: true, session, setDefaultsOnInsert: true });
    return doc.seq;
}
async function generateBookingNumber(prefix = 'BK', session) {
    const year = new Date().getFullYear();
    const seq = await nextSequenceNumber(`booking_${year}`, session);
    return `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
}
async function generateReceiptNumber(prefix = 'RCP', session) {
    const year = new Date().getFullYear();
    const seq = await nextSequenceNumber(`receipt_${year}`, session);
    return `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
}
async function generateTransactionCode(session) {
    const year = new Date().getFullYear();
    const seq = await nextSequenceNumber(`txn_${year}`, session);
    return `TXN-${year}-${String(seq).padStart(4, '0')}`;
}
async function generateCustomerCode(session) {
    const seq = await nextSequenceNumber('customer', session);
    return `CUST-${String(seq).padStart(4, '0')}`;
}
async function generateHallCode(session) {
    const seq = await nextSequenceNumber('hall', session);
    return `HALL-${String(seq).padStart(3, '0')}`;
}
async function generateInventoryCode(session) {
    const seq = await nextSequenceNumber('inventory', session);
    return `INV-${String(seq).padStart(4, '0')}`;
}
async function generateExpenseCode(session) {
    const year = new Date().getFullYear();
    const seq = await nextSequenceNumber(`expense_${year}`, session);
    return `EXP-${year}-${String(seq).padStart(4, '0')}`;
}
function normalizeMobile(mobile) {
    const digits = mobile.replace(/\D/g, '');
    if (digits.length > 10 && digits.startsWith('91')) {
        return digits.slice(-10);
    }
    if (digits.length > 10 && digits.startsWith('0')) {
        return digits.slice(-10);
    }
    return digits;
}
