import { Request, Response } from 'express';
import { isAdmin } from '../../../utils/effectivePermissions';
import FinalSettlement, { ISettlementInputs, NoticeType, SETTLEMENT_STATUSES } from './FinalSettlement';
import * as service from './settlementService';
import { renderSettlementPdf } from './settlementPdf';
import { escapeRegex, isObjectId, pageParams, pagination, parseAmount, parseDayKey, parseText, sendError } from './payrollHelpers';

const ACTOR_FIELDS = 'name email';
const NOTICE_TYPES: NoticeType[] = ['none', 'recover', 'pay'];

const badId = (res: Response) => res.status(400).json({ success: false, message: 'Invalid settlement id' });

/** A day count from 0 to max, in half days. */
const parseDays = (value: unknown, max: number): number | null => {
  if (value === undefined || value === null || value === '') return 0;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > max || Math.round(n * 2) !== n * 2) return null;
  return n;
};

const readInputs = (body: any): { inputs?: ISettlementInputs; error?: string } => {
  const pendingSalaryDays = parseDays(body?.pendingSalaryDays, 31);
  if (pendingSalaryDays === null) return { error: 'Pending salary days must be 0 to 31, in half days' };
  const leaveEncashmentDays = parseDays(body?.leaveEncashmentDays, 400);
  if (leaveEncashmentDays === null) return { error: 'Leave encashment days must be 0 to 400, in half days' };
  const noticeType = (body?.noticeType ?? 'none') as NoticeType;
  if (!NOTICE_TYPES.includes(noticeType)) return { error: "Notice must be 'none', 'recover' or 'pay'" };
  const noticeDays = parseDays(body?.noticeDays, 365);
  if (noticeDays === null) return { error: 'Notice days must be 0 to 365, in half days' };
  if (noticeType !== 'none' && !(noticeDays > 0)) return { error: 'Enter the notice days to pay or recover' };

  const amounts: Record<string, number> = {};
  for (const field of ['tds', 'otherEarnings', 'otherDeductions']) {
    const value = parseAmount(body?.[field], 10_000_000);
    if (value === null) return { error: `${field} must be an amount from 0 to 1,00,00,000` };
    amounts[field] = value;
  }
  const otherEarningsNote = parseText(body?.otherEarningsNote, 200);
  const otherDeductionsNote = parseText(body?.otherDeductionsNote, 200);
  if (otherEarningsNote === null || otherDeductionsNote === null) return { error: 'Notes must be text up to 200 characters' };
  const remarks = parseText(body?.remarks, 500);
  if (remarks === null) return { error: 'Remarks must be text up to 500 characters' };

  return {
    inputs: {
      pendingSalaryDays,
      leaveEncashmentDays,
      noticeType,
      noticeDays: noticeType === 'none' ? 0 : noticeDays,
      tds: amounts.tds,
      otherEarnings: amounts.otherEarnings,
      otherEarningsNote,
      otherDeductions: amounts.otherDeductions,
      otherDeductionsNote,
      remarks,
    },
  };
};

export const listSettlements = async (req: Request, res: Response) => {
  try {
    const { page, limit, skip } = pageParams(req.query, 25, 100);
    const filter: Record<string, unknown> = {};
    if (req.query.status !== undefined) {
      if (!SETTLEMENT_STATUSES.includes(req.query.status as any)) return res.status(400).json({ success: false, message: 'Invalid status' });
      filter.status = req.query.status;
    }
    const search = parseText(req.query.search, 80);
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ number: rx }, { 'employeeSnapshot.name': rx }, { 'employeeSnapshot.employeeId': rx }];
    }
    const [settlements, total] = await Promise.all([
      FinalSettlement.find(filter)
        .select('number employee lastWorkingDay status employeeSnapshot service statement.totalEarnings statement.totalDeductions statement.netPayable createdAt')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      FinalSettlement.countDocuments(filter),
    ]);
    res.json({ success: true, data: settlements, pagination: pagination(page, limit, total) });
  } catch (error) {
    sendError(res, error, 'List settlements error', 'Error fetching settlements');
  }
};

export const getSettlement = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    const settlement = await FinalSettlement.findById(req.params.id)
      .populate('createdBy', ACTOR_FIELDS)
      .populate('preparedBy', ACTOR_FIELDS)
      .populate('approvedBy', ACTOR_FIELDS)
      .populate('postedBy', ACTOR_FIELDS)
      .populate('paidBy', ACTOR_FIELDS)
      .populate('cancelledBy', ACTOR_FIELDS)
      .populate('journalEntry', 'entryNumber')
      .populate('paymentJournalEntry', 'entryNumber')
      .lean();
    if (!settlement) return res.status(404).json({ success: false, message: 'Settlement not found' });
    res.json({ success: true, data: settlement });
  } catch (error) {
    sendError(res, error, 'Get settlement error', 'Error fetching settlement');
  }
};

/** Figures to start a settlement from, for ?employee&lastWorkingDay (YYYY-MM-DD). */
export const getSettlementPrefill = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.query.employee)) return res.status(400).json({ success: false, message: 'Valid employee is required' });
    const lwd = parseDayKey(req.query.lastWorkingDay);
    if (!lwd) return res.status(400).json({ success: false, message: 'Last working day must be YYYY-MM-DD' });
    res.json({ success: true, data: await service.settlementPrefill(req.query.employee, lwd) });
  } catch (error) {
    sendError(res, error, 'Settlement prefill error', 'Error preparing settlement');
  }
};

export const createSettlement = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.body?.employee)) return res.status(400).json({ success: false, message: 'Valid employee is required' });
    const lwd = parseDayKey(req.body?.lastWorkingDay);
    if (!lwd) return res.status(400).json({ success: false, message: 'Last working day must be YYYY-MM-DD' });
    const { inputs, error } = readInputs(req.body);
    if (error) return res.status(400).json({ success: false, message: error });
    res.status(201).json({ success: true, data: await service.createSettlement(req.body.employee, lwd, inputs!, req.user) });
  } catch (error) {
    sendError(res, error, 'Create settlement error', 'Error saving settlement');
  }
};

export const updateSettlement = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    const lwd = parseDayKey(req.body?.lastWorkingDay);
    if (!lwd) return res.status(400).json({ success: false, message: 'Last working day must be YYYY-MM-DD' });
    const { inputs, error } = readInputs(req.body);
    if (error) return res.status(400).json({ success: false, message: error });
    res.json({ success: true, data: await service.updateSettlement(req.params.id, lwd, inputs!, req.user) });
  } catch (error) {
    sendError(res, error, 'Update settlement error', 'Error saving settlement');
  }
};

export const approveSettlement = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    res.json({ success: true, data: await service.approveSettlement(req.params.id, req.user, await isAdmin(req.user)) });
  } catch (error) {
    sendError(res, error, 'Approve settlement error', 'Error approving settlement');
  }
};

export const reopenSettlement = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    res.json({ success: true, data: await service.reopenSettlement(req.params.id, req.user) });
  } catch (error) {
    sendError(res, error, 'Reopen settlement error', 'Error reopening settlement');
  }
};

export const postSettlement = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    res.json({ success: true, data: await service.postSettlement(req.params.id, req.user) });
  } catch (error) {
    sendError(res, error, 'Post settlement error', 'Error posting settlement');
  }
};

export const reverseSettlement = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    const reason = parseText(req.body?.reason, 300);
    if (!reason) return res.status(400).json({ success: false, message: 'A reason (up to 300 characters) is required' });
    res.json({ success: true, data: await service.reverseSettlement(req.params.id, reason, req.user) });
  } catch (error) {
    sendError(res, error, 'Reverse settlement error', 'Error reversing settlement');
  }
};

export const paySettlement = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    const paymentDate = parseDayKey(req.body?.paymentDate);
    if (!paymentDate) return res.status(400).json({ success: false, message: 'Payment date must be YYYY-MM-DD' });
    const bankReference = parseText(req.body?.bankReference, 60);
    if (!bankReference) return res.status(400).json({ success: false, message: 'Bank reference (up to 60 characters) is required' });
    res.json({ success: true, data: await service.paySettlement(req.params.id, { paymentDate, bankReference }, req.user) });
  } catch (error) {
    sendError(res, error, 'Pay settlement error', 'Error recording settlement payment');
  }
};

export const cancelSettlement = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    const reason = parseText(req.body?.reason, 300);
    if (!reason) return res.status(400).json({ success: false, message: 'A reason (up to 300 characters) is required' });
    res.json({ success: true, data: await service.cancelSettlement(req.params.id, reason, req.user) });
  } catch (error) {
    sendError(res, error, 'Cancel settlement error', 'Error cancelling settlement');
  }
};

export const downloadSettlement = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    const settlement = await FinalSettlement.findById(req.params.id);
    if (!settlement) return res.status(404).json({ success: false, message: 'Settlement not found' });
    const pdf = await renderSettlementPdf(settlement);
    const name = `FnF_${settlement.employeeSnapshot.employeeId || 'employee'}_${settlement.number}.pdf`.replace(/[^A-Za-z0-9_.-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(pdf);
  } catch (error) {
    sendError(res, error, 'Settlement PDF error', 'Error generating settlement statement');
  }
};
