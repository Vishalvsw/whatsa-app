export type UserRole =
  | 'SUPER_ADMIN'
  | 'BUSINESS_OWNER'
  | 'BUSINESS_ADMIN'
  | 'CAMPAIGN_MANAGER'
  | 'AGENT'
  | 'VIEWER';

export type BusinessType =
  | 'SCHOOL'
  | 'HOME_CLEANING'
  | 'RESTAURANT'
  | 'REAL_ESTATE'
  | 'RETAIL'
  | 'HOTEL'
  | 'HOSPITAL_CLINIC'
  | 'COLLEGE'
  | 'MARKETING_AGENCY'
  | 'GENERAL';

export type PlanTier = 'STARTER' | 'GROWTH' | 'PROFESSIONAL' | 'ENTERPRISE';

export type Permission =
  | 'workspace:read'
  | 'workspace:update'
  | 'team:invite'
  | 'team:manage'
  | 'contacts:read'
  | 'contacts:write'
  | 'templates:read'
  | 'templates:write'
  | 'campaigns:read'
  | 'campaigns:write'
  | 'campaigns:approve'
  | 'billing:manage'
  | 'audit:read'
  | 'platform:admin';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  emailVerified: boolean;
  authProvider: 'PASSWORD' | 'GOOGLE';
  firebaseUid?: string | null;
  timezone: string;
  platformRole: 'USER' | 'SUPER_ADMIN';
  createdAt: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  ownerUserId: string;
  planTier: PlanTier;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: string;
}

export interface Workspace {
  id: string;
  organizationId: string;
  name: string;
  businessType: BusinessType;
  timezone: string;
  countryCode: string;
  website?: string | null;
  supportPhone?: string | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceMembership {
  id: string;
  workspaceId: string;
  organizationId: string;
  userId: string;
  role: UserRole;
  status: 'ACTIVE' | 'INVITED' | 'REVOKED';
  createdAt: string;
}

export interface WorkspaceWithRole extends Workspace {
  role: UserRole;
  planTier: PlanTier;
  organizationName: string;
}

export interface UserSessionInfo {
  id: string;
  userId: string;
  activeWorkspaceId: string | null;
  deviceLabel: string;
  ipAddress: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface TeamInvitation {
  id: string;
  workspaceId: string;
  email: string;
  role: UserRole;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED';
  invitedByName: string;
  createdAt: string;
  expiresAt: string;
}

export interface AuditLogEntry {
  id: string;
  workspaceId: string | null;
  actorUserId: string | null;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  metadata: Record<string, string | number | boolean | null>;
  ipAddress: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  workspaceId: string;
  title: string;
  message: string;
  category: 'SECURITY' | 'WORKSPACE' | 'CAMPAIGN' | 'COMPLIANCE';
  read: boolean;
  createdAt: string;
}
