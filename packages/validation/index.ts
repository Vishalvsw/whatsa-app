import { z } from 'zod';

export const UserRoleSchema = z.enum([
  'SUPER_ADMIN',
  'BUSINESS_OWNER',
  'BUSINESS_ADMIN',
  'CAMPAIGN_MANAGER',
  'AGENT',
  'VIEWER',
]);

export const BusinessTypeSchema = z.enum([
  'SCHOOL',
  'HOME_CLEANING',
  'RESTAURANT',
  'REAL_ESTATE',
  'RETAIL',
  'HOTEL',
  'HOSPITAL_CLINIC',
  'COLLEGE',
  'MARKETING_AGENCY',
  'GENERAL',
]);

export const RegisterSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(80),
  email: z.string().trim().email('Enter a valid work email address').max(120),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Z]/, 'Include at least one uppercase letter')
    .regex(/[0-9]/, 'Include at least one number'),
  organizationName: z.string().trim().min(2, 'Business or organization name is required').max(100),
  businessType: BusinessTypeSchema,
  timezone: z.string().trim().min(2).max(60),
});

export const LoginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const ForgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
});

export const ResetPasswordSchema = z.object({
  token: z.string().trim().min(10, 'Reset token is required'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Z]/, 'Include at least one uppercase letter')
    .regex(/[0-9]/, 'Include at least one number'),
});

export const VerifyEmailSchema = z.object({
  token: z.string().trim().min(8, 'Verification token is required'),
});

export const CreateWorkspaceSchema = z.object({
  name: z.string().trim().min(2, 'Workspace name must be at least 2 characters').max(80),
  businessType: BusinessTypeSchema,
  timezone: z.string().trim().min(2).max(60),
  countryCode: z.string().trim().min(2).max(4),
  website: z.string().trim().max(160).optional().or(z.literal('')),
  supportPhone: z.string().trim().max(30).optional().or(z.literal('')),
});

export const UpdateWorkspaceSchema = CreateWorkspaceSchema.partial();

export const InviteMemberSchema = z.object({
  email: z.string().trim().email('Valid email required').max(120),
  role: z.enum(['BUSINESS_ADMIN', 'CAMPAIGN_MANAGER', 'AGENT', 'VIEWER']),
});

export const UpdateMemberRoleSchema = z.object({
  role: z.enum(['BUSINESS_ADMIN', 'CAMPAIGN_MANAGER', 'AGENT', 'VIEWER']),
});

export const PasswordPolicySchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Z]/, 'Include at least one uppercase letter')
  .regex(/[0-9]/, 'Include at least one number');

export const BootstrapDemoSchema = z.object({
  fullName: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Enter a valid email address').max(120),
  password: PasswordPolicySchema,
  workspaceName: z.string().trim().min(2).max(80).optional(),
});

export const CreateClientAccountSchema = z.object({
  fullName: z.string().trim().min(2, 'Client name must be at least 2 characters').max(80),
  email: z.string().trim().email('Enter a valid client email address').max(120),
  password: PasswordPolicySchema,
  role: z.enum(['BUSINESS_ADMIN', 'CAMPAIGN_MANAGER', 'AGENT', 'VIEWER']),
});

export const ResetMemberPasswordSchema = z.object({
  password: PasswordPolicySchema,
});

export type RegisterInput = z.infer<typeof RegisterSchema>;
export type LoginInput = z.infer<typeof LoginSchema>;
export type CreateWorkspaceInput = z.infer<typeof CreateWorkspaceSchema>;
export type UpdateWorkspaceInput = z.infer<typeof UpdateWorkspaceSchema>;
export type InviteMemberInput = z.infer<typeof InviteMemberSchema>;
export type BootstrapDemoInput = z.infer<typeof BootstrapDemoSchema>;
export type CreateClientAccountInput = z.infer<typeof CreateClientAccountSchema>;
export type ResetMemberPasswordInput = z.infer<typeof ResetMemberPasswordSchema>;
