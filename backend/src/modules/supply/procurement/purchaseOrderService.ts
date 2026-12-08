import { Types } from 'mongoose';
import Contact from '../../../models/Contact';
import { getOrganizationSettings } from '../../organization/profile/profileService';
import { IInventoryItem } from '../items/InventoryItem';
import { IPurchaseOrder, PoStatus } from './PurchaseOrder';
import { GST_RATES, isValidGstin, lineTax, resolveStateCode, stateName, sumTaxes, TaxType } from '../shared/gst';
import { badRequest, lineArray, objectId, optionalObjectId, positiveNumber, text } from '../shared/http';
import { roundQty } from '../stock/valuation';

/** The company's GST state, from its GSTIN or address in the organisation profile. */
export const companyTaxState = async () => {
  const settings = await getOrganizationSettings();
  const code = resolveStateCode({ gstin: settings.gstin, state: settings.address?.state });
  return { code, name: code ? stateName(code)! : undefined, gstin: settings.gstin || '' };
};

export const requireCompanyStateCode = async (): Promise<string> => {
  const { code } = await companyTaxState();
  if (!code) throw badRequest('Set the company GSTIN or state in Organization > Profile before raising purchase orders');
  return code;
};

/** Vendor GSTIN and state from the request; the state code decides CGST + SGST versus IGST. */
export const readVendorTax = (body: any) => {
  const gstin = text(body.vendorGstin, 'vendorGstin', 15)?.toUpperCase();
  if (gstin && !isValidGstin(gstin)) throw badRequest('vendorGstin must be a valid 15-character GSTIN');
  const state = text(body.vendorState, 'vendorState', 80);
  const fromGstin = gstin ? resolveStateCode({ gstin }) : undefined;
  const fromState = state ? resolveStateCode({ state }) : undefined;
  if (state && !fromState) throw badRequest('vendorState is not a recognised Indian state');
  if (fromGstin && fromState && fromGstin !== fromState) throw badRequest("The vendor GSTIN's state code does not match the vendor state");
  const code = fromGstin || fromState;
  if (!code) throw badRequest('Enter the vendor state or GSTIN so GST can be split correctly');
  return { vendorGstin: gstin, vendorState: stateName(code)!, vendorStateCode: code };
};

export const loadVendor = async (id: Types.ObjectId) => {
  const vendor = await Contact.findById(id).select('name company isVendor status').lean();
  if (!vendor || !vendor.isVendor) throw badRequest('The vendor must be a contact marked as a vendor');
  if (vendor.status !== 'active') throw badRequest(`${vendor.company || vendor.name} is not an active contact`);
  return vendor;
};

export const vendorDisplayName = (vendor: { name: string; company?: string }) => vendor.company?.trim() || vendor.name;

export interface PoLineInput {
  item: Types.ObjectId;
  quantity: number;
  rate: number;
  gstRate?: number;
  rfqLine?: Types.ObjectId;
  materialRequest?: Types.ObjectId;
}

export const readGstRate = (value: unknown, field: string): number | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  const rate = Number(value);
  if (!(GST_RATES as readonly number[]).includes(rate)) throw badRequest(`${field} must be one of ${GST_RATES.join(', ')}`);
  return rate;
};

export const readPoLines = (raw: unknown): PoLineInput[] =>
  lineArray(raw, 'lines').map((line, i) => ({
    item: objectId(line.item, `line ${i + 1} item`),
    quantity: positiveNumber(line.quantity, `line ${i + 1} quantity`),
    rate: positiveNumber(line.rate, `line ${i + 1} rate`),
    gstRate: readGstRate(line.gstRate, `line ${i + 1} GST rate`),
    rfqLine: optionalObjectId(line.rfqLine, `line ${i + 1} RFQ line`),
    materialRequest: optionalObjectId(line.materialRequest, `line ${i + 1} material request`)
  }));

export const buildPoLines = (inputs: PoLineInput[], items: Map<string, IInventoryItem>, taxType: TaxType) =>
  inputs.map(input => {
    const item = items.get(String(input.item))!;
    const quantity = roundQty(input.quantity);
    const gstRate = input.gstRate ?? item.gstRate;
    return {
      item: input.item,
      description: item.name,
      unit: item.unit,
      hsnCode: item.hsnCode,
      quantity,
      rate: input.rate,
      gstRate,
      ...lineTax(quantity, input.rate, gstRate, taxType),
      receivedQty: 0,
      rejectedQty: 0,
      rfqLine: input.rfqLine,
      materialRequest: input.materialRequest
    };
  });

export const totalsOf = (lines: { taxableValue: number; cgst: number; sgst: number; igst: number; total: number }[]) => sumTaxes(lines);

/** Status a live PO should have from its received quantities. Closed and cancelled stay put. */
export const receiptStatus = (po: Pick<IPurchaseOrder, 'status' | 'lines'>): PoStatus => {
  if (po.status === 'closed' || po.status === 'cancelled') return po.status;
  const all = po.lines.every(line => line.receivedQty >= line.quantity - 0.0005);
  const any = po.lines.some(line => line.receivedQty > 0.0005);
  return all ? 'received' : any ? 'partially_received' : 'approved';
};
