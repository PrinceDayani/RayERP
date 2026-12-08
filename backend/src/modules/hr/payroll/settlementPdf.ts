import PDFDocument from 'pdfkit';
import { getOrganizationSettings, getCompanyName } from '../../organization/profile/profileService';
import { IFinalSettlement } from './FinalSettlement';
import { amountInWords, formatAmount } from './payrollHelpers';

// Same layout conventions as the payslip: built-in fonts, amounts written with "Rs.".

const MARGIN = 40;
const BRAND = '#970E2C';
const MUTED = '#555555';

type Row = [string, number];

const formatDate = (value?: Date) =>
  value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '-';

/** Renders a full and final settlement statement as an A4 PDF. */
export const renderSettlementPdf = async (s: IFinalSettlement): Promise<Buffer> => {
  const [companyName, org] = await Promise.all([getCompanyName(), getOrganizationSettings()]);

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: MARGIN });
    const chunks: Buffer[] = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const width = doc.page.width - MARGIN * 2;
    const left = MARGIN;
    const a = org.address;
    const address = [a?.line1, a?.line2, a?.city, a?.state, a?.postalCode].filter(Boolean).join(', ');

    doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(16).text(companyName, left, MARGIN, { width, align: 'center' });
    if (address) doc.fillColor(MUTED).font('Helvetica').fontSize(9).text(address, { width, align: 'center' });
    doc.moveDown(0.4);
    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(12).text('Full and Final Settlement Statement', { width, align: 'center' });
    doc.fillColor(MUTED).font('Helvetica').fontSize(9).text(`${s.number}${s.status === 'draft' ? ' (draft)' : ''}`, { width, align: 'center' });
    doc.moveDown(0.6);
    doc.moveTo(left, doc.y).lineTo(left + width, doc.y).strokeColor('#cccccc').stroke();
    doc.moveDown(0.6);

    const e = s.employeeSnapshot;
    const service = `${s.service.years} y ${s.service.months} m ${s.service.days} d`;
    const details: [string, string][] = [
      ['Employee ID', e.employeeId || '-'],
      ['Date of joining', formatDate(e.dateOfJoining)],
      ['Name', e.name || '-'],
      ['Last working day', formatDate(s.lastWorkingDay)],
      ['Designation', e.designation || '-'],
      ['Service', service],
      ['Department', e.department || '-'],
      ['Monthly gross', `Rs. ${formatAmount(s.monthlyGross)}`],
    ];
    const colWidth = width / 2;
    const labelWidth = 90;
    let y = doc.y;
    doc.fontSize(9);
    details.forEach(([label, value], i) => {
      const x = left + (i % 2) * colWidth;
      if (i % 2 === 0 && i > 0) y += 15;
      doc.fillColor(MUTED).font('Helvetica').text(label, x, y, { width: labelWidth });
      doc.fillColor('#000000').font('Helvetica-Bold').text(value, x + labelWidth, y, { width: colWidth - labelWidth - 6, ellipsis: true, lineBreak: false });
    });
    y += 28;

    const st = s.statement;
    const ps = st.pendingSalary;
    const earnings: Row[] = [
      [`Salary for ${ps.days} day(s) of ${ps.calendarDays}`, ps.gross],
      [`Leave encashment (${st.leaveEncashment.days} day(s))`, st.leaveEncashment.amount],
      [`Gratuity (${st.gratuity.years} year(s))`, st.gratuity.amount],
      [`Notice pay (${st.noticePay.days} day(s))`, st.noticePay.type === 'pay' ? st.noticePay.amount : 0],
      [s.inputs.otherEarningsNote ? `Other: ${s.inputs.otherEarningsNote}` : 'Other earnings', st.otherEarnings],
    ];
    const deductions: Row[] = [
      ['Provident Fund', ps.pf],
      ['ESI', ps.esi],
      ['Professional Tax', ps.pt],
      ['Income Tax (TDS)', ps.tds],
      [`Notice recovery (${st.noticePay.days} day(s))`, st.noticePay.type === 'recover' ? st.noticePay.amount : 0],
      ['Advance recovery', st.advanceRecovery.amount],
      [s.inputs.otherDeductionsNote ? `Other: ${s.inputs.otherDeductionsNote}` : 'Other deductions', st.otherDeductions],
    ];
    const shown = (rows: Row[]) => rows.filter(([, amount]) => amount > 0);

    const half = (width - 12) / 2;
    const drawTable = (x: number, title: string, rows: Row[], top: number) => {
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
      return rowY;
    };
    const totalRow = (x: number, label: string, amount: number, at: number) => {
      doc.moveTo(x, at).lineTo(x + half, at).strokeColor('#cccccc').stroke();
      doc.font('Helvetica-Bold').fillColor('#000000').text(label, x + 6, at + 5, { width: half - 96 });
      doc.text(formatAmount(amount), x + half - 90, at + 5, { width: 84, align: 'right' });
    };
    const earnEnd = drawTable(left, 'Dues', shown(earnings), y);
    const dedEnd = drawTable(left + half + 12, 'Recoveries', shown(deductions), y);
    const totalsY = Math.max(earnEnd, dedEnd) + 4;
    totalRow(left, 'Total dues', st.totalEarnings, totalsY);
    totalRow(left + half + 12, 'Total recoveries', st.totalDeductions, totalsY);
    y = totalsY + 28;

    const label = st.netPayable >= 0 ? 'Net payable to employee' : 'Net recoverable from employee';
    doc.rect(left, y, width, 40).strokeColor(BRAND).lineWidth(1).stroke();
    doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(12).text(`${label}: Rs. ${formatAmount(Math.abs(st.netPayable))}`, left + 10, y + 7, { width: width - 20 });
    doc.fillColor(MUTED).font('Helvetica').fontSize(9).text(amountInWords(Math.abs(st.netPayable)), left + 10, y + 24, { width: width - 20 });
    y += 54;

    const basis = [
      `Leave encashment at Rs. ${formatAmount(st.leaveEncashment.rate)} a day (basic / divisor).`,
      st.gratuity.eligible
        ? `Gratuity on last basic + DA of Rs. ${formatAmount(st.gratuity.wage)}${st.gratuity.capped ? ', capped at the statutory ceiling' : ''}.`
        : 'Not eligible for gratuity (minimum service not completed).',
      st.noticePay.type !== 'none' ? `Notice pay at Rs. ${formatAmount(st.noticePay.rate)} a day (gross / divisor).` : '',
      ...st.advanceRecovery.items.map(i => `Advance ${i.number}: Rs. ${formatAmount(i.amount)} recovered.`),
      ...(s.notes || []),
    ].filter(Boolean);
    doc.fillColor(MUTED).font('Helvetica').fontSize(8);
    for (const line of basis) {
      doc.text(line, left, y, { width });
      y = doc.y + 2;
    }

    y += 40;
    doc.fillColor('#000000').font('Helvetica').fontSize(9);
    doc.text('Prepared by', left, y, { width: width / 3 });
    doc.text('Approved by', left + width / 3, y, { width: width / 3, align: 'center' });
    doc.text('Received by (employee)', left + (2 * width) / 3, y, { width: width / 3, align: 'right' });

    doc.end();
  });
};
