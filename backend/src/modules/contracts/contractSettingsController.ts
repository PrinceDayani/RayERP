import { Request } from 'express';
import { Types } from 'mongoose';
import Project from '../../models/Project';
import ContractSetting, { CONTRACT_DEFAULTS } from './ContractSetting';
import ClientAdvance from './ClientAdvance';
import { postJournal, reverseJournal } from '../../utils/glPosting';
import { logger } from '../../utils/logger';
import {
  assertProjectAccess, badRequest, businessDate, conflict, ensureSystemAccounts, handler, inTransaction, notFound, objectId, pagination, paramId,
  percent, positiveNumber, requiredProject, round2, sendPage, text
} from './contractsHelpers';
import { companyStateCode, partyTaxIdentity, stateFromAddress, stateName } from './contractTaxes';
import { RA_OPEN_STATUSES, clientAdvanceOutstanding, loadContractTerms } from './raBillService';

const projectParam = async (req: Request) => {
  const project = objectId(req.params.projectId, 'project');
  await assertProjectAccess(req.user, project);
  return project;
};

const advanceSummary = async (project: Types.ObjectId) => {
  const [received] = await ClientAdvance.aggregate([
    { $match: { project, status: 'posted' } },
    { $group: { _id: null, total: { $sum: '$amount' } } }
  ]);
  const outstanding = await clientAdvanceOutstanding(project, RA_OPEN_STATUSES);
  const total = round2(received?.total || 0);
  return { received: total, recovered: round2(total - outstanding), outstanding };
};

/** Contract terms of a project, with the GST states the bills will compare and the advance position. */
export const getContractSettings = handler('load the contract settings', async (req, res) => {
  const project = await projectParam(req);
  const terms = await loadContractTerms(project);
  const found: any = await Project.findById(project).select('name clientContact client').populate('clientContact', 'name company address').lean();
  if (!found) throw notFound('Project');
  const companyCode = await companyStateCode();
  const addressState = stateFromAddress(found.clientContact?.address);
  res.json({
    success: true,
    data: {
      ...terms,
      defaults: CONTRACT_DEFAULTS,
      client: found.clientContact
        ? { _id: found.clientContact._id, name: found.clientContact.name, company: found.clientContact.company }
        : found.client ? { name: found.client } : null,
      companyStateCode: companyCode,
      companyState: stateName(companyCode),
      clientStateFromAddress: addressState,
      clientState: stateName(terms.clientStateCode ?? addressState),
      advances: await advanceSummary(project)
    }
  });
});

export const updateContractSettings = handler('save the contract settings', async (req, res) => {
  const project = await projectParam(req);
  const body = req.body || {};
  const current = await loadContractTerms(project);
  const update: Record<string, unknown> = {
    retentionPercent: percent(body.retentionPercent, 'retentionPercent', current.retentionPercent),
    advanceRecoveryPercent: percent(body.advanceRecoveryPercent, 'advanceRecoveryPercent', current.advanceRecoveryPercent),
    tdsPercent: percent(body.tdsPercent, 'tdsPercent', current.tdsPercent),
    labourCessPercent: percent(body.labourCessPercent, 'labourCessPercent', current.labourCessPercent),
    securityDepositPercent: percent(body.securityDepositPercent, 'securityDepositPercent', current.securityDepositPercent),
    gstRate: percent(body.gstRate, 'gstRate', current.gstRate),
    updatedBy: req.user._id
  };
  const unset: Record<string, 1> = {};
  if ('clientGstin' in body || 'clientState' in body) {
    const identity = partyTaxIdentity(body.clientGstin, body.clientState, 'Client');
    if (identity.gstin) update.clientGstin = identity.gstin; else unset.clientGstin = 1;
    if (identity.stateCode) update.clientStateCode = identity.stateCode; else unset.clientStateCode = 1;
  }
  const saved = await ContractSetting.findOneAndUpdate(
    { project },
    { $set: update, ...(Object.keys(unset).length ? { $unset: unset } : {}), $setOnInsert: { project } },
    { upsert: true, new: true, runValidators: true }
  ).lean();
  logger.info('Contract settings saved', { project: String(project), by: String(req.user._id) });
  res.json({ success: true, data: saved });
});

export const listAdvances = handler('list client advances', async (req, res) => {
  const project = await requiredProject(req);
  const { page, limit, skip } = pagination(req);
  const filter = { project };
  const [items, total] = await Promise.all([
    ClientAdvance.find(filter).sort({ date: -1 }).skip(skip).limit(limit)
      .populate([{ path: 'createdBy', select: 'name email' }, { path: 'cancelledBy', select: 'name email' }]).lean(),
    ClientAdvance.countDocuments(filter)
  ]);
  sendPage(res, items, total, page, limit);
});

/** Records an advance received from the client: Dr Bank, Cr Mobilisation Advances from Clients. */
export const createAdvance = handler('record the client advance', async (req, res) => {
  const body = req.body || {};
  const project = objectId(body.project, 'project');
  await assertProjectAccess(req.user, project);
  const amount = round2(positiveNumber(body.amount, 'amount'));
  const date = businessDate(body.date, 'date', false) ?? new Date();
  const bankReference = text(body.bankReference, 'bankReference', 100);
  const remarks = text(body.remarks, 'remarks', 500);
  await ensureSystemAccounts(['BANK', 'ADVANCES_FROM_CLIENTS']);
  const advance = await inTransaction(async session => {
    const [doc] = await ClientAdvance.create([{ project, date, amount, bankReference, remarks, status: 'posted', createdBy: req.user._id }], { session });
    const entry = await postJournal({
      date,
      description: 'Mobilisation advance received from client',
      reference: bankReference || `ADV-${doc._id}`,
      sourceType: 'VOUCHER',
      sourceId: doc._id as Types.ObjectId,
      createdBy: req.user._id,
      session,
      lines: [
        { account: 'BANK', debit: amount, project, description: 'Client advance received' },
        { account: 'ADVANCES_FROM_CLIENTS', credit: amount, project, description: 'Client advance received' }
      ]
    });
    doc.journalEntry = entry._id;
    await doc.save({ session });
    return doc;
  });
  logger.info('Client advance recorded', { advanceId: String(advance._id), project: String(project), amount });
  res.status(201).json({ success: true, data: advance });
});

/** Reverses an advance entered in error, unless bills have already recovered more than would remain. */
export const cancelAdvance = handler('cancel the client advance', async (req, res) => {
  const id = paramId(req, 'Advance');
  const reason = text(req.body?.reason, 'reason', 300, true)!;
  const current = await ClientAdvance.findById(id).lean();
  if (!current) throw notFound('Advance');
  await assertProjectAccess(req.user, current.project);
  const advance = await inTransaction(async session => {
    const doc = await ClientAdvance.findById(id).session(session);
    if (!doc || doc.status !== 'posted') throw conflict('Only a posted advance can be cancelled');
    const outstanding = await clientAdvanceOutstanding(doc.project as Types.ObjectId, RA_OPEN_STATUSES, undefined, session);
    if (outstanding + 0.005 < doc.amount) throw conflict('RA bills have already recovered part of this advance; it cannot be cancelled');
    if (!doc.journalEntry) throw badRequest('This advance has no journal entry to reverse');
    const reversal = await reverseJournal(doc.journalEntry, req.user._id, `Client advance cancelled: ${reason}`, session);
    doc.status = 'cancelled';
    doc.reversalJournalEntry = reversal._id;
    doc.cancelledBy = req.user._id;
    doc.cancelledAt = new Date();
    doc.cancelReason = reason;
    await doc.save({ session });
    return doc;
  });
  logger.info('Client advance cancelled', { advanceId: String(advance._id), by: String(req.user._id) });
  res.json({ success: true, data: advance });
});
