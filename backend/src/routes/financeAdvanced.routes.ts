import express from 'express';
import * as controller from '../controllers/financeAdvancedController';
import { protect, requireAdminOrRoot } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import { upload } from '../middleware/documentUpload.middleware';

const router = express.Router();

// Multi-Currency
router.get('/currencies', protect, controller.getCurrencies);
router.post('/currencies', protect, requirePermission('accounts.edit'), controller.createCurrency);
router.get('/exchange-rates', protect, controller.getExchangeRates);
router.post('/exchange-rates', protect, requirePermission('accounts.edit'), controller.createExchangeRate);

// Tax Management
router.get('/taxes', protect, controller.getTaxConfigs);
router.post('/taxes', protect, requirePermission('accounts.edit'), controller.createTaxConfig);

// Aging Analysis
router.get('/aging-analysis', protect, requirePermission('finance.view'), controller.getAgingAnalysis);

// Year-End Closing (administrators only)
router.get('/financial-years', protect, controller.getFinancialYears);
router.post('/financial-years/close', protect, requireAdminOrRoot, controller.closeFinancialYear);

// Audit Trail
router.get('/audit-logs', protect, requirePermission('audit.view'), controller.getAuditLogs);

// Approval Workflows; deciding requires being a named approver, and not the requester (Root excepted)
router.get('/approvals', protect, controller.getApprovals);
router.post('/approvals', protect, controller.createApproval);
router.put('/approvals/:id', protect, controller.updateApprovalStatus);

// Document Manager
router.get('/documents', protect, requirePermission('finance.view'), controller.getDocuments);
router.get('/documents/stats', protect, requirePermission('finance.view'), controller.getDocumentStats);
router.post('/documents', protect, requirePermission('finance.view'), upload.single('file'), controller.uploadDocument);
router.get('/documents/:id', protect, requirePermission('finance.view'), controller.downloadDocument);
router.delete('/documents/:id', protect, requireAdminOrRoot, controller.deleteDocument);

// Smart Alerts
router.get('/alerts', protect, controller.getAlerts);
router.put('/alerts/:id/resolve', protect, controller.resolveAlert);
router.get('/alerts/detect-duplicates', protect, controller.detectDuplicates);
router.post('/alerts/auto-detect', protect, controller.autoDetectAnomalies);

// Financial Year (administrators only)
router.post('/financial-years', protect, requireAdminOrRoot, controller.createFinancialYear);

export default router;
