import cron from 'node-cron';
import Notification from '../models/Notification';
import { logger } from './logger';
import { cronOptions, exclusive } from './jobLock';

export const initializeNotificationCleanup = () => {
  // Run cleanup every day at 2 AM (APP_TIMEZONE), once across all server instances
  cron.schedule('0 2 * * *', exclusive('notification-cleanup', 'day', async () => {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    // Delete read notifications older than 30 days
    const result = await Notification.deleteMany({
      read: true,
      createdAt: { $lt: thirtyDaysAgo }
    });

    logger.info(`Notification cleanup: Deleted ${result.deletedCount} old notifications`);
  }), cronOptions());

  logger.info('✅ Notification cleanup cron job initialized');
};
