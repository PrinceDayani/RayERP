import cron from 'node-cron';
import { checkAllBudgets } from './budgetAlertService';
import { findBudgetApproverIds } from './budgetSocketEvents';
import { logger } from './logger';
import { cronOptions, exclusive } from './jobLock';

// Check all budgets every hour
export const startBudgetAlertCron = () => {
  // Once per hour across all instances; exclusive() logs start, success or failure with the duration
  cron.schedule('0 * * * *', exclusive('budget-alerts', 'hour', () => checkAllBudgets()), cronOptions());
};

// Daily budget summary at 9 AM, once across all instances
export const startBudgetSummaryCron = () => {
  cron.schedule('0 9 * * *', exclusive('budget-summary', 'day', async () => {
    const Budget = require('../models/Budget').default;
    const BudgetAlert = require('../models/BudgetAlert').default;
    const Notification = require('../models/Notification').default;

    const [activeBudgets, activeAlerts] = await Promise.all([
      Budget.countDocuments({ status: 'approved' }),
      BudgetAlert.countDocuments({ isActive: true, acknowledged: false })
    ]);

    // Summary goes to administrators and budget approvers
    const recipientIds = await findBudgetApproverIds();
    for (const userId of recipientIds) {
      await Notification.create({
        userId,
        type: 'budget',
        title: 'Daily Budget Summary',
        message: `${activeBudgets} active budgets, ${activeAlerts} pending alerts`,
        priority: 'low'
      });
    }
    logger.info('Budget summary sent', { recipients: recipientIds.length });
  }), cronOptions());
};

// Entry point server.ts calls at startup
export const startBudgetCronJobs = () => {
  startBudgetAlertCron();
  startBudgetSummaryCron();
};

export default {
  startBudgetAlertCron,
  startBudgetSummaryCron,
  startBudgetCronJobs
};
