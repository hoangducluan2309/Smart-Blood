import type { UserRole } from '../types/api';

const ROUTE_ALLOWED_ROLES: Record<string, readonly UserRole[]> = {
  '/app/dashboard': ['ADMIN', 'RED_CROSS_STAFF'],
  '/app/events': ['ADMIN', 'RED_CROSS_STAFF'],
  '/app/approvals': ['ADMIN', 'RED_CROSS_STAFF'],
  '/app/medical': ['ADMIN', 'HOSPITAL_STAFF', 'RED_CROSS_STAFF'],
  '/app/inventory': ['ADMIN', 'HOSPITAL_STAFF'],
  '/app/sos': ['ADMIN', 'RED_CROSS_STAFF', 'HOSPITAL_STAFF'],
  '/app/hospital': ['ADMIN', 'RED_CROSS_STAFF', 'HOSPITAL_STAFF'],
  '/app/confirm-bag': ['ADMIN', 'RED_CROSS_STAFF', 'HOSPITAL_STAFF'],
  '/app/vault': ['ADMIN', 'HOSPITAL_STAFF'],
  '/app/admin/users': ['ADMIN'],
  '/app/donor': ['REGISTERED_DONOR'],
};

export function getDefaultPortalPath(role?: UserRole | null): string {
  switch (role) {
    case 'ADMIN':
      return '/app/admin/users';
    case 'RED_CROSS_STAFF':
      return '/app/dashboard';
    case 'HOSPITAL_STAFF':
      return '/app/medical';
    case 'REGISTERED_DONOR':
      return '/app/donor';
    default:
      return '/login';
  }
}

export function canRoleAccessAppPath(role: UserRole, path: string): boolean {
  const pathname = path.split(/[?#]/)[0]?.replace(/\/+$/, '') || '';
  const allowedRoles = ROUTE_ALLOWED_ROLES[pathname];
  return Array.isArray(allowedRoles) && allowedRoles.includes(role);
}

export function getPostLoginPath(role: UserRole, redirect?: string | null): string {
  if (
    redirect &&
    redirect.startsWith('/app/') &&
    !redirect.startsWith('//') &&
    canRoleAccessAppPath(role, redirect)
  ) {
    return redirect;
  }
  return getDefaultPortalPath(role);
}
