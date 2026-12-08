import { io } from '../server';
import { logger } from './logger';
import { sendPush } from './pushSender';

// A room named after one user (`user:<id>` or `user-<id>`), whose phones also get a push.
const USER_ROOM = /^user[:-]([0-9a-f]{24})$/i;

export interface NotificationData {
  id?: string;
  type: 'info' | 'success' | 'warning' | 'error' | 'order' | 'inventory' | 'project' | 'task' | 'budget' | 'system';
  title: string;
  message: string;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  userId?: string;
  actionUrl?: string;
  metadata?: any;
}

export class NotificationEmitter {
  // Send notification to specific user
  static async sendToUser(userId: string, notification: NotificationData) {
    try {
      const Notification = (await import('../models/Notification')).default;
      
      const dbNotification = await Notification.create({
        userId,
        type: notification.type,
        title: notification.title,
        message: notification.message,
        priority: notification.priority || 'medium',
        actionUrl: notification.actionUrl,
        metadata: notification.metadata
      });

      const notificationWithId = {
        id: dbNotification._id.toString(),
        ...notification,
        priority: notification.priority || 'medium',
        timestamp: dbNotification.createdAt,
        userId
      };

      io.to(`user:${userId}`).emit('notification:received', notificationWithId);
      io.to(`user-${userId}`).emit('notification:received', notificationWithId);
      void sendPush(userId, { ...notification, notificationId: notificationWithId.id });
      logger.info(`Notification sent to user ${userId}: ${notification.title}`);
    } catch (error) {
      logger.error('Error saving notification:', error);
    }
  }

  // Send notification to all users
  static async sendToAll(notification: NotificationData) {
    const notificationWithId = {
      id: notification.id || `notif-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      ...notification,
      priority: notification.priority || 'medium',
      timestamp: new Date()
    };

    io.emit('notification:received', notificationWithId);
    
    // Send high-priority to Root users
    io.to('root-users').emit('root:notification', {
      ...notificationWithId,
      priority: 'high'
    });
    
    logger.info(`Broadcast notification sent: ${notification.title}`);
  }

  // Send notification to Root users only
  static sendToRoot(notification: NotificationData) {
    const notificationWithId = {
      id: notification.id || `notif-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      ...notification,
      priority: notification.priority || 'urgent',
      timestamp: new Date()
    };

    io.to('root-users').emit('root:notification', notificationWithId);
    logger.info(`Root notification sent: ${notification.title}`);
  }

  // Send notification to users in a specific room. A one-user room also pushes to that user's phones,
  // unless options.push is false: the delivery service sends push itself, by the user's preferences.
  static sendToRoom(room: string, notification: NotificationData, options: { push?: boolean } = {}) {
    const notificationWithId = {
      id: notification.id || `notif-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      ...notification,
      priority: notification.priority || 'medium',
      timestamp: new Date()
    };

    io.to(room).emit('notification:received', notificationWithId);
    const userId = room.match(USER_ROOM)?.[1];
    if (userId && options.push !== false) void sendPush(userId, { ...notification, notificationId: notification.id });
    logger.info(`Notification sent to room ${room}: ${notification.title}`);
  }

  // Order-related notifications

  // Project notifications
  static projectUpdated(project: any, userId?: string) {
    const notification: NotificationData = {
      type: 'project',
      title: 'Project Updated',
      message: `Project "${project.name}" has been updated`,
      priority: 'medium',
      actionUrl: `/dashboard/projects/${project._id}`,
      metadata: { projectId: project._id, projectName: project.name }
    };

    if (userId) {
      this.sendToUser(userId, notification);
    } else {
      this.sendToAll(notification);
    }
  }

  // Someone with department-level visibility asking to be assigned. The people
  // who can actually grant it are the project's owner and managers, so only
  // they are notified, and the action link goes straight to the grant screen.
  static async projectAccessRequested(options: {
    project: { _id: any; name: string; owner: any; managers?: any[] };
    requesterId: string;
    requesterName: string;
    itemType: 'project' | 'task';
    itemName: string;
    reason: string;
    urgency: 'low' | 'medium' | 'high' | 'urgent';
  }): Promise<number> {
    const { project, requesterId, requesterName, itemType, itemName, reason, urgency } = options;

    const idOf = (value: any): string | null =>
      value && typeof value === 'object' ? value._id?.toString() ?? null : value?.toString() ?? null;

    const recipients = new Set<string>();
    const ownerId = idOf(project.owner);
    if (ownerId) recipients.add(ownerId);
    (project.managers || []).forEach(manager => {
      const managerId = idOf(manager);
      if (managerId) recipients.add(managerId);
    });
    recipients.delete(requesterId);

    const projectId = idOf(project._id);

    await Promise.all(
      [...recipients].map(userId =>
        this.sendToUser(userId, {
          type: 'project',
          title: 'Access Requested',
          message: `${requesterName} requested access to the ${itemType} "${itemName}"`,
          priority: urgency,
          actionUrl: `/dashboard/projects/${projectId}/permissions`,
          metadata: {
            projectId,
            projectName: project.name,
            itemType,
            itemName,
            requestedBy: requesterId,
            requestedByName: requesterName,
            reason
          }
        })
      )
    );

    return recipients.size;
  }

  // Task notifications
  static taskAssigned(task: any, userId: string) {
    const notification: NotificationData = {
      type: 'task',
      title: 'New Task Assigned',
      message: `You have been assigned: "${task.title}"`,
      priority: 'medium',
      actionUrl: `/dashboard/tasks/${task._id}`,
      metadata: { taskId: task._id, taskTitle: task.title }
    };

    this.sendToUser(userId, notification);
  }

  static taskDue(task: any, userId: string) {
    const notification: NotificationData = {
      type: 'task',
      title: 'Task Due Soon',
      message: `Task "${task.title}" is due soon`,
      priority: 'high',
      actionUrl: `/dashboard/tasks/${task._id}`,
      metadata: { taskId: task._id, taskTitle: task.title, dueDate: task.dueDate }
    };

    this.sendToUser(userId, notification);
  }

  static async taskDueSoon(task: any) {
    const assignedTo = task.assignedTo;
    const userId = assignedTo ? (typeof assignedTo === 'object' ? assignedTo._id?.toString() : assignedTo.toString()) : null;
    
    if (userId) {
      const notification: NotificationData = {
        type: 'task',
        title: '⏰ Task Due in 24 Hours',
        message: `Task "${task.title}" is due tomorrow`,
        priority: 'high',
        actionUrl: `/dashboard/tasks/${task._id}`,
        metadata: { taskId: task._id, taskTitle: task.title, dueDate: task.dueDate }
      };
      await this.sendToUser(userId, notification);
    }
  }

  static async taskDueToday(task: any) {
    const assignedTo = task.assignedTo;
    const userId = assignedTo ? (typeof assignedTo === 'object' ? assignedTo._id?.toString() : assignedTo.toString()) : null;
    
    if (userId) {
      const notification: NotificationData = {
        type: 'task',
        title: '🔔 Task Due Today',
        message: `Task "${task.title}" is due today!`,
        priority: 'urgent',
        actionUrl: `/dashboard/tasks/${task._id}`,
        metadata: { taskId: task._id, taskTitle: task.title, dueDate: task.dueDate }
      };
      await this.sendToUser(userId, notification);
    }
  }

  static async taskOverdue(task: any) {
    const assignedTo = task.assignedTo;
    const userId = assignedTo ? (typeof assignedTo === 'object' ? assignedTo._id?.toString() : assignedTo.toString()) : null;
    
    if (userId) {
      const notification: NotificationData = {
        type: 'error',
        title: '⚠️ Task Overdue',
        message: `Task "${task.title}" is overdue!`,
        priority: 'urgent',
        actionUrl: `/dashboard/tasks/${task._id}`,
        metadata: { taskId: task._id, taskTitle: task.title, dueDate: task.dueDate }
      };
      await this.sendToUser(userId, notification);
    }
  }

  // Budget notifications
  static budgetAlert(budget: any, message: string, priority: 'low' | 'medium' | 'high' | 'urgent' = 'high') {
    const notification: NotificationData = {
      type: 'budget',
      title: 'Budget Alert',
      message,
      priority,
      actionUrl: '/dashboard/budgets',
      metadata: budget
    };

    this.sendToAll(notification);
  }

  // System notifications
  static systemAlert(title: string, message: string, priority: 'low' | 'medium' | 'high' | 'urgent' = 'medium') {
    const notification: NotificationData = {
      type: 'system',
      title,
      message,
      priority,
      metadata: { systemAlert: true }
    };

    this.sendToAll(notification);
  }

  // Security notifications
  static securityAlert(title: string, message: string, userId?: string) {
    const notification: NotificationData = {
      type: 'error',
      title,
      message,
      priority: 'urgent',
      metadata: { securityAlert: true }
    };

    if (userId) {
      this.sendToUser(userId, notification);
    } else {
      this.sendToAll(notification);
    }
  }
}

export default NotificationEmitter;