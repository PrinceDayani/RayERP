import { Request, Response, NextFunction } from 'express';
import { hasPermission, isAdmin, isRoot } from '../utils/effectivePermissions';
import { logger } from '../utils/logger';

/**
 * Finance module gate: administrators pass; everyone else needs finance.view (role or
 * department permission) plus the specific permission for the action.
 */
export const requireFinanceAccess = (specificPermission: string) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        return res.status(401).json({ message: 'Authentication required' });
      }

      if (await isAdmin(req.user)) return next();

      if (!(await hasPermission(req.user, 'finance.view'))) {
        return res.status(403).json({
          message: 'Finance module access required',
          required: 'finance.view'
        });
      }

      if (!(await hasPermission(req.user, specificPermission))) {
        return res.status(403).json({
          message: 'Insufficient permissions',
          required: specificPermission
        });
      }

      next();
    } catch (error: any) {
      logger.error('Finance permission error', { message: error?.message });
      res.status(500).json({ message: 'Internal server error' });
    }
  };
};

/**
 * Separation of duties: true when the acting user created the record and is not Root,
 * so they may not approve or post it themselves.
 */
export const isSelfApproval = (user: any, creator: any): boolean => {
  if (!user || !creator || isRoot(user)) return false;
  const creatorId = creator._id ?? creator;
  return String(creatorId) === String(user._id);
};
