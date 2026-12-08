import type {
  DocumentType, EquipmentCategory, EquipmentLog, EquipmentStatus, OperatorRef, RateBasis, ServiceType
} from "@/lib/api/plantAPI";

export const formatINR = (value?: number | null) =>
  (Number(value) || 0).toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const formatNumber = (value?: number | null, digits = 2) =>
  (Number(value) || 0).toLocaleString("en-IN", { maximumFractionDigits: digits });

/** A YYYY-MM-DD day as "7 Dec 2026", without shifting it through the browser's timezone. */
export const formatDay = (day?: string | null) =>
  day ? new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—";

export const formatMonth = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });

/** Today as YYYY-MM-DD in the browser's timezone. */
export const todayLocal = () => new Date().toLocaleDateString("en-CA");
export const monthStartLocal = () => `${todayLocal().slice(0, 7)}-01`;

/** Whole days from today (browser timezone) to a YYYY-MM-DD day; negative once it has passed. */
export const daysUntil = (day: string) =>
  Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${todayLocal()}T00:00:00Z`)) / 86400000);

export const CATEGORY_LABELS: Record<EquipmentCategory, string> = {
  excavator: "Excavator",
  loader: "Loader",
  crane: "Crane",
  roller: "Roller",
  "concrete-mixer": "Concrete mixer",
  "batching-plant": "Batching plant",
  "transit-mixer": "Transit mixer",
  tipper: "Tipper",
  "dg-set": "DG set",
  compressor: "Compressor",
  other: "Other",
};

export const STATUS_LABELS: Record<EquipmentStatus, string> = {
  available: "Available",
  deployed: "Deployed",
  "under-maintenance": "Under maintenance",
  breakdown: "Breakdown",
  disposed: "Disposed",
};

export const DOCUMENT_LABELS: Record<DocumentType, string> = {
  insurance: "Insurance",
  fitness: "Fitness certificate",
  puc: "PUC certificate",
  permit: "Permit",
};

export const SERVICE_LABELS: Record<ServiceType, string> = {
  preventive: "Preventive",
  repair: "Repair",
  breakdown: "Breakdown repair",
  inspection: "Inspection",
  other: "Other",
};

export const RATE_LABELS: Record<RateBasis, string> = { hour: "per hour", day: "per day", month: "per month" };
export const UNIT_LABELS: Record<RateBasis, string> = { hour: "hours", day: "days", month: "months" };

export const meterUnit = (meterType?: string) => (meterType === "km" ? "km" : "h");

export const operatorLabel = (employee?: OperatorRef | null) =>
  employee ? `${employee.firstName}${employee.lastName ? ` ${employee.lastName}` : ""} (${employee.employeeId})` : "";

export const logOperator = (log: EquipmentLog) => operatorLabel(log.operator?.employee) || log.operator?.name || "—";

/** Optional numeric form field: '' stays empty, anything else becomes a number. */
export const toNumberField = (value: string): number | "" => (value === "" ? "" : Number(value));
