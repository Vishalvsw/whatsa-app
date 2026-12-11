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
  HOME_CLEANING: 'Home Cleaning Business',
  RESTAURANT: 'Restaurant & Cafe',
  REAL_ESTATE: 'Real Estate Business',
  RETAIL: 'Retail & E-commerce',
  HOTEL: 'Hotel & Hospitality',
  HOSPITAL_CLINIC: 'Hospital & Clinic',
  COLLEGE: 'College & University',
  MARKETING_AGENCY: 'Marketing Agency',
  GENERAL: 'General Business',
};

export interface TargetCategoryPreset {
  id: BusinessType;
  label: string;
  shortLabel: string;
  defaultCampaignName: string;
  defaultObjective: string;
  preferredTemplateId: string;
}

export const TARGET_CAMPAIGN_CATEGORIES: TargetCategoryPreset[] = [
  {
    id: 'SCHOOL',
    label: 'School',
    shortLabel: 'School',
    defaultCampaignName: 'School Admissions & Parent Update',
    defaultObjective: 'Notify parents about admissions, PTM schedule, and campus tours',
    preferredTemplateId: 'tpl_school_admissions',
  },
  {
    id: 'HOME_CLEANING',
    label: 'Home Cleaning Business',
    shortLabel: 'Home Cleaning',
    defaultCampaignName: 'Home Deep Cleaning Weekend Offer',
    defaultObjective: 'Promote full home, sofa, and kitchen cleaning slots',
    preferredTemplateId: 'tpl_home_cleaning',
  },
  {
    id: 'RESTAURANT',
    label: 'Restaurant & Cafe',
    shortLabel: 'Restaurant',
    defaultCampaignName: 'Weekend Dining & Combo Special',
    defaultObjective: 'Drive weekend table bookings and takeaway combo orders',
    preferredTemplateId: 'tpl_restaurant_special',
  },
  {
    id: 'REAL_ESTATE',
    label: 'Real Estate Business',
    shortLabel: 'Real Estate',
    defaultCampaignName: 'Weekend Property Site Visit Invite',
    defaultObjective: 'Invite qualified homebuyers for weekend site visits and floor plans',
    preferredTemplateId: 'tpl_real_estate_visit',
  },
  {
    id: 'RETAIL',
    label: 'Retail & Store',
    shortLabel: 'Retail',
    defaultCampaignName: 'VIP Store Offer Broadcast',
    defaultObjective: 'Drive store walk-ins and online orders with verified customer offers',
    preferredTemplateId: 'tpl_festive_vip',
  },
  {
    id: 'HOSPITAL_CLINIC',
    label: 'Hospital & Clinic',
    shortLabel: 'Clinic',
    defaultCampaignName: 'Health Checkup & Appointment Alert',
    defaultObjective: 'Share preventive health camp slots and appointment reminders',
    preferredTemplateId: 'tpl_festive_vip',
  },
  {
    id: 'HOTEL',
    label: 'Hotel & Hospitality',
    shortLabel: 'Hotel',
    defaultCampaignName: 'Weekend Staycation & Room Offer',
    defaultObjective: 'Promote seasonal room packages and direct WhatsApp bookings',
    preferredTemplateId: 'tpl_festive_vip',
  },
  {
    id: 'GENERAL',
    label: 'General / All Businesses',
    shortLabel: 'General',
    defaultCampaignName: 'Verified Customer Broadcast',
    defaultObjective: 'Deliver approved WhatsApp updates to verified opt-in contacts',
    preferredTemplateId: 'tpl_festive_vip',
  },
];

export function getTargetCategoryLabel(category?: BusinessType | string | null): string {
  if (!category) return 'General';
  return BUSINESS_TYPE_LABELS[category as BusinessType] || String(category).replace(/_/g, ' ');
}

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
