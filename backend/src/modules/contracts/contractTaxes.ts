import { getOrganizationSettings } from '../organization/profile/profileService';
import { INDIAN_STATES, isValidGstin, resolveStateCode, stateName } from '../supply/shared/gst';
import { badRequest, round2, text } from './contractsHelpers';

export type GstType = 'INTRA' | 'INTER';

export interface GstSplit {
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

/** CGST + SGST (half the rate each) within a state, IGST across states. */
export const splitGst = (taxable: number, rate: number, type: GstType): GstSplit => {
  if (!(taxable > 0) || !(rate > 0)) return { cgst: 0, sgst: 0, igst: 0, total: 0 };
  if (type === 'INTRA') {
    const half = round2((taxable * rate) / 200);
    return { cgst: half, sgst: half, igst: 0, total: round2(half * 2) };
  }
  const igst = round2((taxable * rate) / 100);
  return { cgst: 0, sgst: 0, igst, total: igst };
};

/** The company's GST state from the organisation profile: its GSTIN, else its address state. */
export const companyStateCode = async (): Promise<string | undefined> => {
  const settings = await getOrganizationSettings();
  return resolveStateCode({ gstin: settings.gstin, state: settings.address?.state });
};

const normalise = (value: string) => value.toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');

/**
 * Best-effort state code from a free-text postal address (a Contact stores only that): the
 * longest Indian state name found in it. Undefined when none is found.
 */
export const stateFromAddress = (address?: string | null): string | undefined => {
  if (!address) return undefined;
  const haystack = normalise(address);
  const words = new Set(address.toLowerCase().split(/[^a-z]+/));
  let best: { code: string; length: number } | undefined;
  for (const state of INDIAN_STATES) {
    const needle = normalise(state.name);
    // A short name such as "goa" must stand as a word, not sit inside another one
    const found = needle.length >= 4 ? haystack.includes(needle) : words.has(needle);
    if (found && (!best || needle.length > best.length)) best = { code: state.code, length: needle.length };
  }
  return best?.code;
};

/** CGST/SGST when both states are known and equal, IGST when both are known and differ, else the fallback. */
export const gstTypeFor = (companyCode: string | undefined, partyCode: string | undefined, fallback: GstType = 'INTRA'): GstType =>
  companyCode && partyCode ? (companyCode === partyCode ? 'INTRA' : 'INTER') : fallback;

/** Validates an optional GSTIN and a state code (two digits); the GSTIN's state wins when both are given. */
export const partyTaxIdentity = (gstinValue: unknown, stateValue: unknown, label: string) => {
  const gstin = text(gstinValue, `${label} GSTIN`, 15)?.toUpperCase();
  if (gstin && !isValidGstin(gstin)) throw badRequest(`${label} GSTIN must be a valid 15-character GSTIN`);
  const state = text(stateValue, `${label} state`, 60);
  const stateCode = resolveStateCode({ gstin, state });
  if (state && !stateCode) throw badRequest(`${label} state is not a recognised Indian state or state code`);
  return { gstin, stateCode };
};

export { stateName };
