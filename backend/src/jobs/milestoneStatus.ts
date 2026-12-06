import cron from 'node-cron';
import ProjectPhase from '../models/ProjectPhase';
import { logger } from '../utils/logger';
import { cronOptions, exclusive } from '../utils/jobLock';

// Marks milestones whose dueDate has passed while still open as 'delayed'; otherwise an overdue
// milestone stays 'pending' indefinitely. Milestones live on project phases (ProjectPhase.milestones).
//
// Idempotent: the filter only matches milestones not already delayed or
// completed, so re-running within the same minute is a no-op.
export const markOverdueMilestones = async (): Promise<number> => {
  const now = new Date();

  const result = await ProjectPhase.updateMany(
    {
      milestones: {
        $elemMatch: {
          dueDate: { $lt: now },
          status: { $in: ['pending', 'in-progress'] }
        }
      }
    },
    { $set: { 'milestones.$[overdue].status': 'delayed' } },
    {
      arrayFilters: [
        {
          'overdue.dueDate': { $lt: now },
          'overdue.status': { $in: ['pending', 'in-progress'] }
        }
      ]
    }
  );

  return result.modifiedCount;
};

export const startMilestoneStatusJob = () => {
  // Hourly, so a milestone is flagged within an hour of falling due. Once across all instances;
  // runExclusive logs start, success and failure with the duration.
  cron.schedule('0 * * * *', exclusive('milestone-status', 'hour', async () => {
    const updated = await markOverdueMilestones();
    logger.info('Milestone status sweep completed', { phasesUpdated: updated });
  }), cronOptions());

  logger.info('Milestone status job started (hourly)');
};
