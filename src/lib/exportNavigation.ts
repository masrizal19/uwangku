import { TxSortDir, TxSortField } from '../types';
import {
  DEFAULT_TX_DIR,
  DEFAULT_TX_SORT,
  normalizeTxSortDir,
  normalizeTxSortField,
} from './txSort';
import {
  ALLOCATE_API_URL,
  EXPORT_API_BASE_URL,
  EXPORT_BACKEND_URL,
  EXPORT_PUBLIC_URL,
  NOTIFICATIONS_API_URL,
  WALLET_SUMMARY_API_URL,
  getActiveProjectId,
  getUwangToken,
} from './uwangApi';

export type ExportKind = 'mutasi' | 'upah' | 'barang';
export type ExportPeriod = 'all' | 'month' | 'range';
export type ExportMode = 'rekap' | 'bukti';

export interface ExportNavParams {
  projectId?: string | null;
  kind?: ExportKind;
  period?: ExportPeriod;
  from?: string;
  to?: string;
  mode?: ExportMode;
  wk?: string;
  sort?: TxSortField;
  dir?: TxSortDir;
}

export interface ExportSettingPayload {
  scale?: number;
  paper?: 'A4' | 'F4' | 'Letter';
  orientation?: 'portrait' | 'landscape';
  show_logo?: boolean;
  show_signature?: boolean;
  title?: string;
}

export interface ExportNavigateOptions {
  /** 'public' -> https://uwang.mkverse.my.id/export, 'backend' -> https://api-uwangku.mkverse.my.id/api/export/index-export.php */
  target?: 'public' | 'backend';
  /** Skip session exchange request if already synced */
  skipSessionExchange?: boolean;
}

export interface NormalizedExportParams {
  project_id: string;
  kind: ExportKind;
  period: ExportPeriod;
  from: string;
  to: string;
  mode: ExportMode;
  wk: string;
  sort: TxSortField;
  dir: TxSortDir;
}

function isValidYmd(v: string | null | undefined): boolean {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim());
}

export function normalizeExportParams(input: ExportNavParams = {}): NormalizedExportParams {
  const project_id = (input.projectId || getActiveProjectId() || '').trim();
  const kind: ExportKind =
    input.kind === 'upah' || input.kind === 'barang' ? input.kind : 'mutasi';
  const period: ExportPeriod =
    input.period === 'month' || input.period === 'range' ? input.period : 'all';
  const mode: ExportMode = input.mode === 'bukti' ? 'bukti' : 'rekap';
  const wk = (input.wk || 'all').trim() || 'all';
  const from = isValidYmd(input.from) ? String(input.from).trim() : '';
  const to = isValidYmd(input.to) ? String(input.to).trim() : '';
  const sort = input.sort ? normalizeTxSortField(input.sort) : DEFAULT_TX_SORT;
  const dir = input.dir ? normalizeTxSortDir(input.dir) : DEFAULT_TX_DIR;
  return { project_id, kind, period, from, to, mode, wk, sort, dir };
}

export function buildExportQueryString(input: ExportNavParams = {}): string {
  const p = normalizeExportParams(input);
  const qs = new URLSearchParams();
  if (p.project_id) qs.set('project_id', p.project_id);
  qs.set('kind', p.kind);
  qs.set('period', p.period);
  if (p.from) qs.set('from', p.from);
  if (p.to) qs.set('to', p.to);
  qs.set('mode', p.mode);
  qs.set('wk', p.wk);
  qs.set('sort', p.sort);
  qs.set('dir', p.dir);
  return qs.toString();
}

export function buildExportUrl(
  input: ExportNavParams = {},
  target: 'public' | 'backend' = 'public',
): string {
  const base = target === 'backend' ? EXPORT_BACKEND_URL : EXPORT_PUBLIC_URL;
  const qs = buildExportQueryString(input);
  return qs ? `${base}?${qs}` : base;
}

export function parseExportQueryParams(search: string): NormalizedExportParams {
  const sp = new URLSearchParams(search || '');
  const rawKind = (sp.get('kind') || '').toLowerCase();
  const rawPeriod = (sp.get('period') || '').toLowerCase();
  const rawMode = (sp.get('mode') || '').toLowerCase();

  return normalizeExportParams({
    projectId: sp.get('project_id') || '',
    kind: rawKind === 'upah' || rawKind === 'barang' ? rawKind : 'mutasi',
    period: rawPeriod === 'month' || rawPeriod === 'range' ? rawPeriod : 'all',
    from: sp.get('from') || '',
    to: sp.get('to') || '',
    mode: rawMode === 'bukti' ? 'bukti' : 'rekap',
    wk: sp.get('wk') || 'all',
    sort: sp.get('sort') ? normalizeTxSortField(sp.get('sort')) : undefined,
    dir: sp.get('dir') ? normalizeTxSortDir(sp.get('dir')) : undefined,
  });
}

export function isExportRoutePath(pathname: string = window.location.pathname): boolean {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  return clean === '/export' || clean === '/export/index.html';
}

/**
 * Helper fetch ke api/export/* (setting.php, save.php, scale.php, download.php, session.php)
 * selalu menyertakan header Authorization: Bearer <TOKEN> dan credentials: 'include'.
 */
export async function exportApiFetch<T = Record<string, unknown>>(
  file:
    | 'session.php'
    | 'setting.php'
    | 'save.php'
    | 'scale.php'
    | 'download.php',
  opts: {
    method?: 'GET' | 'POST';
    query?: Record<string, string | number | undefined | null>;
    body?: unknown;
    responseType?: 'json' | 'blob';
  } = {},
): Promise<T> {
  const token = getUwangToken();
  if (!token) {
    throw new Error('Sesi login tidak aktif. Silakan masuk terlebih dahulu.');
  }

  const qs = new URLSearchParams();
  if (opts.query) {
    Object.entries(opts.query).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
  }
  const url = `${EXPORT_API_BASE_URL}/${file}${qs.toString() ? `?${qs.toString()}` : ''}`;

  const headers: Record<string, string> = {
    Accept: opts.responseType === 'blob' ? '*/*' : 'application/json',
    Authorization: `Bearer ${token}`,
    'X-Requested-With': 'XMLHttpRequest',
  };

  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method: opts.method || 'GET',
    headers,
    credentials: 'include',
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

  if (opts.responseType === 'blob') {
    if (!res.ok) {
      const msg = await res.text().catch(() => '');
      throw new Error(msg || `HTTP ${res.status}`);
    }
    return (await res.blob()) as unknown as T;
  }

  const rawText = await res.text();
  let parsed: Record<string, unknown> | null = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  }

  if (!res.ok || (parsed && parsed.ok === false)) {
    const msg =
      (parsed && typeof parsed.message === 'string' && parsed.message) ||
      (parsed && typeof parsed.error === 'string' && parsed.error) ||
      `HTTP ${res.status}`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return (parsed || {}) as T;
}

/**
 * Exchange Bearer Token aktif ke session PHP server (POST api/export/session.php)
 * agar navigasi penuh ke index-export.php terikat aman ke akun yang sedang login.
 */
export async function exchangeExportSession(): Promise<{ ok: boolean; message?: string }> {
  const token = getUwangToken();
  if (!token) {
    return { ok: false, message: 'Token login tidak ditemukan' };
  }
  try {
    const res = await exportApiFetch<{ ok?: boolean; message?: string }>('session.php', {
      method: 'POST',
      body: { action: 'bind_session' },
    });
    return { ok: res.ok !== false, message: res.message };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Gagal sinkronisasi sesi export',
    };
  }
}

async function coreJsonApiFetch(
  fullUrl: string,
  label: string,
  opts: {
    method?: 'GET' | 'POST';
    query?: Record<string, string | number | undefined | null>;
    body?: unknown;
  } = {},
): Promise<Record<string, unknown>> {
  const token = getUwangToken();
  if (!token) {
    throw new Error('Sesi login tidak aktif. Silakan masuk terlebih dahulu.');
  }

  const qs = new URLSearchParams();
  if (opts.query) {
    Object.entries(opts.query).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
  }
  const url = `${fullUrl}${qs.toString() ? `?${qs.toString()}` : ''}`;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    Authorization: `Bearer ${token}`,
  };
  if (opts.method === 'POST' || opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method || 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch (err) {
    const detail = err instanceof Error && err.message ? err.message : '';
    const isGenericFetchErr = !detail || /failed to fetch/i.test(detail);
    throw new Error(
      isGenericFetchErr
        ? `Tidak dapat terhubung ke ${label}. Periksa koneksi internet atau konfigurasi CORS backend.`
        : `Tidak dapat terhubung ke ${label}: ${detail}`,
    );
  }

  const rawText = await res.text().catch(() => '');
  let data: Record<string, unknown> | null = null;
  if (rawText) {
    try {
      const parsed: unknown = JSON.parse(rawText);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        data = parsed as Record<string, unknown>;
      }
    } catch {
      data = null;
    }
  }

  if (!res.ok || res.status >= 400 || (data && data.ok === false)) {
    const backendError =
      (data && typeof data.error === 'string' && data.error.trim()) ||
      (data && typeof data.message === 'string' && data.message.trim()) ||
      (rawText && !rawText.trim().startsWith('<') ? rawText.trim().slice(0, 240) : '') ||
      `HTTP ${res.status}`;
    const err = new Error(backendError) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  if (data) return data;
  return rawText ? { ok: true, raw: rawText } : { ok: true };
}

export const exportApi = {
  getSetting: (projectId: string) =>
    exportApiFetch<{ ok?: boolean; setting?: ExportSettingPayload }>('setting.php', {
      method: 'GET',
      query: { project_id: projectId },
    }),
  saveSetting: (projectId: string, setting: ExportSettingPayload) =>
    exportApiFetch<{ ok?: boolean; message?: string }>('save.php', {
      method: 'POST',
      body: { project_id: projectId, ...setting },
    }),
  saveScale: (projectId: string, scale: number) =>
    exportApiFetch<{ ok?: boolean; scale?: number; message?: string }>('scale.php', {
      method: 'POST',
      body: { project_id: projectId, scale },
    }),
  download: (params: ExportNavParams, format: 'csv' | 'json' = 'csv') =>
    exportApiFetch<Blob>('download.php', {
      method: 'GET',
      query: {
        ...normalizeExportParams(params),
        format,
      },
      responseType: 'blob',
    }),
  getWalletSummary: (projectId: string) =>
    coreJsonApiFetch(WALLET_SUMMARY_API_URL, '/api/wallet_summary.php', {
      method: 'GET',
      query: { project_id: projectId },
    }),
  allocateWallet: (payload: {
    project_id: string;
    target_bucket: 'operational' | 'material' | 'wage';
    amount: number;
    date: string;
    note?: string;
  }) =>
    coreJsonApiFetch(ALLOCATE_API_URL, '/api/allocate.php', {
      method: 'POST',
      body: payload,
    }),
  getNotifications: (projectId: string) =>
    coreJsonApiFetch(NOTIFICATIONS_API_URL, '/api/notifications.php', {
      method: 'GET',
      query: { project_id: projectId },
    }),
};

/**
 * Navigasi penuh (TANPA iframe, TANPA modal embed) ke halaman Export / Cetak:
 * - Default ('backend'): https://api-uwangku.mkverse.my.id/api/export/index-export.php?project_id=...&kind=...&period=...&from=...&to=...&mode=...&wk=...
 * - Opsional ('public'): https://uwang.mkverse.my.id/export?...
 *
 * Selalu melakukan exchange Bearer token ke api/export/session.php terlebih dahulu
 * dan menggunakan window.location.assign(url) agar aman dari popup blocker dan tanpa iframe.
 */
export async function navigateToExport(
  params: ExportNavParams,
  options: ExportNavigateOptions = {},
): Promise<{ url: string; sessionSynced: boolean }> {
  const token = getUwangToken();
  if (!token) {
    throw new Error('Sesi login tidak aktif. Silakan masuk terlebih dahulu.');
  }

  let sessionSynced = false;
  if (!options.skipSessionExchange) {
    const sync = await exchangeExportSession();
    sessionSynced = sync.ok;
  }

  const target = options.target || 'backend';
  const url = buildExportUrl(params, target);
  window.location.assign(url);
  return { url, sessionSynced };
}
