import type { BusinessType, Permission, PlanTier, UserRole } from '../types/index.ts';

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  SUPER_ADMIN: [
    'workspace:read',
    'workspace:update',
    'team:invite',
    'team:manage',
    'contacts:read',
    'contacts:write',
    'templates:read',
    'templates:write',
    'campaigns:read',
    'campaigns:write',
    'campaigns:approve',
    'billing:manage',
    'audit:read',
    'platform:admin',
  ],
  BUSINESS_OWNER: [
    'workspace:read',
    'workspace:update',
    'team:invite',
    'team:manage',
    'contacts:read',
    'contacts:write',
    'templates:read',
    'templates:write',
    'campaigns:read',
    'campaigns:write',
    'campaigns:approve',
    'billing:manage',
    'audit:read',
  ],
  BUSINESS_ADMIN: [
    'workspace:read',
    'workspace:update',
    'team:invite',
    'team:manage',
    'contacts:read',
    'contacts:write',
    'templates:read',
    'templates:write',
    'campaigns:read',
    'campaigns:write',
    'campaigns:approve',
    'audit:read',
  ],
  CAMPAIGN_MANAGER: [
    'workspace:read',
    'contacts:read',
    'contacts:write',
    'templates:read',
    'templates:write',
    'campaigns:read',
    'campaigns:write',
    'campaigns:approve',
  ],
  AGENT: ['workspace:read', 'contacts:read', 'templates:read', 'campaigns:read'],
  VIEWER: ['workspace:read', 'contacts:read', 'templates:read', 'campaigns:read'],
};

export function hasPermission(role: UserRole | undefined | null, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export const BUSINESS_TYPE_LABELS: Record<BusinessType, string> = {
  SCHOOL: 'School',
  COLLEGE: 'College & University',
  RESTAURANT: 'Restaurant & Cafe',
  HOTEL: 'Hotel & Hospitality',
  RETAIL: 'Retail & E-commerce',
  HOSPITAL_CLINIC: 'Hospital & Clinic',
  REAL_ESTATE: 'Real Estate',
  MARKETING_AGENCY: 'Marketing Agency',
  GENERAL: 'General Business',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  BUSINESS_OWNER: 'Business Owner',
  BUSINESS_ADMIN: 'Business Admin',
  CAMPAIGN_MANAGER: 'Campaign Manager',
  AGENT: 'Support Agent',
  VIEWER: 'Viewer',
};

export const PLAN_LIMITS: Record<
  PlanTier,
  { name: string; monthlyMessages: number; maxWorkspaces: number; maxContacts: number }
> = {
  STARTER: { name: 'Starter', monthlyMessages: 5000, maxWorkspaces: 1, maxContacts: 2500 },
  GROWTH: { name: 'Growth', monthlyMessages: 25000, maxWorkspaces: 3, maxContacts: 25000 },
  PROFESSIONAL: { name: 'Professional', monthlyMessages: 100000, maxWorkspaces: 10, maxContacts: 100000 },
  ENTERPRISE: { name: 'Enterprise', monthlyMessages: 1000000, maxWorkspaces: 50, maxContacts: 1000000 },
};

export function formatTimestampInTimezone(iso: string, timeZone = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}
