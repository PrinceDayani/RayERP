import PDFDocument from 'pdfkit';
import { getOrganizationSettings, getCompanyName } from '../../organization/profile/profileService';
import { IPayslip } from './Payslip';
import { amountInWords, formatAmount, periodLabel } from './payrollHelpers';

// The built-in PDF fonts have no rupee glyph, so amounts are written with "Rs.".

const MARGIN = 40;
const BRAND = '#970E2C';
const MUTED = '#555555';

type Row = [string, number];

const formatDate = (value?: Date) =>
  value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '-';

const companyAddress = (address?: { line1?: string; line2?: string; city?: string; state?: string; postalCode?: string }) =>
  [address?.line1, address?.line2, address?.city, address?.state, address?.postalCode].filter(Boolean).join(', ');

/** Renders one payslip as an A4 PDF. */
export const renderPayslipPdf = async (slip: IPayslip): Promise<Buffer> => {
  const [companyName, org] = await Promise.all([getCompanyName(), getOrganizationSettings()]);

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: MARGIN });
    const chunks: Buffer[] = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const width = doc.page.width - MARGIN * 2;
    const left = MARGIN;

    // Header
    doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(16).text(companyName, left, MARGIN, { width, align: 'center' });
    const address = companyAddress(org.address);
    if (address) doc.fillColor(MUTED).font('Helvetica').fontSize(9).text(address, { width, align: 'center' });
    doc.moveDown(0.4);
    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(12)
      .text(`Payslip for ${periodLabel(slip.year, slip.month)}`, { width, align: 'center' });
    doc.moveDown(0.6);
    doc.moveTo(left, doc.y).lineTo(left + width, doc.y).strokeColor('#cccccc').stroke();
    doc.moveDown(0.6);

    // Employee details, two columns
    const e = slip.employeeSnapshot;
    const details: [string, string][] = [
      ['Employee ID', e.employeeId || '-'],
      ['UAN', e.uan || '-'],
      ['Name', e.name || '-'],
      ['ESI IP No.', e.esiIpNumber || '-'],
      ['Designation', e.designation || '-'],
      ['Bank', e.bankName || '-'],
      ['Department', e.department || '-'],
      ['Account', e.accountLast4 ? `XXXX${e.accountLast4}` : '-'],
      ['Location', e.location || '-'],
      ['Pay run', slip.runNumber],
      ['Date of joining', formatDate(e.dateOfJoining)],
      ['PT state', slip.context?.ptState || '-'],
    ];
    const colWidth = width / 2;
    const labelWidth = 85;
    let y = doc.y;
    doc.fontSize(9);
    details.forEach(([label, value], i) => {
      const x = left + (i % 2) * colWidth;
      if (i % 2 === 0 && i > 0) y += 15;
      doc.fillColor(MUTED).font('Helvetica').text(label, x, y, { width: labelWidth });
      doc.fillColor('#000000').font('Helvetica-Bold').text(value, x + labelWidth, y, { width: colWidth - labelWidth - 6, ellipsis: true, lineBreak: false });
    });
    y += 24;

    // Days
    const d = slip.days;
    const dayCells: [string, string][] = [
      ['Calendar days', String(d.calendarDays)],
      ['Working days', String(d.workingDays)],
      ['Present', String(d.presentDays)],
      ['Paid leave', String(d.paidLeaveDays)],
      ['LOP days', String(d.lopDays)],
      ['Paid days', String(d.payableDays)],
    ];
    const cell = width / dayCells.length;
    doc.rect(left, y, width, 32).fillColor('#f5f5f5').fill();
    dayCells.forEach(([label, value], i) => {
      doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(label, left + i * cell, y + 5, { width: cell, align: 'center' });
      doc.fillColor('#000000').font('Helvetica-Bold').fontSize(10).text(value, left + i * cell, y + 17, { width: cell, align: 'center' });
    });
    y += 44;

    // Earnings and deductions side by side
    const ea = slip.earnings;
    const earnings: Row[] = [
      ['Basic', ea.basic],
      ['Dearness Allowance', ea.da],
      ['House Rent Allowance', ea.hra],
      ['Conveyance', ea.conveyance],
      ['Special Allowance', ea.specialAllowance],
      ...(ea.otherAllowances || []).map(a => [a.name, a.amount] as Row),
      ['Overtime', ea.overtime],
      ['Arrears', ea.arrears],
      ['Other Earnings', ea.otherEarnings],
    ].filter(([, amount], i) => i === 0 || (amount as number) > 0) as Row[];
    const de = slip.deductions;
    const deductions: Row[] = [
      ['Provident Fund', de.pf],
      ['ESI', de.esi],
      ['Professional Tax', de.pt],
      ['Income Tax (TDS)', de.tds],
      ['Advance Recovery', de.advance],
      ['Other Deductions', de.other],
    ].filter(([, amount]) => (amount as number) > 0) as Row[];

    const half = (width - 12) / 2;
    const drawTable = (x: number, title: string, rows: Row[], totalLabel: string, total: number, top: number) => {
      doc.rect(x, top, half, 18).fillColor(BRAND).fill();
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9)
        .text(title, x + 6, top + 5, { width: half - 90 })
        .text('Amount (Rs.)', x + half - 90, top + 5, { width: 84, align: 'right' });
      let rowY = top + 22;
      doc.font('Helvetica').fontSize(9).fillColor('#000000');
      for (const [label, amount] of rows) {
        doc.text(label, x + 6, rowY, { width: half - 96, ellipsis: true, lineBreak: false });
        doc.text(formatAmount(amount), x + half - 90, rowY, { width: 84, align: 'right' });
        rowY += 14;
      }
      return { rowY, draw: (at: number) => {
        doc.moveTo(x, at).lineTo(x + half, at).strokeColor('#cccccc').stroke();
        doc.font('Helvetica-Bold').text(totalLabel, x + 6, at + 5, { width: half - 96 });
        doc.text(formatAmount(total), x + half - 90, at + 5, { width: 84, align: 'right' });
      } };
    };
    const earnTable = drawTable(left, 'Earnings', earnings, 'Gross Earnings', slip.grossEarnings, y);
    const dedTable = drawTable(left + half + 12, 'Deductions', deductions, 'Total Deductions', slip.totalDeductions, y);
    const totalsY = Math.max(earnTable.rowY, dedTable.rowY) + 4;
    earnTable.draw(totalsY);
    dedTable.draw(totalsY);
    y = totalsY + 28;

    // Net pay
    doc.rect(left, y, width, 40).strokeColor(BRAND).lineWidth(1).stroke();
    doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(12).text(`Net Pay: Rs. ${formatAmount(slip.netPay)}`, left + 10, y + 7, { width: width - 20 });
    doc.fillColor(MUTED).font('Helvetica').fontSize(9).text(amountInWords(slip.netPay), left + 10, y + 24, { width: width - 20 });
    y += 54;

    // Employer contributions, for the employee's information
    const em = slip.employer;
    const contributions = [
      ['Employer EPF', em.epf],
      ['Employer EPS', em.eps],
      ['EDLI and admin', em.edli + em.pfAdmin],
      ['Employer ESI', em.esi],
    ].filter(([, amount]) => (amount as number) > 0);
    if (contributions.length) {
      doc.fillColor(MUTED).font('Helvetica').fontSize(8)
        .text(`Employer contributions (not part of net pay): ${contributions.map(([l, a]) => `${l} Rs. ${formatAmount(a as number)}`).join('   ')}`, left, y, { width });
      y = doc.y + 8;
    }

    doc.fillColor(MUTED).font('Helvetica-Oblique').fontSize(8)
      .text('This is a computer-generated payslip and does not need a signature.', left, y, { width, align: 'center' });

    doc.end();
  });
};
