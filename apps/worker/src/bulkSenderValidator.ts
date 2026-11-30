import type { Contact, WhatsAppTemplate } from '../../../server/types';

export interface VariableMapping {
  placeholder: string; // e.g. "1", "2"
  sourceField: 'fullName' | 'city' | 'email' | 'phoneE164' | 'custom';
  customValue: string;
}

export interface ContactValidationResult {
  contactId: string;
  fullName: string | null;
  phoneRaw: string;
  phoneE164: string | null;
  consentStatus: Contact['consentStatus'];
  formatStatus: Contact['formatStatus'];
  isSuppressed: boolean;
  eligible: boolean;
  reasonCode:
    | 'ELIGIBLE'
    | 'EXCLUDED_NO_CONSENT'
    | 'EXCLUDED_SUPPRESSED'
    | 'EXCLUDED_INVALID_FORMAT'
    | 'TEMPLATE_NOT_APPROVED'
    | 'MISSING_TEMPLATE_VARIABLE';
  reasonMessage: string;
  renderedBody: string | null;
}

export interface BulkValidationSummary {
  templateValid: boolean;
  templateIssues: string[];
  requiredPlaceholders: string[];
  totalSelected: number;
  eligibleCount: number;
  excludedNoConsent: number;
  excludedSuppressed: number;
  excludedInvalidFormat: number;
  missingVariableCount: number;
  results: ContactValidationResult[];
}

export function extractTemplatePlaceholders(template: WhatsAppTemplate): string[] {
  const combined = `${template.headerText || ''} ${template.bodyText || ''}`;
  const matches = new Set<string>();
  const re = /\{\{(\d+)\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(combined)) !== null) {
    matches.add(m[1]);
  }
  return Array.from(matches).sort((a, b) => Number(a) - Number(b));
}

export function resolvePlaceholderValue(
  contact: Contact,
  mapping: VariableMapping | undefined
): string {
  if (!mapping) return '';
  switch (mapping.sourceField) {
    case 'fullName':
      return contact.fullName?.trim() || mapping.customValue.trim() || 'Valued Customer';
    case 'city':
      return contact.city?.trim() || mapping.customValue.trim() || 'your city';
    case 'email':
      return contact.email?.trim() || mapping.customValue.trim();
    case 'phoneE164':
      return contact.phoneE164 || contact.phoneRaw;
    case 'custom':
    default:
      return mapping.customValue.trim();
  }
}

export function renderTemplateBody(
  template: WhatsAppTemplate,
  contact: Contact,
  mappings: VariableMapping[]
): { rendered: string; missingPlaceholders: string[] } {
  const placeholders = extractTemplatePlaceholders(template);
  const missingPlaceholders: string[] = [];
  let text = template.bodyText;

  for (const ph of placeholders) {
    const map = mappings.find((m) => m.placeholder === ph);
    const val = resolvePlaceholderValue(contact, map);
    if (!val) {
      missingPlaceholders.push(ph);
    }
    text = text.replaceAll(`{{${ph}}}`, val || `{{${ph}}}`);
  }

  return { rendered: text, missingPlaceholders };
}

export function validateBulkCampaignPayload(params: {
  template: WhatsAppTemplate | undefined;
  contacts: Contact[];
  suppressedPhones: Set<string>;
  variableMappings: VariableMapping[];
}): BulkValidationSummary {
  const { template, contacts, suppressedPhones, variableMappings } = params;
  const templateIssues: string[] = [];

  if (!template) {
    templateIssues.push('Selected WhatsApp template does not exist.');
    return {
      templateValid: false,
      templateIssues,
      requiredPlaceholders: [],
      totalSelected: contacts.length,
      eligibleCount: 0,
      excludedNoConsent: 0,
      excludedSuppressed: 0,
      excludedInvalidFormat: 0,
      missingVariableCount: 0,
      results: [],
    };
  }

  if (template.approvalStatus !== 'APPROVED') {
    templateIssues.push(
      `Template "${template.name}" is ${template.approvalStatus}. Meta requires APPROVED status before bulk dispatch.`
    );
  }

  const requiredPlaceholders = extractTemplatePlaceholders(template);
  const templateApproved = template.approvalStatus === 'APPROVED';

  let eligibleCount = 0;
  let excludedNoConsent = 0;
  let excludedSuppressed = 0;
  let excludedInvalidFormat = 0;
  let missingVariableCount = 0;

  const results: ContactValidationResult[] = contacts.map((contact) => {
    const isSuppressed =
      contact.isSuppressed ||
      (Boolean(contact.phoneE164) && suppressedPhones.has(contact.phoneE164 as string));

    if (!templateApproved) {
      return {
        contactId: contact.id,
        fullName: contact.fullName,
        phoneRaw: contact.phoneRaw,
        phoneE164: contact.phoneE164,
        consentStatus: contact.consentStatus,
        formatStatus: contact.formatStatus,
        isSuppressed,
        eligible: false,
        reasonCode: 'TEMPLATE_NOT_APPROVED',
        reasonMessage: 'Template is not APPROVED',
        renderedBody: null,
      };
    }

    if (isSuppressed) {
      excludedSuppressed++;
      return {
        contactId: contact.id,
        fullName: contact.fullName,
        phoneRaw: contact.phoneRaw,
        phoneE164: contact.phoneE164,
        consentStatus: contact.consentStatus,
        formatStatus: contact.formatStatus,
        isSuppressed: true,
        eligible: false,
        reasonCode: 'EXCLUDED_SUPPRESSED',
        reasonMessage: 'Contact is on the STOP opt-out suppression list',
        renderedBody: null,
      };
    }

    if (contact.formatStatus !== 'VALID' || !contact.phoneE164) {
      excludedInvalidFormat++;
      return {
        contactId: contact.id,
        fullName: contact.fullName,
        phoneRaw: contact.phoneRaw,
        phoneE164: contact.phoneE164,
        consentStatus: contact.consentStatus,
        formatStatus: contact.formatStatus,
        isSuppressed: false,
        eligible: false,
        reasonCode: 'EXCLUDED_INVALID_FORMAT',
        reasonMessage: 'Phone number is missing valid E.164 normalization',
        renderedBody: null,
      };
    }

    if (contact.consentStatus !== 'VERIFIED') {
      excludedNoConsent++;
      return {
        contactId: contact.id,
        fullName: contact.fullName,
        phoneRaw: contact.phoneRaw,
        phoneE164: contact.phoneE164,
        consentStatus: contact.consentStatus,
        formatStatus: contact.formatStatus,
        isSuppressed: false,
        eligible: false,
        reasonCode: 'EXCLUDED_NO_CONSENT',
        reasonMessage: `Consent status is ${contact.consentStatus}; VERIFIED opt-in required`,
        renderedBody: null,
      };
    }

    const { rendered, missingPlaceholders } = renderTemplateBody(template, contact, variableMappings);
    if (missingPlaceholders.length > 0) {
      missingVariableCount++;
      return {
        contactId: contact.id,
        fullName: contact.fullName,
        phoneRaw: contact.phoneRaw,
        phoneE164: contact.phoneE164,
        consentStatus: contact.consentStatus,
        formatStatus: contact.formatStatus,
        isSuppressed: false,
        eligible: false,
        reasonCode: 'MISSING_TEMPLATE_VARIABLE',
        reasonMessage: `Missing value for template variable(s): ${missingPlaceholders.map((p) => `{{${p}}}`).join(', ')}`,
        renderedBody: rendered,
      };
    }

    eligibleCount++;
    return {
      contactId: contact.id,
      fullName: contact.fullName,
      phoneRaw: contact.phoneRaw,
      phoneE164: contact.phoneE164,
      consentStatus: contact.consentStatus,
      formatStatus: contact.formatStatus,
      isSuppressed: false,
      eligible: true,
      reasonCode: 'ELIGIBLE',
      reasonMessage: 'Verified opt-in and valid template mapping',
      renderedBody: rendered,
    };
  });

  return {
    templateValid: templateApproved,
    templateIssues,
    requiredPlaceholders,
    totalSelected: contacts.length,
    eligibleCount,
    excludedNoConsent,
    excludedSuppressed,
    excludedInvalidFormat,
    missingVariableCount,
    results,
  };
}
