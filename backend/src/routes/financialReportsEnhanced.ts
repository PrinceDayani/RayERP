import express from 'express';
import mongoose from 'mongoose';
import { protect as auth } from '../middleware/auth.middleware';
import { validateAccountId } from '../middleware/validation.middleware';
import { requireFinanceAccess } from '../middleware/financePermission.middleware';
import { Ledger } from '../models/Ledger';
import { calculatePLMetrics, categorizePLAccounts, calculatePLTotals } from '../utils/plService';
import { logger } from '../utils/logger';

const router = express.Router();

router.use(auth);

// Features with no backing data or implementation answer 501 rather than invented figures.
const notImplemented = (feature: string) => (req: express.Request, res: express.Response) => {
  res.status(501).json({ success: false, code: 'NOT_IMPLEMENTED', message: `${feature} is not implemented` });
};

const parseDate = (value: unknown): Date | null => {
  if (!value) return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
};

// Profit and loss totals for a period, from posted ledger lines.
const plTotals = async (start: Date, end: Date, costCenterId?: string) =>
  calculatePLTotals(categorizePLAccounts(await calculatePLMetrics(start, end, costCenterId)));

const variancePercent = (current: number, previous: number) =>
  previous !== 0 ? ((current - previous) / Math.abs(previous)) * 100 : 0;

router.get('/profit-loss-budget', notImplemented('Budget vs actual P&L'));
router.get('/profit-loss-segment', notImplemented('Segment P&L'));

// Waterfall from revenue to net income for ?startDate&endDate
router.get('/profit-loss-waterfall', requireFinanceAccess('ledger.view'), async (req, res) => {
  try {
    const start = parseDate(req.query.startDate);
    const end = parseDate(req.query.endDate);
    if (!start || !end) return res.status(400).json({ success: false, message: 'startDate and endDate are required' });

    const pl = await plTotals(start, end);
    const waterfallData = [
      { label: 'Revenue', value: pl.totalRevenue, isTotal: true },
      { label: 'COGS', value: -pl.totalCOGS },
      { label: 'Gross Profit', value: pl.grossProfit, isTotal: true },
      { label: 'Operating Expenses', value: -pl.totalOperatingExpenses },
      { label: 'EBITDA', value: pl.ebitda, isTotal: true },
      { label: 'Net Income', value: pl.netIncome, isTotal: true }
    ];
    res.json({ success: true, data: waterfallData });
  } catch (error: any) {
    logger.error('P&L waterfall error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/profit-loss-ratios', notImplemented('P&L ratio analysis'));
router.get('/profit-loss-scenarios', notImplemented('P&L scenarios'));
router.get('/profit-loss-consolidated', notImplemented('Consolidated P&L'));

// P&L of one cost centre for ?costCenterId&startDate&endDate
router.get('/profit-loss-cost-center', requireFinanceAccess('ledger.view'), async (req, res) => {
  try {
    const costCenterId = String(req.query.costCenterId || '');
    const start = parseDate(req.query.startDate);
    const end = parseDate(req.query.endDate);
    if (!mongoose.Types.ObjectId.isValid(costCenterId)) return res.status(400).json({ success: false, message: 'Valid costCenterId is required' });
    if (!start || !end) return res.status(400).json({ success: false, message: 'startDate and endDate are required' });

    const pl = await plTotals(start, end, costCenterId);
    res.json({
      success: true,
      data: {
        costCenterId,
        revenue: pl.totalRevenue,
        expenses: pl.totalRevenue - pl.netIncome,
        netIncome: pl.netIncome,
        margin: pl.margins.net
      }
    });
  } catch (error: any) {
    logger.error('Cost centre P&L error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/profit-loss-insights', notImplemented('P&L insights'));

// Ledger lines of one account, optionally within ?startDate&endDate (newest first, at most 500)
router.get('/drill-down/:accountId', requireFinanceAccess('ledger.view'), validateAccountId, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.accountId)) {
      return res.status(400).json({ success: false, message: 'Invalid account ID' });
    }
    const filter: any = { accountId: new mongoose.Types.ObjectId(req.params.accountId) };
    const start = parseDate(req.query.startDate);
    const end = parseDate(req.query.endDate);
    if (start || end) {
      filter.date = {};
      if (start) filter.date.$gte = start;
      if (end) filter.date.$lte = end;
    }

    const transactions = await Ledger.find(filter)
      .select('date description debit credit balance reference journalEntryId')
      .sort({ date: -1 })
      .limit(500)
      .lean();
    const total = transactions.reduce((sum, t: any) => sum + (t.debit || 0) - (t.credit || 0), 0);
    res.json({ success: true, data: { transactions, total, count: transactions.length } });
  } catch (error: any) {
    logger.error(`Failed to drill down to account ${req.params.accountId}`, { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
});

// Revenue, expenses and net income of two periods: ?period1Start&period1End&period2Start&period2End
router.get('/comparative', requireFinanceAccess('ledger.view'), async (req, res) => {
  try {
    const p1Start = parseDate(req.query.period1Start);
    const p1End = parseDate(req.query.period1End);
    const p2Start = parseDate(req.query.period2Start);
    const p2End = parseDate(req.query.period2End);
    if (!p1Start || !p1End || !p2Start || !p2End) {
      return res.status(400).json({ success: false, message: 'period1Start, period1End, period2Start and period2End are required' });
    }

    const [first, second] = await Promise.all([plTotals(p1Start, p1End), plTotals(p2Start, p2End)]);
    const summary = (pl: typeof first) => ({
      revenue: pl.totalRevenue,
      expenses: pl.totalRevenue - pl.netIncome,
      netIncome: pl.netIncome
    });
    const variance = second.netIncome - first.netIncome;
    res.json({
      success: true,
      data: {
        period1: summary(first),
        period2: summary(second),
        variance,
        variancePercent: variancePercent(second.netIncome, first.netIncome),
        trend: variance > 0 ? 'up' : variance < 0 ? 'down' : 'flat'
      }
    });
  } catch (error: any) {
    logger.error('Comparative P&L error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/schedule-email', notImplemented('Scheduled report email'));
router.get('/export', notImplemented('Report export'));
router.post('/custom-report', notImplemented('Saved custom reports'));
router.get('/custom-reports', notImplemented('Saved custom reports'));
router.get('/chart-data', notImplemented('Report chart data'));
router.post('/filter', notImplemented('Report filtering'));

// Month-to-date revenue, expenses and net income
router.get('/live-data', requireFinanceAccess('ledger.view'), async (req, res) => {
  try {
    const asOf = new Date();
    const monthStart = new Date(asOf.getFullYear(), asOf.getMonth(), 1);
    const pl = await plTotals(monthStart, asOf);
    const data = { revenue: pl.totalRevenue, expenses: pl.totalRevenue - pl.netIncome, netIncome: pl.netIncome, asOf };
    res.json({ success: true, data, timestamp: asOf });
  } catch (error: any) {
    logger.error('Live P&L error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/export-advanced', notImplemented('Advanced report export'));

// Net income of ?startDate..endDate against the period of the same length starting at ?compareWith
router.get('/variance-analysis', requireFinanceAccess('ledger.view'), async (req, res) => {
  try {
    const start = parseDate(req.query.startDate);
    const end = parseDate(req.query.endDate);
    const compareStart = parseDate(req.query.compareWith);
    if (!start || !end || !compareStart) {
      return res.status(400).json({ success: false, message: 'startDate, endDate and compareWith are required' });
    }
    const compareEnd = new Date(compareStart.getTime() + (end.getTime() - start.getTime()));

    const [current, previous] = await Promise.all([plTotals(start, end), plTotals(compareStart, compareEnd)]);
    const variance = current.netIncome - previous.netIncome;
    res.json({
      success: true,
      data: {
        current: current.netIncome,
        previous: previous.netIncome,
        variance,
        variancePercent: variancePercent(current.netIncome, previous.netIncome),
        trend: variance > 0 ? 'up' : variance < 0 ? 'down' : 'flat',
        color: variance >= 0 ? 'green' : 'red'
      }
    });
  } catch (error: any) {
    logger.error('Variance analysis error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/share-report', notImplemented('Report sharing'));
router.get('/api/data-export', notImplemented('Report data export API'));

export default router;
