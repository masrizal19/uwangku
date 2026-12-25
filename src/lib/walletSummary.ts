import { Transaction, WalletAllocation, WalletBucket, WalletSummary } from '../types';
import { inferExpenseGroup } from './rekapUtils';
import { exportApi } from './exportNavigation';

const WALLET_CACHE_PREFIX = 'uwang_wallet_summary_';

function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function hasField(obj: Record<string, unknown>, ...keys: string[]): boolean {
  return keys.some((k) => obj[k] !== undefined && obj[k] !== null && obj[k] !== '');
}

function normalizeBucket(raw: unknown): WalletBucket {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'wage' || s === 'labor' || s === 'upah') return 'wage';
  if (s === 'material' || s === 'mat' || s === 'bahan') return 'material';
  return 'operational';
}

function normalizeAllocations(raw: unknown, projectId: string): WalletAllocation[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => ({
      id: String(item.id ?? `alloc_${idx}`),
      project_id: String(item.project_id ?? projectId),
      target_bucket: normalizeBucket(item.target_bucket ?? item.bucket),
      amount: toNum(item.amount, 0),
      date: String(item.date ?? ''),
      note: item.note ? String(item.note) : undefined,
      created_at: item.created_at ? String(item.created_at) : undefined,
    }));
}

export function saveCachedWalletSummary(summary: WalletSummary): void {
  const pid = (summary.project_id || '').trim();
  if (!pid) return;
  try {
    localStorage.setItem(`${WALLET_CACHE_PREFIX}${pid}`, JSON.stringify(summary));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCachedWalletSummary(projectId: string | null | undefined): WalletSummary | null {
  const pid = (projectId || '').trim();
  if (!pid) return null;
  try {
    const raw = localStorage.getItem(`${WALLET_CACHE_PREFIX}${pid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WalletSummary>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (String(parsed.project_id || pid) !== pid) return null;
    return {
      project_id: pid,
      total_income: toNum(parsed.total_income, 0),
      total_expense: toNum(parsed.total_expense, 0),
      operational_expense: toNum(parsed.operational_expense, 0),
      material_expense: toNum(parsed.material_expense, 0),
      wage_expense: toNum(parsed.wage_expense, 0),
      operational_allocated: toNum(parsed.operational_allocated, 0),
      material_allocated: toNum(parsed.material_allocated, 0),
      wage_allocated: toNum(parsed.wage_allocated, 0),
      unallocated_income: toNum(parsed.unallocated_income, 0),
      cash_balance: toNum(parsed.cash_balance ?? parsed.unallocated_income, 0),
      operational_balance: toNum(parsed.operational_balance, 0),
      material_balance: toNum(parsed.material_balance, 0),
      wage_balance: toNum(parsed.wage_balance, 0),
      remaining_balance: toNum(parsed.remaining_balance, 0),
      source: parsed.source === 'server' ? 'server' : 'computed',
      allocations: Array.isArray(parsed.allocations) ? parsed.allocations : [],
    };
  } catch {
    return null;
  }
}

export function clearCachedWalletSummary(projectId?: string | null): void {
  try {
    if (projectId && projectId.trim()) {
      localStorage.removeItem(`${WALLET_CACHE_PREFIX}${projectId.trim()}`);
      return;
    }
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(WALLET_CACHE_PREFIX)) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage access errors
  }
}

export function extractSummaryFromApiResponse(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.summary && typeof obj.summary === 'object' && !Array.isArray(obj.summary)) {
    return obj.summary as Record<string, unknown>;
  }
  if (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)) {
    const inner = obj.data as Record<string, unknown>;
    if (inner.summary && typeof inner.summary === 'object' && !Array.isArray(inner.summary)) {
      return inner.summary as Record<string, unknown>;
    }
  }
  return null;
}

export function hasExplicitWalletSummaryFields(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  const inner =
    obj.summary && typeof obj.summary === 'object' && !Array.isArray(obj.summary)
      ? (obj.summary as Record<string, unknown>)
      : obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
        ? (obj.data as Record<string, unknown>)
        : obj;
  return hasField(
    inner,
    'cash_balance',
    'operational_balance',
    'material_balance',
    'wage_balance',
    'remaining_balance',
    'balance',
    'operational_expense',
    'total_operational',
    'material_expense',
    'total_material',
    'wage_expense',
    'total_labor',
    'labor_expense',
    'operational_allocated',
    'material_allocated',
    'wage_allocated',
    'unallocated_income',
  );
}

/**
 * Hitung ringkasan dompet terpisah langsung dari uwang_transactions (anti-double counting).
 * Dipakai sebagai nilai awal atau fallback ketika belum ada ringkasan server sama sekali.
 */
export function computeWalletSummaryFromTx(
  projectId: string,
  tx: Transaction[],
  allocations: WalletAllocation[] = [],
): WalletSummary {
  let total_income = 0;
  let operational_expense = 0;
  let material_expense = 0;
  let wage_expense = 0;

  for (const t of tx) {
    const amt = toNum(t.amount, 0);
    if (t.type === 'income') {
      total_income += amt;
    } else {
      const grp = inferExpenseGroup(t.category, t.type, t.expense_group);
      if (grp === 'labor') {
        wage_expense += amt;
      } else if (grp === 'material') {
        material_expense += amt;
      } else {
        operational_expense += amt;
      }
    }
  }

  let operational_allocated = 0;
  let material_allocated = 0;
  let wage_allocated = 0;
  for (const a of allocations) {
    if (a.target_bucket === 'wage') wage_allocated += toNum(a.amount, 0);
    else if (a.target_bucket === 'material') material_allocated += toNum(a.amount, 0);
    else operational_allocated += toNum(a.amount, 0);
  }

  const total_expense = operational_expense + material_expense + wage_expense;
  const remaining_balance = total_income - total_expense;
  const unallocated_income =
    total_income - (operational_allocated + material_allocated + wage_allocated);

  return {
    project_id: projectId,
    total_income,
    total_expense,
    operational_expense,
    material_expense,
    wage_expense,
    operational_allocated,
    material_allocated,
    wage_allocated,
    unallocated_income,
    cash_balance: unallocated_income,
    operational_balance: operational_allocated - operational_expense,
    material_balance: material_allocated - material_expense,
    wage_balance: wage_allocated - wage_expense,
    remaining_balance,
    source: 'computed',
    allocations,
  };
}

/**
 * Normalisasi response dari GET /api/wallet_summary.php?project_id=<PROJECT_ID>,
 * sync.php / transactions.php (summary: { total_income, total_operational, total_material, total_labor, balance }),
 * atau POST /api/allocate.php (ok: true, summary: { cash_balance, operational_balance, material_balance, wage_balance, remaining_balance, ... }).
 */
export function normalizeWalletSummaryResponse(
  projectId: string,
  raw: Record<string, unknown>,
  fallbackTx: Transaction[],
  previousSummary?: WalletSummary | null,
): WalletSummary {
  const inner =
    raw.summary && typeof raw.summary === 'object' && !Array.isArray(raw.summary)
      ? (raw.summary as Record<string, unknown>)
      : raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data)
        ? (raw.data as Record<string, unknown>)
        : raw;

  const prev =
    previousSummary && previousSummary.project_id === projectId
      ? previousSummary
      : loadCachedWalletSummary(projectId);
  const base = computeWalletSummaryFromTx(projectId, fallbackTx);

  const total_income = hasField(inner, 'total_income', 'income')
    ? toNum(inner.total_income ?? inner.income, prev?.total_income ?? base.total_income)
    : prev?.total_income ?? base.total_income;

  const operational_expense = hasField(inner, 'operational_expense', 'ops_expense', 'total_operational')
    ? toNum(
        inner.operational_expense ?? inner.ops_expense ?? inner.total_operational,
        prev?.operational_expense ?? base.operational_expense,
      )
    : prev?.operational_expense ?? base.operational_expense;

  const material_expense = hasField(inner, 'material_expense', 'mat_expense', 'total_material')
    ? toNum(
        inner.material_expense ?? inner.mat_expense ?? inner.total_material,
        prev?.material_expense ?? base.material_expense,
      )
    : base.material_expense > 0 && !(prev && prev.material_expense > 0)
      ? base.material_expense
      : prev?.material_expense ?? base.material_expense;

  const wage_expense = hasField(inner, 'wage_expense', 'labor_expense', 'total_labor', 'total_wage')
    ? toNum(
        inner.wage_expense ?? inner.labor_expense ?? inner.total_labor ?? inner.total_wage,
        prev?.wage_expense ?? base.wage_expense,
      )
    : prev?.wage_expense ?? base.wage_expense;

  const summedExpense = operational_expense + material_expense + wage_expense;
  const total_expense = hasField(inner, 'total_expense')
    ? toNum(inner.total_expense, summedExpense)
    : summedExpense;

  const remaining_balance = hasField(inner, 'remaining_balance', 'balance')
    ? toNum(
        inner.remaining_balance ?? inner.balance,
        total_income - total_expense,
      )
    : total_income - total_expense;

  const operational_allocated = hasField(inner, 'operational_allocated', 'ops_allocated')
    ? toNum(inner.operational_allocated ?? inner.ops_allocated, prev?.operational_allocated ?? 0)
    : prev?.operational_allocated ?? 0;
  const material_allocated = hasField(inner, 'material_allocated', 'mat_allocated')
    ? toNum(inner.material_allocated ?? inner.mat_allocated, prev?.material_allocated ?? 0)
    : prev?.material_allocated ?? 0;
  const wage_allocated = hasField(inner, 'wage_allocated')
    ? toNum(inner.wage_allocated, prev?.wage_allocated ?? 0)
    : prev?.wage_allocated ?? 0;

  const operational_balance = hasField(inner, 'operational_balance')
    ? toNum(
        inner.operational_balance,
        prev?.operational_balance ?? operational_allocated - operational_expense,
      )
    : prev
      ? prev.operational_balance
      : operational_allocated - operational_expense;
  const material_balance = hasField(inner, 'material_balance')
    ? toNum(
        inner.material_balance,
        prev?.material_balance ?? material_allocated - material_expense,
      )
    : prev
      ? prev.material_balance
      : material_allocated - material_expense;
  const wage_balance = hasField(inner, 'wage_balance')
    ? toNum(inner.wage_balance, prev?.wage_balance ?? wage_allocated - wage_expense)
    : prev
      ? prev.wage_balance
      : wage_allocated - wage_expense;

  const computedUnallocated =
    total_income - (operational_allocated + material_allocated + wage_allocated);
  const cash_balance = hasField(inner, 'cash_balance')
    ? toNum(inner.cash_balance, prev?.cash_balance ?? computedUnallocated)
    : hasField(inner, 'unallocated_income')
      ? toNum(inner.unallocated_income, prev?.cash_balance ?? computedUnallocated)
      : prev
        ? prev.cash_balance
        : computedUnallocated;
  const unallocated_income = hasField(inner, 'unallocated_income')
    ? toNum(inner.unallocated_income, cash_balance)
    : cash_balance;

  const rawAllocs = inner.allocations ?? raw.allocations;
  const allocations = Array.isArray(rawAllocs)
    ? normalizeAllocations(rawAllocs, projectId)
    : prev?.allocations ?? [];

  return {
    project_id: String(inner.project_id ?? projectId),
    total_income,
    total_expense,
    operational_expense,
    material_expense,
    wage_expense,
    operational_allocated,
    material_allocated,
    wage_allocated,
    unallocated_income,
    cash_balance,
    operational_balance,
    material_balance,
    wage_balance,
    remaining_balance,
    source: 'server',
    allocations,
  };
}

export async function fetchWalletSummary(
  projectId: string,
  fallbackTx: Transaction[],
  previousSummary?: WalletSummary | null,
): Promise<WalletSummary> {
  if (!projectId) {
    return computeWalletSummaryFromTx('', []);
  }
  const prev =
    previousSummary && previousSummary.project_id === projectId
      ? previousSummary
      : loadCachedWalletSummary(projectId);
  try {
    const raw = await exportApi.getWalletSummary(projectId);
    const normalized = normalizeWalletSummaryResponse(projectId, raw, fallbackTx, prev);
    saveCachedWalletSummary(normalized);
    return normalized;
  } catch {
    // Pertahankan ringkasan saldo server terbaru (mis. dari allocate.php) saat wallet_summary.php HTTP 500
    if (prev && prev.source === 'server') {
      return prev;
    }
    return computeWalletSummaryFromTx(projectId, fallbackTx);
  }
}

export async function submitWalletAllocation(payload: {
  project_id: string;
  target_bucket: WalletBucket;
  amount: number;
  date: string;
  note?: string;
}): Promise<Record<string, unknown>> {
  if (!payload.project_id.trim()) {
    throw new Error('Proyek aktif belum dipilih');
  }
  if (!(payload.amount > 0)) {
    throw new Error('Nominal alokasi harus lebih dari 0');
  }
  return exportApi.allocateWallet({
    project_id: payload.project_id.trim(),
    target_bucket: payload.target_bucket,
    amount: payload.amount,
    date: payload.date,
    note: payload.note?.trim() || '',
  });
}
