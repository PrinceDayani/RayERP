import cron from 'node-cron';
import UserSession from '../models/UserSession';
import { logger } from '../utils/logger';
import { cronOptions, exclusive } from '../utils/jobLock';

/**
 * Session Cleanup Job
 * Runs every hour to delete expired sessions from the database
 */
export const startSessionCleanup = () => {
    // Run cleanup every hour at minute 0 (APP_TIMEZONE), once across all server instances
    cron.schedule('0 * * * *', exclusive('session-cleanup', 'hour', async () => {
        const count = await UserSession.cleanupExpiredSessions();
        logger.info(`Session cleanup: deleted ${count} expired session(s)`);
    }), cronOptions());

    logger.info('🕐 Session cleanup cron job started (runs hourly)');
};

/**
 * One-time manual cleanup (useful for system maintenance)
 */
export const runSessionCleanupNow = async () => {
    try {
        const count = await UserSession.cleanupExpiredSessions();
        logger.info(`Manual session cleanup completed: ${count} session(s) deleted`);
        return count;
    } catch (error: any) {
        logger.error(`Manual session cleanup failed: ${error.message}`);
        throw error;
    }
};
