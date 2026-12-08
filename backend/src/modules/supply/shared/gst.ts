/** GST state codes and tax arithmetic for purchase documents. Pure functions, no database access. */

export const GST_RATES = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40] as const;

export const INDIAN_STATES: { code: string; name: string }[] = [
  { code: '01', name: 'Jammu and Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman and Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' }
];

const normalise = (value: string) => value.toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');

const ALIASES: Record<string, string> = {
  orissa: '21',
  pondicherry: '34',
  newdelhi: '07',
  nctofdelhi: '07',
  damananddiu: '26',
  dadraandnagarhaveli: '26',
  jandk: '01',
  andamanandnicobar: '35',
  uttaranchal: '05'
};

const BY_NAME = new Map<string, string>([
  ...INDIAN_STATES.map(s => [normalise(s.name), s.code] as [string, string]),
  ...Object.entries(ALIASES)
]);

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const isValidGstin = (value: unknown): value is string => typeof value === 'string' && GSTIN.test(value);

export const stateName = (code: string | undefined | null) => INDIAN_STATES.find(s => s.code === code)?.name;

/** State code from a GSTIN (its first two digits), a two-digit code, or a state name. */
export const resolveStateCode = (input: { gstin?: string | null; state?: string | null }): string | undefined => {
  const gstin = input.gstin?.trim().toUpperCase();
  if (gstin && isValidGstin(gstin) && stateName(gstin.slice(0, 2))) return gstin.slice(0, 2);
  const state = input.state?.trim();
  if (!state) return undefined;
  if (/^\d{2}$/.test(state)) return stateName(state) ? state : undefined;
  return BY_NAME.get(normalise(state));
};

/**
 * State code named somewhere in free text such as a postal address, or undefined. A GSTIN in the
 * text wins; otherwise the longest state name or alias found, so "Andhra Pradesh" is not read as
 * another "Pradesh". Only a suggestion: the user confirms the vendor state on the PO.
 */
export const stateFromText = (value: string | null | undefined): string | undefined => {
  if (!value) return undefined;
  const gstin = value.toUpperCase().match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/);
  if (gstin) {
    const code = resolveStateCode({ gstin: gstin[0] });
    if (code) return code;
  }
  const haystack = normalise(value);
  const words = new Set(value.toLowerCase().split(/[^a-z]+/));
  let best: { code: string; length: number } | undefined;
  for (const [name, code] of BY_NAME) {
    // Short names such as "goa" must stand as a word, not sit inside another one
    const found = name.length >= 4 ? haystack.includes(name) : words.has(name);
    if (found && (!best || name.length > best.length)) best = { code, length: name.length };
  }
  return best?.code;
};

export type TaxType = 'INTRA' | 'INTER';

/** Same state: CGST + SGST. Different states: IGST. */
export const taxTypeFor = (companyStateCode: string, vendorStateCode: string): TaxType =>
  companyStateCode === vendorStateCode ? 'INTRA' : 'INTER';

export const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export interface LineTax {
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export const lineTax = (quantity: number, rate: number, gstRate: number, taxType: TaxType): LineTax => {
  const taxableValue = round2(quantity * rate);
  const half = taxType === 'INTRA' ? round2((taxableValue * gstRate) / 200) : 0;
  const igst = taxType === 'INTER' ? round2((taxableValue * gstRate) / 100) : 0;
  return { taxableValue, cgst: half, sgst: half, igst, total: round2(taxableValue + half * 2 + igst) };
};

export interface DocumentTotals {
  subtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  taxTotal: number;
  grandTotal: number;
}

export const sumTaxes = (lines: LineTax[]): DocumentTotals => {
  const sum = (pick: (line: LineTax) => number) => round2(lines.reduce((acc, line) => acc + pick(line), 0));
  const subtotal = sum(l => l.taxableValue);
  const cgstTotal = sum(l => l.cgst);
  const sgstTotal = sum(l => l.sgst);
  const igstTotal = sum(l => l.igst);
  const taxTotal = round2(cgstTotal + sgstTotal + igstTotal);
  return { subtotal, cgstTotal, sgstTotal, igstTotal, taxTotal, grandTotal: round2(subtotal + taxTotal) };
};

/** Rate per unit including GST, for comparing quotes. */
export const landedRate = (rate: number, gstRate: number) => round2(rate * (1 + gstRate / 100));
