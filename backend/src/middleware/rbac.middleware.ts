import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';
import { ADMIN_LEVEL, hasAnyPermission, hasPermission, isRoot, peekEffectivePermissions, roleLevel } from '../utils/effectivePermissions';

interface AuthenticatedRequest extends Request {
  user?: any;
}

export const requirePermission = (permission: string) => {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        return res.status(401).json({ message: 'Authentication required' });
      }
      if (!(await hasPermission(req.user, permission))) {
        return res.status(403).json({ message: 'Insufficient permissions' });
      }
      next();
    } catch (error: any) {
      logger.error('RBAC middleware error', { message: error?.message });
      res.status(500).json({ message: 'Internal server error' });
    }
  };
};

/**
 * True when the user can administer workflows (templates, skipping steps,
 * viewing all instances): Root, wildcard or workflows.manage (from the role or a department),
 * or an administrator-level role. protect resolves the department grants for each request.
 */
export function canManageWorkflows(user: any): boolean {
  if (!user) return false;
  if (isRoot(user)) return true;
  const permissions = peekEffectivePermissions(user)
    ?? new Set<string>(Array.isArray(user.role?.permissions) ? user.role.permissions : []);
  if (permissions.has('*') || permissions.has('workflows.manage')) return true;
  return roleLevel(user) >= ADMIN_LEVEL;
}

export const requireWorkflowManager = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }
  if (!canManageWorkflows(req.user)) {
    return res.status(403).json({
      success: false,
      message: 'Workflow template management requires administrator access'
    });
  }
  next();
};

export const requireAnyPermission = (permissions: string[]) => {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        return res.status(401).json({ message: 'Authentication required' });
      }
      if (!(await hasAnyPermission(req.user, permissions))) {
        return res.status(403).json({ message: 'Insufficient permissions' });
      }
      next();
    } catch (error: any) {
      logger.error('RBAC middleware error', { message: error?.message });
      res.status(500).json({ message: 'Internal server error' });
    }
  };
};
