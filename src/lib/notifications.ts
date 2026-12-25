import {
  DailyReport,
  MaterialItem,
  NotificationGroup,
  Project,
  ServerNotificationItem,
  Transaction,
  WalletBucket,
  WalletSummary,
  Worker,
  WorkerPayment,
} from '../types';
import { exportApi } from './exportNavigation';
import { isWageCategory, rp, storage, today, weekKey } from './store';
import { computeWalletSummaryFromTx } from './walletSummary';

export interface NotificationGroupMeta {
  key: NotificationGroup;
  label: string;
  color: string;
  badgeBg: string;
}

export const NOTIFICATION_GROUPS: NotificationGroupMeta[] = [
  { key: 'income', label: 'Dana Masuk', color: '#2f9a52', badgeBg: 'rgba(77, 179, 109, 0.14)' },
  { key: 'payment', label: 'Pembayaran', color: '#4d73b8', badgeBg: 'rgba(77, 115, 184, 0.13)' },
  { key: 'wage', label: 'Peringatan Upah', color: '#c47f00', badgeBg: 'rgba(246, 194, 27, 0.22)' },
  { key: 'wallet', label: 'Saldo Pos', color: '#e8435f', badgeBg: 'rgba(232, 67, 95, 0.13)' },
];

export interface FallbackNotificationContext {
  project: Project | undefined;
  tx: Transaction[];
  workers: Worker[];
  pays: WorkerPayment[];
  mats: MaterialItem[];
  reports: DailyReport[];
  walletSummary: WalletSummary | null;
}

export interface NotificationsFetchResult {
  items: ServerNotificationItem[];
  source: 'server' | 'fallback';
  error?: string;
}

function readStorageKey(projectId: string): string {
  return `uwang_notif_read_${projectId}`;
}

export function loadReadNotificationIds(projectId: string | null | undefined): Set<string> {
  const pid = (projectId || '').trim();
  if (!pid) return new Set();
  const saved = storage.get<string[]>(readStorageKey(pid));
  return new Set(Array.isArray(saved) ? saved.map((x) => String(x)) : []);
}

export function saveReadNotificationIds(projectId: string | null | undefined, ids: Set<string>): void {
  const pid = (projectId || '').trim();
  if (!pid) return;
  // Keep latest 300 read IDs per project to keep localStorage bounded
  const arr = Array.from(ids).slice(-300);
  storage.set(readStorageKey(pid), arr);
}

function inferGroup(raw: Record<string, unknown>): NotificationGroup {
  const rawVal = String(
    raw.group ?? raw.category_group ?? raw.type ?? raw.kind ?? raw.category ?? '',
  )
    .toLowerCase()
    .trim();

  if (
    rawVal.includes('income') ||
    rawVal.includes('dana masuk') ||
    rawVal.includes('dana_masuk') ||
    rawVal.includes('termin') ||
    rawVal.includes('pemasukan')
  ) {
    return 'income';
  }
  if (
    rawVal.includes('wage') ||
    rawVal.includes('upah') ||
    rawVal.includes('tukang') ||
    rawVal.includes('pekerja') ||
    rawVal.includes('worker')
  ) {
    return 'wage';
  }
  if (
    rawVal.includes('wallet') ||
    rawVal.includes('pos') ||
    rawVal.includes('saldo') ||
    rawVal.includes('balance') ||
    rawVal.includes('alloc') ||
    rawVal.includes('budget')
  ) {
    return 'wallet';
  }
  return 'payment';
}

function inferBucket(raw: Record<string, unknown>, group: NotificationGroup): WalletBucket | undefined {
  const b = String(raw.target_bucket ?? raw.bucket ?? raw.pos ?? '').toLowerCase();
  if (b.includes('wage') || b.includes('upah') || b.includes('labor')) return 'wage';
  if (b.includes('mat') || b.includes('bahan')) return 'material';
  if (b.includes('oper') || b.includes('ops')) return 'operational';
  const text = `${String(raw.title ?? '')} ${String(raw.message ?? '')}`.toLowerCase();
  if (group === 'wallet') {
    if (text.includes('upah')) return 'wage';
    if (text.includes('material')) return 'material';
    return 'operational';
  }
  return undefined;
}

function normalizeServerNotification(
  raw: Record<string, unknown>,
  idx: number,
  projectId: string,
): ServerNotificationItem | null {
  const title = String(raw.title ?? raw.heading ?? raw.label ?? raw.message ?? raw.text ?? '').trim();
  const description = String(
    raw.description ?? raw.subtitle ?? raw.body ?? raw.detail ?? raw.note ?? '',
  ).trim();

  if (!title && !description) return null;

  const group = inferGroup(raw);
  const amountNum = raw.amount !== undefined && raw.amount !== null ? Number(raw.amount) : undefined;
  const amount = amountNum !== undefined && Number.isFinite(amountNum) ? amountNum : undefined;

  const rawDate = String(raw.timestamp ?? raw.created_at ?? raw.date ?? '').trim();
  const rawTime = String(raw.time ?? '').trim();
  const timestamp = rawDate ? (rawTime && !rawDate.includes(':') ? `${rawDate} ${rawTime}` : rawDate) : undefined;

  const sevRaw = String(raw.severity ?? raw.level ?? raw.status ?? '').toLowerCase();
  const severity: ServerNotificationItem['severity'] =
    sevRaw === 'bad' || sevRaw === 'danger' || sevRaw === 'error' || sevRaw === 'critical'
      ? 'bad'
      : sevRaw === 'warn' || sevRaw === 'warning'
        ? 'warn'
        : sevRaw === 'ok' || sevRaw === 'success'
          ? 'ok'
          : group === 'income'
            ? 'ok'
            : group === 'wage'
              ? 'warn'
              : group === 'wallet'
                ? 'bad'
                : 'info';

  const fallbackId = `${group}_${raw.reference_id ?? raw.tx_id ?? idx}_${rawDate}_${title.slice(0, 24)}`;
  const id = String(raw.id ?? fallbackId);

  return {
    id,
    project_id: String(raw.project_id ?? projectId),
    group,
    title: title || description,
    description: title ? description : '',
    amount,
    timestamp,
    severity,
    target_bucket: inferBucket(raw, group),
    reference_id: raw.reference_id ? String(raw.reference_id) : undefined,
  };
}

function getWorkerWeeklyPaid(w: Worker, pays: WorkerPayment[]): number {
  const wk = weekKey();
  return pays
    .filter((p) => p.worker_id === w.id && p.week === wk)
    .reduce((a, p) => a + p.amount, 0);
}

/**
 * Fallback notifikasi terkelompok dari data proyek lokal apabila notifications.php
 * offline, belum merespons, atau belum mengembalikan daftar item.
 */
export function buildFallbackNotifications(
  ctx: FallbackNotificationContext,
): ServerNotificationItem[] {
  const { project, tx, workers, pays, mats, reports, walletSummary } = ctx;
  if (!project) return [];

  const items: ServerNotificationItem[] = [];
  const ws =
    walletSummary && walletSummary.project_id === project.id
      ? walletSummary
      : computeWalletSummaryFromTx(project.id, tx);

  // 1. Dana Masuk (3 terbaru)
  const incomes = [...tx]
    .filter((t) => t.type === 'income')
    .sort((a, b) => `${b.date || ''} ${b.time || ''}`.localeCompare(`${a.date || ''} ${a.time || ''}`))
    .slice(0, 3);
  incomes.forEach((t) => {
    items.push({
      id: `fb_inc_${t.id}`,
      project_id: project.id,
      group: 'income',
      title: `Dana masuk: ${t.category || 'Pemasukan'}`,
      description: t.party || t.note || `Metode ${t.method || 'Tunai'}`,
      amount: t.amount,
      timestamp: `${t.date || ''} ${t.time || ''}`.trim(),
      severity: 'ok',
      reference_id: t.id,
    });
  });

  // 2. Pembayaran (3 pengeluaran terbaru)
  const expenses = [...tx]
    .filter((t) => t.type === 'expense')
    .sort((a, b) => `${b.date || ''} ${b.time || ''}`.localeCompare(`${a.date || ''} ${a.time || ''}`))
    .slice(0, 3);
  expenses.forEach((t) => {
    items.push({
      id: `fb_pay_${t.id}`,
      project_id: project.id,
      group: 'payment',
      title: isWageCategory(t.category)
        ? `Pembayaran upah tercatat`
        : `Pembayaran: ${t.category || 'Pengeluaran'}`,
      description: t.party || t.note || `Metode ${t.method || 'Tunai'}`,
      amount: t.amount,
      timestamp: `${t.date || ''} ${t.time || ''}`.trim(),
      severity: 'info',
      reference_id: t.id,
    });
  });

  // 3. Peringatan Upah
  const unpaidWorkers = workers.filter((w) => {
    const paid = getWorkerWeeklyPaid(w, pays);
    return !(paid >= w.wage && w.wage > 0);
  });
  if (unpaidWorkers.length > 0) {
    items.push({
      id: `fb_wage_unpaid_${weekKey()}_${unpaidWorkers.length}`,
      project_id: project.id,
      group: 'wage',
      title: `${unpaidWorkers.length} pekerja belum lunas minggu ini`,
      description: unpaidWorkers
        .slice(0, 3)
        .map((w) => w.name)
        .join(', '),
      severity: 'warn',
    });
  }
  unpaidWorkers.slice(0, 3).forEach((w) => {
    const paid = getWorkerWeeklyPaid(w, pays);
    const remain = Math.max(0, w.wage - paid);
    items.push({
      id: `fb_wage_wk_${w.id}_${weekKey()}`,
      project_id: project.id,
      group: 'wage',
      title: `Upah ${w.name} belum lunas`,
      description: `${rp(paid)} / ${rp(w.wage)}${remain > 0 ? ` · sisa ${rp(remain)}` : ''}`,
      amount: remain > 0 ? remain : undefined,
      severity: paid > 0 ? 'warn' : 'bad',
      reference_id: w.id,
    });
  });

  // 4. Saldo Pos & Peringatan Operasional
  if (ws.operational_balance <= 0) {
    items.push({
      id: `fb_wallet_ops_${Math.round(ws.operational_balance)}`,
      project_id: project.id,
      group: 'wallet',
      title:
        ws.operational_balance < 0
          ? 'Saldo pos Operasional minus'
          : 'Saldo pos Operasional kosong',
      description: `Tersedia ${rp(ws.operational_balance)} · Ambil alokasi dari Dana Masuk.`,
      amount: ws.operational_balance,
      severity: ws.operational_balance < 0 ? 'bad' : 'warn',
      target_bucket: 'operational',
    });
  }
  if (ws.material_balance <= 0 && ws.material_expense > 0) {
    items.push({
      id: `fb_wallet_mat_${Math.round(ws.material_balance)}`,
      project_id: project.id,
      group: 'wallet',
      title:
        ws.material_balance < 0
          ? 'Saldo pos Material minus'
          : 'Saldo pos Material kosong',
      description: `Tersedia ${rp(ws.material_balance)} · Ambil alokasi dari Dana Masuk.`,
      amount: ws.material_balance,
      severity: ws.material_balance < 0 ? 'bad' : 'warn',
      target_bucket: 'material',
    });
  }
  if (ws.wage_balance <= 0) {
    items.push({
      id: `fb_wallet_wage_${Math.round(ws.wage_balance)}`,
      project_id: project.id,
      group: 'wallet',
      title:
        ws.wage_balance < 0
          ? 'Saldo pos Upah Tukang minus'
          : 'Saldo pos Upah Tukang kosong',
      description: `Tersedia ${rp(ws.wage_balance)} · Ambil alokasi dari Dana Masuk.`,
      amount: ws.wage_balance,
      severity: ws.wage_balance < 0 ? 'bad' : 'warn',
      target_bucket: 'wage',
    });
  }

  const totalExp = ws.operational_expense + ws.material_expense + ws.wage_expense;
  const pct = project.budget_amount > 0 ? (totalExp / project.budget_amount) * 100 : 0;
  if (pct >= 80) {
    items.push({
      id: `fb_wallet_budget_${Math.floor(pct / 5) * 5}`,
      project_id: project.id,
      group: 'wallet',
      title: `Budget sudah terpakai ${pct.toFixed(0)}%`,
      description: `${rp(totalExp)} dari ${rp(project.budget_amount)}`,
      severity: pct >= 95 ? 'bad' : 'warn',
    });
  }
  if (ws.remaining_balance < 0) {
    items.push({
      id: `fb_wallet_neg_${Math.round(ws.remaining_balance)}`,
      project_id: project.id,
      group: 'wallet',
      title: 'Sisa saldo proyek minus',
      description: `Defisit ${rp(Math.abs(ws.remaining_balance))}`,
      amount: ws.remaining_balance,
      severity: 'bad',
    });
  }

  if (!reports.some((r) => r.date === today())) {
    items.push({
      id: `fb_report_missing_${today()}`,
      project_id: project.id,
      group: 'payment',
      title: 'Laporan harian hari ini belum dibuat',
      description: `Tanggal ${today()}`,
      severity: 'warn',
    });
  }

  mats
    .filter((m) => m.stock <= m.minimum_stock)
    .slice(0, 2)
    .forEach((m) => {
      items.push({
        id: `fb_mat_low_${m.id}_${m.stock}`,
        project_id: project.id,
        group: 'wallet',
        title: `Stok ${m.name} menipis`,
        description: `Tersisa ${m.stock} ${m.unit} (minimum ${m.minimum_stock})`,
        severity: 'bad',
      });
    });

  return items;
}

function extractRawNotificationArray(raw: Record<string, unknown>): Record<string, unknown>[] {
  const candidates: unknown[] = [
    raw.notifications,
    raw.items,
    raw.data,
    raw.results,
  ];
  for (const c of candidates) {
    if (Array.isArray(c)) {
      return c.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
    }
  }

  // Handle grouped object shapes: { groups: { income: [...], payment: [...], wage: [...], wallet: [...] } }
  const grouped =
    raw.groups && typeof raw.groups === 'object'
      ? (raw.groups as Record<string, unknown>)
      : raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data)
        ? (raw.data as Record<string, unknown>)
        : null;

  if (grouped) {
    const out: Record<string, unknown>[] = [];
    Object.entries(grouped).forEach(([groupKey, list]) => {
      if (Array.isArray(list)) {
        list.forEach((entry) => {
          if (entry && typeof entry === 'object') {
            out.push({ group: groupKey, ...(entry as Record<string, unknown>) });
          }
        });
      }
    });
    return out;
  }

  return [];
}

export async function fetchProjectNotifications(
  projectId: string,
  fallbackCtx: FallbackNotificationContext,
): Promise<NotificationsFetchResult> {
  const cleanPid = projectId.trim();
  if (!cleanPid) {
    return { items: [], source: 'fallback' };
  }

  try {
    const raw = await exportApi.getNotifications(cleanPid);
    const arr = extractRawNotificationArray(raw);
    const normalized = arr
      .map((entry, idx) => normalizeServerNotification(entry, idx, cleanPid))
      .filter((x): x is ServerNotificationItem => Boolean(x));

    if (normalized.length > 0) {
      return { items: normalized, source: 'server' };
    }
    return {
      items: buildFallbackNotifications(fallbackCtx),
      source: 'fallback',
    };
  } catch (err) {
    return {
      items: buildFallbackNotifications(fallbackCtx),
      source: 'fallback',
      error: err instanceof Error ? err.message : 'Gagal memuat notifikasi server',
    };
  }
}
