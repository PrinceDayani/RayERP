import mongoose from 'mongoose';
import { logger } from './logger';
import { hasPermission, isAdmin } from './effectivePermissions';
import { ADMIN_ROOM } from '../socket/auth.socket';

let ioInstance: any = null;

export const setSocketInstance = (io: any) => {
  ioInstance = io;
};

export const initializeFinanceSystem = async () => {
  try {
    logger.info('🏦 Initializing Finance & Accounting System...');

    // Initialize budget monitoring
    try {
      const { initializeBudgetMonitoring, syncAllBudgetsOnStartup } = await import('./initializeBudgetMonitoring');
      await syncAllBudgetsOnStartup();
      initializeBudgetMonitoring();
      logger.info('✅ Budget monitoring initialized');
    } catch (error) {
      logger.warn('⚠️ Budget monitoring initialization skipped:', error);
    }

    logger.info('✅ Finance & Accounting System initialized successfully');
    logger.info('💰 Features active:');
    logger.info('   - Chart of Accounts');
    logger.info('   - General Ledger');
    logger.info('   - Journal Entries');
    logger.info('   - Invoices & Payments');
    logger.info('   - Expense Management');
    logger.info('   - Budget Management');
    logger.info('   - Project Ledger');
    logger.info('   - Financial Reports');
    logger.info('   - Period Closing');
    logger.info('   - Bank Reconciliation');
    logger.info('   - Real-time Integration');

  } catch (error) {
    logger.error('❌ Error initializing Finance System:', error);
    // Don't throw error to prevent server startup failure
  }
};

export const setupFinanceSocketEvents = (io: any) => {
  ioInstance = io;
  
  io.on('connection', (socket: any) => {
    // Room membership comes from the authenticated socket user, never from the payload's userId;
    // project finance rooms need finance access.
    socket.on('finance:subscribe', async (data: any) => {
      try {
        const user = socket.data?.user;
        if (!user) return;
        socket.join(`finance:user:${user._id}`);
        const projectId = typeof data?.projectId === 'string' ? data.projectId : '';
        if (projectId && mongoose.Types.ObjectId.isValid(projectId)
          && (await isAdmin(user) || await hasPermission(user, 'finance.view'))) {
          socket.join(`finance:project:${projectId}`);
        }
      } catch (error: any) {
        logger.error('Finance socket subscribe error', { message: error?.message });
      }
    });

    socket.on('finance:unsubscribe', (data: any) => {
      const projectId = typeof data?.projectId === 'string' ? data.projectId : '';
      if (projectId) socket.leave(`finance:project:${projectId}`);
    });
  });
  
  logger.info('✅ Finance socket events configured');
};

// Finance-wide events go to administrators only
export const emitFinanceEvent = (event: string, data: any) => {
  if (ioInstance) {
    ioInstance.to(ADMIN_ROOM).emit(event, { ...data, timestamp: new Date() });
  }
};

export const emitToProject = (projectId: string, event: string, data: any) => {
  if (ioInstance) {
    ioInstance.to(`finance:project:${projectId}`).emit(event, { ...data, timestamp: new Date() });
  }
};

export const emitToUser = (userId: string, event: string, data: any) => {
  if (ioInstance) {
    ioInstance.to(`user-${userId}`).emit(event, { ...data, timestamp: new Date() });
  }
};
