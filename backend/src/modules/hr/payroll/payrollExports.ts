import { Types } from 'mongoose';
import Employee from '../employees/Employee';
import { IPayRun } from './PayRun';
import Payslip from './Payslip';
import SalaryStructure from './SalaryStructure';
import { fullName } from './payRunService';
import { csvRow, paise, periodLabel, PayrollError } from './payrollHelpers';

export const EXPORT_TYPES = ['ecr', 'esi', 'pt-tds', 'bank'] as const;
export type ExportType = typeof EXPORT_TYPES[number];

export interface ExportIssue {
  employeeId: string;
  name: string;
  reason: string;
}

export interface ExportFile {
  filename: string;
  mimeType: string;
  content: string;
  rows: number;
  // Employees left out of the file, and rows that need attention before upload.
  skipped: ExportIssue[];
  warnings: ExportIssue[];
}

const UAN = /^\d{12}$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ESI_IP = /^\d{10}$/;

const period = (run: IPayRun) => `${run.year}${String(run.month).padStart(2, '0')}`;

const slipsOf = (run: IPayRun) => Payslip.find({ run: run._id }).sort({ 'employeeSnapshot.name': 1 }).lean();

/** ECR names may not carry the field separator or line breaks. */
const ecrName = (name: string) => name.replace(/#~#/g, ' ').replace(/[\r\n]+/g, ' ').trim().toUpperCase();

/**
 * EPFO ECR v2 text: one line per member, fields separated by #~#: UAN, member name, gross wages,
 * EPF wages, EPS wages, EDLI wages, EPF contribution (employee), EPS contribution, EPF-EPS
 * difference (employer EPF share), NCP days, refund of advances. Whole rupees and days.
 */
const ecr = async (run: IPayRun): Promise<ExportFile> => {
  const slips = (await slipsOf(run)).filter(s => s.pfApplicable);
  const employees = await Employee.find({ _id: { $in: slips.map(s => s.employee) } }).select('firstName lastName statutory.uanNumber').lean();
  const byId = new Map(employees.map(e => [String(e._id), e]));
  const lines: string[] = [];
  const skipped: ExportIssue[] = [];

  for (const s of slips) {
    const employee = byId.get(String(s.employee));
    const uan = (employee?.statutory?.uanNumber || '').replace(/\s/g, '');
    const name = employee ? fullName(employee) : s.employeeSnapshot.name;
    if (!UAN.test(uan)) {
      skipped.push({ employeeId: s.employeeSnapshot.employeeId, name, reason: uan ? `UAN "${uan}" is not 12 digits` : 'No UAN on the employee record' });
      continue;
    }
    lines.push([
      uan,
      ecrName(name),
      Math.round(s.grossEarnings),
      Math.round(s.statutory.epfWages),
      Math.round(s.statutory.epsWages),
      Math.round(s.statutory.edliWages),
      Math.round(s.deductions.pf),
      Math.round(s.employer.eps),
      Math.round(s.employer.epf),
      Math.round(s.days.lopDays),
      0,
    ].join('#~#'));
  }

  return {
    filename: `ECR_${period(run)}_${run.number}.txt`,
    mimeType: 'text/plain',
    content: lines.join('\n'),
    rows: lines.length,
    skipped,
    warnings: [],
  };
};

/**
 * ESI monthly contribution file: IP number, IP name, days paid, total monthly wages, reason code
 * for zero working days (0 when days were paid), last working day (left blank).
 */
const esi = async (run: IPayRun): Promise<ExportFile> => {
  const slips = (await slipsOf(run)).filter(s => s.statutory?.esiCovered);
  // The IP number belongs to the employee; take the latest one recorded on any structure.
  const structures = await SalaryStructure.find({
    employee: { $in: slips.map(s => s.employee) },
    esiIpNumber: { $nin: [null, ''] },
  }).sort({ effectiveFrom: -1 }).select('employee esiIpNumber').lean();
  const ipByEmployee = new Map<string, string>();
  for (const st of structures) if (!ipByEmployee.has(String(st.employee))) ipByEmployee.set(String(st.employee), st.esiIpNumber!);

  const rows = [csvRow(['IP Number', 'IP Name', 'No of Days for which wages paid/payable during the month', 'Total Monthly Wages', 'Reason Code for Zero workings days', 'Last Working Day'])];
  const skipped: ExportIssue[] = [];
  const warnings: ExportIssue[] = [];

  for (const s of slips) {
    const ip = (ipByEmployee.get(String(s.employee)) || s.employeeSnapshot.esiIpNumber || '').replace(/\s/g, '');
    const who = { employeeId: s.employeeSnapshot.employeeId, name: s.employeeSnapshot.name };
    if (!ip) {
      skipped.push({ ...who, reason: 'No ESI IP number on the salary structure' });
      continue;
    }
    if (!ESI_IP.test(ip)) warnings.push({ ...who, reason: `IP number "${ip}" is not 10 digits` });
    const days = Math.round(s.days.payableDays);
    if (days === 0) warnings.push({ ...who, reason: 'No days paid: enter the reason code before upload' });
    rows.push(csvRow([ip, s.employeeSnapshot.name, days, Math.round(s.statutory.esiWages), days > 0 ? 0 : '', '']));
  }

  return {
    filename: `ESI_${period(run)}_${run.number}.csv`,
    mimeType: 'text/csv',
    content: rows.join('\r\n'),
    rows: rows.length - 1,
    skipped,
    warnings,
  };
};

/** Professional Tax and TDS deducted per employee, with totals. */
const ptTds = async (run: IPayRun): Promise<ExportFile> => {
  const slips = (await slipsOf(run)).filter(s => s.deductions.pt > 0 || s.deductions.tds > 0);
  const rows = [csvRow(['Employee ID', 'Name', 'PT State', 'Gross Earnings', 'Professional Tax', 'TDS'])];
  let gross = 0;
  let pt = 0;
  let tds = 0;
  for (const s of slips) {
    rows.push(csvRow([s.employeeSnapshot.employeeId, s.employeeSnapshot.name, s.context?.ptState || '', s.grossEarnings.toFixed(2), s.deductions.pt.toFixed(2), s.deductions.tds.toFixed(2)]));
    gross = paise(gross + s.grossEarnings);
    pt = paise(pt + s.deductions.pt);
    tds = paise(tds + s.deductions.tds);
  }
  rows.push(csvRow(['TOTAL', '', '', gross.toFixed(2), pt.toFixed(2), tds.toFixed(2)]));
  return {
    filename: `PT_TDS_${period(run)}_${run.number}.csv`,
    mimeType: 'text/csv',
    content: rows.join('\r\n'),
    rows: slips.length,
    skipped: [],
    warnings: [],
  };
};

/** Net pay per employee with their bank account, read from the employee record. */
const bank = async (run: IPayRun): Promise<ExportFile> => {
  const slips = (await slipsOf(run)).filter(s => s.netPay > 0);
  const employees = await Employee.find({ _id: { $in: slips.map(s => s.employee as Types.ObjectId) } })
    .select('firstName lastName bankDetails')
    .lean();
  const byId = new Map(employees.map(e => [String(e._id), e]));
  const narration = `Salary ${periodLabel(run.year, run.month)}`;
  const rows = [csvRow(['Employee ID', 'Beneficiary Name', 'Account Number', 'IFSC', 'Bank Name', 'Amount', 'Narration'])];
  const skipped: ExportIssue[] = [];
  const warnings: ExportIssue[] = [];
  let count = 0;

  for (const s of slips) {
    const employee = byId.get(String(s.employee));
    const name = employee ? fullName(employee) : s.employeeSnapshot.name;
    const who = { employeeId: s.employeeSnapshot.employeeId, name };
    const account = (employee?.bankDetails?.accountNumber || '').replace(/\s/g, '');
    const ifsc = (employee?.bankDetails?.ifscCode || '').replace(/\s/g, '').toUpperCase();
    if (!account || !ifsc) {
      skipped.push({ ...who, reason: !account ? 'No bank account number' : 'No IFSC code' });
      continue;
    }
    if (!IFSC.test(ifsc)) warnings.push({ ...who, reason: `IFSC "${ifsc}" does not look valid` });
    rows.push(csvRow([s.employeeSnapshot.employeeId, name, account, ifsc, employee?.bankDetails?.bankName || '', s.netPay.toFixed(2), narration]));
    count++;
  }

  return {
    filename: `BANK_${period(run)}_${run.number}.csv`,
    mimeType: 'text/csv',
    content: rows.join('\r\n'),
    rows: count,
    skipped,
    warnings,
  };
};

export const buildExport = async (run: IPayRun, type: ExportType): Promise<ExportFile> => {
  if (!['posted', 'paid'].includes(run.status)) throw new PayrollError('Exports are available once the pay run is posted', 409);
  switch (type) {
    case 'ecr': return ecr(run);
    case 'esi': return esi(run);
    case 'pt-tds': return ptTds(run);
    case 'bank': return bank(run);
  }
};
