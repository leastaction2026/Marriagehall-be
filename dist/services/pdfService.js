"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildReceiptPdfBuffer = buildReceiptPdfBuffer;
exports.buildReportPdfBuffer = buildReportPdfBuffer;
const pdfkit_1 = __importDefault(require("pdfkit"));
const money_1 = require("../lib/money");
const slots_1 = require("../lib/slots");
const BILL_NOTES = [
    'Cancellation: No cancellation, no refund.',
    'Date and timing change not allowed.',
    'Cancellation from the owner side will be done before 30 days of the legal notice.',
    'We have separate contractors for decoration, lights, sound system, etc.; outsiders will not be allowed.',
    'Separate set of rules provided along with the bill shall be adhered strictly.',
];
function buildReceiptPdfBuffer(data, format = 'a4') {
    return new Promise((resolve, reject) => {
        const chunks = [];
        const isThermal = format === 'thermal';
        const doc = new pdfkit_1.default({
            size: isThermal ? [226, 760] : 'A4',
            margin: isThermal ? 12 : 44,
        });
        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);
        const { receipt, payment, booking, settings } = data;
        const width = isThermal ? 202 : 507;
        if (isThermal) {
            // Compact 80mm Thermal Receipt
            doc
                .font('Helvetica-Bold')
                .fontSize(11)
                .text(settings.businessName, { align: 'center' });
            doc
                .font('Helvetica')
                .fontSize(7.5)
                .text(settings.address, { align: 'center' })
                .text(`Ph: ${settings.phone} | GSTIN: ${settings.gstin}`, {
                align: 'center',
            });
            doc.moveDown(0.5);
            doc.moveTo(12, doc.y).lineTo(214, doc.y).dash(2, { space: 2 }).stroke();
            doc.undash().moveDown(0.5);
            doc
                .font('Helvetica-Bold')
                .fontSize(9)
                .text(payment.transactionType === 'REFUND'
                ? 'REFUND VOUCHER'
                : receipt.isFinalSettlement
                    ? 'FINAL SETTLEMENT RECEIPT'
                    : 'PAYMENT RECEIPT', { align: 'center' });
            doc.moveDown(0.4);
            const kv = (label, val) => {
                doc
                    .font('Helvetica')
                    .fontSize(7.5)
                    .text(label, 12, doc.y, { continued: true, width: 95 });
                doc
                    .font('Helvetica-Bold')
                    .text(val, { align: 'right', width: 105 });
            };
            const startStr = (0, slots_1.formatDateOnly)(booking.eventDate ?? receipt.eventDateSnap);
            const endStr = booking.endDate ? (0, slots_1.formatDateOnly)(booking.endDate) : startStr;
            const dateRangeStr = endStr !== startStr ? `${startStr} to ${endStr}` : startStr;
            const timingStr = booking.startTime && booking.endTime
                ? `${booking.startTime} - ${booking.endTime} (${booking.totalHours ?? 0}h)`
                : booking.slotType.replace('_', ' ');
            kv('Receipt No:', receipt.receiptNumber);
            kv('Txn Code:', payment.transactionCode);
            kv('Booking ID:', booking.bookingNumber);
            kv('Date:', new Date(receipt.issuedAt).toLocaleDateString('en-IN'));
            kv('Customer:', receipt.customerNameSnap);
            kv('Mobile:', receipt.customerMobileSnap);
            if (booking.brideName)
                kv('Bride:', booking.brideName);
            if (booking.groomName)
                kv('Groom:', booking.groomName);
            kv('Hall:', receipt.hallNameSnap);
            kv('Event Date:', dateRangeStr);
            kv('Timing (24h):', timingStr);
            kv('Method:', payment.paymentMethod.replace('_', ' '));
            if (payment.referenceNumber)
                kv('Ref No:', payment.referenceNumber);
            if ((receipt.acRooms ?? 0) > 0 || (receipt.nonAcRooms ?? 0) > 0) {
                kv('Rooms:', `${receipt.acRooms ?? 0} AC, ${receipt.nonAcRooms ?? 0} Non-AC`);
            }
            doc.moveDown(0.4);
            doc.moveTo(12, doc.y).lineTo(214, doc.y).dash(2, { space: 2 }).stroke();
            doc.undash().moveDown(0.4);
            if ((0, money_1.toNumber)(receipt.ebAmount ?? 0) > 0) {
                kv(`EB (${receipt.ebUnits ?? 0} u):`, (0, money_1.formatINR)(receipt.ebAmount ?? 0));
            }
            kv('Grand Total:', (0, money_1.formatINR)(booking.grandTotal));
            kv(payment.transactionType === 'REFUND' ? 'Refunded:' : 'Amount Paid:', (0, money_1.formatINR)(receipt.amountPaid));
            kv('Total Paid:', (0, money_1.formatINR)(booking.totalPaid));
            kv('Balance Due:', (0, money_1.formatINR)(receipt.balanceAfter));
            doc.moveDown(0.6);
            doc.moveTo(12, doc.y).lineTo(214, doc.y).dash(2, { space: 2 }).stroke();
            doc.undash().moveDown(0.4);
            doc.font('Helvetica-Bold').fontSize(7).text('NOTE:');
            BILL_NOTES.forEach((n) => {
                doc.font('Helvetica').fontSize(6.5).text(`• ${n}`, { width: 202 });
            });
            doc.moveDown(0.4);
            doc
                .font('Helvetica')
                .fontSize(7)
                .text(settings.receiptFooter, { align: 'center' });
            doc.end();
            return;
        }
        // Luxury A4 Receipt
        // Navy header banner
        doc.rect(44, 40, width, 86).fill('#0F172A');
        doc
            .fillColor('#D4AF37')
            .font('Helvetica-Bold')
            .fontSize(18)
            .text(settings.businessName.toUpperCase(), 60, 56, { width: 320 });
        doc
            .fillColor('#E2E8F0')
            .font('Helvetica')
            .fontSize(8.5)
            .text(settings.address, 60, 80, { width: 300 })
            .text(`Phone: ${settings.phone}  |  Email: ${settings.email}`, 60, 94)
            .text(`GSTIN: ${settings.gstin}`, 60, 106);
        doc
            .fillColor('#FFFFFF')
            .font('Helvetica-Bold')
            .fontSize(13)
            .text(payment.transactionType === 'REFUND'
            ? 'REFUND RECEIPT'
            : receipt.isFinalSettlement
                ? 'SETTLEMENT RECEIPT'
                : 'PAYMENT RECEIPT', 380, 58, { width: 155, align: 'right' });
        doc
            .fillColor('#D4AF37')
            .font('Helvetica-Bold')
            .fontSize(11)
            .text(receipt.receiptNumber, 380, 78, { width: 155, align: 'right' });
        doc
            .fillColor('#CBD5E1')
            .font('Helvetica')
            .fontSize(8.5)
            .text(`Issued: ${new Date(receipt.issuedAt).toLocaleString('en-IN')}`, 380, 96, { width: 155, align: 'right' });
        // Gold accent rule
        doc.rect(44, 126, width, 3).fill('#C59B43');
        const startStr = (0, slots_1.formatDateOnly)(booking.eventDate ?? receipt.eventDateSnap);
        const endStr = booking.endDate ? (0, slots_1.formatDateOnly)(booking.endDate) : startStr;
        const dateRangeStr = endStr !== startStr ? `${startStr} to ${endStr}` : startStr;
        const timingStr = booking.startTime && booking.endTime
            ? `${booking.startTime} – ${booking.endTime} hrs (${booking.totalHours ?? 0} hrs)`
            : booking.slotType.replace('_', ' ');
        const coupleParts = [
            booking.brideName ? `Bride: ${booking.brideName}` : '',
            booking.groomName ? `Groom: ${booking.groomName}` : '',
        ].filter(Boolean);
        // Customer & Booking Summary Boxes
        let y = 148;
        const boxHeight = coupleParts.length > 0 ? 110 : 96;
        doc.roundedRect(44, y, 245, boxHeight, 6).fillAndStroke('#FAF8F5', '#E5DEC9');
        doc.roundedRect(306, y, 245, boxHeight, 6).fillAndStroke('#FAF8F5', '#E5DEC9');
        doc
            .fillColor('#0F172A')
            .font('Helvetica-Bold')
            .fontSize(9)
            .text('BILLED TO', 58, y + 12);
        doc
            .font('Helvetica-Bold')
            .fontSize(11)
            .text(receipt.customerNameSnap, 58, y + 28);
        doc
            .font('Helvetica')
            .fontSize(9)
            .fillColor('#334155')
            .text(`Mobile: +91 ${receipt.customerMobileSnap}`, 58, y + 46)
            .text(`Booking Ref: ${booking.bookingNumber}`, 58, y + 61)
            .text(`Event Type: ${booking.eventType}`, 58, y + 76);
        if (coupleParts.length > 0) {
            doc.text(coupleParts.join('  |  '), 58, y + 91, { width: 220, ellipsis: true });
        }
        doc
            .fillColor('#0F172A')
            .font('Helvetica-Bold')
            .fontSize(9)
            .text('EVENT & PAYMENT DETAILS', 320, y + 12);
        doc
            .font('Helvetica')
            .fontSize(9)
            .fillColor('#334155')
            .text(`Hall: ${receipt.hallNameSnap}`, 320, y + 28)
            .text(`Dates: ${dateRangeStr}`, 320, y + 43)
            .text(`Timing (24h): ${timingStr}`, 320, y + 58)
            .text(`Mode: ${payment.paymentMethod.replace('_', ' ')}${payment.isAdvance ? ' (Advance)' : ''}`, 320, y + 73)
            .text(`Txn: ${payment.transactionCode}${payment.referenceNumber ? ` | Ref: ${payment.referenceNumber}` : ''}`, 320, y + 88, { width: 220, ellipsis: true });
        // Charges & Ledger Table
        y += boxHeight + 18;
        doc.rect(44, y, width, 26).fill('#0F172A');
        doc
            .fillColor('#FFFFFF')
            .font('Helvetica-Bold')
            .fontSize(9)
            .text('DESCRIPTION', 58, y + 8)
            .text('AMOUNT (INR)', 400, y + 8, { width: 135, align: 'right' });
        y += 26;
        const rows = [
            ['Hall Rental Charges', (0, money_1.formatINR)(booking.hallRent)],
            ['Additional Services', (0, money_1.formatINR)(booking.servicesTotal)],
            ['Decoration Charges', (0, money_1.formatINR)(booking.decorationCharges)],
            ['Catering Charges', (0, money_1.formatINR)(booking.cateringCharges)],
            ['Other Charges', (0, money_1.formatINR)(booking.otherCharges)],
        ];
        if ((0, money_1.toNumber)(booking.discount) > 0) {
            rows.push(['Discount Applied', `- ${(0, money_1.formatINR)(booking.discount)}`]);
        }
        if ((0, money_1.toNumber)(receipt.ebAmount ?? 0) > 0) {
            rows.push([
                `EB Charges (${receipt.ebUnits ?? 0} units)`,
                (0, money_1.formatINR)(receipt.ebAmount ?? 0),
            ]);
        }
        if ((receipt.acRooms ?? 0) > 0 || (receipt.nonAcRooms ?? 0) > 0) {
            rows.push([
                'Rooms Allotted',
                `${receipt.acRooms ?? 0} AC · ${receipt.nonAcRooms ?? 0} Non-AC`,
            ]);
        }
        rows.push(['Taxes & GST', (0, money_1.formatINR)(booking.taxAmount)]);
        rows.push(['Booking Grand Total', (0, money_1.formatINR)(booking.grandTotal), true]);
        rows.forEach(([label, val, bold], idx) => {
            const bg = bold ? '#F1EFEA' : idx % 2 === 0 ? '#FFFFFF' : '#FAF8F5';
            doc.rect(44, y, width, 24).fillAndStroke(bg, '#E2E8F0');
            doc
                .fillColor('#0F172A')
                .font(bold ? 'Helvetica-Bold' : 'Helvetica')
                .fontSize(9.5)
                .text(label, 58, y + 7)
                .text(val, 400, y + 7, { width: 135, align: 'right' });
            y += 24;
        });
        // Highlighted Payment Summary Box
        y += 16;
        doc.roundedRect(44, y, width, 74, 6).fillAndStroke('#0F172A', '#C59B43');
        doc
            .fillColor('#D4AF37')
            .font('Helvetica-Bold')
            .fontSize(10)
            .text(payment.transactionType === 'REFUND'
            ? 'AMOUNT REFUNDED IN THIS VOUCHER'
            : 'AMOUNT RECEIVED IN THIS RECEIPT', 62, y + 14);
        doc
            .fillColor('#FFFFFF')
            .font('Helvetica-Bold')
            .fontSize(20)
            .text((0, money_1.formatINR)(receipt.amountPaid), 62, y + 32);
        doc
            .fillColor('#CBD5E1')
            .font('Helvetica')
            .fontSize(9.5)
            .text(`Cumulative Paid: ${(0, money_1.formatINR)(booking.totalPaid)}`, 330, y + 16, {
            width: 205,
            align: 'right',
        });
        doc
            .fillColor((0, money_1.toNumber)(receipt.balanceAfter) === 0 ? '#4ADE80' : '#FBBF24')
            .font('Helvetica-Bold')
            .fontSize(12)
            .text((0, money_1.toNumber)(receipt.balanceAfter) === 0
            ? 'SETTLED IN FULL (₹0.00)'
            : `Balance Due: ${(0, money_1.formatINR)(receipt.balanceAfter)}`, 330, y + 38, { width: 205, align: 'right' });
        y += 96;
        if (receipt.notes) {
            doc
                .fillColor('#334155')
                .font('Helvetica-Oblique')
                .fontSize(9)
                .text(`Remarks: ${receipt.notes}`, 44, y, { width });
            y += 22;
        }
        doc
            .fillColor('#475569')
            .font('Helvetica-Bold')
            .fontSize(8.5)
            .text('Payment Terms:', 44, y);
        doc
            .font('Helvetica')
            .fontSize(8.5)
            .text(settings.paymentTerms, 44, y + 12, { width });
        // Important Note / Rules & Regulations
        y += 40;
        doc.roundedRect(44, y, width, 90, 5).fillAndStroke('#FAF8F5', '#E5DEC9');
        doc
            .fillColor('#0F172A')
            .font('Helvetica-Bold')
            .fontSize(8.5)
            .text('NOTE / IMPORTANT TERMS & CONDITIONS:', 54, y + 8);
        let noteY = y + 21;
        BILL_NOTES.forEach((n, idx) => {
            doc
                .fillColor('#334155')
                .font('Helvetica')
                .fontSize(7.8)
                .text(`${idx + 1}. ${n}`, 54, noteY, { width: width - 20 });
            noteY += 13;
        });
        // Footer & Signature
        doc
            .fillColor('#0F172A')
            .font('Helvetica-Bold')
            .fontSize(9)
            .text('Authorized Signatory', 400, 742, { width: 150, align: 'right' });
        doc
            .fillColor('#64748B')
            .font('Helvetica')
            .fontSize(8)
            .text(settings.receiptFooter, 44, 764, { width, align: 'center' });
        doc.end();
    });
}
function buildReportPdfBuffer(title, subtitle, columns, rows, businessName) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        const doc = new pdfkit_1.default({
            size: 'A4',
            layout: columns.length > 6 ? 'landscape' : 'portrait',
            margin: 36,
        });
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);
        const pageWidth = doc.page.width - 72;
        doc.rect(36, 32, pageWidth, 54).fill('#0F172A');
        doc
            .fillColor('#D4AF37')
            .font('Helvetica-Bold')
            .fontSize(14)
            .text(businessName, 48, 42);
        doc
            .fillColor('#FFFFFF')
            .font('Helvetica-Bold')
            .fontSize(11)
            .text(title, 48, 60);
        doc
            .fillColor('#CBD5E1')
            .font('Helvetica')
            .fontSize(8.5)
            .text(subtitle, 300, 62, { width: pageWidth - 264, align: 'right' });
        let y = 100;
        const colWidth = pageWidth / columns.length;
        const drawHeader = () => {
            doc.rect(36, y, pageWidth, 22).fill('#1E293B');
            columns.forEach((col, i) => {
                doc
                    .fillColor('#F8FAFC')
                    .font('Helvetica-Bold')
                    .fontSize(7.5)
                    .text(String(col), 40 + i * colWidth, y + 7, {
                    width: colWidth - 8,
                    ellipsis: true,
                });
            });
            y += 22;
        };
        drawHeader();
        rows.forEach((row, idx) => {
            if (y > doc.page.height - 60) {
                doc.addPage();
                y = 40;
                drawHeader();
            }
            const bg = idx % 2 === 0 ? '#FFFFFF' : '#FAF8F5';
            doc.rect(36, y, pageWidth, 20).fillAndStroke(bg, '#E2E8F0');
            row.forEach((cell, i) => {
                doc
                    .fillColor('#0F172A')
                    .font('Helvetica')
                    .fontSize(7.5)
                    .text(String(cell ?? ''), 40 + i * colWidth, y + 6, {
                    width: colWidth - 8,
                    ellipsis: true,
                });
            });
            y += 20;
        });
        doc.end();
    });
}
