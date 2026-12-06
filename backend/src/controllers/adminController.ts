import { Request, Response } from 'express';
import User from '../models/User';
import Employee from '../modules/hr/employees/Employee';
import ActivityLog from '../models/ActivityLog';
import AdminSettings from '../models/AdminSettings';
import { logger } from '../utils/logger';
import { BackupRequestError, runManualBackup } from '../services/backupService';

// Get admin stats
export const getAdminStats = async (req: Request, res: Response) => {
  try {
    const totalUsers = await User.countDocuments();
    const activeUsers = await User.countDocuments({ status: 'active' });
    const pendingApprovals = await User.countDocuments({ status: 'pending' });
    const systemAlerts = await ActivityLog.countDocuments({ status: 'error' });

    res.json({
      totalUsers,
      activeUsers,
      pendingApprovals,
      systemAlerts
    });
  } catch (error: any) {
    logger.error(`Get admin stats error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get all users for admin
export const getAdminUsers = async (req: Request, res: Response) => {
  try {
    const users = await User.find().select('-password').populate('role').sort({ createdAt: -1 });
    
    const formattedUsers = users.map(user => ({
      id: user._id.toString(),
      _id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      roles: user.role ? [user.role] : [],
      status: user.status || 'active',
      lastLogin: user.lastLogin || user.createdAt
    }));

    res.json(formattedUsers);
  } catch (error: any) {
    logger.error(`Get admin users error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Create user
export const createAdminUser = async (req: Request, res: Response) => {
  try {
    const { name, email, password, role } = req.body;
    
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'User already exists' });
    }

    const user = await User.create({ name, email, password, role });
    
    // Log activity
    await ActivityLog.create({
      user: req.user?._id,
      userName: req.user?.name || 'Admin',
      action: 'create',
      resource: 'user',
      resourceType: 'other',
      status: 'success',
      details: `Created user: ${email}`,
      ipAddress: req.ip || 'unknown'
    });

    res.status(201).json({
      id: user._id.toString(),
      _id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status || 'active',
      lastLogin: user.createdAt
    });
  } catch (error: any) {
    logger.error(`Create admin user error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Update user
export const updateAdminUser = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const updates = req.body;

    const user = await User.findByIdAndUpdate(userId, updates, { new: true }).populate('role').select('-password');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Log activity
    await ActivityLog.create({
      user: req.user?._id,
      userName: req.user?.name || 'Admin',
      action: 'update',
      resource: 'user',
      resourceType: 'other',
      status: 'success',
      details: `Updated user: ${user.email}`,
      ipAddress: req.ip || 'unknown'
    });

    res.json({
      id: user._id.toString(),
      _id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      roles: user.role ? [user.role] : [],
      status: user.status || 'active',
      lastLogin: user.lastLogin || user.createdAt
    });
  } catch (error: any) {
    logger.error(`Update admin user error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Delete user
export const deleteAdminUser = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Delete associated employee if exists
    const employee = await Employee.findOne({ user: userId });
    if (employee) {
      await Employee.findByIdAndDelete(employee._id);
    }

    await User.findByIdAndDelete(userId);

    // Log activity
    await ActivityLog.create({
      user: req.user?._id,
      userName: req.user?.name || 'Admin',
      action: 'delete',
      resource: 'user',
      resourceType: 'other',
      status: 'success',
      details: `Deleted user: ${user.email}${employee ? ' and associated employee' : ''}`,
      ipAddress: req.ip || 'unknown'
    });

    res.json({ message: `User${employee ? ' and associated employee' : ''} deleted successfully` });
  } catch (error: any) {
    logger.error(`Delete admin user error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get activity logs
export const getActivityLogs = async (req: Request, res: Response) => {
  try {
    const { action, status, limit = 100 } = req.query;
    
    const filter: any = {};
    if (action && action !== 'all') filter.action = action;
    if (status && status !== 'all') filter.status = status;

    const logs = await ActivityLog.find(filter)
      .sort({ timestamp: -1 })
      .limit(parseInt(limit as string));

    const formattedLogs = logs.map(log => ({
      id: log._id.toString(),
      timestamp: log.timestamp.toISOString(),
      user: log.user,
      action: log.action,
      resource: log.resource,
      status: log.status,
      details: log.details,
      ipAddress: log.ipAddress
    }));

    res.json(formattedLogs);
  } catch (error: any) {
    logger.error(`Get activity logs error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get admin settings
export const getAdminSettings = async (req: Request, res: Response) => {
  try {
    let settings = await AdminSettings.findOne();
    
    if (!settings) {
      // Create default settings
      settings = await AdminSettings.create({});
    }

    res.json(settings);
  } catch (error: any) {
    logger.error(`Get admin settings error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Settings updates take only the listed fields of a section. lastBackupDate is written by
// backupService after a successful backup, never by a client.
type SettingsSection = 'general' | 'security' | 'notifications' | 'backup';
type FieldRule = (value: unknown) => { value?: unknown; error?: string };

const asBoolean = (field: string): FieldRule => value =>
  typeof value === 'boolean' ? { value } : { error: `${field} must be true or false` };

const oneOf = (field: string, options: string[]): FieldRule => value =>
  typeof value === 'string' && options.includes(value)
    ? { value }
    : { error: `${field} must be one of: ${options.join(', ')}` };

// Stored as a string of digits, the shape the admin UI sends and reads back
const wholeNumber = (field: string, min: number, max: number): FieldRule => value => {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  return /^\d+$/.test(text) && Number(text) >= min && Number(text) <= max
    ? { value: text }
    : { error: `${field} must be a whole number from ${min} to ${max}` };
};

const shortText = (field: string, max: number): FieldRule => value =>
  typeof value === 'string' && value.trim().length <= max
    ? { value: value.trim() }
    : { error: `${field} must be text of at most ${max} characters` };

const matching = (field: string, pattern: RegExp, description: string): FieldRule => value =>
  typeof value === 'string' && pattern.test(value) ? { value } : { error: `${field} must be ${description}` };

const ianaTimezone: FieldRule = value => {
  const error = 'timezone must be an IANA timezone such as Asia/Kolkata';
  if (typeof value !== 'string' || !value) return { error };
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return { value };
  } catch {
    return { error };
  }
};

const SETTINGS_RULES: Record<SettingsSection, Record<string, FieldRule>> = {
  general: {
    companyName: shortText('companyName', 200),
    supportEmail: matching('supportEmail', /^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'an email address'),
    timezone: ianaTimezone,
    dateFormat: shortText('dateFormat', 30),
    currency: matching('currency', /^[A-Z]{3}$/, 'a 3-letter currency code such as INR'),
    language: matching('language', /^[a-z]{2}(-[A-Z]{2})?$/, 'a language code such as en or en-IN')
  },
  security: {
    requireMfa: asBoolean('requireMfa'),
    passwordComplexity: oneOf('passwordComplexity', ['low', 'medium', 'high']),
    sessionTimeout: wholeNumber('sessionTimeout (minutes)', 1, 43200),
    maxLoginAttempts: wholeNumber('maxLoginAttempts', 1, 100),
    allowPasswordReset: asBoolean('allowPasswordReset')
  },
  notifications: {
    emailNotifications: asBoolean('emailNotifications'),
    systemAlerts: asBoolean('systemAlerts'),
    userActivityAlerts: asBoolean('userActivityAlerts'),
    maintenanceAlerts: asBoolean('maintenanceAlerts')
  },
  backup: {
    autoBackup: asBoolean('autoBackup'),
    backupFrequency: oneOf('backupFrequency', ['hourly', 'daily', 'weekly', 'monthly']),
    retentionPeriod: wholeNumber('retentionPeriod (days)', 1, 3650),
    backupLocation: value =>
      value === 'local'
        ? { value }
        : { error: 'Only local backups (the server backup volume) are available; cloud storage is not configured' }
  }
};

const updateSettingsSection = (section: SettingsSection) => async (req: Request, res: Response) => {
  try {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ success: false, message: 'Request body must be a JSON object' });
    }

    const update: Record<string, unknown> = {};
    for (const [field, rule] of Object.entries(SETTINGS_RULES[section])) {
      if (body[field] === undefined) continue;
      const result = rule(body[field]);
      if (result.error) return res.status(400).json({ success: false, message: result.error });
      update[`${section}.${field}`] = result.value;
    }
    if (Object.keys(update).length === 0) {
      return res.status(400).json({ success: false, message: `No ${section} settings fields were provided` });
    }

    const settings = await AdminSettings.findOneAndUpdate(
      {},
      { $set: update },
      { new: true, upsert: true, runValidators: true }
    );

    await ActivityLog.create({
      user: req.user?._id,
      userName: req.user?.name || 'Admin',
      action: 'update',
      resource: 'settings',
      resourceType: 'other',
      status: 'success',
      details: `Updated ${section} settings`,
      ipAddress: req.ip || 'unknown'
    });

    res.json(settings.toObject()[section]);
  } catch (error: any) {
    logger.error(`Update ${section} settings error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updateGeneralSettings = updateSettingsSection('general');
export const updateSecuritySettings = updateSettingsSection('security');
export const updateNotificationSettings = updateSettingsSection('notifications');
export const updateBackupSettings = updateSettingsSection('backup');

// Runs a real database backup; backupService records lastBackupDate only when it succeeds
export const triggerManualBackup = async (req: Request, res: Response) => {
  try {
    const backup = await runManualBackup({ id: req.user?._id, name: req.user?.name, email: req.user?.email });

    await ActivityLog.create({
      user: req.user?._id,
      userName: req.user?.name || 'Admin',
      action: 'create',
      resource: 'backup',
      resourceType: 'other',
      status: 'success',
      details: `Manual backup created: ${backup.fileName}`,
      ipAddress: req.ip || 'unknown'
    });

    res.json({
      success: true,
      timestamp: backup.completedAt.toISOString(),
      backup: {
        backupId: backup.backupId,
        fileName: backup.fileName,
        size: backup.size,
        durationMs: backup.durationMs,
        collections: backup.collections.length
      }
    });
  } catch (error: any) {
    if (error instanceof BackupRequestError) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    logger.error(`Trigger manual backup error: ${error.message}`);
    res.status(500).json({ success: false, message: `Backup failed: ${error.message}` });
  }
};

// Export logs
export const exportLogs = async (req: Request, res: Response) => {
  try {
    logger.info('Export logs request received', { 
      format: req.query.format, 
      user: req.user?.name,
      headers: req.headers.authorization ? 'Bearer token present' : 'No auth header'
    });
    
    const { format } = req.query;
    
    if (!format || !['text', 'pdf', 'excel', 'csv'].includes(format as string)) {
      return res.status(400).json({ success: false, message: 'Invalid format. Use text, pdf, excel, or csv' });
    }
    
    const logs = await ActivityLog.find().populate('user', 'name email').sort({ timestamp: -1 }).limit(1000);
    logger.info(`Found ${logs.length} logs to export`);

    // Set CORS headers
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin || 'http://localhost:3000');
    res.setHeader('Access-Control-Allow-Methods', 'GET');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Credentials', 'true');

    // Log the export activity first
    await ActivityLog.create({
      user: req.user?._id,
      userName: req.user?.name || 'Admin',
      action: 'export',
      resource: 'logs',
      status: 'success',
      details: `Exported logs as ${format}`,
      ipAddress: req.ip || 'unknown'
    });

    if (format === 'text') {
      const textContent = logs.map(log => 
        `${log.timestamp.toISOString()} | ${log.userName || (log.user as any)?.name || 'Unknown'} | ${log.action} | ${log.resource} | ${log.status || 'success'} | ${log.details || ''}`
      ).join('\n');
      
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="activity-logs.txt"');
      res.send(textContent);
    } else if (format === 'pdf') {
      // Generate actual PDF content
      const jsPDF = require('jspdf').jsPDF;
      const doc = new jsPDF();
      
      // Add title
      doc.setFontSize(16);
      doc.text('ACTIVITY LOGS REPORT', 20, 20);
      
      // Add logs
      let yPosition = 40;
      doc.setFontSize(10);
      
      logs.slice(0, 50).forEach((log, index) => {
        if (yPosition > 280) {
          doc.addPage();
          yPosition = 20;
        }
        
        const logText = `${log.timestamp.toISOString()} | ${log.userName || (log.user as any)?.name || 'Unknown'} | ${log.action} | ${log.resource} | ${log.status || 'success'}`;
        doc.text(logText, 20, yPosition);
        yPosition += 5;
      });
      
      const pdfBuffer = Buffer.from(doc.output('arraybuffer'));
      
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="activity-logs.pdf"');
      res.send(pdfBuffer);
    } else if (format === 'excel') {
      // CSV format for Excel compatibility
      const csvContent = [
        'Timestamp,User,Action,Resource,Status,Details,IP Address',
        ...logs.map(log => 
          `"${log.timestamp.toISOString()}","${log.userName || (log.user as any)?.name || 'Unknown'}","${log.action}","${log.resource}","${log.status || 'success'}","${(log.details || '').replace(/"/g, '""')}","${log.ipAddress || 'N/A'}"`
        )
      ].join('\n');
      
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="activity-logs.csv"');
      res.send(csvContent);
    } else if (format === 'csv') {
      // Pure CSV format
      const csvContent = [
        'Timestamp,User,Action,Resource,Status,Details,IP Address',
        ...logs.map(log => 
          `"${log.timestamp.toISOString()}","${log.userName || (log.user as any)?.name || 'Unknown'}","${log.action}","${log.resource}","${log.status || 'success'}","${(log.details || '').replace(/"/g, '""')}","${log.ipAddress || 'N/A'}"`
        )
      ].join('\n');
      
      res.setHeader('Content-Type', 'application/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="activity-logs.csv"');
      res.send(csvContent);
    }
    
    logger.info('Export logs completed successfully', { format, user: req.user?.name });
  } catch (error: any) {
    logger.error(`Export logs error: ${error.message}`, { stack: error.stack });
    res.status(500).json({ success: false, message: error.message });
  }
};