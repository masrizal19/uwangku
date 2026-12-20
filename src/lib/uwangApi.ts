export const UWANG_TOKEN_KEY = 'uwang_token';
export const UWANG_SESSION_KEY = 'uwang_session';
export const UWANG_ACTIVE_PID_KEY = 'uwang_active_project';
export const UWANG_LEGACY_ACTIVE_PID_KEY = 'uwang_active';

const RAW_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'https://api-uwangku.mkverse.my.id/api';

export const API_BASE_URL = String(RAW_BASE_URL).trim().replace(/\/+$/, '');

const API_ORIGIN = API_BASE_URL.replace(/\/api$/i, '');
const RAW_SCAN_MUTASI_URL = import.meta.env.VITE_SCAN_MUTASI_URL;
export const SCAN_MUTASI_URL = (
  RAW_SCAN_MUTASI_URL
    ? String(RAW_SCAN_MUTASI_URL).trim()
    : `${API_ORIGIN}/api/scan_mutasi.php`
).replace(/\/+$/, '');

const RAW_EXPORT_PAGE_URL = import.meta.env.VITE_EXPORT_PAGE_URL;
export const EXPORT_PUBLIC_URL = String(
  RAW_EXPORT_PAGE_URL || 'https://uwang.mkverse.my.id/export',
)
  .trim()
  .replace(/\/+$/, '');

export const EXPORT_BACKEND_URL = `${API_BASE_URL}/export/index-export.php`;
export const EXPORT_API_BASE_URL = `${API_BASE_URL}/export`;
export const ALLOCATE_API_URL = `${API_BASE_URL}/allocate.php`;
export const WALLET_SUMMARY_API_URL = `${API_BASE_URL}/wallet_summary.php`;
export const NOTIFICATIONS_API_URL = `${API_BASE_URL}/notifications.php`;

export class UwangApiError extends Error {
  status: number;
  code?: string;
  requiresVerification?: boolean;
  email?: string;

  constructor(
    message: string,
    status = 500,
    extra?: { code?: string; requiresVerification?: boolean; email?: string },
  ) {
    super(message);
    this.name = 'UwangApiError';
    this.status = status;
    this.code = extra?.code;
    this.requiresVerification = extra?.requiresVerification;
    this.email = extra?.email;
  }
}

export function getUwangToken(): string {
  try {
    const local = (localStorage.getItem(UWANG_TOKEN_KEY) || '').trim();
    if (local) return local;
  } catch {
    // Ignore storage access errors
  }
  try {
    return (sessionStorage.getItem(UWANG_TOKEN_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setUwangToken(token: string): void {
  try {
    const clean = (token || '').trim();
    if (!clean) localStorage.removeItem(UWANG_TOKEN_KEY);
    else localStorage.setItem(UWANG_TOKEN_KEY, clean);
  } catch {
    // Ignore storage quota errors
  }
}

export function clearUwangAuth(): void {
  setUwangToken('');
  try {
    localStorage.removeItem(UWANG_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

function parseStoredProjectId(raw: string | null): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (!value || value === 'null' || value === 'undefined') return null;
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    try {
      const parsed = JSON.parse(value);
      value = parsed !== null && parsed !== undefined ? String(parsed).trim() : '';
    } catch {
      value = value.slice(1, -1).trim();
    }
  }
  if (!value || value === 'null' || value === 'undefined') return null;
  return value;
}

export function getActiveProjectId(): string | null {
  try {
    const current = parseStoredProjectId(localStorage.getItem(UWANG_ACTIVE_PID_KEY));
    if (current) return current;

    const legacy = parseStoredProjectId(localStorage.getItem(UWANG_LEGACY_ACTIVE_PID_KEY));
    if (legacy) {
      localStorage.setItem(UWANG_ACTIVE_PID_KEY, legacy);
      localStorage.removeItem(UWANG_LEGACY_ACTIVE_PID_KEY);
      return legacy;
    }
    return null;
  } catch {
    return null;
  }
}

export function setActiveProjectId(id: string | null | undefined): void {
  try {
    const clean = parseStoredProjectId(id ?? null);
    if (!clean) {
      localStorage.removeItem(UWANG_ACTIVE_PID_KEY);
    } else {
      localStorage.setItem(UWANG_ACTIVE_PID_KEY, clean);
    }
    localStorage.removeItem(UWANG_LEGACY_ACTIVE_PID_KEY);
  } catch {
    // Ignore storage quota errors
  }
}

export function resolveSafeMediaUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl) return '';
  const trimmed = String(rawUrl).trim();
  if (!trimmed) return '';

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:text/html')
  ) {
    return '';
  }

  if (lower.startsWith('blob:') || lower.startsWith('https://') || lower.startsWith('http://')) {
    return trimmed;
  }

  if (lower.startsWith('data:image/')) {
    return trimmed;
  }

  try {
    const apiOrigin = new URL(API_BASE_URL).origin;
    if (trimmed.startsWith('/')) {
      return `${apiOrigin}${trimmed}`;
    }
    return `${API_BASE_URL}/${trimmed.replace(/^\.?\//, '')}`;
  } catch {
    return '';
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  query?: Record<string, string | number | boolean | undefined | null>;
  body?: unknown;
  headers?: Record<string, string>;
  skipAuth?: boolean;
  responseType?: 'json' | 'text' | 'blob';
}

function buildApiUrl(
  endpoint: string,
  query?: Record<string, string | number | boolean | undefined | null>,
): string {
  const cleanEndpoint = endpoint.replace(/^\/+/, '');
  const base = `${API_BASE_URL}/${cleanEndpoint}`;
  if (!query) return base;

  const params = new URLSearchParams();
  Object.entries(query).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      params.set(k, String(v));
    }
  });
  const qs = params.toString();
  if (!qs) return base;
  return base.includes('?') ? `${base}&${qs}` : `${base}?${qs}`;
}

export async function uwangRequest<T = unknown>(
  endpoint: string,
  options: RequestOptions = {},
): Promise<T> {
  const url = buildApiUrl(endpoint, options.query);
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers || {}),
  };

  if (!isFormData && options.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (!options.skipAuth) {
    const token = getUwangToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
      headers['X-Uwango-Token'] = token;
    }
  }

  const fetchBody =
    options.body === undefined
      ? undefined
      : isFormData
        ? (options.body as FormData)
        : JSON.stringify(options.body);

  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method || 'GET',
      headers,
      body: fetchBody,
    });
  } catch (err) {
    throw new UwangApiError(
      err instanceof Error && err.message
        ? `Koneksi ke server gagal: ${err.message}`
        : 'Gagal terhubung ke server UWANG',
      0,
    );
  }

  if (options.responseType === 'blob') {
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new UwangApiError(errText || `HTTP ${res.status}`, res.status);
    }
    return (await res.blob()) as unknown as T;
  }

  const rawText = await res.text();
  if (options.responseType === 'text' && res.ok) {
    return rawText as unknown as T;
  }

  let parsed: Record<string, unknown> | null = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  }

  if (res.status === 401) {
    clearUwangAuth();
    const msg =
      (parsed && typeof parsed.message === 'string' && parsed.message) ||
      (parsed && typeof parsed.error === 'string' && parsed.error) ||
      'Sesi berakhir, silakan masuk kembali';
    throw new UwangApiError(msg, 401);
  }

  const explicitFail = parsed !== null && parsed.ok === false;
  if (!res.ok || res.status >= 400 || explicitFail) {
    const msg =
      (parsed && typeof parsed.message === 'string' && parsed.message.trim()) ||
      (parsed && typeof parsed.error === 'string' && parsed.error.trim()) ||
      (rawText && !rawText.trim().startsWith('<') ? rawText.trim().slice(0, 240) : '') ||
      `HTTP ${res.status}`;

    const requiresVerification = Boolean(
      parsed &&
        (parsed.requires_verification ||
          parsed.needs_verification ||
          parsed.unverified ||
          parsed.code === 'EMAIL_NOT_VERIFIED' ||
          parsed.code === 'UNVERIFIED_EMAIL'),
    );

    throw new UwangApiError(String(msg), res.status, {
      code: parsed && typeof parsed.code === 'string' ? parsed.code : undefined,
      requiresVerification,
      email: parsed && typeof parsed.email === 'string' ? parsed.email : undefined,
    });
  }

  if (parsed !== null) {
    return parsed as unknown as T;
  }
  return (rawText || {}) as unknown as T;
}

export const uwangApiClient = {
  baseUrl: API_BASE_URL,
  getToken: getUwangToken,
  setToken: setUwangToken,
  clearAuth: clearUwangAuth,
  resolveMediaUrl: resolveSafeMediaUrl,
  request: uwangRequest,
  get<T = unknown>(endpoint: string, options: Omit<RequestOptions, 'method'> = {}) {
    return uwangRequest<T>(endpoint, { ...options, method: 'GET' });
  },
  post<T = unknown>(endpoint: string, body?: unknown, options: Omit<RequestOptions, 'method' | 'body'> = {}) {
    return uwangRequest<T>(endpoint, { ...options, method: 'POST', body });
  },
  put<T = unknown>(endpoint: string, body?: unknown, options: Omit<RequestOptions, 'method' | 'body'> = {}) {
    return uwangRequest<T>(endpoint, { ...options, method: 'PUT', body });
  },
  patch<T = unknown>(endpoint: string, body?: unknown, options: Omit<RequestOptions, 'method' | 'body'> = {}) {
    return uwangRequest<T>(endpoint, { ...options, method: 'PATCH', body });
  },
  delete<T = unknown>(endpoint: string, body?: unknown, options: Omit<RequestOptions, 'method' | 'body'> = {}) {
    return uwangRequest<T>(endpoint, { ...options, method: 'DELETE', body });
  },
  upload<T = unknown>(endpoint: string, formData: FormData, options: Omit<RequestOptions, 'method' | 'body'> = {}) {
    return uwangRequest<T>(endpoint, { ...options, method: 'POST', body: formData });
  },
};
