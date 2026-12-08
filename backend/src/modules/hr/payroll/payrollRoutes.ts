import { Router } from 'express';
import { protect } from '../../../middleware/auth.middleware';
import { requireAnyPermission, requirePermission } from '../../../middleware/rbac.middleware';
import { validateCsrfToken } from '../../../middleware/csrf.middleware';
import { getPayrollSettings, updatePayrollSettings } from './payrollSettingsController';
import {
  listPayrollEmployees, getScopeOptions, getEmployeeStructures, createStructure, updateStructure, deleteStructure,
} from './salaryStructureController';
import {
  listRuns, createRun, getRun, listRunPayslips, computeRun, updateRunInputs, approveRun, reopenRun, postRun,
  reverseRun, payRun, deleteRun, exportRun,
} from './payRunController';
import {
  listPayslips, getPayslip, downloadPayslip, listMyPayslips, getMyPayslip, downloadMyPayslip,
} from './payslipController';
import { listAdvances, getAdvance, createAdvance, updateAdvance, disburseAdvance, cancelAdvance } from './advanceController';
import {
  listSettlements, getSettlement, getSettlementPrefill, createSettlement, updateSettlement, approveSettlement,
  reopenSettlement, postSettlement, reverseSettlement, paySettlement, cancelSettlement, downloadSettlement,
} from './settlementController';

const router = Router();

router.use(protect);

const view = requirePermission('payroll.view');
const manage = [requirePermission('payroll.manage'), validateCsrfToken];
const run = [requirePermission('payroll.run'), validateCsrfToken];
const approve = [requirePermission('payroll.approve'), validateCsrfToken];
const exporter = requirePermission('payroll.export');
// Preparers and approvers may both drop a draft settlement.
const prepareOrApprove = [requireAnyPermission(['payroll.run', 'payroll.approve']), validateCsrfToken];

// Self-service: the caller's own released (posted or paid) payslips; 403 without an employee record.
router.get('/my/payslips', listMyPayslips);
router.get('/my/payslips/:id', getMyPayslip);
router.get('/my/payslips/:id/pdf', downloadMyPayslip);

// Statutory rates, PT slabs, unpaid leave types and settlement rules.
router.get('/settings', view, getPayrollSettings);
router.put('/settings', ...manage, updatePayrollSettings);

// Pickers: departments and locations a run can cover; employees with their structure in force.
router.get('/scope-options', view, getScopeOptions);
router.get('/employees', view, listPayrollEmployees);

// Salary structure revisions per employee, effective from a month.
router.get('/structures/employee/:employeeId', view, getEmployeeStructures);
router.post('/structures', ...manage, createStructure);
router.put('/structures/:id', ...manage, updateStructure);
router.delete('/structures/:id', ...manage, deleteStructure);

// Pay runs: draft -> computed -> approved -> posted -> paid.
router.get('/runs', view, listRuns);
router.post('/runs', ...run, createRun);
router.get('/runs/:id', view, getRun);
router.get('/runs/:id/payslips', view, listRunPayslips);
router.post('/runs/:id/compute', ...run, computeRun);
// Manual inputs (overtime, arrears, other earnings and deductions, LOP override) on a computed run.
router.put('/runs/:id/inputs', ...run, updateRunInputs);
router.delete('/runs/:id', ...run, deleteRun);
router.post('/runs/:id/approve', ...approve, approveRun);
router.post('/runs/:id/reopen', ...approve, reopenRun);
// Posts the salary accrual journal and recovers advance instalments.
router.post('/runs/:id/post', ...approve, postRun);
router.post('/runs/:id/reverse', ...approve, reverseRun);
// Records the bank payment: Dr Salaries Payable, Cr Bank.
router.post('/runs/:id/pay', ...approve, payRun);
// ECR, ESI, PT-TDS and bank transfer files of a posted run.
router.get('/runs/:id/export/:type', exporter, exportRun);

// Payslip register and PDFs.
router.get('/payslips', view, listPayslips);
router.get('/payslips/:id', view, getPayslip);
router.get('/payslips/:id/pdf', view, downloadPayslip);

// Salary advances and loans: recorded, disbursed (Dr Salary Advances, Cr Bank), recovered in pay runs.
router.get('/advances', view, listAdvances);
router.post('/advances', ...run, createAdvance);
router.get('/advances/:id', view, getAdvance);
router.put('/advances/:id', ...run, updateAdvance);
router.post('/advances/:id/disburse', ...approve, disburseAdvance);
router.post('/advances/:id/cancel', ...approve, cancelAdvance);

// Full and final settlements: draft -> approved -> posted -> paid.
router.get('/settlements', view, listSettlements);
router.get('/settlements/prefill', requirePermission('payroll.run'), getSettlementPrefill);
router.post('/settlements', ...run, createSettlement);
router.get('/settlements/:id', view, getSettlement);
router.get('/settlements/:id/pdf', view, downloadSettlement);
router.put('/settlements/:id', ...run, updateSettlement);
router.post('/settlements/:id/approve', ...approve, approveSettlement);
router.post('/settlements/:id/reopen', ...approve, reopenSettlement);
router.post('/settlements/:id/post', ...approve, postSettlement);
router.post('/settlements/:id/reverse', ...approve, reverseSettlement);
router.post('/settlements/:id/pay', ...approve, paySettlement);
router.post('/settlements/:id/cancel', ...prepareOrApprove, cancelSettlement);

export default router;
