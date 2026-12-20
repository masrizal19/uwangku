import { Transaction, WalletAllocation, WalletBucket, WalletSummary } from '../types';
import { isWageCategory } from './store';
import { exportApi } from './exportNavigation';

function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeAllocations(raw: unknown, projectId: string): WalletAllocation[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => ({
      id: String(item.id ?? `alloc_${idx}`),
      project_id: String(item.project_id ?? projectId),
      target_bucket:
        String(item.target_bucket ?? item.bucket ?? '').toLowerCase() === 'wage'
          ? ('wage' as WalletBucket)
          : ('operational' as WalletBucket),
      amount: toNum(item.amount, 0),
      date: String(item.date ?? ''),
      note: item.note ? String(item.note) : undefined,
      created_at: item.created_at ? String(item.created_at) : undefined,
    }));
}

/**
 * Hitung ringkasan dompet terpisah langsung dari uwang_transactions (anti-double counting).
 * Dipakai sebagai nilai awal atau fallback ketika endpoint wallet_summary.php belum tersedia.
 */
export function computeWalletSummaryFromTx(
  projectId: string,
  tx: Transaction[],
  allocations: WalletAllocation[] = [],
): WalletSummary {
  let total_income = 0;
  let operational_expense = 0;
  let wage_expense = 0;

  for (const t of tx) {
    const amt = toNum(t.amount, 0);
    if (t.type === 'income') {
      total_income += amt;
    } else if (isWageCategory(t.category)) {
      wage_expense += amt;
    } else {
      operational_expense += amt;
    }
  }

  let operational_allocated = 0;
  let wage_allocated = 0;
  for (const a of allocations) {
    if (a.target_bucket === 'wage') wage_allocated += toNum(a.amount, 0);
    else operational_allocated += toNum(a.amount, 0);
  }

  const total_expense = operational_expense + wage_expense;
  const remaining_balance = total_income - total_expense;
  const unallocated_income = total_income - (operational_allocated + wage_allocated);

  return {
    project_id: projectId,
    total_income,
    total_expense,
    operational_expense,
    wage_expense,
    operational_allocated,
    wage_allocated,
    unallocated_income,
    cash_balance: unallocated_income,
    operational_balance: operational_allocated - operational_expense,
    wage_balance: wage_allocated - wage_expense,
    remaining_balance,
    source: 'computed',
    allocations,
  };
}

/**
 * Normalisasi response dari GET /api/export/wallet_summary.php?project_id=<PROJECT_ID>
 * (yang membaca view v_uwang_project_summary / uwang_wallet_allocations).
 * Memastikan sisa saldo selalu konsisten: remaining_balance = total_income - (operational_expense + wage_expense).
 */
export function normalizeWalletSummaryResponse(
  projectId: string,
  raw: Record<string, unknown>,
  fallbackTx: Transaction[],
): WalletSummary {
  const inner =
    raw.summary && typeof raw.summary === 'object'
      ? (raw.summary as Record<string, unknown>)
      : raw.data && typeof raw.data === 'object'
        ? (raw.data as Record<string, unknown>)
        : raw;

  const base = computeWalletSummaryFromTx(projectId, fallbackTx);
  const total_income = toNum(inner.total_income ?? inner.income, base.total_income);
  const operational_expense = toNum(
    inner.operational_expense ?? inner.ops_expense,
    base.operational_expense,
  );
  const wage_expense = toNum(inner.wage_expense ?? inner.labor_expense, base.wage_expense);
  const total_expense = operational_expense + wage_expense;
  const remaining_balance = total_income - total_expense;

  const operational_allocated = toNum(
    inner.operational_allocated ?? inner.ops_allocated,
    0,
  );
  const wage_allocated = toNum(inner.wage_allocated, 0);
  const operational_balance =
    inner.operational_balance !== undefined
      ? toNum(inner.operational_balance, operational_allocated - operational_expense)
      : operational_allocated - operational_expense;
  const wage_balance =
    inner.wage_balance !== undefined
      ? toNum(inner.wage_balance, wage_allocated - wage_expense)
      : wage_allocated - wage_expense;
  const computedUnallocated = total_income - (operational_allocated + wage_allocated);
  const cash_balance =
    inner.cash_balance !== undefined
      ? toNum(inner.cash_balance, computedUnallocated)
      : inner.unallocated_income !== undefined
        ? toNum(inner.unallocated_income, computedUnallocated)
        : computedUnallocated;
  const unallocated_income =
    inner.unallocated_income !== undefined
      ? toNum(inner.unallocated_income, cash_balance)
      : cash_balance;

  return {
    project_id: String(inner.project_id ?? projectId),
    total_income,
    total_expense,
    operational_expense,
    wage_expense,
    operational_allocated,
    wage_allocated,
    unallocated_income,
    cash_balance,
    operational_balance,
    wage_balance,
    remaining_balance,
    source: 'server',
    allocations: normalizeAllocations(inner.allocations ?? raw.allocations, projectId),
  };
}

export async function fetchWalletSummary(
  projectId: string,
  fallbackTx: Transaction[],
): Promise<WalletSummary> {
  if (!projectId) {
    return computeWalletSummaryFromTx('', []);
  }
  try {
    const raw = await exportApi.getWalletSummary(projectId);
    return normalizeWalletSummaryResponse(projectId, raw, fallbackTx);
  } catch {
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
