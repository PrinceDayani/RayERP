import authRoutes from "./auth.routes";
import { joinRoutes, deviceRoutes } from '../modules/joining/joiningRoutes';
import accountDeletionRoutes from '../modules/accountDeletion/accountDeletionRoutes';
import userRoutes from "./user.routes";
import sessionRoutes from "./session.routes";
import employeeRoutes from "../modules/hr/employees/employeeRoutes";
import projectRoutes from "./project.routes";
import taskRoutes from "./task.routes";
import taskAnalyticsRoutes from "./taskAnalytics.routes";
import attendanceRoutes from "../modules/hr/attendance/attendanceRoutes";
import timesheetRoutes from '../modules/timesheets/timesheetRoutes';
import reportRoutes from './report.routes';
import { reportRateLimiter, exportRateLimiter } from '../middleware/reportRateLimit';
import express from 'express';
import contactRoutes from './contact.routes';
import analyticsRoutes from './analytics.routes';
import settingsRoutes from './settings.routes';
import accountingSettingsRoutes from './settings.routes';
import adminRoutes from './admin.routes';
import leaveRoutes from '../modules/hr/leave/leaveRoutes';
import employeeReportRoutes from '../modules/hr/employees/employeeReportRoutes';
import materialRequestRoutes from './materialRequest.routes';
import incidentRoutes from './incident.routes';
import announcementRoutes from './announcement.routes';
import teamReportsRoutes from './teamReports.routes';
import activityRoutes from './activity.routes';
import rbacRoutes from './rbac.routes';
import permissionRoutes from './permission.routes';
import projectTemplateRoutes from './projectTemplate.routes';
import resourceRoutes from './resourceRoutes';
import departmentRoutes from '../modules/hr/departments/departmentRoutes';
import departmentBudgetRoutes from './departmentBudget.routes';
import onboardingRoutes from '../modules/hr/onboarding/onboardingRoutes';
import organizationProfileRoutes from '../modules/organization/profile/profileRoutes';
import workScheduleRoutes from '../modules/organization/workSchedule/workScheduleRoutes';
import holidayRoutes from '../modules/organization/holidays/holidayRoutes';
import leavePolicyRoutes from '../modules/organization/leavePolicy/leavePolicyRoutes';
import locationRoutes from '../modules/organization/locations/locationRoutes';
import fileShareRoutes from './fileShare.routes';
import chatRoutes from './chat.routes';
import broadcastRoutes from './broadcast.routes';
import csrfRoutes from './csrf.routes';
import securityPolicyRoutes from './securityPolicy.routes';
import profileRoutes from './profile.routes';
// --- Merged Financial & Ledger Routes ---
import budgetRoutes from './budgetRoutes';
import budgetForecastRoutes from './budgetForecast.routes';
import budgetVarianceRoutes from './budgetVariance.routes';
import budgetAlertRoutes from './budgetAlert.routes';
import budgetTemplateRoutes from './budgetTemplateRoutes';
import accountRoutes from './account.routes';
import transactionRoutes from './transaction.routes';
import expenseRoutes from './expense.routes';
import financialReportRoutes from './financialReport.routes';
import projectLedgerRoutes from './projectLedger.routes';
import generalLedgerRoutes from './generalLedger.routes';
import integratedFinanceRoutes from './integratedFinance.routes';
import dashboardRoutes from './dashboard.routes';
import periodClosingRoutes from './periodClosing.routes';
import bankReconciliationRoutes from './bankReconciliation.routes';
import recurringEntryRoutes from './recurringEntry.routes';
import voucherRoutes from './voucher.routes';
import advancedReportRoutes from './advancedReport.routes';
import indianAccountRoutes from './indianAccount.routes';
import financeAdvancedRoutes from './financeAdvanced.routes';
import financeRoutes from './finance.routes';
import billsRoutes from './bills.routes';
import costCenterRoutes from './costCenter.routes';
import chartOfAccountsRoutes from './chartOfAccounts.routes';
import glBudgetRoutes from './glBudget.routes';
import interestCalculationRoutes from './interestCalculation.routes';
import invoiceEnhancedRoutes from './invoiceEnhanced.routes';
import journalEnhancedRoutes from './journalEnhanced.routes';
import invoiceTemplateRoutes from './invoiceTemplate.routes';
import journalTemplateRoutes from './journalTemplate.routes';
import allocationRuleRoutes from './allocationRule.routes';

import journalEntryRoutes from './journalEntry.routes';

import journalEntryTemplateRoutes from './journalEntryTemplate.routes';
import projectFinanceEnhanced from './projectFinanceEnhanced';
import financialReportsEnhanced from './financialReportsEnhanced';
import trendsRoutes from './trends';
import analyticsDataRoutes from './analytics';
import taxManagementRoutes from './taxManagement.routes';
import currencyRoutes from './currency.routes';

import backupRoutes from './backupRoutes';
import notificationRoutes from './notification.routes';
import pushRoutes from './push.routes';
import appReleaseRoutes from '../modules/appReleases/appReleaseRoutes';
import notificationDeliveryRoutes from '../modules/notifications/notificationDeliveryRoutes';
import complianceRoutes from '../modules/compliance/complianceRoutes';
import plantRoutes from '../modules/plant/plantRoutes';
import supplyRoutes from '../modules/supply/supplyRoutes';
import qualityRoutes from '../modules/quality/qualityRoutes';
import safetyRoutes from '../modules/safety/safetyRoutes';
import payrollRoutes from '../modules/hr/payroll/payrollRoutes';
import contractsRoutes from '../modules/contracts/contractsRoutes';
import auditTrailRoutes from './auditTrail.routes';
import systemLogsRoutes from './systemLogs.routes';
import notificationSettingsRoutes from './notificationSettings.routes';
import dataExportRoutes from './dataExport.routes';
import dataImportRoutes from './dataImport.routes';
import permissionManagementRoutes from './permissionManagement.routes';
import salesReportRoutes from './salesReport.routes';
import approvalRoutes from './approval.routes';
import referencePaymentRoutes from './referencePayment.routes';
import salaryRoutes from '../modules/hr/salary/salaryRoutes';
import careerRoutes from '../modules/hr/career/careerRoutes';
import achievementRoutes from '../modules/hr/achievements/achievementRoutes';
import workOrderRoutes from './workOrder.routes';
import workflowRoutes from './workflow.routes';
import tenderRoutes from './tender.routes';
import projectPhaseRoutes from './projectPhase.routes';
import projectReportingRoutes from './projectReporting.routes';
import reportingRoutes from './reporting.routes';
import { invalidateCacheOnMutation } from '../middleware/cacheInvalidation.middleware';

const router = express.Router();

// Apply cache invalidation middleware to all routes
router.use(invalidateCacheOnMutation);

// --- Core Application Routes ---
router.use('/auth/join', joinRoutes);
router.use('/auth/devices', deviceRoutes);
router.use('/auth/account-deletion', accountDeletionRoutes);
router.use("/auth", authRoutes);
router.use("/csrf", csrfRoutes);
router.use("/profile", profileRoutes);
router.use("/users", userRoutes);
router.use("/sessions", sessionRoutes);
router.use("/employees", employeeRoutes);
router.use("/projects", projectReportingRoutes);
router.use("/reporting", reportingRoutes);
router.use("/projects", projectRoutes);
router.use("/tasks", taskRoutes);
router.use("/tasks", taskAnalyticsRoutes);
router.use("/attendance", attendanceRoutes);
router.use('/timesheets', timesheetRoutes);
router.use("/reports", reportRateLimiter, reportRoutes);
router.use('/contacts', contactRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/settings', settingsRoutes);
router.use('/security-policy', securityPolicyRoutes);
router.use('/organization/profile', organizationProfileRoutes);
router.use('/organization/work-schedules', workScheduleRoutes);
router.use('/organization/holidays', holidayRoutes);
router.use('/organization/leave-policy', leavePolicyRoutes);
router.use('/organization/locations', locationRoutes);
router.use('/accounting-settings', accountingSettingsRoutes);
router.use('/admin', adminRoutes);
router.use('/leaves', leaveRoutes);
router.use('/employee-reports', reportRateLimiter, employeeReportRoutes);
router.use('/material-requests', materialRequestRoutes);
router.use('/incidents', incidentRoutes);
router.use('/announcements', announcementRoutes);
router.use('/team-reports', teamReportsRoutes);
router.use('/activities', activityRoutes);
router.use('/activity', activityRoutes); // Alias for singular form
router.use('/rbac', rbacRoutes);
router.use('/permissions', permissionRoutes);
router.use('/project-templates', projectTemplateRoutes);
router.use('/resources', resourceRoutes);
router.use('/departments', departmentRoutes);
router.use('/department-budgets', departmentBudgetRoutes);
router.use('/onboarding', onboardingRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/dashboard', trendsRoutes);
router.use('/dashboard', analyticsDataRoutes);

router.use('/file-shares', fileShareRoutes);
router.use('/chat', chatRoutes);
router.use('/broadcast', broadcastRoutes);
router.use('/backup', backupRoutes);
// Before /notifications, whose /:id routes would otherwise catch these paths
router.use('/notifications/delivery', notificationDeliveryRoutes);
router.use('/notifications', notificationRoutes);
router.use('/compliance', complianceRoutes);
router.use('/plant', plantRoutes);
router.use('/supply', supplyRoutes);
router.use('/quality', qualityRoutes);
router.use('/safety', safetyRoutes);
router.use('/payroll', payrollRoutes);
router.use('/contracts', contractsRoutes);
router.use('/push', pushRoutes);
router.use('/app-releases', appReleaseRoutes);
router.use('/audit-trail', auditTrailRoutes);
router.use('/system-logs', systemLogsRoutes);
router.use('/notification-settings', notificationSettingsRoutes);
router.use('/data-export', exportRateLimiter, dataExportRoutes);
router.use('/data-import', dataImportRoutes);
router.use('/permission-management', permissionManagementRoutes);
router.use('/sales-reports', reportRateLimiter, salesReportRoutes);
router.use('/approvals', approvalRoutes);
router.use('/reference-payments', referencePaymentRoutes);
router.use('/salary', salaryRoutes);
router.use('/career', careerRoutes);
router.use('/achievements', achievementRoutes);
router.use('/work-orders', workOrderRoutes);
router.use('/workflows', workflowRoutes);
router.use('/tenders', tenderRoutes);
router.use('/phases', projectPhaseRoutes);

// --- Financial & Ledger Routes ---
router.use('/budgets', budgetRoutes);
router.use('/budget-forecasts', budgetForecastRoutes);
router.use('/budget-variances', budgetVarianceRoutes);
router.use('/budget-alerts', budgetAlertRoutes);
router.use('/budget-templates', budgetTemplateRoutes);
router.use('/accounts', accountRoutes);
router.use('/transactions', transactionRoutes);
router.use('/finance', financeRoutes);
router.use('/expenses', expenseRoutes);
router.use('/project-ledger', projectLedgerRoutes);
router.use('/general-ledger', generalLedgerRoutes);
router.use('/integrated-finance', integratedFinanceRoutes);
router.use('/period-closing', periodClosingRoutes);
router.use('/bank-reconciliation', bankReconciliationRoutes);
router.use('/recurring-entries', recurringEntryRoutes);
router.use('/vouchers', voucherRoutes);
router.use('/advanced-reports', reportRateLimiter, advancedReportRoutes);

router.use('/finance-advanced', financeAdvancedRoutes);
router.use('/bills', billsRoutes);
router.use('/cost-centers', costCenterRoutes);
router.use('/chart-of-accounts', chartOfAccountsRoutes);
router.use('/gl-budgets', glBudgetRoutes);
router.use('/interest-calculations', interestCalculationRoutes);
router.use('/invoices-enhanced', invoiceEnhancedRoutes);
router.use('/journal-enhanced', journalEnhancedRoutes);
router.use('/invoice-templates', invoiceTemplateRoutes);
router.use('/journal-templates', journalTemplateRoutes);
router.use('/allocation-rules', allocationRuleRoutes);

router.use('/journal-entries', journalEntryRoutes);

router.use('/journal-entry-templates', journalEntryTemplateRoutes);
router.use('/project-finance', projectFinanceEnhanced);
router.use('/financial-reports', financialReportRoutes);
router.use('/financial-reports-enhanced', financialReportsEnhanced);
router.use('/tax-management', taxManagementRoutes);
router.use('/currencies', currencyRoutes);
// Indian accounts merged into general-ledger

// --- Health Check Endpoints ---
router.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'API is healthy',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

router.get('/test', (req, res) => {
  res.json({
    success: true,
    message: 'API is working',
    timestamp: new Date().toISOString()
  });
});

// Socket health check
router.get('/socket-health', (req, res) => {
  res.json({
    success: true,
    message: 'Socket server is running',
    socketConnected: true,
    timestamp: new Date().toISOString()
  });
});

export default router;