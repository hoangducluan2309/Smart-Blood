import type { UserRole } from '../types/api';

/**
 * Return the default portal path for a given user role.
 */
export function getDefaultPortalPath(role?: UserRole | null): string {
  switch (role) {
    case 'ADMIN':
    case 'RED_CROSS_STAFF':
      return '/app/dashboard';
    case 'HOSPITAL_STAFF':
      return '/app/hospital';
    case 'REGISTERED_DONOR':
      return '/app/donor';
    default:
      return '/login';
  }
}

/**
 * Return the post-login destination, respecting a safe `/app/` redirect when present.
 */
export function getPostLoginPath(role: UserRole, redirect?: string | null): string {
  if (redirect && redirect.startsWith('/app/') && !redirect.startsWith('//')) {
    return redirect;
  }
  return getDefaultPortalPath(role);
}
