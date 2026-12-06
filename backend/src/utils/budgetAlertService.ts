import mongoose from 'mongoose';
import Budget from '../models/Budget';
import BudgetAlert from '../models/BudgetAlert';
import Notification from '../models/Notification';
import { logger } from './logger';
import Employee from '../modules/hr/employees/Employee';
import Department from '../modules/hr/departments/Department';
import { emitToBudgetAudience, findBudgetApproverIds } from './budgetSocketEvents';

export const checkBudgetAlerts = async (budgetId: string) => {
  try {
    const budget = await Budget.findById(budgetId).populate('createdByDepartment');
    if (!budget || budget.status !== 'approved') return;

    // Utilization is calculated from actualSpent / totalBudget in Budget model
    const utilization = budget.utilizationPercentage;
    const existingAlerts = await BudgetAlert.find({ budgetId, isActive: true });

    // Warning at 80%
    if (utilization >= 80 && utilization < 90) {
      const hasWarning = existingAlerts.some(a => a.type === 'warning');
      if (!hasWarning) {
        await createAlert(budget, 'warning', 80, utilization);
      }
    }

    // Alert at 90%
    if (utilization >= 90 && utilization < 100) {
      const hasAlert = existingAlerts.some(a => a.type === 'alert');
      if (!hasAlert) {
        await createAlert(budget, 'alert', 90, utilization);
      }
    }

    // Critical at 100%
    if (utilization >= 100) {
      const hasCritical = existingAlerts.some(a => a.type === 'critical');
      if (!hasCritical) {
        await createAlert(budget, 'critical', 100, utilization);
      }
    }
  } catch (error: any) {
    logger.error('Error checking budget alerts', { message: error?.message });
  }
};

const createAlert = async (budget: any, type: string, threshold: number, utilization: number) => {
  const messages = {
    warning: `Budget "${budget.projectName || budget.departmentName}" has reached ${utilization.toFixed(1)}% utilization`,
    alert: `Budget "${budget.projectName || budget.departmentName}" is at ${utilization.toFixed(1)}% - Action required`,
    critical: `Budget "${budget.projectName || budget.departmentName}" has exceeded 100% - CRITICAL`
  };

  const alert = new BudgetAlert({
    budgetId: budget._id,
    type,
    threshold,
    currentUtilization: utilization,
    message: messages[type as keyof typeof messages],
    notifiedUsers: []
  });

  await alert.save();

  // Notify department members: Employees of the department, reached through their User accounts
  if (budget.createdByDepartment) {
    const dept = await Department.findById(budget.createdByDepartment).select('name').lean();
    if (dept) {
      const members = await Employee.find({
        user: { $ne: null },
        $or: [{ department: dept.name }, { departments: dept.name }]
      }).select('user').lean();
      for (const member of members) {
        const user = { _id: member.user };
        await Notification.create({
          userId: user._id,
          type: 'budget',
          title: `Budget Alert: ${type.toUpperCase()}`,
          message: alert.message,
          priority: type === 'critical' ? 'high' : type === 'alert' ? 'medium' : 'low',
          metadata: { budgetId: budget._id },
        });
        alert.notifiedUsers.push(user._id);
      }
    }
  }

  // Notify budget approvers (administrators and budgets.approve holders) for critical alerts
  if (type === 'critical' || type === 'alert') {
    const approverIds = await findBudgetApproverIds();
    for (const approverId of approverIds) {
      const manager = { _id: new mongoose.Types.ObjectId(approverId) };
      if (!alert.notifiedUsers.some((id: any) => String(id) === approverId)) {
        await Notification.create({
          userId: manager._id,
          type: 'budget',
          title: `Budget Alert: ${type.toUpperCase()}`,
          message: alert.message,
          priority: 'high',
          metadata: { budgetId: budget._id },
        });
        alert.notifiedUsers.push(manager._id);
      }
    }
  }

  await alert.save();

  // Emit to administrators, the budget's creator and budget approvers only
  await emitToBudgetAudience(budget, 'budget:alert', { budgetId: budget._id, alert });
};

export const checkAllBudgets = async () => {
  try {
    const budgets = await Budget.find({ status: 'approved' });
    for (const budget of budgets) {
      await checkBudgetAlerts(budget._id.toString());
    }
  } catch (error: any) {
    logger.error('Error checking all budgets', { message: error?.message });
  }
};

export default {
  checkBudgetAlerts,
  checkAllBudgets
};
