import cron from 'node-cron';
import { runScheduledReports } from '../controllers/reportScheduleController';
import { logger } from '../utils/logger';
import { cronOptions, exclusive } from './jobLock';

export const initializeScheduler = () => {
  // Run every hour (APP_TIMEZONE), once across all server instances
  cron.schedule('0 * * * *', exclusive('scheduled-reports', 'hour', runScheduledReports), cronOptions());

  logger.info('Report scheduler initialized');
};
