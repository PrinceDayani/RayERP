import { Router } from 'express';
import { protect } from '../../middleware/auth.middleware';
import { requireAnyPermission, requirePermission } from '../../middleware/rbac.middleware';
import { validateCsrfToken } from '../../middleware/csrf.middleware';
import { createItem, deleteItem, getItem, listItemCategories, listItems, updateItem } from './items/itemController';
import { createStore, deleteStore, getStore, listStores, updateStore } from './stores/storeController';
import { cancelAdjustment, createAdjustment, createOpening, getAdjustment, listAdjustments } from './stock/adjustmentController';
import { cancelIssue, createIssue, createReturn, getIssue, listIssues } from './stock/issueController';
import { cancelTransfer, createTransfer, getTransfer, listTransfers, receiveTransfer } from './stock/transferController';
import { createMaterialRequest, decideMaterialRequest, getMaterialRequest, listMaterialRequests } from './procurement/materialRequestController';
import { awardRfq, cancelRfq, createRfq, deleteQuote, getRfq, listRfqs, recordQuote, sendRfq, updateRfq } from './procurement/rfqController';
import {
  approvePurchaseOrder, cancelPurchaseOrder, closePurchaseOrder, createPurchaseOrder, getPurchaseOrder, getVendorTaxProfile,
  listPurchaseOrders, returnPurchaseOrder, submitPurchaseOrder, updatePurchaseOrder
} from './procurement/purchaseOrderController';
import { cancelGoodsReceipt, createGoodsReceipt, getGoodsReceipt, listGoodsReceipts } from './procurement/grnController';
import { deleteNorm, getReconciliation, listBoqItems, listNorms, saveNorm } from './reconciliation/reconciliationController';
import { itemLedger, pendingPurchaseOrders, stockSummary, supplySummary } from './reports/reportController';
import { getReferenceData, lookupLocations, lookupProjects, lookupUsers, lookupVendors } from './lookups/lookupController';

const INVENTORY_READ = ['inventory.view', 'inventory.manage', 'inventory.receive', 'inventory.issue', 'inventory.transfer', 'inventory.adjust'];
const PROCUREMENT_READ = ['procurement.view', 'procurement.manage', 'procurement.approve'];
const ANY_SUPPLY = [...INVENTORY_READ, ...PROCUREMENT_READ, 'procurement.request'];

const read = (permissions: string[]) => requireAnyPermission(permissions);
const write = (permission: string) => [requirePermission(permission), validateCsrfToken];
const writeAny = (permissions: string[]) => [requireAnyPermission(permissions), validateCsrfToken];

const router = Router();
router.use(protect);

// Landing-page counts, each block shown only to users who can see it
router.get('/summary', read(ANY_SUPPLY), supplySummary);
// Units, GST slabs, Indian states, adjustment reasons and the company's GST state
router.get('/reference', read(ANY_SUPPLY), getReferenceData);
// Pickers: projects in the user's scope, vendors (name and company), storekeepers, locations, a project's BOQ items
router.get('/lookups/projects', read(ANY_SUPPLY), lookupProjects);
router.get('/lookups/vendors', read([...PROCUREMENT_READ, 'inventory.receive']), lookupVendors);
router.get('/lookups/users', requirePermission('inventory.manage'), lookupUsers);
router.get('/lookups/locations', read(INVENTORY_READ), lookupLocations);
router.get('/lookups/boq-items', read([...INVENTORY_READ, ...PROCUREMENT_READ]), listBoqItems);

// Item master
router.get('/items', read(ANY_SUPPLY), listItems);
router.get('/items/categories', read(ANY_SUPPLY), listItemCategories);
router.get('/items/:id', read(ANY_SUPPLY), getItem);
router.post('/items', ...write('inventory.manage'), createItem);
router.put('/items/:id', ...write('inventory.manage'), updateItem);
router.delete('/items/:id', ...write('inventory.manage'), deleteItem);

// Stores (site stores and central warehouses)
router.get('/stores', read(ANY_SUPPLY), listStores);
router.get('/stores/:id', read(ANY_SUPPLY), getStore);
router.post('/stores', ...write('inventory.manage'), createStore);
router.put('/stores/:id', ...write('inventory.manage'), updateStore);
router.delete('/stores/:id', ...write('inventory.manage'), deleteStore);

// Opening stock and stock adjustments
router.post('/stock/opening', ...write('inventory.manage'), createOpening);
router.get('/stock/adjustments', read(INVENTORY_READ), listAdjustments);
router.get('/stock/adjustments/:id', read(INVENTORY_READ), getAdjustment);
router.post('/stock/adjustments', ...write('inventory.adjust'), createAdjustment);
router.post('/stock/adjustments/:id/cancel', ...writeAny(['inventory.manage', 'inventory.adjust']), cancelAdjustment);

// Issues to project work and returns from site
router.get('/stock/issues', read(INVENTORY_READ), listIssues);
router.get('/stock/issues/:id', read(INVENTORY_READ), getIssue);
router.post('/stock/issues', ...write('inventory.issue'), createIssue);
router.post('/stock/returns', ...write('inventory.issue'), createReturn);
router.post('/stock/issues/:id/cancel', ...write('inventory.issue'), cancelIssue);

// Transfers between stores
router.get('/stock/transfers', read(INVENTORY_READ), listTransfers);
router.get('/stock/transfers/:id', read(INVENTORY_READ), getTransfer);
router.post('/stock/transfers', ...write('inventory.transfer'), createTransfer);
router.post('/stock/transfers/:id/receive', ...write('inventory.transfer'), receiveTransfer);
router.post('/stock/transfers/:id/cancel', ...write('inventory.transfer'), cancelTransfer);

// Reports
router.get('/reports/stock-summary', read(INVENTORY_READ), stockSummary);
router.get('/reports/item-ledger', read(INVENTORY_READ), itemLedger);
router.get('/reports/pending-pos', read([...PROCUREMENT_READ, 'inventory.receive', 'inventory.manage']), pendingPurchaseOrders);
router.get('/reports/reconciliation', read([...INVENTORY_READ, ...PROCUREMENT_READ]), getReconciliation);

// Material norms per BOQ item (drive expected consumption)
router.get('/norms', read([...INVENTORY_READ, ...PROCUREMENT_READ]), listNorms);
router.put('/norms', ...write('inventory.manage'), saveNorm);
router.delete('/norms/:id', ...write('inventory.manage'), deleteNorm);

// Material requests (same records the field app raises at /api/material-requests)
router.get('/material-requests', read([...PROCUREMENT_READ, 'procurement.request']), listMaterialRequests);
router.get('/material-requests/:id', read([...PROCUREMENT_READ, 'procurement.request']), getMaterialRequest);
router.post('/material-requests', ...write('procurement.request'), createMaterialRequest);
router.put('/material-requests/:id/decision', ...write('procurement.approve'), decideMaterialRequest);

// Requests for quotation, vendor quotes and award
router.get('/rfqs', read(PROCUREMENT_READ), listRfqs);
router.get('/rfqs/:id', read(PROCUREMENT_READ), getRfq);
router.post('/rfqs', ...write('procurement.manage'), createRfq);
router.put('/rfqs/:id', ...write('procurement.manage'), updateRfq);
router.post('/rfqs/:id/send', ...write('procurement.manage'), sendRfq);
router.post('/rfqs/:id/quotes', ...write('procurement.manage'), recordQuote);
router.delete('/rfqs/:id/quotes/:quoteId', ...write('procurement.manage'), deleteQuote);
router.post('/rfqs/:id/award', ...write('procurement.manage'), awardRfq);
router.post('/rfqs/:id/cancel', ...write('procurement.manage'), cancelRfq);

// Purchase orders
router.get('/purchase-orders', read([...PROCUREMENT_READ, 'inventory.receive']), listPurchaseOrders);
router.get('/purchase-orders/:id', read([...PROCUREMENT_READ, 'inventory.receive']), getPurchaseOrder);
router.get('/vendors/:id/tax-profile', read(['procurement.manage', 'procurement.approve']), getVendorTaxProfile);
router.post('/purchase-orders', ...write('procurement.manage'), createPurchaseOrder);
router.put('/purchase-orders/:id', ...write('procurement.manage'), updatePurchaseOrder);
router.post('/purchase-orders/:id/submit', ...write('procurement.manage'), submitPurchaseOrder);
router.post('/purchase-orders/:id/approve', ...write('procurement.approve'), approvePurchaseOrder);
router.post('/purchase-orders/:id/return', ...write('procurement.approve'), returnPurchaseOrder);
router.post('/purchase-orders/:id/cancel', ...write('procurement.manage'), cancelPurchaseOrder);
router.post('/purchase-orders/:id/close', ...write('procurement.manage'), closePurchaseOrder);

// Goods receipts against purchase orders
router.get('/grns', read([...INVENTORY_READ, ...PROCUREMENT_READ]), listGoodsReceipts);
router.get('/grns/:id', read([...INVENTORY_READ, ...PROCUREMENT_READ]), getGoodsReceipt);
router.post('/grns', ...write('inventory.receive'), createGoodsReceipt);
router.post('/grns/:id/cancel', ...write('procurement.manage'), cancelGoodsReceipt);

export default router;
