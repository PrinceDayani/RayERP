import { Request, Response } from 'express';
import Project from '../../../models/Project';
import Contact from '../../../models/Contact';
import User from '../../../models/User';
import Location from '../../organization/locations/Location';
import { ITEM_UNITS } from '../items/InventoryItem';
import { ADJUSTMENT_REASONS } from '../stock/StockAdjustment';
import { companyTaxState } from '../procurement/purchaseOrderService';
import { GST_RATES, INDIAN_STATES } from '../shared/gst';
import { projectScope } from '../shared/access';
import { handler, searchRegex } from '../shared/http';

/** Fixed lists the supply screens need: units, GST slabs, states, adjustment reasons, and the company's GST state. */
export const getReferenceData = handler('load supply reference data', async (_req: Request, res: Response) => {
  const company = await companyTaxState();
  res.json({
    success: true,
    data: {
      units: ITEM_UNITS,
      gstRates: GST_RATES,
      states: INDIAN_STATES,
      adjustmentReasons: ADJUSTMENT_REASONS,
      company: { stateCode: company.code || '', state: company.name || '', gstin: company.gstin }
    }
  });
});

/** Projects the user can pick in supply documents. */
export const lookupProjects = handler('list projects', async (req: Request, res: Response) => {
  const scope = await projectScope(req.user, ['inventory.manage', 'procurement.manage', 'procurement.approve']);
  const filter: Record<string, unknown> = { status: { $nin: ['cancelled', 'archived'] } };
  if (scope !== 'all') filter._id = { $in: scope };
  const q = searchRegex(req.query.q);
  if (q) filter.$or = [{ name: q }, { jobNumber: q }];
  const projects = await Project.find(filter).select('name jobNumber status').sort({ name: 1 }).limit(100).lean();
  res.json({ success: true, data: projects });
});

/** Active contacts marked as vendors: name and company only. */
export const lookupVendors = handler('list vendors', async (req: Request, res: Response) => {
  const filter: Record<string, unknown> = { isVendor: true, status: 'active' };
  const q = searchRegex(req.query.q);
  if (q) filter.$or = [{ name: q }, { company: q }];
  const vendors = await Contact.find(filter).select('name company').sort({ company: 1, name: 1 }).limit(100).lean();
  res.json({ success: true, data: vendors });
});

/** Active users, for choosing a storekeeper. */
export const lookupUsers = handler('list users', async (req: Request, res: Response) => {
  const filter: Record<string, unknown> = { status: 'active' };
  const q = searchRegex(req.query.q);
  if (q) filter.$or = [{ name: q }, { email: q }];
  const users = await User.find(filter).select('name email').sort({ name: 1 }).limit(50).lean();
  res.json({ success: true, data: users });
});

export const lookupLocations = handler('list locations', async (_req: Request, res: Response) => {
  const locations = await Location.find({ active: true }).select('name code type').sort({ name: 1 }).lean();
  res.json({ success: true, data: locations });
});
