import cron from 'node-cron';
import { logger } from './logger';
import { cronOptions, exclusive } from './jobLock';
import { Bill } from '../models/Bill';
import Notification from '../models/Notification';
import { processDueRecurringEntries } from './recurringJobsScheduler';
import { findUserIdsWithPermission } from './budgetSocketEvents';

// Daily at 9 AM: one notification per bills.view holder summarising unpaid bills due within 7 days
export const scheduleBillReminders = () => {
  cron.schedule('0 9 * * *', exclusive('bill-reminders', 'day', async () => {
    const now = new Date();
    const dueSoon = await Bill.find({
      status: { $in: ['pending', 'partial'] },
      dueDate: { $lte: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000) }
    }).select('dueDate balanceAmount totalAmount').lean();
    if (dueSoon.length === 0) {
      logger.info('Bill reminders: no unpaid bills due within 7 days');
      return;
    }

    const overdue = dueSoon.filter(b => b.dueDate && b.dueDate < now).length;
    const outstanding = dueSoon.reduce((sum, b: any) => sum + (b.balanceAmount ?? b.totalAmount ?? 0), 0);
    const recipients = await findUserIdsWithPermission('bills.view');
    for (const userId of recipients) {
      await Notification.create({
        userId,
        type: 'warning',
        title: 'Bills due',
        message: `${dueSoon.length} unpaid bill(s) due within 7 days (${overdue} overdue), outstanding ${outstanding.toFixed(2)}`,
        priority: overdue > 0 ? 'high' : 'medium'
      });
    }
    logger.info('Bill reminders sent', { bills: dueSoon.length, recipients: recipients.length });
  }), cronOptions());
};

export const scheduleRecurringEntries = () => {
  // Run every hour to turn due recurring schedules into draft journal entries; once across all
  // server instances, since a second run would create the same entries twice.
  cron.schedule('0 * * * *', exclusive('recurring-journal-entries', 'hour', async () => {
    const processed = await processDueRecurringEntries();
    if (processed.length > 0) {
      logger.info('Processed recurring entries', { count: processed.length });
    }
  }), cronOptions());
};

export const scheduleReportingReminders = () => {
  // Run every 15 minutes (APP_TIMEZONE) to check for overdue reports and send reminders, once
  // across all server instances. Each reminder and escalation is also sent at most once a day.
  cron.schedule('*/15 * * * *', exclusive('reporting-reminders', 'minute', async () => {
    const { checkOverdueReports } = await import('../services/reportingReminderService');
    const results = await checkOverdueReports();
    logger.info('Reporting reminder check completed', results);
  }), cronOptions());
};

export const scheduleWorkflowJobs = () => {
  // Every 15 minutes: escalate SLA-breached steps and advance elapsed timer steps.
  // Both operations are idempotent (escalation flags slaBreached, timers complete once).
  cron.schedule('*/15 * * * *', exclusive('workflow-sla-timers', 'minute', async () => {
    const startedAt = Date.now();
    try {
      const { WorkflowEngine } = await import('../services/workflowEngine');

      const breached = await WorkflowEngine.findBreachedWorkflows();
      let escalated = 0;
      for (const instance of breached) {
        const now = new Date();
        for (const step of instance.steps) {
          if (step.status === 'active' && step.stepType !== 'timer' && step.dueAt && step.dueAt < now && !step.slaBreached) {
            await WorkflowEngine.escalateStep(instance._id.toString(), step.stepId);
            escalated++;
          }
        }
      }

      const timersAdvanced = await WorkflowEngine.processDueTimerSteps();

      if (escalated > 0 || timersAdvanced > 0) {
        logger.info(`Workflow cron: ${escalated} step(s) escalated, ${timersAdvanced} timer step(s) advanced in ${Date.now() - startedAt}ms`);
      }
    } catch (error) {
      logger.error('Workflow cron error:', error);
    }
  }), cronOptions());
};

export const initializeCronJobs = () => {
  scheduleBillReminders();
  scheduleRecurringEntries();
  scheduleReportingReminders();
  scheduleWorkflowJobs();
  logger.info('✅ Cron jobs initialized (bills, recurring entries, reporting reminders, workflow SLA/timers)');
};
