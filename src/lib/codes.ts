import { ClientSession } from 'mongoose';
import { CounterModel } from '../models';

export async function nextSequenceNumber(
  seqName: string,
  session?: ClientSession
): Promise<number> {
  const key = `seq_${seqName.replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase()}`;
  const doc = await CounterModel.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, session, setDefaultsOnInsert: true }
  );
  return doc.seq;
}

export async function generateBookingNumber(
  prefix = 'BK',
  session?: ClientSession
): Promise<string> {
  const year = new Date().getFullYear();
  const seq = await nextSequenceNumber(`booking_${year}`, session);
  return `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
}

export async function generateReceiptNumber(
  prefix = 'RCP',
  session?: ClientSession
): Promise<string> {
  const year = new Date().getFullYear();
  const seq = await nextSequenceNumber(`receipt_${year}`, session);
  return `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
}

export async function generateTransactionCode(
  session?: ClientSession
): Promise<string> {
  const year = new Date().getFullYear();
  const seq = await nextSequenceNumber(`txn_${year}`, session);
  return `TXN-${year}-${String(seq).padStart(4, '0')}`;
}

export async function generateCustomerCode(
  session?: ClientSession
): Promise<string> {
  const seq = await nextSequenceNumber('customer', session);
  return `CUST-${String(seq).padStart(4, '0')}`;
}

export async function generateHallCode(session?: ClientSession): Promise<string> {
  const seq = await nextSequenceNumber('hall', session);
  return `HALL-${String(seq).padStart(3, '0')}`;
}

export async function generateInventoryCode(
  session?: ClientSession
): Promise<string> {
  const seq = await nextSequenceNumber('inventory', session);
  return `INV-${String(seq).padStart(4, '0')}`;
}

export async function generateExpenseCode(
  session?: ClientSession
): Promise<string> {
  const year = new Date().getFullYear();
  const seq = await nextSequenceNumber(`expense_${year}`, session);
  return `EXP-${year}-${String(seq).padStart(4, '0')}`;
}

export function normalizeMobile(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(-10);
  }
  if (digits.length > 10 && digits.startsWith('0')) {
    return digits.slice(-10);
  }
  return digits;
}
