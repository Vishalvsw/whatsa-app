export interface PhoneNormalizationResult {
  valid: boolean;
  e164: string | null;
  countryCode: string | null;
  issueCode: string | null;
  issueMessage: string | null;
}

const REGION_DIAL_CODES: Record<string, { code: string; minLen: number; maxLen: number }> = {
  IN: { code: '+91', minLen: 10, maxLen: 10 },
  US: { code: '+1', minLen: 10, maxLen: 10 },
  CA: { code: '+1', minLen: 10, maxLen: 10 },
  GB: { code: '+44', minLen: 10, maxLen: 10 },
  AE: { code: '+971', minLen: 9, maxLen: 9 },
  SG: { code: '+65', minLen: 8, maxLen: 8 },
  AU: { code: '+61', minLen: 9, maxLen: 9 },
};

const KNOWN_COUNTRY_PREFIXES = ['971', '91', '65', '61', '44', '1'];

export function normalizePhoneE164(
  rawPhone: string | null | undefined,
  rawCountryCode?: string | null,
  defaultRegion = 'IN'
): PhoneNormalizationResult {
  if (!rawPhone || !String(rawPhone).trim()) {
    return {
      valid: false,
      e164: null,
      countryCode: null,
      issueCode: 'MISSING_PHONE',
      issueMessage: 'Phone number is missing',
    };
  }

  let cleaned = String(rawPhone).trim().replace(/[\s\-().]/g, '');
  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }

  const ccDigits = rawCountryCode ? String(rawCountryCode).replace(/\D/g, '') : '';
  if (ccDigits && !cleaned.startsWith('+')) {
    cleaned = `+${ccDigits}${cleaned.replace(/^0+/, '')}`;
  }

  if (cleaned.startsWith('+')) {
    const digits = cleaned.slice(1);
    if (!/^\d+$/.test(digits)) {
      return {
        valid: false,
        e164: null,
        countryCode: null,
        issueCode: 'INVALID_PHONE_FORMAT',
        issueMessage: `Phone number '${rawPhone}' contains non-numeric characters`,
      };
    }
    if (digits.length < 8 || digits.length > 15) {
      return {
        valid: false,
        e164: null,
        countryCode: null,
        issueCode: 'INVALID_PHONE_FORMAT',
        issueMessage: `Phone number '${rawPhone}' failed E.164 length validation`,
      };
    }

    const matchedPrefix = KNOWN_COUNTRY_PREFIXES.find((p) => digits.startsWith(p));
    if (matchedPrefix === '91') {
      const subscriber = digits.slice(2);
      if (subscriber.length !== 10 || !/^[6-9]/.test(subscriber)) {
        return {
          valid: false,
          e164: null,
          countryCode: '+91',
          issueCode: 'INVALID_PHONE_FORMAT',
          issueMessage: `Indian phone number '${rawPhone}' must be 10 digits starting with 6-9`,
        };
      }
    }

    const ccOut = matchedPrefix ? `+${matchedPrefix}` : `+${digits.slice(0, 2)}`;
    return {
      valid: true,
      e164: `+${digits}`,
      countryCode: ccOut,
      issueCode: null,
      issueMessage: null,
    };
  }

  // Local number without + prefix — normalize using defaultRegion
  if (!/^\d+$/.test(cleaned)) {
    return {
      valid: false,
      e164: null,
      countryCode: null,
      issueCode: 'INVALID_PHONE_FORMAT',
      issueMessage: `Phone number '${rawPhone}' failed E.164 validation`,
    };
  }

  const localDigits = cleaned.replace(/^0+/, '');
  const region = REGION_DIAL_CODES[defaultRegion] || REGION_DIAL_CODES.IN;

  // Check if user pasted country code without '+' (e.g. 919876543210)
  if (defaultRegion === 'IN' && localDigits.length === 12 && localDigits.startsWith('91')) {
    const subscriber = localDigits.slice(2);
    if (/^[6-9]\d{9}$/.test(subscriber)) {
      return {
        valid: true,
        e164: `+91${subscriber}`,
        countryCode: '+91',
        issueCode: null,
        issueMessage: null,
      };
    }
  }

  if (localDigits.length < region.minLen || localDigits.length > region.maxLen) {
    return {
      valid: false,
      e164: null,
      countryCode: region.code,
      issueCode: 'INVALID_PHONE_FORMAT',
      issueMessage: `Phone number '${rawPhone}' does not match ${defaultRegion} length (${region.minLen} digits)`,
    };
  }

  if (defaultRegion === 'IN' && !/^[6-9]/.test(localDigits)) {
    return {
      valid: false,
      e164: null,
      countryCode: '+91',
      issueCode: 'INVALID_PHONE_FORMAT',
      issueMessage: `Indian mobile '${rawPhone}' must start with 6, 7, 8, or 9`,
    };
  }

  return {
    valid: true,
    e164: `${region.code}${localDigits}`,
    countryCode: region.code,
    issueCode: null,
    issueMessage: null,
  };
}

const EMAIL_REGEX = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/;

export function validateContactRow(
  row: { fullName?: string; phoneRaw?: string; countryCode?: string; email?: string },
  defaultRegion = 'IN'
): {
  phone: PhoneNormalizationResult;
  emailValid: boolean | null;
  issues: string[];
} {
  const issues: string[] = [];
  const phone = normalizePhoneE164(row.phoneRaw, row.countryCode, defaultRegion);
  if (!phone.valid && phone.issueCode) {
    issues.push(phone.issueCode);
  }
  const fullName = (row.fullName || '').trim();
  if (!fullName) {
    issues.push('MISSING_NAME');
  }
  const email = (row.email || '').trim();
  let emailValid: boolean | null = null;
  if (email) {
    emailValid = EMAIL_REGEX.test(email);
    if (!emailValid) {
      issues.push('INVALID_EMAIL_FORMAT');
    }
  }
  return { phone, emailValid, issues };
}

export const COLUMN_SYNONYMS: Record<string, string[]> = {
  full_name: ['full_name', 'fullname', 'name', 'customer_name', 'contact_name', 'first_name'],
  phone: ['phone', 'phone_number', 'mobile', 'whatsapp', 'whatsapp_number', 'contact', 'tel'],
  country_code: ['country_code', 'cc', 'dial_code', 'isd'],
  email: ['email', 'email_address', 'e-mail', 'mail'],
  city: ['city', 'town'],
  state: ['state', 'province', 'region'],
  country: ['country', 'nation'],
  business_name: ['business_name', 'company', 'company_name', 'organization'],
  source: ['source', 'lead_source', 'origin'],
};

export function autoDetectMapping(headers: string[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const lowerHeaders = new Map<string, string>();
  for (const h of headers) {
    lowerHeaders.set(h.trim().toLowerCase().replace(/\s+/g, '_'), h);
  }
  for (const [target, syns] of Object.entries(COLUMN_SYNONYMS)) {
    for (const syn of syns) {
      const match = lowerHeaders.get(syn);
      if (match) {
        mapping[target] = match;
        break;
      }
    }
  }
  return mapping;
}

export function parseCsvContent(csvText: string): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const lines: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  const normalized = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\n') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        lines.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      lines.push(currentRow);
    }
  }

  if (lines.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = lines[0].map((h, idx) => h || `col_${idx}`);
  const rows: Record<string, string>[] = [];
  for (let r = 1; r < lines.length; r++) {
    const rowObj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      rowObj[headers[c]] = lines[r][c] ?? '';
    }
    rows.push(rowObj);
  }
  return { headers, rows };
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
