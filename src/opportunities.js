const API_BASE_URL = process.env.REACT_APP_SAM_API_BASE_URL || 'https://api.sam.gov';
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

const CURRENCY_FORMATTER = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
});

export const SAM_API_DOCS_URL = 'https://open.gsa.gov/api/get-opportunities-public-api/';

export const PROCUREMENT_TYPE_OPTIONS = [
  { value: 'u', label: 'Justification (J&A)' },
  { value: 'p', label: 'Pre-solicitation' },
  { value: 'a', label: 'Award notice' },
  { value: 'r', label: 'Sources sought' },
  { value: 's', label: 'Special notice' },
  { value: 'o', label: 'Solicitation' },
  { value: 'g', label: 'Sale of surplus' },
  { value: 'k', label: 'Combined synopsis / solicitation' },
  { value: 'i', label: 'Intent to bundle' },
];

export const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'archived', label: 'Archived' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'deleted', label: 'Deleted' },
];

export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100];

export function cleanValue(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim();

  if (!text) {
    return null;
  }

  if (text.toLowerCase() === 'null' || text.toLowerCase() === 'undefined') {
    return null;
  }

  return text;
}

function toInputDate(date) {
  return date.toISOString().slice(0, 10);
}

function toApiDate(value) {
  const cleaned = cleanValue(value);

  if (!cleaned) {
    return '';
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    const [year, month, day] = cleaned.split('-');
    return `${month}/${day}/${year}`;
  }

  return cleaned;
}

function parseDate(value) {
  const cleaned = cleanValue(value);

  if (!cleaned) {
    return null;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    return new Date(`${cleaned}T00:00:00`);
  }

  const normalized = cleaned.includes(' ') ? cleaned.replace(' ', 'T') : cleaned;
  const parsed = new Date(normalized);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function appendIfPresent(params, key, value) {
  const cleaned = cleanValue(value);

  if (cleaned) {
    params.set(key, cleaned);
  }
}

function parseResponseBody(text) {
  if (!text) {
    return {};
  }

  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

function createHttpError(status, body) {
  const message =
    cleanValue(body?.error?.message) ||
    cleanValue(body?.message) ||
    cleanValue(body?.errorMessage) ||
    (status === 400
      ? 'SAM.gov rejected the request. Check the date range and filter values.'
      : status === 403
        ? 'SAM.gov rejected the API key or the request quota was exceeded.'
        : status === 500
          ? 'SAM.gov returned an internal server error.'
          : `SAM.gov returned HTTP ${status}.`);

  const error = new Error(message);
  error.status = status;
  return error;
}

function buildQueryParams(filters) {
  const params = new URLSearchParams();

  params.set('api_key', filters.apiKey.trim());
  params.set('postedFrom', toApiDate(filters.postedFrom));
  params.set('postedTo', toApiDate(filters.postedTo));
  params.set('limit', String(Number(filters.limit) || 25));
  params.set('offset', String(Number(filters.offset) || 0));

  appendIfPresent(params, 'title', filters.title);
  appendIfPresent(params, 'organizationName', filters.organizationName);
  appendIfPresent(params, 'organizationCode', filters.organizationCode);
  appendIfPresent(params, 'solnum', filters.solicitationNumber);
  appendIfPresent(params, 'noticeid', filters.noticeId);
  appendIfPresent(params, 'state', cleanValue(filters.state)?.toUpperCase());
  appendIfPresent(params, 'zip', filters.zip);
  appendIfPresent(params, 'status', filters.status);
  appendIfPresent(params, 'ncode', filters.naicsCode);
  appendIfPresent(params, 'ccode', filters.classificationCode);
  appendIfPresent(params, 'typeOfSetAside', filters.setAsideCode);
  appendIfPresent(params, 'typeOfSetAsideDescription', filters.setAsideDescription);
  appendIfPresent(params, 'rdlfrom', toApiDate(filters.responseDeadlineFrom));
  appendIfPresent(params, 'rdlto', toApiDate(filters.responseDeadlineTo));

  if (Array.isArray(filters.procurementTypes)) {
    filters.procurementTypes.forEach((type) => {
      if (cleanValue(type)) {
        params.append('ptype', type);
      }
    });
  }

  return params;
}

export function createDefaultFilters(savedFilters = {}) {
  const today = new Date();
  const postedFrom = new Date(today);

  postedFrom.setDate(today.getDate() - 30);

  const defaults = {
    apiKey: '',
    title: '',
    organizationName: '',
    organizationCode: '',
    solicitationNumber: '',
    noticeId: '',
    state: '',
    zip: '',
    status: '',
    naicsCode: '',
    classificationCode: '',
    setAsideCode: '',
    setAsideDescription: '',
    responseDeadlineFrom: '',
    responseDeadlineTo: '',
    procurementTypes: [],
    limit: 25,
    offset: 0,
    postedFrom: toInputDate(postedFrom),
    postedTo: toInputDate(today),
  };

  return {
    ...defaults,
    ...savedFilters,
    procurementTypes: Array.isArray(savedFilters.procurementTypes)
      ? savedFilters.procurementTypes
      : defaults.procurementTypes,
  };
}

export function normalizeOpportunity(opportunity) {
  const pointOfContact = Array.isArray(opportunity.pointOfContact)
    ? opportunity.pointOfContact.filter(Boolean)
    : opportunity.pointOfContact
      ? [opportunity.pointOfContact]
      : [];

  const agencyPath =
    cleanValue(opportunity.fullParentPathName) ||
    [
      cleanValue(opportunity.department),
      cleanValue(opportunity.subTier ?? opportunity.subtier),
      cleanValue(opportunity.office),
    ]
      .filter(Boolean)
      .join(' / ') ||
    null;

  return {
    ...opportunity,
    noticeId: cleanValue(opportunity.noticeId),
    title: cleanValue(opportunity.title) || 'Untitled notice',
    solicitationNumber: cleanValue(opportunity.solicitationNumber),
    agencyPath,
    agencyCodePath: cleanValue(opportunity.fullParentPathCode),
    postedDate: cleanValue(opportunity.postedDate),
    responseDeadline: cleanValue(opportunity.responseDeadLine ?? opportunity.reponseDeadLine),
    type: cleanValue(opportunity.type),
    baseType: cleanValue(opportunity.baseType),
    archiveType: cleanValue(opportunity.archiveType),
    archiveDate: cleanValue(opportunity.archiveDate),
    active: cleanValue(opportunity.active),
    description: cleanValue(opportunity.description),
    additionalInfoLink: cleanValue(opportunity.additionalInfoLink),
    uiLink: cleanValue(opportunity.uiLink),
    organizationType: cleanValue(opportunity.organizationType),
    typeOfSetAside: cleanValue(opportunity.typeOfSetAside ?? opportunity.setAsideCode),
    typeOfSetAsideDescription: cleanValue(
      opportunity.typeOfSetAsideDescription ?? opportunity.setAside
    ),
    naicsCode: cleanValue(opportunity.naicsCode),
    classificationCode: cleanValue(opportunity.classificationCode),
    pointOfContact,
    officeAddress: opportunity.officeAddress ?? null,
    placeOfPerformance: opportunity.placeOfPerformance ?? null,
    award: opportunity.award ?? null,
    links: Array.isArray(opportunity.links) ? opportunity.links : [],
    resourceLinks: Array.isArray(opportunity.resourceLinks)
      ? opportunity.resourceLinks.map(cleanValue).filter(Boolean)
      : [],
  };
}

export function normalizeResponse(payload, requestedLimit) {
  const records = Array.isArray(payload.opportunitiesData)
    ? payload.opportunitiesData.map(normalizeOpportunity)
    : [];

  return {
    totalRecords: Number(payload.totalRecords ?? records.length ?? 0),
    limit: Number(payload.limit ?? requestedLimit ?? 0),
    offset: Number(payload.offset ?? 0),
    opportunitiesData: records,
    links: Array.isArray(payload.links) ? payload.links : [],
  };
}

export async function fetchOpportunities(filters, { signal } = {}) {
  const query = buildQueryParams(filters);
  const requestUrl = `${API_BASE_URL}/opportunities/v2/search?${query.toString()}`;

  const response = await fetch(requestUrl, {
    signal,
    headers: {
      Accept: 'application/json, text/plain;q=0.9, */*;q=0.8',
    },
  });

  const text = await response.text();
  const body = parseResponseBody(text);

  if (response.status === 404) {
    return {
      requestUrl,
      data: normalizeResponse({}, filters.limit),
    };
  }

  if (!response.ok) {
    throw createHttpError(response.status, body);
  }

  return {
    requestUrl,
    data: normalizeResponse(body, filters.limit),
  };
}

export function appendApiKeyToUrl(url, apiKey) {
  const cleanedUrl = cleanValue(url);
  const cleanedApiKey = cleanValue(apiKey);

  if (!cleanedUrl || !cleanedApiKey) {
    return cleanedUrl;
  }

  try {
    const nextUrl = new URL(cleanedUrl);
    nextUrl.searchParams.set('api_key', cleanedApiKey);
    return nextUrl.toString();
  } catch {
    return cleanedUrl;
  }
}

export function formatShortDate(value) {
  const parsed = parseDate(value);
  return parsed ? SHORT_DATE_FORMATTER.format(parsed) : 'N/A';
}

export function formatDateTime(value) {
  const parsed = parseDate(value);
  return parsed ? DATE_TIME_FORMATTER.format(parsed) : 'N/A';
}

export function formatCurrency(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? CURRENCY_FORMATTER.format(amount) : 'N/A';
}

export function formatLocation(location) {
  if (!location) {
    return 'N/A';
  }

  const street = cleanValue(location.streetAddress);
  const city = cleanValue(location.city?.name ?? location.city);
  const state = cleanValue(location.state?.code ?? location.state);
  const zip = cleanValue(location.zip ?? location.zipcode);
  const country = cleanValue(
    location.country?.name ?? location.country?.code ?? location.countryCode
  );

  const line = [city, state].filter(Boolean).join(', ');
  const parts = [street, line, zip, country].filter(Boolean);

  return parts.length ? parts.join(' | ') : 'N/A';
}

export function getDaysUntil(value) {
  const parsed = parseDate(value);

  if (!parsed) {
    return null;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return Math.round((parsed.getTime() - today.getTime()) / MS_PER_DAY);
}

export function formatRelativeDeadline(value) {
  const daysUntil = getDaysUntil(value);

  if (daysUntil === null) {
    return 'No deadline';
  }

  if (daysUntil < 0) {
    const overdueDays = Math.abs(daysUntil);
    return `${overdueDays} day${overdueDays === 1 ? '' : 's'} past due`;
  }

  if (daysUntil === 0) {
    return 'Due today';
  }

  if (daysUntil === 1) {
    return 'Due tomorrow';
  }

  return `Due in ${daysUntil} days`;
}

export function isDueSoon(value, days = 14) {
  const daysUntil = getDaysUntil(value);
  return daysUntil !== null && daysUntil >= 0 && daysUntil <= days;
}

export function isAwardNotice(opportunity) {
  const type = `${cleanValue(opportunity.type) || ''} ${cleanValue(opportunity.baseType) || ''}`.toLowerCase();
  return type.includes('award');
}

export function exportResultsToCsv(opportunities) {
  if (!opportunities.length) return;

  const headers = [
    'Notice ID',
    'Title',
    'Agency',
    'Solicitation Number',
    'Type',
    'Active',
    'Posted Date',
    'Response Deadline',
    'NAICS',
    'Classification',
    'Set-Aside',
    'State',
    'Award Amount',
    'Award Date',
    'Awardee',
    'SAM.gov Link',
  ];

  function escapeCsv(value) {
    const str = String(value ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  const rows = opportunities.map((o) => [
    o.noticeId || '',
    o.title || '',
    o.agencyPath || '',
    o.solicitationNumber || '',
    o.type || '',
    o.active || '',
    o.postedDate || '',
    o.responseDeadline || '',
    o.naicsCode || '',
    o.classificationCode || '',
    o.typeOfSetAsideDescription || o.typeOfSetAside || '',
    formatLocation(o.placeOfPerformance),
    o.award?.amount ?? '',
    o.award?.date ?? '',
    o.award?.awardee?.name ?? '',
    o.uiLink || '',
  ]);

  const csv = [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `sam-opportunities-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function summarizeSearch(filters) {
  const segments = [];

  if (cleanValue(filters.title)) {
    segments.push(`keyword: ${filters.title}`);
  }

  if (cleanValue(filters.organizationName)) {
    segments.push(`agency: ${filters.organizationName}`);
  }

  if (cleanValue(filters.state)) {
    segments.push(`state: ${filters.state.toUpperCase()}`);
  }

  if (Array.isArray(filters.procurementTypes) && filters.procurementTypes.length > 0) {
    segments.push(
      `${filters.procurementTypes.length} notice type${
        filters.procurementTypes.length === 1 ? '' : 's'
      }`
    );
  }

  return segments.length ? segments.join(' | ') : 'All notice types';
}
