export const formatINR = (value?: number | null) =>
  (Number(value) || 0).toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const formatQty = (value?: number | null, digits = 3) =>
  (Number(value) || 0).toLocaleString("en-IN", { maximumFractionDigits: digits });

export const formatPercent = (value?: number | null) => `${(Number(value) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}%`;

/** A stored date (ISO) as "7 Dec 2026", read in UTC so a YYYY-MM-DD day does not shift. */
export const formatDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—";

/** A stored date (ISO) as the YYYY-MM-DD an <input type="date"> takes. */
export const toDayInput = (value?: string | null) => (value ? value.slice(0, 10) : "");

/** Today as YYYY-MM-DD in the browser's timezone. */
export const todayLocal = () => new Date().toLocaleDateString("en-CA");
export const monthStartLocal = () => `${todayLocal().slice(0, 7)}-01`;
export const currentMonth = () => todayLocal().slice(0, 7);

/** Optional numeric form field: '' stays empty, anything else becomes a number. */
export const toNumberField = (value: string): number | "" => (value === "" ? "" : Number(value));

export const refName = (value: unknown, key = "name"): string =>
  value && typeof value === "object" ? String((value as Record<string, unknown>)[key] ?? "") : "";

export const refId = (value: unknown): string =>
  value && typeof value === "object" ? String((value as { _id?: string })._id ?? "") : String(value ?? "");

export const MEASUREMENT_STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  submitted: "Submitted",
  verified: "Verified",
  rejected: "Rejected",
};

export const TRADE_LABELS: Record<string, string> = {
  mason: "Mason",
  carpenter: "Carpenter",
  "bar-bender": "Bar bender",
  helper: "Helper",
  operator: "Operator",
  other: "Other",
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  "bank-transfer": "Bank transfer",
  cheque: "Cheque",
  cash: "Cash",
  upi: "UPI",
  other: "Other",
};

export const INDIAN_STATE_OPTIONS: { code: string; name: string }[] = [
  { code: "01", name: "Jammu and Kashmir" }, { code: "02", name: "Himachal Pradesh" }, { code: "03", name: "Punjab" },
  { code: "04", name: "Chandigarh" }, { code: "05", name: "Uttarakhand" }, { code: "06", name: "Haryana" },
  { code: "07", name: "Delhi" }, { code: "08", name: "Rajasthan" }, { code: "09", name: "Uttar Pradesh" },
  { code: "10", name: "Bihar" }, { code: "11", name: "Sikkim" }, { code: "12", name: "Arunachal Pradesh" },
  { code: "13", name: "Nagaland" }, { code: "14", name: "Manipur" }, { code: "15", name: "Mizoram" },
  { code: "16", name: "Tripura" }, { code: "17", name: "Meghalaya" }, { code: "18", name: "Assam" },
  { code: "19", name: "West Bengal" }, { code: "20", name: "Jharkhand" }, { code: "21", name: "Odisha" },
  { code: "22", name: "Chhattisgarh" }, { code: "23", name: "Madhya Pradesh" }, { code: "24", name: "Gujarat" },
  { code: "26", name: "Dadra and Nagar Haveli and Daman and Diu" }, { code: "27", name: "Maharashtra" },
  { code: "29", name: "Karnataka" }, { code: "30", name: "Goa" }, { code: "31", name: "Lakshadweep" },
  { code: "32", name: "Kerala" }, { code: "33", name: "Tamil Nadu" }, { code: "34", name: "Puducherry" },
  { code: "35", name: "Andaman and Nicobar Islands" }, { code: "36", name: "Telangana" }, { code: "37", name: "Andhra Pradesh" },
  { code: "38", name: "Ladakh" },
];

export const stateLabel = (code?: string | null) => INDIAN_STATE_OPTIONS.find(s => s.code === code)?.name ?? "";
