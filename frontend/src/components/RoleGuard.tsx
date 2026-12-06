"use client";

import React, { ReactNode, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth, UserRole } from '@/contexts/AuthContext';
import { ROLE_LEVELS } from '@/lib/permissions';

interface RoleGuardProps {
  children: ReactNode;
  requiredRoles?: UserRole[];
  minimumRole?: UserRole;
  /** Also admits anyone holding this permission (or '*'), whatever their role level. */
  permission?: string;
  redirectTo?: string;
}

const LEVEL_BY_ROLE: Record<UserRole, number> = {
  [UserRole.ROOT]: ROLE_LEVELS.ROOT,
  [UserRole.SUPER_ADMIN]: ROLE_LEVELS.SUPER_ADMIN,
  [UserRole.ADMIN]: ROLE_LEVELS.ADMIN,
  [UserRole.MANAGER]: ROLE_LEVELS.MANAGER,
  [UserRole.EMPLOYEE]: ROLE_LEVELS.EMPLOYEE,
  [UserRole.NORMAL]: ROLE_LEVELS.NORMAL
};

const RoleGuard: React.FC<RoleGuardProps> = ({
  children,
  requiredRoles,
  minimumRole,
  permission,
  redirectTo = '/login',
}) => {
  const { isAuthenticated, loading, hasMinimumLevel, hasPermission, user } = useAuth();
  const router = useRouter();

  const hasRequiredRole = (roles: UserRole[]): boolean => {
    if (!user || !user.role) return false;

    const userRole = typeof user.role === 'string' ? user.role : user.role?.name || '';
    const userRoleName = userRole.toLowerCase().trim();

    if (userRoleName === 'root') return true;

    return roles.some(role => userRoleName === String(role).toLowerCase().trim());
  };

  // A wildcard grant, or the page's own permission, admits regardless of level or role name.
  const holdsGrant = hasPermission('*') || (!!permission && hasPermission(permission));
  const allowed =
    holdsGrant ||
    ((!requiredRoles || hasRequiredRole(requiredRoles)) &&
      (!minimumRole || hasMinimumLevel(LEVEL_BY_ROLE[minimumRole] || 0)));

  useEffect(() => {
    if (loading) return;
    if (!isAuthenticated) {
      router.push(redirectTo);
    } else if (!allowed) {
      router.push('/dashboard');
    }
  }, [isAuthenticated, loading, allowed, router, redirectTo]);

  // Show nothing while checking authentication or during redirection
  if (loading || !isAuthenticated) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  if (!allowed) {
    return null;
  }

  return <>{children}</>;
};

export default RoleGuard;
