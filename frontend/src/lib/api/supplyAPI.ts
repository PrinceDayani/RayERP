import api from './api';
import { withCsrf } from './csrf';

// Client for the stores and procurement API mounted at /api/supply (backend/src/modules/supply/supplyRoutes.ts).

// ---- Shared references ----

export interface UserRef { _id: string; name: string; email?: string }
export interface ProjectRef { _id: string; name: string; jobNumber?: string; status?: string }
export interface VendorRef { _id: string; name: string; company?: string }
export interface LocationRef { _id: string; name: string; code?: string; type?: string }
export interface StoreRef { _id: string; name: string; code: string; address?: string; project?: string | null; storekeeper?: string | null }
export interface ItemRef { _id: string; code: string; name: string; unit: string; gstRate?: number }

export interface Pagination { page: number; limit: number; total: number; pages: number }
export interface Page<T> { items: T[]; pagination: Pagination }

export type DocStatus = 'posted' | 'cancelled';

// ---- Reference data and summary ----

export interface StateOption { code: string; name: string }
export interface CompanyTaxState { stateCode: string; state: string; gstin: string }

export interface ReferenceData {
  units: string[];
  gstRates: number[];
  states: StateOption[];
  adjustmentReasons: AdjustmentReason[];
  company: CompanyTaxState;
}

/** Each block is present only when the user may see it. */
export interface SupplySummary {
  items?: number;
  stores?: number;
  stockValue?: number;
  belowReorder?: number;
  transfersInTransit?: number;
  materialRequestsPending?: number;
  materialRequestsApproved?: number;
  rfqsOpen?: number;
  posAwaitingApproval?: number;
  posAwaitingReceipt?: number;
}

// ---- Items and stores ----

export interface InventoryItem {
  _id: string;
  code: string;
  name: string;
  unit: string;
  category?: string;
  hsnCode?: string;
  gstRate: number;
  reorderLevel: number;
  description?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ItemInput {
  code: string;
  name: string;
  unit: string;
  category?: string;
  hsnCode?: string;
  gstRate?: number;
  reorderLevel?: number;
  description?: string;
  active?: boolean;
}

export interface InventoryStore {
  _id: string;
  name: string;
  code: string;
  project?: ProjectRef | null;
  location?: LocationRef | null;
  storekeeper?: UserRef | null;
  address?: string;
  active: boolean;
  stockValue?: number;
  itemsInStock?: number;
  createdAt: string;
  updatedAt: string;
}

/** Empty strings clear project, location or storekeeper. */
export interface StoreInput {
  name: string;
  code: string;
  project?: string;
  location?: string;
  storekeeper?: string;
  address?: string;
  active?: boolean;
}

// ---- Stock ----

export const MOVEMENT_TYPES = ['OPENING', 'RECEIPT', 'ISSUE', 'TRANSFER_OUT', 'TRANSFER_IN', 'ADJUSTMENT', 'RETURN'] as const;
export type MovementType = typeof MOVEMENT_TYPES[number];

export type AdjustmentReason = 'physical_count' | 'damage' | 'theft_loss' | 'expiry' | 'wastage' | 'found' | 'other';

export interface StockSummaryRow {
  _id: string;
  quantity: number;
  value: number;
  avgCost: number;
  lastMovementAt?: string;
  belowReorder: boolean;
  item: { _id: string; code: string; name: string; unit: string; category?: string; reorderLevel: number };
  store: { _id: string; name: string; code: string };
}

export interface StockSummary {
  rows: StockSummaryRow[];
  totals: { value: number; belowReorder: number };
  pagination: Pagination;
}

export interface StockMovement {
  _id: string;
  store: { _id: string; name: string; code: string };
  item: string;
  type: MovementType;
  date: string;
  quantity: number;
  rate: number;
  value: number;
  balanceQty: number;
  balanceValue: number;
  seq: number;
  project?: ProjectRef | null;
  boqItem?: string;
  activity?: string;
  sourceType: 'GRN' | 'ISSUE' | 'RETURN' | 'TRANSFER' | 'ADJUSTMENT' | 'OPENING';
  sourceId: string;
  sourceNumber: string;
  reversalOf?: string | null;
  remarks?: string;
  createdBy?: { _id: string; name: string };
  createdAt: string;
}

export interface ItemBalance {
  _id: string;
  store: { _id: string; name: string; code: string };
  quantity: number;
  value: number;
  avgCost: number;
}

export interface ItemLedger {
  rows: StockMovement[];
  item: { _id: string; code: string; name: string; unit: string; reorderLevel: number } | null;
  balances: ItemBalance[];
  pagination: Pagination;
}

interface CancelInfo {
  status: DocStatus;
  cancelledBy?: UserRef | null;
  cancelledAt?: string;
  cancelReason?: string;
  journalEntry?: string | null;
  reversalJournalEntry?: string | null;
  createdBy?: UserRef;
  createdAt: string;
}

export interface StockAdjustment extends CancelInfo {
  _id: string;
  adjustmentNumber: string;
  kind: 'OPENING' | 'ADJUSTMENT';
  store: StoreRef;
  date: string;
  reason?: AdjustmentReason;
  remarks?: string;
  lines: { _id: string; item: ItemRef; direction: 'in' | 'out'; quantity: number; rate: number; value: number }[];
  totalIn: number;
  totalOut: number;
}

export interface OpeningInput {
  store: string;
  date?: string;
  remarks?: string;
  lines: { item: string; quantity: number; rate: number }[];
}

export interface AdjustmentInput {
  store: string;
  date?: string;
  reason: AdjustmentReason;
  remarks: string;
  /** rate applies to gains; leave it out to use the store's average cost. */
  lines: { item: string; direction: 'in' | 'out'; quantity: number; rate?: number }[];
}

export interface MaterialIssue extends CancelInfo {
  _id: string;
  issueNumber: string;
  kind: 'ISSUE' | 'RETURN';
  store: StoreRef;
  project: ProjectRef;
  date: string;
  issuedTo?: string;
  remarks?: string;
  lines: { _id: string; item: ItemRef; quantity: number; rate: number; value: number; boqItem?: string; activity?: string }[];
  totalValue: number;
}

export interface IssueInput {
  store: string;
  project: string;
  date?: string;
  issuedTo?: string;
  remarks?: string;
  lines: { item: string; quantity: number; boqItem?: string; activity?: string }[];
}

export interface ReturnInput {
  store: string;
  project: string;
  date?: string;
  issuedTo?: string;
  remarks?: string;
  lines: { item: string; quantity: number }[];
}

export type TransferStatus = 'in_transit' | 'received' | 'cancelled';

export interface StockTransfer {
  _id: string;
  transferNumber: string;
  fromStore: StoreRef;
  toStore: StoreRef;
  dispatchDate: string;
  receivedDate?: string;
  vehicleNo?: string;
  remarks?: string;
  lines: { _id: string; item: ItemRef; quantity: number; rate: number; value: number }[];
  totalValue: number;
  status: TransferStatus;
  receivedBy?: UserRef | null;
  cancelledBy?: UserRef | null;
  cancelledAt?: string;
  cancelReason?: string;
  createdBy?: UserRef;
  createdAt: string;
}

export interface TransferInput {
  fromStore: string;
  toStore: string;
  dispatchDate?: string;
  vehicleNo?: string;
  remarks?: string;
  lines: { item: string; quantity: number }[];
}

// ---- Material requests ----

export const MR_STATUSES = ['pending', 'approved', 'rejected', 'fulfilled', 'cancelled', 'received'] as const;
export type MaterialRequestStatus = typeof MR_STATUSES[number];
export type MaterialRequestPriority = 'normal' | 'urgent';

export interface MaterialRequest {
  _id: string;
  requestedBy: UserRef;
  project?: ProjectRef | null;
  items: { name: string; quantity: number; unit?: string }[];
  neededBy?: string;
  priority: MaterialRequestPriority;
  notes?: string;
  status: MaterialRequestStatus;
  decidedBy?: { _id: string; name: string } | null;
  decidedAt?: string;
  decisionNote?: string;
  receivedAt?: string;
  receivedNote?: string;
  createdAt: string;
  /** RFQs (not cancelled) sourcing lines of this request; list only. */
  rfqs?: { _id: string; rfqNumber: string; status: RfqStatus; mrLines: number[] }[];
}

export interface MaterialRequestInput {
  project?: string;
  items: { name: string; quantity: number; unit?: string }[];
  neededBy?: string;
  priority?: MaterialRequestPriority;
  notes?: string;
}

export type MaterialRequestAction = 'approve' | 'reject' | 'fulfil';

// ---- RFQs ----

export const RFQ_STATUSES = ['draft', 'sent', 'quoted', 'awarded', 'cancelled'] as const;
export type RfqStatus = typeof RFQ_STATUSES[number];

export interface RfqListRow {
  _id: string;
  rfqNumber: string;
  title?: string;
  project?: ProjectRef | null;
  deliveryStore?: { _id: string; name: string; code: string } | null;
  requiredBy?: string | null;
  status: RfqStatus;
  awardedVendor?: VendorRef | null;
  purchaseOrder?: { _id: string; poNumber: string; status: PoStatus } | null;
  createdAt: string;
  lineCount: number;
  vendorCount: number;
  quoteCount: number;
}

export interface RfqLine {
  _id: string;
  item: ItemRef;
  quantity: number;
  materialRequest?: { _id: string; items: { name: string; quantity: number; unit?: string }[]; status: MaterialRequestStatus; createdAt: string } | null;
  mrLine?: number;
  remarks?: string;
}

export interface VendorQuote {
  _id: string;
  vendor: VendorRef;
  lines: { line: string; rate: number; gstRate: number }[];
  deliveryDays?: number;
  paymentTerms?: string;
  validUntil?: string;
  remarks?: string;
  recordedBy?: { _id: string; name: string };
  recordedAt: string;
}

export interface ComparisonCell {
  vendorId: string;
  rate: number;
  gstRate: number;
  landedRate: number;
  amount: number;
  landedAmount: number;
  lowest: boolean;
}

export interface QuoteComparison {
  lines: { lineId: string; cells: ComparisonCell[]; lowestVendorId?: string }[];
  vendors: { vendorId: string; basicTotal: number; landedTotal: number; quotedLines: number; complete: boolean; lowest: boolean }[];
  lowestCompleteVendorId?: string;
}

export interface Rfq {
  _id: string;
  rfqNumber: string;
  title?: string;
  project?: ProjectRef | null;
  deliveryStore?: { _id: string; name: string; code: string } | null;
  requiredBy?: string | null;
  terms?: string;
  lines: RfqLine[];
  vendors: VendorRef[];
  quotes: VendorQuote[];
  status: RfqStatus;
  sentAt?: string;
  awardedVendor?: VendorRef | null;
  awardedAt?: string;
  purchaseOrder?: { _id: string; poNumber: string; status: PoStatus } | null;
  createdBy?: UserRef;
  createdAt: string;
  comparison: QuoteComparison;
}

export interface RfqInput {
  title?: string;
  project?: string;
  deliveryStore?: string;
  requiredBy?: string;
  terms?: string;
  vendors?: string[];
  lines?: { item: string; quantity: number; materialRequest?: string; mrLine?: number; remarks?: string }[];
}

export interface QuoteInput {
  vendor: string;
  lines: { line: string; rate: number; gstRate: number }[];
  deliveryDays?: number | '';
  paymentTerms?: string;
  validUntil?: string;
  remarks?: string;
}

export interface VendorTaxInput {
  vendorGstin?: string;
  vendorState?: string;
}

export interface AwardInput extends VendorTaxInput {
  vendor: string;
  deliveryStore?: string;
  expectedDelivery?: string;
  paymentTerms?: string;
}

// ---- Purchase orders ----

export const PO_STATUSES = ['draft', 'submitted', 'approved', 'partially_received', 'received', 'closed', 'cancelled'] as const;
export type PoStatus = typeof PO_STATUSES[number];
export type TaxType = 'INTRA' | 'INTER';

export interface PoLine {
  _id: string;
  item: ItemRef;
  description: string;
  unit: string;
  hsnCode?: string;
  quantity: number;
  rate: number;
  gstRate: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
  receivedQty: number;
  rejectedQty: number;
  rfqLine?: string;
  materialRequest?: string;
}

export interface PurchaseOrder {
  _id: string;
  poNumber: string;
  poDate: string;
  vendor: VendorRef;
  vendorName: string;
  vendorGstin?: string;
  vendorState: string;
  vendorStateCode: string;
  companyStateCode: string;
  taxType: TaxType;
  project?: ProjectRef | null;
  deliveryStore: StoreRef;
  expectedDelivery?: string;
  rfq?: { _id: string; rfqNumber: string } | null;
  lines: PoLine[];
  subtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  taxTotal: number;
  grandTotal: number;
  paymentTerms?: string;
  terms?: string;
  notes?: string;
  status: PoStatus;
  submittedBy?: UserRef | null;
  submittedAt?: string;
  approvedBy?: UserRef | null;
  approvedAt?: string;
  returnNote?: string;
  closedBy?: UserRef | null;
  closedAt?: string;
  cancelledBy?: UserRef | null;
  cancelledAt?: string;
  cancelReason?: string;
  createdBy?: UserRef;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyIdentity {
  name: string;
  legalName: string;
  address: { line1?: string; line2?: string; city?: string; state?: string; postalCode?: string; country?: string };
  gstin: string;
  phone: string;
  email: string;
}

export interface PurchaseOrderDetail extends PurchaseOrder {
  grns: { _id: string; grnNumber: string; receiptDate: string; status: DocStatus; grandTotal: number }[];
  company: CompanyIdentity;
}

export interface PoInput extends VendorTaxInput {
  vendor: string;
  deliveryStore: string;
  project?: string;
  poDate?: string;
  expectedDelivery?: string;
  paymentTerms?: string;
  terms?: string;
  notes?: string;
  /** rfqLine is kept on edit only for lines the PO already carried from its RFQ. */
  lines: { item: string; quantity: number; rate: number; gstRate?: number; rfqLine?: string }[];
}

export interface VendorTaxProfile {
  vendorGstin: string;
  vendorState: string;
  source: 'previous_po' | 'contact_address' | 'none';
  company: CompanyTaxState;
}

export interface PendingPurchaseOrder {
  _id: string;
  poNumber: string;
  poDate: string;
  vendorName: string;
  project?: ProjectRef | null;
  deliveryStore: { _id: string; name: string; code: string };
  expectedDelivery?: string;
  status: PoStatus;
  grandTotal: number;
  createdBy?: { _id: string; name: string };
  submittedAt?: string;
  overdue: boolean;
  lines: { _id: string; item: ItemRef; unit: string; quantity: number; receivedQty: number; pendingQty: number; pendingValue: number }[];
}

// ---- Goods receipts ----

export interface GoodsReceiptLine {
  _id: string;
  poLine: string;
  item: ItemRef;
  receivedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  rejectionReason?: string;
  rate: number;
  gstRate: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export interface GoodsReceipt extends CancelInfo {
  _id: string;
  grnNumber: string;
  purchaseOrder: string | { _id: string; poNumber: string; vendorName: string };
  poNumber: string;
  vendor: VendorRef;
  store: { _id: string; name: string; code: string };
  project?: ProjectRef | null;
  receiptDate: string;
  vendorInvoiceNo?: string;
  vendorInvoiceDate?: string;
  challanNo?: string;
  vehicleNo?: string;
  remarks?: string;
  taxType: TaxType;
  lines: GoodsReceiptLine[];
  subtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  taxTotal: number;
  grandTotal: number;
}

export interface GrnInput {
  purchaseOrder: string;
  receiptDate?: string;
  vendorInvoiceNo?: string;
  vendorInvoiceDate?: string;
  challanNo?: string;
  vehicleNo?: string;
  remarks?: string;
  lines: { poLine: string; receivedQty: number; acceptedQty: number; rejectionReason?: string }[];
}

// ---- Reconciliation ----

export interface BoqItemOption {
  boqId: string;
  boqVersion: number;
  boqStatus: string;
  boqItemId: string;
  itemCode: string;
  description: string;
  unit: string;
  category?: string;
  executedQty: number;
  plannedQty: number;
}

export interface MaterialNorm {
  _id: string;
  project: string;
  boq: string;
  boqItem: string;
  components: { item: ItemRef; qtyPerUnit: number }[];
  createdAt: string;
  updatedAt: string;
}

export interface NormInput {
  project: string;
  boqItem: string;
  components: { item: string; qtyPerUnit: number }[];
}

export interface ReconciliationRow {
  itemId: string;
  item: { _id: string; code: string; name: string; unit: string } | null;
  issuedQty: number;
  issuedValue: number;
  expectedQty: number | null;
  plannedQty: number | null;
  varianceQty: number | null;
  variancePct: number | null;
  sources: {
    boqItemId: string;
    itemCode: string;
    description: string;
    unit: string;
    executedQty: number;
    plannedQty: number;
    qtyPerUnit: number;
    expectedQty: number;
  }[];
}

export interface Reconciliation {
  normCount: number;
  rows: ReconciliationRow[];
}

// ---- Transport ----

type Query = Record<string, string | number | boolean | undefined>;

const BASE = '/supply';

const clean = (params: Query = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== 'all'));

const withPages = (p: { page: number; limit: number; total: number }): Pagination => ({
  ...p,
  pages: Math.max(1, Math.ceil(p.total / Math.max(1, p.limit))),
});

const getPage = <T>(url: string, params?: Query) =>
  api.get(`${BASE}${url}`, { params: clean(params) })
    .then(r => ({ items: r.data.data as T[], pagination: withPages(r.data.pagination) }) as Page<T>);
const getData = <T>(url: string, params?: Query) =>
  api.get(`${BASE}${url}`, { params: clean(params) }).then(r => r.data.data as T);
const post = <T>(url: string, body: unknown = {}) =>
  withCsrf(headers => api.post(`${BASE}${url}`, body, { headers })).then(r => r.data.data as T);
const put = <T>(url: string, body: unknown) =>
  withCsrf(headers => api.put(`${BASE}${url}`, body, { headers })).then(r => r.data.data as T);
const del = (url: string) =>
  withCsrf(headers => api.delete(`${BASE}${url}`, { headers })).then(r => r.data as { success: boolean; message?: string });

export const supplyAPI = {
  // Landing and reference data
  summary: () => getData<SupplySummary>('/summary'),
  reference: () => getData<ReferenceData>('/reference'),

  // Pickers
  projects: (q?: string) => getData<ProjectRef[]>('/lookups/projects', { q }),
  vendors: (q?: string) => getData<VendorRef[]>('/lookups/vendors', { q }),
  users: (q?: string) => getData<UserRef[]>('/lookups/users', { q }),
  locations: () => getData<LocationRef[]>('/lookups/locations'),
  boqItems: (project: string) => getData<BoqItemOption[]>('/lookups/boq-items', { project }),

  // Item master
  listItems: (params?: { q?: string; category?: string; active?: 'true' | 'false'; page?: number; limit?: number }) =>
    getPage<InventoryItem>('/items', params),
  itemCategories: () => getData<string[]>('/items/categories'),
  getItem: (id: string) => getData<InventoryItem>(`/items/${id}`),
  createItem: (input: ItemInput) => post<InventoryItem>('/items', input),
  updateItem: (id: string, input: Partial<ItemInput>) => put<InventoryItem>(`/items/${id}`, input),
  deleteItem: (id: string) => del(`/items/${id}`),

  // Stores
  listStores: (params?: { q?: string; active?: 'true'; project?: string; page?: number; limit?: number }) =>
    getPage<InventoryStore>('/stores', params),
  getStore: (id: string) => getData<InventoryStore>(`/stores/${id}`),
  createStore: (input: StoreInput) => post<InventoryStore>('/stores', input),
  updateStore: (id: string, input: Partial<StoreInput>) => put<InventoryStore>(`/stores/${id}`, input),
  deleteStore: (id: string) => del(`/stores/${id}`),

  // Opening stock and adjustments
  postOpening: (input: OpeningInput) => post<StockAdjustment>('/stock/opening', input),
  listAdjustments: (params?: { kind?: 'OPENING' | 'ADJUSTMENT'; store?: string; page?: number; limit?: number }) =>
    getPage<StockAdjustment>('/stock/adjustments', params),
  getAdjustment: (id: string) => getData<StockAdjustment>(`/stock/adjustments/${id}`),
  createAdjustment: (input: AdjustmentInput) => post<StockAdjustment>('/stock/adjustments', input),
  cancelAdjustment: (id: string, reason: string) => post<StockAdjustment>(`/stock/adjustments/${id}/cancel`, { reason }),

  // Issues and site returns
  listIssues: (params?: { kind?: 'ISSUE' | 'RETURN'; project?: string; store?: string; page?: number; limit?: number }) =>
    getPage<MaterialIssue>('/stock/issues', params),
  getIssue: (id: string) => getData<MaterialIssue>(`/stock/issues/${id}`),
  createIssue: (input: IssueInput) => post<MaterialIssue>('/stock/issues', input),
  createReturn: (input: ReturnInput) => post<MaterialIssue>('/stock/returns', input),
  cancelIssue: (id: string, reason: string) => post<MaterialIssue>(`/stock/issues/${id}/cancel`, { reason }),

  // Transfers
  listTransfers: (params?: { status?: TransferStatus; store?: string; page?: number; limit?: number }) =>
    getPage<StockTransfer>('/stock/transfers', params),
  getTransfer: (id: string) => getData<StockTransfer>(`/stock/transfers/${id}`),
  createTransfer: (input: TransferInput) => post<StockTransfer>('/stock/transfers', input),
  receiveTransfer: (id: string, receivedDate?: string) => post<StockTransfer>(`/stock/transfers/${id}/receive`, { receivedDate }),
  cancelTransfer: (id: string, reason: string) => post<StockTransfer>(`/stock/transfers/${id}/cancel`, { reason }),

  // Reports
  stockSummary: (params?: { store?: string; q?: string; category?: string; belowReorder?: boolean; includeZero?: boolean; page?: number; limit?: number }) =>
    api.get(`${BASE}/reports/stock-summary`, { params: clean(params) }).then(r => ({
      rows: r.data.data as StockSummaryRow[],
      totals: r.data.totals as StockSummary['totals'],
      pagination: withPages(r.data.pagination),
    }) as StockSummary),
  itemLedger: (params: { item: string; store?: string; type?: MovementType; from?: string; to?: string; page?: number; limit?: number }) =>
    api.get(`${BASE}/reports/item-ledger`, { params: clean(params) }).then(r => ({
      rows: r.data.data as StockMovement[],
      item: r.data.item as ItemLedger['item'],
      balances: r.data.balances as ItemBalance[],
      pagination: withPages(r.data.pagination),
    }) as ItemLedger),
  pendingPurchaseOrders: (params?: { type?: 'approval' | 'receipt'; store?: string; page?: number; limit?: number }) =>
    getPage<PendingPurchaseOrder>('/reports/pending-pos', params),
  reconciliation: (project: string) => getData<Reconciliation>('/reports/reconciliation', { project }),

  // Material norms
  listNorms: (project: string) => getData<MaterialNorm[]>('/norms', { project }),
  saveNorm: (input: NormInput) => put<MaterialNorm>('/norms', input),
  deleteNorm: (id: string) => del(`/norms/${id}`),

  // Material requests
  listMaterialRequests: (params?: { status?: MaterialRequestStatus; priority?: MaterialRequestPriority; project?: string; q?: string; page?: number; limit?: number }) =>
    getPage<MaterialRequest>('/material-requests', params),
  getMaterialRequest: (id: string) => getData<MaterialRequest>(`/material-requests/${id}`),
  createMaterialRequest: (input: MaterialRequestInput) => post<MaterialRequest>('/material-requests', input),
  decideMaterialRequest: (id: string, action: MaterialRequestAction, note?: string) =>
    put<MaterialRequest>(`/material-requests/${id}/decision`, { action, note }),

  // RFQs and quotes
  listRfqs: (params?: { status?: RfqStatus; project?: string; q?: string; page?: number; limit?: number }) =>
    getPage<RfqListRow>('/rfqs', params),
  getRfq: (id: string) => getData<Rfq>(`/rfqs/${id}`),
  createRfq: (input: RfqInput) => post<Rfq>('/rfqs', input),
  updateRfq: (id: string, input: RfqInput) => put<Rfq>(`/rfqs/${id}`, input),
  sendRfq: (id: string) => post<Rfq>(`/rfqs/${id}/send`),
  recordQuote: (id: string, input: QuoteInput) => post<Rfq>(`/rfqs/${id}/quotes`, input),
  deleteQuote: (id: string, quoteId: string) => del(`/rfqs/${id}/quotes/${quoteId}`),
  awardRfq: (id: string, input: AwardInput) => post<{ rfq: Rfq; purchaseOrder: PurchaseOrder }>(`/rfqs/${id}/award`, input),
  cancelRfq: (id: string) => post<Rfq>(`/rfqs/${id}/cancel`),

  // Purchase orders
  listPurchaseOrders: (params?: { status?: string; vendor?: string; project?: string; store?: string; q?: string; page?: number; limit?: number }) =>
    getPage<PurchaseOrder>('/purchase-orders', params),
  getPurchaseOrder: (id: string) => getData<PurchaseOrderDetail>(`/purchase-orders/${id}`),
  vendorTaxProfile: (vendorId: string) => getData<VendorTaxProfile>(`/vendors/${vendorId}/tax-profile`),
  createPurchaseOrder: (input: PoInput) => post<PurchaseOrder>('/purchase-orders', input),
  updatePurchaseOrder: (id: string, input: PoInput) => put<PurchaseOrder>(`/purchase-orders/${id}`, input),
  submitPurchaseOrder: (id: string) => post<PurchaseOrder>(`/purchase-orders/${id}/submit`),
  approvePurchaseOrder: (id: string) => post<PurchaseOrder>(`/purchase-orders/${id}/approve`),
  returnPurchaseOrder: (id: string, note: string) => post<PurchaseOrder>(`/purchase-orders/${id}/return`, { note }),
  cancelPurchaseOrder: (id: string, reason: string) => post<PurchaseOrder>(`/purchase-orders/${id}/cancel`, { reason }),
  closePurchaseOrder: (id: string) => post<PurchaseOrder>(`/purchase-orders/${id}/close`),

  // Goods receipts
  listGoodsReceipts: (params?: { purchaseOrder?: string; store?: string; vendor?: string; status?: DocStatus; page?: number; limit?: number }) =>
    getPage<GoodsReceipt>('/grns', params),
  getGoodsReceipt: (id: string) => getData<GoodsReceipt>(`/grns/${id}`),
  createGoodsReceipt: (input: GrnInput) => post<GoodsReceipt>('/grns', input),
  cancelGoodsReceipt: (id: string, reason: string) => post<GoodsReceipt>(`/grns/${id}/cancel`, { reason }),
};

export const supplyError = (error: unknown, fallback: string): string =>
  (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;
