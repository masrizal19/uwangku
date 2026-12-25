import {
  ExpenseGroup,
  Project,
  RekapCategoryKey,
  RekapPeriodMode,
  Transaction,
} from '../types';

export const INDO_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export const PERIOD_OPTIONS: { value: RekapPeriodMode; label: string }[] = [
  { value: 'today', label: 'Hari Ini' },
  { value: 'week', label: 'Minggu Ini' },
  { value: 'project_week', label: 'Pilih Minggu Proyek' },
  { value: 'month', label: 'Bulan Ini' },
  { value: 'year', label: 'Tahun Ini' },
  { value: 'all', label: 'Semua Periode' },
  { value: 'custom', label: 'Rentang Tanggal' },
];

export const CATEGORY_OPTIONS: { value: RekapCategoryKey; label: string }[] = [
  { value: 'all', label: 'Semua Transaksi' },
  { value: 'income', label: 'Dana Masuk' },
  { value: 'expense', label: 'Pengeluaran' },
  { value: 'wage', label: 'Upah Tukang' },
  { value: 'material', label: 'Pembelian Material' },
  { value: 'transport', label: 'Transportasi' },
  { value: 'operational', label: 'Operasional' },
  { value: 'other', label: 'Pengeluaran Lainnya' },
];

export type CanonicalCategory = Exclude<RekapCategoryKey, 'all' | 'expense'>;

export interface CategoryMeta {
  key: CanonicalCategory;
  label: string;
  shortLabel: string;
}

const CATEGORY_META: Record<CanonicalCategory, CategoryMeta> = {
  income: { key: 'income', label: 'Dana Masuk', shortLabel: 'Dana Masuk' },
  material: { key: 'material', label: 'Bahan / Material', shortLabel: 'Material' },
  wage: { key: 'wage', label: 'Upah Tukang', shortLabel: 'Upah Tukang' },
  operational: { key: 'operational', label: 'Operasional', shortLabel: 'Operasional' },
  transport: { key: 'transport', label: 'Transportasi', shortLabel: 'Transportasi' },
  other: { key: 'other', label: 'Lain-lain', shortLabel: 'Lain-lain' },
};

export function normalizeCategoryString(category: string | null | undefined): string {
  return String(category || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function getCanonicalCategory(
  category: string | null | undefined,
  type?: 'income' | 'expense',
  expenseGroup?: string | null,
): CanonicalCategory {
  const g = String(expenseGroup || '').trim().toLowerCase();
  if (type !== 'income') {
    if (g === 'material') return 'material';
    if (g === 'labor' || g === 'wage') return 'wage';
  }

  const c = normalizeCategoryString(category);

  if (
    c === 'pembayaran termin' ||
    c === 'kas operasional' ||
    c === 'dana masuk' ||
    c === 'pemasukan' ||
    c === 'termin' ||
    c === 'income'
  ) {
    return 'income';
  }
  if (
    c === 'material' ||
    c === 'pembelian material' ||
    c === 'bahan/material' ||
    c === 'bahan / material' ||
    c === 'bahan bangunan' ||
    c.includes('material')
  ) {
    return 'material';
  }
  if (
    c === 'upah tukang' ||
    c === 'upah_tukang' ||
    c === 'pembayaran upah' ||
    c === 'upah' ||
    c === 'gaji tukang'
  ) {
    return 'wage';
  }
  if (c === 'operasional' || c === 'operasional lapangan') {
    return 'operational';
  }
  if (c === 'transportasi' || c === 'transport') {
    return 'transport';
  }
  if (
    c === 'konsumsi' ||
    c === 'listrik/air' ||
    c === 'listrik / air' ||
    c === 'peralatan' ||
    c === 'lainnya' ||
    c === 'lain-lain'
  ) {
    return 'other';
  }

  if (type === 'income') return 'income';
  return 'other';
}

export function inferExpenseGroup(
  category: string | null | undefined,
  type?: 'income' | 'expense',
  explicitGroup?: string | null,
): ExpenseGroup {
  const g = String(explicitGroup || '').trim().toLowerCase();
  if (g === 'material') return 'material';
  if (g === 'labor' || g === 'wage' || g === 'upah') return 'labor';
  if (g === 'operational' || g === 'operasional') return 'operational';

  const canonical = getCanonicalCategory(category, type);
  if (canonical === 'material') return 'material';
  if (canonical === 'wage') return 'labor';
  return 'operational';
}

export function getExpenseGroupLabel(group: ExpenseGroup): string {
  if (group === 'material') return 'Material';
  if (group === 'labor') return 'Upah Kerja';
  return 'Operasional';
}

export function getCategoryMeta(
  tx: Pick<Transaction, 'category' | 'type' | 'expense_group'>,
): CategoryMeta {
  const key = getCanonicalCategory(tx.category, tx.type, tx.expense_group);
  return CATEGORY_META[key];
}

export function isWageTxCategory(category: string | null | undefined): boolean {
  return getCanonicalCategory(category) === 'wage';
}

export function isMaterialTxCategory(category: string | null | undefined): boolean {
  return getCanonicalCategory(category) === 'material';
}

export function isMaterialTx(
  tx: Pick<Transaction, 'category' | 'type' | 'expense_group'>,
): boolean {
  if (tx.type !== 'expense') return false;
  return (
    String(tx.expense_group || '').trim().toLowerCase() === 'material' ||
    getCanonicalCategory(tx.category, tx.type, tx.expense_group) === 'material'
  );
}

export function isWageTx(
  tx: Pick<Transaction, 'category' | 'type' | 'expense_group'>,
): boolean {
  if (tx.type !== 'expense') return false;
  const g = String(tx.expense_group || '').trim().toLowerCase();
  return (
    g === 'labor' ||
    g === 'wage' ||
    getCanonicalCategory(tx.category, tx.type, tx.expense_group) === 'wage'
  );
}

export function matchesRekapCategory(
  tx: Pick<Transaction, 'category' | 'type' | 'expense_group'>,
  filter: RekapCategoryKey,
): boolean {
  if (filter === 'all') return true;
  if (filter === 'income') {
    return (
      tx.type === 'income' ||
      getCanonicalCategory(tx.category, tx.type, tx.expense_group) === 'income'
    );
  }
  if (filter === 'expense') {
    return tx.type === 'expense';
  }
  if (tx.type === 'income') return false;
  if (filter === 'material') {
    return isMaterialTx(tx);
  }
  if (filter === 'wage') {
    return isWageTx(tx);
  }
  return getCanonicalCategory(tx.category, tx.type, tx.expense_group) === filter;
}

export function isValidYmd(s: string | null | undefined): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.trim());
}

export function parseLocalDate(ymdStr: string): Date {
  const clean = ymdStr.trim().slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

export function toYmdLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayYmd(): string {
  return toYmdLocal(new Date());
}

export function formatIndoDate(ymdStr: string | null | undefined): string {
  if (!isValidYmd(ymdStr)) return ymdStr ? String(ymdStr) : '-';
  const [y, m, d] = ymdStr.trim().split('-').map(Number);
  const monthName = INDO_MONTHS[(m || 1) - 1] || '';
  return `${d} ${monthName} ${y}`;
}

export function formatIndoMonthYear(ymdStr: string | null | undefined): string {
  if (!isValidYmd(ymdStr)) return '-';
  const [y, m] = ymdStr.trim().split('-').map(Number);
  const monthName = (INDO_MONTHS[(m || 1) - 1] || '').toUpperCase();
  return `${monthName} ${y}`;
}

export function getMonthNameUpper(monthOneBased: number): string {
  return (INDO_MONTHS[monthOneBased - 1] || '').toUpperCase();
}

export function resolveProjectStartDate(
  project: Project | undefined,
  transactions: Pick<Transaction, 'date'>[],
): string {
  if (project?.start_date && isValidYmd(project.start_date)) {
    return project.start_date.trim();
  }
  const validDates = transactions
    .map((t) => (t.date || '').trim().slice(0, 10))
    .filter(isValidYmd)
    .sort();
  if (validDates.length > 0) return validDates[0];
  return todayYmd();
}

export function getProjectWeekNumber(dateStr: string, startDateStr: string): number {
  if (!isValidYmd(dateStr) || !isValidYmd(startDateStr)) return 1;
  const d = parseLocalDate(dateStr);
  const s = parseLocalDate(startDateStr);
  const diffDays = Math.floor((d.getTime() - s.getTime()) / 86400000);
  if (diffDays < 0) return 1;
  return Math.floor(diffDays / 7) + 1;
}

export function getProjectWeekBounds(
  weekNum: number,
  startDateStr: string,
): { start: string; end: string } {
  const safeWeek = Math.max(1, Math.floor(weekNum || 1));
  const base = parseLocalDate(isValidYmd(startDateStr) ? startDateStr : todayYmd());
  const start = new Date(base);
  start.setDate(base.getDate() + (safeWeek - 1) * 7);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return { start: toYmdLocal(start), end: toYmdLocal(end) };
}

export interface ProjectWeekOption {
  week: number;
  start: string;
  end: string;
  label: string;
  txCount: number;
}

export function buildProjectWeekOptions(
  project: Project | undefined,
  transactions: Pick<Transaction, 'date'>[],
): ProjectWeekOption[] {
  const startDate = resolveProjectStartDate(project, transactions);
  const counts = new Map<number, number>();
  let maxWeek = 1;

  for (const t of transactions) {
    const clean = (t.date || '').trim().slice(0, 10);
    if (!isValidYmd(clean)) continue;
    const wk = getProjectWeekNumber(clean, startDate);
    counts.set(wk, (counts.get(wk) || 0) + 1);
    if (wk > maxWeek) maxWeek = wk;
  }

  if (project?.end_date && isValidYmd(project.end_date)) {
    const endWk = getProjectWeekNumber(project.end_date.trim(), startDate);
    if (endWk > maxWeek) maxWeek = endWk;
  }

  const list: ProjectWeekOption[] = [];
  for (let w = 1; w <= Math.min(maxWeek, 260); w += 1) {
    const bounds = getProjectWeekBounds(w, startDate);
    const cnt = counts.get(w) || 0;
    if (cnt === 0 && maxWeek > 12 && w > 12 && !counts.has(w)) continue;
    list.push({
      week: w,
      start: bounds.start,
      end: bounds.end,
      label: `Minggu ${w} (${formatIndoDate(bounds.start)} - ${formatIndoDate(bounds.end)})${cnt > 0 ? ` · ${cnt} trx` : ''}`,
      txCount: cnt,
    });
  }
  return list;
}

export interface PeriodRange {
  start: string | null;
  end: string | null;
  periodLabel: string;
  monthLabel: string;
  weekLabel: string;
  rangeLabel: string;
}

export function resolvePeriodRange(
  mode: RekapPeriodMode,
  opts: {
    project: Project | undefined;
    transactions: Pick<Transaction, 'date'>[];
    selectedWeek: number;
    customStart: string;
    customEnd: string;
    referenceDate?: Date;
  },
): PeriodRange {
  const ref = opts.referenceDate || new Date();
  const todayStr = toYmdLocal(ref);
  const projectStart = resolveProjectStartDate(opts.project, opts.transactions);

  if (mode === 'all') {
    const validDates = opts.transactions
      .map((t) => (t.date || '').trim().slice(0, 10))
      .filter(isValidYmd)
      .sort();
    const minD = validDates[0];
    const maxD = validDates[validDates.length - 1];
    const rangeText =
      minD && maxD
        ? `${formatIndoDate(minD)} - ${formatIndoDate(maxD)}`
        : 'SEMUA PERIODE PROYEK';
    const totalWeeks =
      minD && maxD ? getProjectWeekNumber(maxD, projectStart) : 1;
    return {
      start: null,
      end: null,
      periodLabel: 'SEMUA PERIODE PROYEK',
      monthLabel: minD && maxD ? `${formatIndoMonthYear(minD)} - ${formatIndoMonthYear(maxD)}` : 'SEMUA BULAN',
      weekLabel: minD && maxD ? `MINGGU 1 - ${totalWeeks}` : 'SEMUA MINGGU',
      rangeLabel: rangeText.toUpperCase(),
    };
  }

  if (mode === 'today') {
    const wk = getProjectWeekNumber(todayStr, projectStart);
    return {
      start: todayStr,
      end: todayStr,
      periodLabel: `HARI INI (${formatIndoDate(todayStr).toUpperCase()})`,
      monthLabel: formatIndoMonthYear(todayStr),
      weekLabel: `MINGGU ${wk}`,
      rangeLabel: formatIndoDate(todayStr).toUpperCase(),
    };
  }

  if (mode === 'week') {
    const monday = new Date(ref);
    monday.setDate(ref.getDate() - ((ref.getDay() + 6) % 7));
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    const start = toYmdLocal(monday);
    const end = toYmdLocal(sunday);
    const wk = getProjectWeekNumber(start, projectStart);
    return {
      start,
      end,
      periodLabel: `MINGGU INI (${formatIndoDate(start).toUpperCase()} - ${formatIndoDate(end).toUpperCase()})`,
      monthLabel: formatIndoMonthYear(start),
      weekLabel: `MINGGU ${wk}`,
      rangeLabel: `${formatIndoDate(start)} - ${formatIndoDate(end)}`.toUpperCase(),
    };
  }

  if (mode === 'project_week') {
    const bounds = getProjectWeekBounds(opts.selectedWeek, projectStart);
    return {
      start: bounds.start,
      end: bounds.end,
      periodLabel: `MINGGU PROYEK ${opts.selectedWeek}`,
      monthLabel: formatIndoMonthYear(bounds.start),
      weekLabel: `MINGGU ${opts.selectedWeek}`,
      rangeLabel: `${formatIndoDate(bounds.start)} - ${formatIndoDate(bounds.end)}`.toUpperCase(),
    };
  }

  if (mode === 'month') {
    const y = ref.getFullYear();
    const m = ref.getMonth();
    const start = toYmdLocal(new Date(y, m, 1));
    const end = toYmdLocal(new Date(y, m + 1, 0));
    const wk = getProjectWeekNumber(todayStr, projectStart);
    const label = `BULAN ${formatIndoMonthYear(start)}`;
    return {
      start,
      end,
      periodLabel: label,
      monthLabel: formatIndoMonthYear(start),
      weekLabel: `MINGGU ${wk}`,
      rangeLabel: label,
    };
  }

  if (mode === 'year') {
    const y = ref.getFullYear();
    const start = `${y}-01-01`;
    const end = `${y}-12-31`;
    return {
      start,
      end,
      periodLabel: `TAHUN ${y}`,
      monthLabel: `JAN - DES ${y}`,
      weekLabel: 'SEMUA MINGGU',
      rangeLabel: `TAHUN ${y}`,
    };
  }

  // custom
  const s = isValidYmd(opts.customStart) ? opts.customStart.trim() : null;
  const e = isValidYmd(opts.customEnd) ? opts.customEnd.trim() : null;
  const low = s && e && s > e ? e : s;
  const high = s && e && s > e ? s : e;
  const label =
    low && high
      ? `${formatIndoDate(low)} - ${formatIndoDate(high)}`
      : low
        ? `MULAI ${formatIndoDate(low)}`
        : high
          ? `SAMPAI ${formatIndoDate(high)}`
          : 'RENTANG CUSTOM';
  return {
    start: low,
    end: high,
    periodLabel: label.toUpperCase(),
    monthLabel: low ? formatIndoMonthYear(low) : high ? formatIndoMonthYear(high) : 'CUSTOM',
    weekLabel: low ? `MINGGU ${getProjectWeekNumber(low, projectStart)}` : '-',
    rangeLabel: label.toUpperCase(),
  };
}

export function isDateInRange(
  dateStr: string | null | undefined,
  range: Pick<PeriodRange, 'start' | 'end'>,
): boolean {
  if (!range.start && !range.end) return true;
  const clean = (dateStr || '').trim().slice(0, 10);
  if (!isValidYmd(clean)) return false;
  if (range.start && clean < range.start) return false;
  if (range.end && clean > range.end) return false;
  return true;
}

export interface RekapSummaryCards {
  income: number;
  expense: number;
  operational: number;
  wage: number;
  material: number;
  balance: number;
}

/**
 * Hitung ringkasan murni dari uwang_transactions (ANTI-DOUBLE COUNTING).
 * Jangan menjumlahkan uwang_worker_pays ke expense / saldo.
 */
export function computeRekapSummary(txs: Transaction[]): RekapSummaryCards {
  let income = 0;
  let expense = 0;
  let operational = 0;
  let wage = 0;
  let material = 0;

  for (const t of txs) {
    const amt = Number(t.amount) || 0;
    if (t.type === 'income') {
      income += amt;
    } else {
      expense += amt;
      const grp = inferExpenseGroup(t.category, t.type, t.expense_group);
      if (grp === 'labor') wage += amt;
      else if (grp === 'material') material += amt;
      else operational += amt;
    }
  }

  return {
    income,
    expense,
    operational,
    wage,
    material,
    balance: income - expense,
  };
}

export interface ParsedWorkerFromTx {
  txId: string;
  name: string;
  role: string;
  amount: number;
  date: string;
  time: string;
  method: string;
  note: string;
  importHash: string;
}

function simpleHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function extractWorkersFromWageTransactions(
  projectId: string,
  txs: Transaction[],
): ParsedWorkerFromTx[] {
  const results: ParsedWorkerFromTx[] = [];
  const mainRegex = /pembayaran\s+upah\s+untuk\s+([^(,;–-]+?)(?:\s*\(([^)]+)\))?(?:$|[.,;–-])/i;
  const fallbackRegex = /upah\s+(kepala\s+tukang|tukang\s+listrik|kernet\s+las|kernet\s+ac|kernet|tukang|mingguan)(?:\s+([a-zA-Z0-9\s.'-]+))?/i;

  for (const tx of txs) {
    if (tx.type !== 'expense' || !isWageTxCategory(tx.category)) continue;
    const text = `${tx.note || ''} ${tx.party || ''}`.trim();
    let name = '';
    let role = 'Tukang';

    const m = (tx.note || '').match(mainRegex) || text.match(mainRegex);
    if (m && m[1]?.trim()) {
      name = m[1].trim();
      role = m[2]?.trim() || 'Tukang';
    } else if (tx.party && tx.party.trim() && tx.party.trim() !== '-') {
      name = tx.party.trim();
      const rm = text.match(/\(([^)]+)\)/);
      if (rm?.[1]?.trim()) role = rm[1].trim();
    } else {
      const fm = text.match(fallbackRegex);
      if (fm) {
        const rawRole = fm[1].trim();
        const extra = (fm[2] || '').trim();
        role = rawRole.charAt(0).toUpperCase() + rawRole.slice(1).toLowerCase();
        name = extra ? extra : role;
      } else {
        name = (tx.note || 'Pekerja Umum').trim().slice(0, 60) || 'Pekerja Umum';
      }
    }

    const hashSeed = `${projectId}|${tx.id}|${tx.date}|${tx.time}|${tx.amount}|${name.toLowerCase()}`;
    results.push({
      txId: tx.id,
      name: name.slice(0, 120),
      role: role.slice(0, 80),
      amount: Number(tx.amount) || 0,
      date: tx.date || '',
      time: tx.time || '00:00',
      method: tx.method || 'Tunai',
      note: tx.note || tx.party || `Pembayaran Upah untuk ${name} (${role})`,
      importHash: tx.import_hash || `wp_${simpleHash(hashSeed)}`,
    });
  }

  return results;
}

export function buildCsvContent(
  txs: Transaction[],
  summaryOverride?: Partial<RekapSummaryCards>,
): string {
  const headers = [
    'Tanggal',
    'Jam',
    'Jenis',
    'Pos Pengeluaran',
    'Kategori',
    'Kategori Standar',
    'Keterangan',
    'Sumber / Penerima',
    'Metode',
    'Nominal',
    'Status',
  ];
  const rows = txs.map((t) => {
    const meta = getCategoryMeta(t);
    const pos =
      t.type === 'income'
        ? 'Dana Masuk'
        : getExpenseGroupLabel(inferExpenseGroup(t.category, t.type, t.expense_group));
    return [
      t.date || '',
      t.time || '',
      t.type === 'income' ? 'DANA_MASUK' : 'PENGELUARAN',
      pos,
      t.category || '',
      meta.label,
      t.note || '-',
      t.party || '-',
      t.method || 'Tunai',
      String(t.type === 'income' ? t.amount : -t.amount),
      t.status || 'Berhasil',
    ];
  });
  const base = computeRekapSummary(txs);
  const sum = {
    income: summaryOverride?.income ?? base.income,
    expense: summaryOverride?.expense ?? base.expense,
    operational: summaryOverride?.operational ?? base.operational,
    material: summaryOverride?.material ?? base.material,
    wage: summaryOverride?.wage ?? base.wage,
    balance: summaryOverride?.balance ?? base.balance,
  };
  const summaryRows: string[][] = [
    [],
    ['RINGKASAN REKAP'],
    ['Total Dana Masuk', '', '', '', '', '', '', '', '', String(sum.income), ''],
    ['Total Pengeluaran Operasional', '', '', 'Operasional', '', '', '', '', '', String(-sum.operational), ''],
    ['Total Pembelian Material', '', '', 'Material', '', '', '', '', '', String(-sum.material), ''],
    ['Total Pengeluaran Upah Kerja', '', '', 'Upah Kerja', '', '', '', '', '', String(-sum.wage), ''],
    ['Total Pengeluaran', '', '', '', '', '', '', '', '', String(-sum.expense), ''],
    ['Sisa Saldo', '', '', '', '', '', '', '', '', String(sum.balance), ''],
  ];
  return [headers, ...rows, ...summaryRows]
    .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
