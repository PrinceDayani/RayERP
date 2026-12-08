import type {
  AdjustmentReason, MaterialRequestStatus, MovementType, PoStatus, RfqStatus, TaxType, TransferStatus
} from "@/lib/api/supplyAPI";

export const formatINR = (value?: number | null) =>
  (Number(value) || 0).toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const formatQty = (value?: number | null) =>
  (Number(value) || 0).toLocaleString("en-IN", { maximumFractionDigits: 3 });

export const formatRate = (value?: number | null) =>
  (Number(value) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** A stored date (ISO timestamp) as "7 Dec 2026". */
export const formatDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";

/** Today as YYYY-MM-DD in the browser's timezone, for date inputs. */
export const todayLocal = () => new Date().toLocaleDateString("en-CA");

/** A stored date as YYYY-MM-DD for a date input. */
export const toDateInput = (value?: string | null) => (value ? new Date(value).toLocaleDateString("en-CA") : "");

export const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Mirrors the API's GST split: same state CGST + SGST, otherwise IGST. */
export const lineTax = (quantity: number, rate: number, gstRate: number, taxType: TaxType) => {
  const taxableValue = round2(quantity * rate);
  const half = taxType === "INTRA" ? round2((taxableValue * gstRate) / 200) : 0;
  const igst = taxType === "INTER" ? round2((taxableValue * gstRate) / 100) : 0;
  return { taxableValue, cgst: half, sgst: half, igst, total: round2(taxableValue + half * 2 + igst) };
};

/** First two digits of a well-formed GSTIN, else undefined. */
export const gstinStateCode = (gstin: string) =>
  /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin.trim().toUpperCase()) ? gstin.trim().slice(0, 2) : undefined;

export const projectLabel = (project?: { name: string; jobNumber?: string } | null) =>
  project ? (project.jobNumber ? `${project.jobNumber} · ${project.name}` : project.name) : "";

export const vendorLabel = (vendor?: { name: string; company?: string } | null) =>
  vendor ? (vendor.company?.trim() ? `${vendor.company} (${vendor.name})` : vendor.name) : "";

export const storeLabel = (store?: { name: string; code: string } | null) => (store ? `${store.code} · ${store.name}` : "");

export const itemLabel = (item?: { code: string; name: string } | null) => (item ? `${item.code} · ${item.name}` : "");

export const PO_STATUS_LABELS: Record<PoStatus, string> = {
  draft: "Draft",
  submitted: "Awaiting approval",
  approved: "Approved",
  partially_received: "Partly received",
  received: "Received",
  closed: "Closed",
  cancelled: "Cancelled",
};

export const RFQ_STATUS_LABELS: Record<RfqStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  quoted: "Quoted",
  awarded: "Awarded",
  cancelled: "Cancelled",
};

export const MR_STATUS_LABELS: Record<MaterialRequestStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  fulfilled: "Fulfilled",
  cancelled: "Cancelled",
  received: "Received on site",
};

export const TRANSFER_STATUS_LABELS: Record<TransferStatus, string> = {
  in_transit: "In transit",
  received: "Received",
  cancelled: "Cancelled",
};

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  OPENING: "Opening",
  RECEIPT: "Receipt (GRN)",
  ISSUE: "Issue",
  TRANSFER_OUT: "Transfer out",
  TRANSFER_IN: "Transfer in",
  ADJUSTMENT: "Adjustment",
  RETURN: "Site return",
};

export const REASON_LABELS: Record<AdjustmentReason, string> = {
  physical_count: "Physical count",
  damage: "Damage",
  theft_loss: "Theft or loss",
  expiry: "Expiry",
  wastage: "Wastage",
  found: "Found",
  other: "Other",
};

/** Optional numeric form field: '' stays empty, anything else becomes a number. */
export const numberOrEmpty = (value: string): number | "" => (value === "" ? "" : Number(value));

export const isPositive = (value: number | "") => value !== "" && Number.isFinite(value) && value > 0;
