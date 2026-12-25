import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  DailyReport,
  FormKind,
  MaterialItem,
  MaterialTx,
  Project,
  RekapCategoryKey,
  RekapPeriodMode,
  Transaction,
  TxSortDir,
  TxSortField,
  WalletBucket,
  WalletSummary,
  Worker,
  WorkerPayment,
} from '../types';
import {
  CATEGORY_OPTIONS,
  PERIOD_OPTIONS,
  buildCsvContent,
  buildProjectWeekOptions,
  computeRekapSummary,
  copyTextToClipboard,
  extractWorkersFromWageTransactions,
  formatIndoDate,
  getCategoryMeta,
  getExpenseGroupLabel,
  getMonthNameUpper,
  getProjectWeekNumber,
  inferExpenseGroup,
  isDateInRange,
  isValidYmd,
  isWageTxCategory,
  matchesRekapCategory,
  resolvePeriodRange,
  resolveProjectStartDate,
} from '../lib/rekapUtils';
import {
  DEFAULT_TX_DIR,
  DEFAULT_TX_SORT,
  exportRekapJpeg,
  readStoredTxSort,
  saveStoredTxSort,
  sortTxList,
} from '../lib/txSort';
import { rp, spawnRipple, storage } from '../lib/store';
import { uwangService } from '../lib/uwangService';
import { computeWalletSummaryFromTx } from '../lib/walletSummary';
import { ExportKind, ExportPeriod, navigateToExport } from '../lib/exportNavigation';
import { EmptyProjectCard } from './EmptyProjectCard';
import { C, Icon } from './Icons';
import { TxSortMenu } from './TxSortMenu';

interface RekapKeuanganViewProps {
  project: Project | undefined;
  tx: Transaction[];
  mats: MaterialItem[];
  mlog: MaterialTx[];
  workers: Worker[];
  pays: WorkerPayment[];
  reports: DailyReport[];
  walletSummary?: WalletSummary | null;
  searchQuery?: string;
  txSort?: TxSortField;
  txDir?: TxSortDir;
  exportVersion?: number;
  onRefresh: () => Promise<void>;
  onChangeTxSort?: (sort: TxSortField, dir: TxSortDir) => void;
  onOpenForm: (kind: FormKind, arg?: string) => void;
  onAllocate?: (bucket: WalletBucket) => void;
  onSearchChange?: (q: string) => void;
  onNotify: (msg: string, bad?: boolean) => void;
}

const LOG_LABELS: Record<MaterialTx['type'], string> = {
  in: 'Masuk',
  out: 'Keluar',
  used: 'Terpakai',
};

const ORDER_STORAGE_PREFIX = 'uwang_tx_order_';
const GS_URL_STORAGE_KEY = 'uwang_gs';

function sortManualTransactions(
  list: Transaction[],
  orderMap: Record<string, number>,
): Transaction[] {
  return [...list].sort((a, b) => {
    const oa = orderMap[a.id] ?? a.display_order ?? 0;
    const ob = orderMap[b.id] ?? b.display_order ?? 0;
    if (ob !== oa) return ob - oa;
    return `${b.date || ''} ${b.time || ''}`.localeCompare(`${a.date || ''} ${a.time || ''}`);
  });
}

function getLocalOrderMap(pid: string): Record<string, number> {
  if (!pid) return {};
  return storage.get<Record<string, number>>(`${ORDER_STORAGE_PREFIX}${pid}`) || {};
}

function saveLocalOrderMap(pid: string, map: Record<string, number>): void {
  if (!pid) return;
  storage.set(`${ORDER_STORAGE_PREFIX}${pid}`, map);
}

const AnimatedCurrency: React.FC<{ value: number }> = ({ value }) => {
  const target = Math.round(Number(value) || 0);
  const [display, setDisplay] = useState(target);
  const prevRef = useRef(0);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      prevRef.current = target;
      setDisplay(target);
      return;
    }
    const from = prevRef.current;
    prevRef.current = target;
    if (from === target) {
      setDisplay(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const x = Math.min(1, (now - start) / 700);
      const eased = 1 - Math.pow(1 - x, 3);
      setDisplay(Math.round(from + (target - from) * eased));
      if (x < 1) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  return (
    <>
      {display < 0 ? '-' : ''}
      {rp(Math.abs(display))}
    </>
  );
};

export const RekapKeuanganView: React.FC<RekapKeuanganViewProps> = ({
  project,
  tx,
  mats,
  mlog,
  workers,
  pays,
  reports,
  walletSummary,
  searchQuery = '',
  txSort,
  txDir,
  exportVersion = 0,
  onRefresh,
  onChangeTxSort,
  onOpenForm,
  onAllocate,
  onSearchChange,
  onNotify,
}) => {
  const [periodMode, setPeriodMode] = useState<RekapPeriodMode>('all');
  const [selectedWeek, setSelectedWeek] = useState<number>(1);
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<RekapCategoryKey>('all');
  const [localSearch, setLocalSearch] = useState<string>(searchQuery);
  const [viewMode, setViewMode] = useState<'tree' | 'table'>('tree');
  const [localSortPref, setLocalSortPref] = useState(() =>
    readStoredTxSort({ projectId: project?.id }),
  );
  const [manualMode, setManualMode] = useState(false);

  const [isReordering, setIsReordering] = useState(false);
  const [draftOrderIds, setDraftOrderIds] = useState<string[]>([]);
  const [savingOrder, setSavingOrder] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [localOrderMap, setLocalOrderMap] = useState<Record<string, number>>({});

  const [exportingFullTarget, setExportingFullTarget] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportingJpeg, setExportingJpeg] = useState(false);
  const [sheetsOpen, setSheetsOpen] = useState(false);
  const [sheetsUrl, setSheetsUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(GS_URL_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [sheetsSending, setSheetsSending] = useState(false);
  const [sheetsErr, setSheetsErr] = useState('');
  const [collapsedNodes, setCollapsedNodes] = useState<Set<string>>(() => new Set());
  const autoInitRef = useRef<string>('');

  const activeSort: TxSortField = txSort || localSortPref.sort || DEFAULT_TX_SORT;
  const activeDir: TxSortDir = txDir || localSortPref.dir || DEFAULT_TX_DIR;

  const handleSortChange = (nextSort: TxSortField, nextDir: TxSortDir) => {
    setManualMode(false);
    setLocalSortPref({ sort: nextSort, dir: nextDir });
    if (onChangeTxSort) {
      onChangeTxSort(nextSort, nextDir);
    } else {
      saveStoredTxSort(nextSort, nextDir, { projectId: project?.id });
    }
  };

  useEffect(() => {
    setLocalSearch(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    const pid = project?.id || '';
    setLocalOrderMap(pid ? getLocalOrderMap(pid) : {});
    setIsReordering(false);
    setDraftOrderIds([]);
    setManualMode(false);
  }, [project?.id, exportVersion]);

  // Smart default: 'month' when current month has data, else 'all'
  useEffect(() => {
    if (!project?.id) return;
    if (autoInitRef.current === project.id) return;
    if (tx.length === 0) return;

    autoInitRef.current = project.id;
    const monthRange = resolvePeriodRange('month', {
      project,
      transactions: tx,
      selectedWeek: 1,
      customStart: '',
      customEnd: '',
    });
    const hasCurrentMonthData = tx.some((t) => isDateInRange(t.date, monthRange));
    setPeriodMode(hasCurrentMonthData ? 'month' : 'all');

    const weekOpts = buildProjectWeekOptions(project, tx);
    if (weekOpts.length > 0) {
      setSelectedWeek(weekOpts[weekOpts.length - 1].week);
    }
    const validDates = tx
      .map((t) => (t.date || '').trim().slice(0, 10))
      .filter(isValidYmd)
      .sort();
    if (validDates.length > 0) {
      setCustomStart(validDates[0]);
      setCustomEnd(validDates[validDates.length - 1]);
    }
  }, [project, tx]);

  const projectStartDate = useMemo(
    () => resolveProjectStartDate(project, tx),
    [project, tx],
  );

  const weekOptions = useMemo(
    () => buildProjectWeekOptions(project, tx),
    [project, tx],
  );

  const periodRange = useMemo(
    () =>
      resolvePeriodRange(periodMode, {
        project,
        transactions: tx,
        selectedWeek,
        customStart,
        customEnd,
      }),
    [periodMode, project, tx, selectedWeek, customStart, customEnd],
  );

  // Period-filtered transactions
  const periodTx = useMemo(
    () => tx.filter((t) => isDateInRange(t.date, periodRange)),
    [tx, periodRange],
  );

  // Period + Category + Search filtered transactions
  const filteredTx = useMemo(() => {
    const q = localSearch.trim().toLowerCase();
    const matched = periodTx
      .filter((t) => matchesRekapCategory(t, categoryFilter))
      .filter((t) => {
        if (!q) return true;
        const meta = getCategoryMeta(t);
        return `${t.category} ${meta.label} ${t.party} ${t.note} ${t.method} ${t.date}`
          .toLowerCase()
          .includes(q);
      });
    return manualMode
      ? sortManualTransactions(matched, localOrderMap)
      : sortTxList(matched, activeSort, activeDir);
  }, [periodTx, categoryFilter, localSearch, manualMode, localOrderMap, activeSort, activeDir]);

  const orderedTx = useMemo(() => {
    if (!isReordering || draftOrderIds.length === 0) return filteredTx;
    const byId = new Map(filteredTx.map((t) => [t.id, t]));
    const placed: Transaction[] = [];
    const seen = new Set<string>();
    for (const id of draftOrderIds) {
      const row = byId.get(id);
      if (row) {
        placed.push(row);
        seen.add(id);
      }
    }
    for (const row of filteredTx) {
      if (!seen.has(row.id)) placed.push(row);
    }
    return placed;
  }, [filteredTx, isReordering, draftOrderIds]);

  const wallet = useMemo(() => {
    const pid = project?.id || '';
    if (walletSummary && walletSummary.project_id === pid) {
      return walletSummary;
    }
    return computeWalletSummaryFromTx(pid, tx);
  }, [walletSummary, project?.id, tx]);

  // 5 Summary KPI Cards strictly from uwang_transactions (Anti-Double Counting)
  const summary = useMemo(() => {
    const computed = computeRekapSummary(filteredTx);
    if (
      periodMode === 'all' &&
      categoryFilter === 'all' &&
      !localSearch.trim() &&
      walletSummary &&
      walletSummary.project_id === project?.id &&
      walletSummary.source === 'server'
    ) {
      return {
        ...computed,
        income: walletSummary.total_income,
        expense: walletSummary.total_expense,
        operational: walletSummary.operational_expense,
        material: walletSummary.material_expense,
        wage: walletSummary.wage_expense,
        balance: walletSummary.remaining_balance,
      };
    }
    return computed;
  }, [filteredTx, periodMode, categoryFilter, localSearch, walletSummary, project?.id]);

  // Summary Panel 1: Upah Tenaga Kerja
  const filteredPays = useMemo(
    () => pays.filter((p) => isDateInRange(p.date, periodRange)),
    [pays, periodRange],
  );

  const laborSummary = useMemo(() => {
    const grouped = new Map<string, { name: string; role: string; total: number; count: number }>();
    if (filteredPays.length > 0) {
      for (const p of filteredPays) {
        const w = workers.find((x) => x.id === p.worker_id);
        const name = (w?.name || p.worker_name || p.note || 'Tukang / Pekerja').trim();
        const role = (w?.role || p.worker_role || 'Tukang').trim();
        const key = name.toLowerCase();
        const prev = grouped.get(key) || { name, role, total: 0, count: 0 };
        prev.total += Number(p.amount) || 0;
        prev.count += 1;
        grouped.set(key, prev);
      }
    } else if (project) {
      const wageTx = periodTx.filter((t) => t.type === 'expense' && isWageTxCategory(t.category));
      const parsed = extractWorkersFromWageTransactions(project.id, wageTx);
      for (const item of parsed) {
        const key = item.name.toLowerCase();
        const prev = grouped.get(key) || { name: item.name, role: item.role, total: 0, count: 0 };
        prev.total += item.amount;
        prev.count += 1;
        grouped.set(key, prev);
      }
    }
    return Array.from(grouped.values()).sort((a, b) => b.total - a.total);
  }, [filteredPays, workers, periodTx, project]);

  // Summary Panel 2: Ringkasan Material
  const filteredMlog = useMemo(
    () =>
      mlog
        .filter((l) => isDateInRange(l.date, periodRange))
        .sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    [mlog, periodRange],
  );

  const uniqueMaterialCount = useMemo(() => {
    const names = new Set<string>();
    filteredMlog.forEach((l) => names.add((l.name || '').trim().toLowerCase()));
    if (names.size > 0) return names.size;
    return mats.length;
  }, [filteredMlog, mats.length]);

  // Summary Panel 3: Laporan Harian Proyek
  const filteredReports = useMemo(
    () =>
      reports
        .filter((r) => isDateInRange(r.date, periodRange))
        .sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    [reports, periodRange],
  );

  // Tree Grouping: Tahun -> Bulan -> Minggu Proyek -> Tanggal
  const treeGroups = useMemo(() => {
    interface DateGroup {
      key: string;
      date: string;
      label: string;
      items: Transaction[];
    }
    interface WeekGroup {
      key: string;
      week: number;
      dates: DateGroup[];
    }
    interface MonthGroup {
      key: string;
      monthNum: number;
      monthLabel: string;
      weeks: WeekGroup[];
    }
    interface YearGroup {
      key: string;
      year: string;
      months: MonthGroup[];
    }

    const yearsMap = new Map<
      string,
      Map<number, Map<number, Map<string, Transaction[]>>>
    >();

    for (const t of orderedTx) {
      const cleanDate = isValidYmd(t.date) ? t.date.trim() : '0000-01-01';
      const year = cleanDate === '0000-01-01' ? 'Lainnya' : cleanDate.slice(0, 4);
      const monthNum = cleanDate === '0000-01-01' ? 0 : Number(cleanDate.slice(5, 7));
      const weekNum =
        cleanDate === '0000-01-01'
          ? 0
          : getProjectWeekNumber(cleanDate, projectStartDate);

      if (!yearsMap.has(year)) yearsMap.set(year, new Map());
      const mMap = yearsMap.get(year)!;
      if (!mMap.has(monthNum)) mMap.set(monthNum, new Map());
      const wMap = mMap.get(monthNum)!;
      if (!wMap.has(weekNum)) wMap.set(weekNum, new Map());
      const dMap = wMap.get(weekNum)!;
      if (!dMap.has(cleanDate)) dMap.set(cleanDate, []);
      dMap.get(cleanDate)!.push(t);
    }

    const asc = !manualMode && (activeSort === 'date' || activeSort === 'created') && activeDir === 'asc';
    const out: YearGroup[] = [];
    const sortedYears = Array.from(yearsMap.keys()).sort((a, b) =>
      asc ? a.localeCompare(b, undefined, { numeric: true }) : b.localeCompare(a, undefined, { numeric: true }),
    );
    for (const year of sortedYears) {
      const mMap = yearsMap.get(year)!;
      const months: MonthGroup[] = [];
      const sortedMonths = Array.from(mMap.keys()).sort((a, b) => (asc ? a - b : b - a));
      for (const monthNum of sortedMonths) {
        const wMap = mMap.get(monthNum)!;
        const weeks: WeekGroup[] = [];
        const sortedWeeks = Array.from(wMap.keys()).sort((a, b) => (asc ? a - b : b - a));
        for (const week of sortedWeeks) {
          const dMap = wMap.get(week)!;
          const dates: DateGroup[] = Array.from(dMap.keys())
            .sort((a, b) => (asc ? a.localeCompare(b) : b.localeCompare(a)))
            .map((date) => ({
              key: `${year}-${monthNum}-${week}-${date}`,
              date,
              label:
                date === '0000-01-01'
                  ? 'TANPA TANGGAL'
                  : formatIndoDate(date).toUpperCase(),
              items: dMap.get(date)!,
            }));
          weeks.push({
            key: `${year}-${monthNum}-w${week}`,
            week,
            dates,
          });
        }
        months.push({
          key: `${year}-m${monthNum}`,
          monthNum,
          monthLabel: monthNum > 0 ? getMonthNameUpper(monthNum) : 'TANPA BULAN',
          weeks,
        });
      }
      out.push({ key: `y-${year}`, year, months });
    }
    return out;
  }, [orderedTx, projectStartDate, manualMode, activeSort, activeDir]);

  if (!project) {
    return <EmptyProjectCard onCreateProject={() => onOpenForm('project')} />;
  }

  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  const handleSearchInput = (val: string) => {
    setLocalSearch(val);
    if (onSearchChange) onSearchChange(val);
  };

  const toggleCollapse = (nodeKey: string) => {
    setCollapsedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(nodeKey)) next.delete(nodeKey);
      else next.add(nodeKey);
      return next;
    });
  };

  const handleStartManualReorder = () => {
    if (filteredTx.length < 2) {
      onNotify('Minimal 2 transaksi untuk mengatur urutan manual', true);
      return;
    }
    setManualMode(true);
    setDraftOrderIds(filteredTx.map((t) => t.id));
    setIsReordering(true);
    setViewMode('table');
  };

  const handleCancelReorder = () => {
    setIsReordering(false);
    setDraftOrderIds([]);
    setDraggedId(null);
  };

  const moveDraftItem = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= draftOrderIds.length || fromIdx === toIdx) return;
    setDraftOrderIds((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const handleDropRow = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    const fromIdx = draftOrderIds.indexOf(draggedId);
    const toIdx = draftOrderIds.indexOf(targetId);
    if (fromIdx !== -1 && toIdx !== -1) {
      moveDraftItem(fromIdx, toIdx);
    }
    setDraggedId(null);
  };

  const handleSaveReorder = async () => {
    if (draftOrderIds.length === 0) return;
    setSavingOrder(true);
    const total = draftOrderIds.length;
    const orders = draftOrderIds.map((id, idx) => ({
      id,
      display_order: total - idx,
    }));
    const nextMap: Record<string, number> = { ...localOrderMap };
    orders.forEach((o) => {
      nextMap[o.id] = o.display_order;
    });

    try {
      await uwangService.saveTransactionOrder(project.id, orders);
      setLocalOrderMap(nextMap);
      saveLocalOrderMap(project.id, nextMap);
      await onRefresh();
      setIsReordering(false);
      setDraftOrderIds([]);
      onNotify('Urutan transaksi berhasil disimpan');
    } catch {
      setLocalOrderMap(nextMap);
      saveLocalOrderMap(project.id, nextMap);
      setIsReordering(false);
      setDraftOrderIds([]);
      onNotify('Urutan disimpan lokal di perangkat ini');
    } finally {
      setSavingOrder(false);
    }
  };

  // Native Full-Page Export (tanpa iframe)
  const buildExportQueryPayload = (kind: ExportKind) => {
    const mappedPeriod: ExportPeriod =
      periodMode === 'all' ? 'all' : periodMode === 'month' ? 'month' : 'range';
    return {
      projectId: project.id,
      kind,
      period: mappedPeriod,
      from: mappedPeriod === 'range' ? periodRange.start || customStart || '' : '',
      to: mappedPeriod === 'range' ? periodRange.end || customEnd || '' : '',
      mode: 'rekap' as const,
      wk: periodMode === 'project_week' ? String(selectedWeek) : 'all',
      sort: activeSort,
      dir: activeDir,
    };
  };

  const handleOpenFullExport = async (
    kind: ExportKind = 'mutasi',
    target: 'public' | 'backend' = 'backend',
    buttonKey: string = kind,
  ) => {
    setExportingFullTarget(buttonKey);
    try {
      await navigateToExport(buildExportQueryPayload(kind), { target });
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal membuka halaman export',
        true,
      );
    } finally {
      setExportingFullTarget(null);
    }
  };

  const buildSheetsMatrices = () => {
    const mutHeader = [
      'No',
      'Tanggal',
      'Jam',
      'Tipe',
      'Pos Pengeluaran',
      'Kategori',
      'Pihak',
      'Keterangan',
      'Jumlah (Rp)',
    ];
    const mut = [
      mutHeader,
      ...orderedTx.map((t, i) => [
        i + 1,
        t.date || '',
        t.time || '',
        t.type === 'income' ? 'Dana Masuk' : 'Pengeluaran',
        t.type === 'income'
          ? 'Dana Masuk'
          : getExpenseGroupLabel(inferExpenseGroup(t.category, t.type, t.expense_group)),
        t.category || '',
        t.party || '-',
        t.note || '-',
        t.type === 'income' ? Number(t.amount) || 0 : -(Number(t.amount) || 0),
      ]),
      [],
      ['', '', '', '', '', '', '', 'Total Dana Masuk', summary.income],
      ['', '', '', '', 'Operasional', '', '', 'Total Pengeluaran Operasional', -summary.operational],
      ['', '', '', '', 'Material', '', '', 'Total Pembelian Material', -summary.material],
      ['', '', '', '', 'Upah Kerja', '', '', 'Total Pengeluaran Upah Kerja', -summary.wage],
      ['', '', '', '', '', '', '', 'Total Pengeluaran', -summary.expense],
      ['', '', '', '', '', '', '', 'Sisa Saldo', summary.balance],
    ];

    const upah = [
      ['No', 'Tanggal', 'Pekerja', 'Posisi', 'Metode', 'Jumlah (Rp)'],
      ...(filteredPays.length > 0
        ? filteredPays.map((p, i) => {
            const w = workers.find((x) => x.id === p.worker_id);
            return [
              i + 1,
              p.date || '',
              (w?.name || p.worker_name || p.note || '-').trim(),
              (w?.role || p.worker_role || 'Tukang').trim(),
              p.method || 'Tunai',
              Number(p.amount) || 0,
            ];
          })
        : periodTx
            .filter((t) => t.type === 'expense' && isWageTxCategory(t.category))
            .map((t, i) => [
              i + 1,
              t.date || '',
              t.party || t.note || 'Tukang',
              'Upah Tukang',
              t.method || 'Tunai',
              Number(t.amount) || 0,
            ])),
    ];

    const mat = [
      ['No', 'Tanggal', 'Jenis', 'Material', 'Jumlah', 'Satuan', 'Harga satuan', 'Total (Rp)'],
      ...filteredMlog.map((l, i) => [
        i + 1,
        l.date || '',
        LOG_LABELS[l.type],
        l.name,
        Number(l.qty) || 0,
        l.unit || '',
        Number(l.price) || 0,
        (Number(l.qty) || 0) * (Number(l.price) || 0),
      ]),
    ];

    const lap = [
      ['Tanggal', 'Cuaca', 'Jumlah tukang', 'Pekerjaan', 'Kendala'],
      ...filteredReports.map((r) => [
        r.date || '',
        r.weather || '-',
        Number(r.crew) || 0,
        r.work || '-',
        r.issues || '-',
      ]),
    ];

    const sum = [
      ['REKAP KEUANGAN PROYEK'],
      ['Proyek', project.name],
      ['Periode', periodRange.periodLabel],
      ['Rentang Tanggal', periodRange.rangeLabel],
      [],
      ['Total Dana Masuk', summary.income],
      ['Total Pengeluaran Operasional', summary.operational],
      ['Total Pembelian Material', summary.material],
      ['Total Pengeluaran Upah Kerja', summary.wage],
      ['Total Pengeluaran', summary.expense],
      ['Sisa Saldo', summary.balance],
      ['Pengeluaran Operasional (Pos)', wallet.operational_expense],
      ['Saldo Operasional', wallet.operational_balance],
      ['Pengeluaran Material (Pos)', wallet.material_expense],
      ['Saldo Material', wallet.material_balance],
      ['Pengeluaran Upah Kerja (Pos)', wallet.wage_expense],
      ['Saldo Upah Tukang', wallet.wage_balance],
      ['Kas Belum Dialokasi', wallet.cash_balance],
    ];

    return { sum, mut, upah, mat, lap };
  };

  // Export 2: Real 5-Sheet .xlsx
  const handleExportExcel5Sheets = () => {
    setExportingExcel(true);
    try {
      const sets = buildSheetsMatrices();
      const wb = XLSX.utils.book_new();
      const pairs: [string, (string | number)[][]][] = [
        ['Ringkasan', sets.sum],
        ['Mutasi Dana', sets.mut],
        ['Upah Tukang', sets.upah],
        ['Material', sets.mat],
        ['Laporan Harian', sets.lap],
      ];
      pairs.forEach(([name, rows]) => {
        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws['!cols'] = (rows[0] || []).map(() => ({ wch: 20 }));
        XLSX.utils.book_append_sheet(wb, ws, name);
      });
      XLSX.writeFile(wb, `UWANG_rekap_${slug}.xlsx`);
      onNotify('File Excel (.xlsx) 5 sheet berhasil diunduh');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat file Excel', true);
    } finally {
      setExportingExcel(false);
    }
  };

  // Export 3: CSV
  const handleExportCsv = () => {
    setExportingCsv(true);
    try {
      const csv = buildCsvContent(orderedTx, summary);
      const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `UWANG_mutasi_${slug}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('File CSV berhasil diunduh');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh CSV', true);
    } finally {
      setExportingCsv(false);
    }
  };

  // Export 3b: JPEG Image
  const handleExportJpeg = async () => {
    setExportingJpeg(true);
    try {
      await exportRekapJpeg({
        projectName: project.name,
        periodLabel: periodRange.periodLabel,
        sort: activeSort,
        dir: activeDir,
        summary,
        tx: orderedTx,
        filename: `UWANG_rekap_${slug}.jpg`,
      });
      onNotify('Gambar JPEG rekap berhasil diunduh');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengekspor JPEG', true);
    } finally {
      setExportingJpeg(false);
    }
  };

  // Export 4: Google Sheets Sync (Apps Script POST + Clipboard CSV fallback)
  const handleCopyCsvAndOpenSheets = async () => {
    const csv = buildCsvContent(orderedTx, summary);
    const ok = await copyTextToClipboard(csv);
    if (ok) {
      onNotify('CSV disalin! Tempel (Ctrl+V / Cmd+V) di Google Sheets baru.');
    } else {
      onNotify('Gagal menyalin otomatis. Unduh CSV lalu impor ke Google Sheets.', true);
    }
  };

  const handleSubmitAppsScript = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = sheetsUrl.trim();
    if (!cleanUrl) {
      setSheetsErr('Masukkan URL Web App Google Apps Script terlebih dahulu');
      return;
    }
    setSheetsSending(true);
    setSheetsErr('');
    try {
      try {
        localStorage.setItem(GS_URL_STORAGE_KEY, cleanUrl);
      } catch {
        // Ignore storage error
      }
      const sets = buildSheetsMatrices();
      await fetch(cleanUrl, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({
          project: project.name,
          periode: periodRange.periodLabel,
          ringkasan: sets.sum,
          mutasi: sets.mut,
          upah: sets.upah,
          material: sets.mat,
          laporan: sets.lap,
        }),
      });
      setSheetsOpen(false);
      onNotify('Data dikirim ke Google Sheets');
    } catch {
      setSheetsErr('Permintaan diblokir atau URL tidak dapat dijangkau');
    } finally {
      setSheetsSending(false);
    }
  };

  const statCards = [
    {
      label: 'Dana Masuk',
      value: summary.income,
      icon: 'wallet' as const,
      color: '#4d73b8',
      bg: '#e3ecfd',
      negRed: false,
    },
    {
      label: 'Pengeluaran',
      value: summary.expense,
      icon: 'up' as const,
      color: '#e8435f',
      bg: '#fde7ea',
      negRed: false,
    },
    {
      label: 'Upah Tukang',
      value: summary.wage,
      icon: 'users' as const,
      color: '#c79a00',
      bg: '#fff1c2',
      negRed: false,
    },
    {
      label: 'Total Pembelian Material',
      value: summary.material,
      icon: 'box' as const,
      color: '#6f5bc9',
      bg: '#f1ecfb',
      negRed: false,
    },
    {
      label: 'Sisa Kas',
      value: summary.balance,
      icon: 'scale' as const,
      color: summary.balance < 0 ? '#e8435f' : '#2f9e68',
      bg: summary.balance < 0 ? '#fde7ea' : '#e3f5ea',
      negRed: summary.balance < 0,
    },
  ];

  let animRowIdx = 0;

  return (
    <div className="rekap-wrap">
      {/* Project Header + Export Tools */}
      <div className="rekap-ph">
        <div>
          <span className="rekap-chip">PROYEK: {project.name.toUpperCase()}</span>
          <h2>REKAP KEUANGAN PROYEK</h2>
          <small>PERIODE: {periodRange.periodLabel}</small>
        </div>

        <div className="rekap-tools rekap-no-print">
          <button
            type="button"
            className="rekap-btn pri"
            disabled={exportingFullTarget !== null}
            onPointerDown={spawnRipple}
            onClick={() => void handleOpenFullExport('mutasi', 'backend', 'mutasi')}
          >
            {exportingFullTarget === 'mutasi' ? 'Membuka...' : 'Cetak / Export Mutasi'}
          </button>
          <button
            type="button"
            className="rekap-btn"
            disabled={exportingFullTarget !== null}
            onPointerDown={spawnRipple}
            onClick={() => void handleOpenFullExport('upah', 'backend', 'upah')}
          >
            {exportingFullTarget === 'upah' ? 'Membuka...' : 'Export Upah'}
          </button>
          <button
            type="button"
            className="rekap-btn"
            disabled={exportingFullTarget !== null}
            onPointerDown={spawnRipple}
            onClick={() => void handleOpenFullExport('barang', 'backend', 'barang')}
          >
            {exportingFullTarget === 'barang' ? 'Membuka...' : 'Export Barang'}
          </button>
          <button
            type="button"
            className="rekap-btn yel"
            disabled={exportingExcel}
            onPointerDown={spawnRipple}
            onClick={handleExportExcel5Sheets}
          >
            {exportingExcel ? 'Menyiapkan...' : 'Ekspor Excel (5 Sheet)'}
          </button>
          <button
            type="button"
            className="rekap-btn"
            disabled={exportingCsv}
            onPointerDown={spawnRipple}
            onClick={handleExportCsv}
          >
            {exportingCsv ? 'Mengunduh...' : 'Ekspor CSV'}
          </button>
          <button
            type="button"
            className="rekap-btn"
            disabled={exportingJpeg}
            onPointerDown={spawnRipple}
            onClick={() => void handleExportJpeg()}
          >
            {exportingJpeg ? 'Membuat JPEG...' : 'Ekspor JPEG'}
          </button>
          <button
            type="button"
            className="rekap-btn gs"
            onPointerDown={spawnRipple}
            onClick={() => {
              setSheetsErr('');
              setSheetsOpen(true);
            }}
          >
            Sync Google Sheets
          </button>
          <button
            type="button"
            className="rekap-btn"
            disabled={exportingFullTarget !== null}
            onPointerDown={spawnRipple}
            onClick={() => void handleOpenFullExport('mutasi', 'backend', 'php')}
          >
            {exportingFullTarget === 'php' ? 'Membuka...' : 'Versi PHP'}
          </button>
        </div>
      </div>

      {/* 5 Stat Cards with Soft Icons & Count-Up */}
      <div className="rekap-stats">
        {statCards.map((st, idx) => (
          <div
            key={st.label}
            className="rekap-card rekap-st"
            style={{ ['--i' as string]: idx }}
          >
            <div className="rekap-ic" style={{ background: st.bg }}>
              <Icon name={st.icon} size={22} color={st.color} />
            </div>
            <small>{st.label}</small>
            <b style={st.negRed ? { color: 'var(--red)' } : undefined}>
              <AnimatedCurrency value={st.value} />
            </b>
          </div>
        ))}
      </div>

      {/* Split Wallet Pos Cards (Sisa Saldo + Operasional, Material, Upah Kerja) */}
      <div className="rekap-wallets">
        <div className="rekap-card rekap-wallet-card" style={{ ['--i' as string]: 4 }}>
          <div className="rekap-wallet-top">
            <div>
              <small>Sisa Saldo Proyek</small>
              <b style={wallet.remaining_balance < 0 ? { color: 'var(--red)' } : undefined}>
                {wallet.remaining_balance < 0 ? '-' : ''}
                {rp(Math.abs(wallet.remaining_balance))}
              </b>
            </div>
            <span
              className="uwang-badge"
              style={
                wallet.cash_balance < 0
                  ? { background: '#fde7ea', color: 'var(--red)' }
                  : { background: '#e3ecfd', color: 'var(--pri)' }
              }
            >
              Kas Belum Dialokasi: {wallet.cash_balance < 0 ? '-' : ''}
              {rp(Math.abs(wallet.cash_balance))}
            </span>
          </div>
          <div className="rekap-wallet-foot">
            <small>Alokasi dana masuk ke pos pengeluaran</small>
            <button
              type="button"
              className="uwang-st-alloc"
              onClick={() => (onAllocate ? onAllocate('operational') : onOpenForm('allocate', 'operational'))}
            >
              + Alokasi Kas
            </button>
          </div>
        </div>

        <div className="rekap-card rekap-wallet-card" style={{ ['--i' as string]: 5 }}>
          <div className="rekap-wallet-top">
            <div>
              <small>Pengeluaran Operasional</small>
              <b style={{ color: 'var(--red)' }}>{rp(wallet.operational_expense)}</b>
            </div>
            <span
              className="uwang-badge"
              style={
                wallet.operational_balance < 0
                  ? { background: '#fde7ea', color: 'var(--red)' }
                  : { background: '#e3ecfd', color: 'var(--pri)' }
              }
            >
              Saldo Pos: {wallet.operational_balance < 0 ? '-' : ''}
              {rp(Math.abs(wallet.operational_balance))}
            </span>
          </div>
          <div className="rekap-wallet-foot">
            <small>Dialokasikan: {rp(wallet.operational_allocated)}</small>
            <button
              type="button"
              className="uwang-st-alloc"
              onClick={() => (onAllocate ? onAllocate('operational') : onOpenForm('allocate', 'operational'))}
            >
              + Ambil dari Dana Masuk
            </button>
          </div>
        </div>

        <div className="rekap-card rekap-wallet-card" style={{ ['--i' as string]: 6 }}>
          <div className="rekap-wallet-top">
            <div>
              <small>Pengeluaran Material</small>
              <b style={{ color: '#6f5bc9' }}>{rp(wallet.material_expense)}</b>
            </div>
            <span
              className="uwang-badge"
              style={
                wallet.material_balance < 0
                  ? { background: '#fde7ea', color: 'var(--red)' }
                  : { background: '#f1ecfb', color: '#6f5bc9' }
              }
            >
              Saldo Material: {wallet.material_balance < 0 ? '-' : ''}
              {rp(Math.abs(wallet.material_balance))}
            </span>
          </div>
          <div className="rekap-wallet-foot">
            <small>Dialokasikan: {rp(wallet.material_allocated)}</small>
            <button
              type="button"
              className="uwang-st-alloc material"
              onClick={() => (onAllocate ? onAllocate('material') : onOpenForm('allocate', 'material'))}
            >
              + Ambil dari Dana Masuk
            </button>
          </div>
        </div>

        <div className="rekap-card rekap-wallet-card" style={{ ['--i' as string]: 7 }}>
          <div className="rekap-wallet-top">
            <div>
              <small>Pengeluaran Upah Kerja</small>
              <b style={{ color: '#c79a00' }}>{rp(wallet.wage_expense)}</b>
            </div>
            <span
              className="uwang-badge"
              style={
                wallet.wage_balance < 0
                  ? { background: '#fde7ea', color: 'var(--red)' }
                  : { background: '#e8f6ee', color: '#2f9e68' }
              }
            >
              Saldo Upah: {wallet.wage_balance < 0 ? '-' : ''}
              {rp(Math.abs(wallet.wage_balance))}
            </span>
          </div>
          <div className="rekap-wallet-foot">
            <small>Dialokasikan: {rp(wallet.wage_allocated)}</small>
            <button
              type="button"
              className="uwang-st-alloc wage"
              onClick={() => (onAllocate ? onAllocate('wage') : onOpenForm('allocate', 'wage'))}
            >
              + Ambil dari Dana Masuk
            </button>
          </div>
        </div>
      </div>

      {/* Info Strip */}
      <div className="rekap-card rekap-info" style={{ ['--i' as string]: 5 }}>
        <div>
          <small>Proyek aktif</small>
          <b style={{ color: 'var(--hd)' }} title={project.name}>
            {project.name}
          </b>
        </div>
        <div>
          <small>Bulan</small>
          <b style={{ color: 'var(--pri)' }} title={periodRange.monthLabel}>
            {periodRange.monthLabel}
          </b>
        </div>
        <div>
          <small>Minggu proyek</small>
          <b style={{ color: '#c79a00' }}>{periodRange.weekLabel}</b>
        </div>
        <div>
          <small>Rentang tanggal periode</small>
          <b style={{ color: '#2f9e68' }} title={periodRange.rangeLabel}>
            {periodRange.rangeLabel}
          </b>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rekap-card rekap-flt rekap-no-print" style={{ ['--i' as string]: 6 }}>
        <label>
          <span>Filter periode</span>
          <select
            value={periodMode}
            onChange={(e) => {
              setPeriodMode(e.target.value as RekapPeriodMode);
              setIsReordering(false);
            }}
          >
            {PERIOD_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>Kategori transaksi</span>
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value as RekapCategoryKey);
              setIsReordering(false);
            }}
          >
            {CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>Cari keterangan / pihak</span>
          <input
            type="text"
            placeholder="Cari transaksi..."
            autoComplete="off"
            value={localSearch}
            onChange={(e) => handleSearchInput(e.target.value)}
          />
        </label>

        {periodMode === 'project_week' && (
          <div className="rekap-rg single on">
            <label>
              <span>Pilih minggu proyek</span>
              <select
                value={selectedWeek}
                onChange={(e) => setSelectedWeek(Number(e.target.value))}
              >
                {weekOptions.length > 0 ? (
                  weekOptions.map((opt) => (
                    <option key={opt.week} value={opt.week}>
                      {opt.label}
                    </option>
                  ))
                ) : (
                  <option value={1}>Minggu 1</option>
                )}
              </select>
            </label>
          </div>
        )}

        <div className={`rekap-rg ${periodMode === 'custom' ? 'on' : ''}`}>
          <label>
            <span>DARI TANGGAL</span>
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
            />
          </label>
          <label>
            <span>SAMPAI TANGGAL</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
            />
          </label>
        </div>
      </div>

      {/* 3 Summary Cards */}
      <div className="rekap-sum3">
        <div className="rekap-card" style={{ ['--i' as string]: 6 }}>
          <h3>
            Upah tenaga kerja{' '}
            <span className="rekap-pill ey">{laborSummary.length} Tukang</span>
          </h3>
          {laborSummary.length > 0 ? (
            <div style={{ marginTop: 8 }}>
              {laborSummary.slice(0, 4).map((item) => (
                <div key={item.name} className="rekap-mini">
                  <span title={`${item.name} (${item.role})`}>
                    {item.name}
                    {item.count > 1 ? ` (${item.count}x)` : ''}
                  </span>
                  <b>{rp(item.total)}</b>
                </div>
              ))}
              {laborSummary.length > 4 && (
                <p>
                  <em>+{laborSummary.length - 4} pekerja lainnya</em>
                </p>
              )}
            </div>
          ) : (
            <p>
              <em>Tidak ada data upah tukang di periode ini.</em>
            </p>
          )}
        </div>

        <div className="rekap-card" style={{ ['--i' as string]: 7 }}>
          <h3>
            Ringkasan material{' '}
            <span className="rekap-pill eb">{uniqueMaterialCount} Item</span>
          </h3>
          {filteredMlog.length > 0 ? (
            <div style={{ marginTop: 8 }}>
              {filteredMlog.slice(0, 3).map((l) => (
                <div key={l.id} className="rekap-mini">
                  <span title={l.name}>
                    {l.name} · {l.qty} {l.unit} ({LOG_LABELS[l.type]})
                  </span>
                  <b>{l.price > 0 ? rp(l.qty * l.price) : `${l.qty} ${l.unit}`}</b>
                </div>
              ))}
            </div>
          ) : mats.length > 0 ? (
            <div style={{ marginTop: 8 }}>
              {mats.slice(0, 3).map((m) => (
                <div key={m.id} className="rekap-mini">
                  <span>{m.name}</span>
                  <b>
                    {m.stock} {m.unit}
                  </b>
                </div>
              ))}
            </div>
          ) : null}
          <p>
            Total belanja material periode ini: <b>{rp(summary.material)}</b>
          </p>
        </div>

        <div className="rekap-card" style={{ ['--i' as string]: 8 }}>
          <h3>
            Laporan harian proyek{' '}
            <span className="rekap-pill eb">{filteredReports.length} Hari</span>
          </h3>
          {filteredReports.length > 0 ? (
            <div style={{ marginTop: 8 }}>
              {filteredReports.slice(0, 3).map((r) => (
                <div key={r.id} className="rekap-mini">
                  <span title={r.work || r.note}>
                    {formatIndoDate(r.date)} · {r.weather}
                  </span>
                  <small>{r.work || `${r.crew} org`}</small>
                </div>
              ))}
            </div>
          ) : (
            <p>
              <em>Belum ada laporan harian di periode ini.</em>
            </p>
          )}
        </div>
      </div>

      {/* Mutasi Dana Section (Tree & Table + Sort & Reorder) */}
      <section className="rekap-card" style={{ ['--i' as string]: 8 }}>
        <div className="rekap-ph" style={{ marginBottom: 12, alignItems: 'center' }}>
          <div>
            <h3>Mutasi Dana ({orderedTx.length} transaksi)</h3>
            <small>{periodRange.periodLabel}</small>
          </div>

          <div className="rekap-row-ctrls rekap-no-print">
            {isReordering ? (
              <>
                <button
                  type="button"
                  className="rekap-btn pri sm"
                  disabled={savingOrder}
                  onPointerDown={spawnRipple}
                  onClick={() => void handleSaveReorder()}
                >
                  {savingOrder ? 'Menyimpan...' : 'Simpan Urutan'}
                </button>
                <button
                  type="button"
                  className="rekap-btn bad sm"
                  disabled={savingOrder}
                  onPointerDown={spawnRipple}
                  onClick={handleCancelReorder}
                >
                  Batal
                </button>
              </>
            ) : (
              <TxSortMenu
                sort={activeSort}
                dir={activeDir}
                manualActive={manualMode}
                onChange={handleSortChange}
                extraMenuItem={{
                  label: 'Atur Posisi Manual (Drag)',
                  active: manualMode,
                  onClick: handleStartManualReorder,
                }}
              />
            )}

            <div className="rekap-seg" role="tablist" aria-label="Mode tampilan mutasi dana">
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'tree'}
                className={viewMode === 'tree' ? 'on' : ''}
                onClick={() => setViewMode('tree')}
              >
                Pohon Kelompok
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'table'}
                className={viewMode === 'table' ? 'on' : ''}
                onClick={() => setViewMode('table')}
              >
                Daftar Tabel
              </button>
            </div>
          </div>
        </div>

        {orderedTx.length === 0 ? (
          <div className="rekap-emp">
            <Icon name="info" color={C.b} size={24} />
            <span>
              Tidak ada transaksi pada filter ini.
              {tx.length > 0 ? ` (${tx.length} transaksi tersedia pada periode lain)` : ''}
            </span>
            {tx.length > 0 &&
              (periodMode !== 'all' || categoryFilter !== 'all' || localSearch.trim() !== '') && (
                <button
                  type="button"
                  className="rekap-btn sm"
                  onPointerDown={spawnRipple}
                  onClick={() => {
                    setPeriodMode('all');
                    setCategoryFilter('all');
                    handleSearchInput('');
                  }}
                >
                  Tampilkan Semua Periode ({tx.length})
                </button>
              )}
          </div>
        ) : viewMode === 'tree' ? (
          <div>
            {treeGroups.map((yg) => {
              const yCollapsed = collapsedNodes.has(yg.key);
              return (
                <div key={yg.key} className={`rekap-nd ${yCollapsed ? 'cl' : ''}`}>
                  <button
                    type="button"
                    className="rekap-h"
                    aria-expanded={!yCollapsed}
                    onClick={() => toggleCollapse(yg.key)}
                  >
                    <Icon name="chev" size={14} strokeWidth={2.2} />
                    <span>TAHUN {yg.year}</span>
                  </button>
                  <div className="rekap-k">
                    <div>
                      {yg.months.map((mg) => {
                        const mCollapsed = collapsedNodes.has(mg.key);
                        return (
                          <div key={mg.key} className={`rekap-nd ${mCollapsed ? 'cl' : ''}`}>
                            <button
                              type="button"
                              className="rekap-h"
                              aria-expanded={!mCollapsed}
                              onClick={() => toggleCollapse(mg.key)}
                            >
                              <Icon name="chev" size={14} strokeWidth={2.2} />
                              <span>BULAN:</span>
                              <span className="rekap-tg b">{mg.monthLabel}</span>
                            </button>
                            <div className="rekap-k">
                              <div>
                                {mg.weeks.map((wg) => {
                                  const wCollapsed = collapsedNodes.has(wg.key);
                                  return (
                                    <div
                                      key={wg.key}
                                      className={`rekap-nd ${wCollapsed ? 'cl' : ''}`}
                                    >
                                      <button
                                        type="button"
                                        className="rekap-h"
                                        aria-expanded={!wCollapsed}
                                        onClick={() => toggleCollapse(wg.key)}
                                      >
                                        <Icon name="chev" size={14} strokeWidth={2.2} />
                                        <span className="rekap-tg y">
                                          {wg.week > 0 ? `MINGGU ${wg.week}` : 'LAINNYA'}
                                        </span>
                                      </button>
                                      <div className="rekap-k">
                                        <div>
                                          {wg.dates.map((dg) => {
                                            const dCollapsed = collapsedNodes.has(dg.key);
                                            return (
                                              <div
                                                key={dg.key}
                                                className={`rekap-nd ${dCollapsed ? 'cl' : ''}`}
                                              >
                                                <button
                                                  type="button"
                                                  className="rekap-h"
                                                  aria-expanded={!dCollapsed}
                                                  onClick={() => toggleCollapse(dg.key)}
                                                >
                                                  <Icon name="chev" size={14} strokeWidth={2.2} />
                                                  <span className="rekap-tg d">{dg.label}</span>
                                                </button>
                                                <div className="rekap-k">
                                                  <div>
                                                    {dg.items.map((t) => {
                                                      const meta = getCategoryMeta(t);
                                                      const inc = t.type === 'income';
                                                      const rowIndex = Math.min(animRowIdx++, 10);
                                                      return (
                                                        <div
                                                          key={t.id}
                                                          className="rekap-tr"
                                                          style={{ ['--i' as string]: rowIndex }}
                                                        >
                                                          <span className="rekap-tg b">
                                                            {t.time || '00:00'}
                                                          </span>
                                                          <span
                                                            className={`rekap-tg ${inc ? 'm' : 'o'}`}
                                                          >
                                                            {inc ? 'DANA_MASUK' : 'PENGELUARAN'}
                                                          </span>
                                                          <div className="rekap-nm">
                                                            <b>
                                                              {t.party && t.party.trim()
                                                                ? t.party
                                                                : t.note && t.note.trim()
                                                                  ? t.note
                                                                  : meta.label}
                                                            </b>{' '}
                                                            <span className="rekap-tg c">
                                                              {t.category || meta.shortLabel}
                                                            </span>
                                                            {t.note && t.note.trim() && (
                                                              <small>{t.note}</small>
                                                            )}
                                                          </div>
                                                          <span
                                                            className={`rekap-am ${
                                                              inc ? 'in' : 'out'
                                                            }`}
                                                          >
                                                            {inc ? '+' : '-'}
                                                            {rp(t.amount)}
                                                          </span>
                                                        </div>
                                                      );
                                                    })}
                                                  </div>
                                                </div>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rekap-tbw">
            <table>
              <thead>
                <tr>
                  {isReordering && <th style={{ width: 64 }}>Urut</th>}
                  <th>No</th>
                  <th>Tanggal &amp; waktu</th>
                  <th>Tipe / kategori</th>
                  <th>Pihak</th>
                  <th>Keterangan</th>
                  <th className="r">Jumlah</th>
                </tr>
              </thead>
              <tbody>
                {orderedTx.map((t, idx) => {
                  const meta = getCategoryMeta(t);
                  const inc = t.type === 'income';
                  const isDragging = draggedId === t.id;
                  return (
                    <tr
                      key={t.id}
                      draggable={isReordering}
                      className={`ta ${isDragging ? 'dragging' : ''}`}
                      style={{ ['--i' as string]: Math.min(idx, 12) }}
                      onDragStart={() => setDraggedId(t.id)}
                      onDragOver={(e) => {
                        if (isReordering) e.preventDefault();
                      }}
                      onDrop={() => {
                        if (isReordering) handleDropRow(t.id);
                      }}
                      onDragEnd={() => setDraggedId(null)}
                    >
                      {isReordering && (
                        <td>
                          <div className="rekap-drag-ctrl">
                            <button
                              type="button"
                              className="rekap-move-btn"
                              aria-label="Geser naik"
                              disabled={idx === 0 || savingOrder}
                              onClick={() => moveDraftItem(idx, idx - 1)}
                            >
                              ▲
                            </button>
                            <button
                              type="button"
                              className="rekap-move-btn"
                              aria-label="Geser turun"
                              disabled={idx === orderedTx.length - 1 || savingOrder}
                              onClick={() => moveDraftItem(idx, idx + 1)}
                            >
                              ▼
                            </button>
                          </div>
                        </td>
                      )}
                      <td>{idx + 1}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {formatIndoDate(t.date)}
                        {t.time ? `, ${t.time}` : ''}
                      </td>
                      <td>
                        <span className={`rekap-tg ${inc ? 'm' : 'o'}`}>
                          {t.category || meta.label}
                        </span>
                      </td>
                      <td>{t.party?.trim() ? t.party : '-'}</td>
                      <td>{t.note?.trim() ? t.note : '-'}</td>
                      <td className={`r rekap-am ${inc ? 'in' : 'out'}`}>
                        {inc ? '+' : '-'}
                        {rp(t.amount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {orderedTx.length > 0 && (
          <div className="rekap-mutasi-summary">
            <div>
              <small>Total Dana Masuk</small>
              <b style={{ color: '#2f9e68' }}>{rp(summary.income)}</b>
            </div>
            <div>
              <small>Pengeluaran Operasional</small>
              <b style={{ color: 'var(--red)' }}>-{rp(summary.operational)}</b>
            </div>
            <div className="rekap-mutasi-mat">
              <small>Total Pembelian Material</small>
              <b style={{ color: '#6f5bc9' }}>-{rp(summary.material)}</b>
            </div>
            <div>
              <small>Pengeluaran Upah Kerja</small>
              <b style={{ color: '#c79a00' }}>-{rp(summary.wage)}</b>
            </div>
            <div>
              <small>Sisa Saldo</small>
              <b style={{ color: summary.balance < 0 ? 'var(--red)' : '#2f9e68' }}>
                {summary.balance < 0 ? '-' : ''}
                {rp(Math.abs(summary.balance))}
              </b>
            </div>
          </div>
        )}
      </section>

      {/* Sync Google Sheets Modal */}
      {sheetsOpen && (
        <div
          className="uwang-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="Sync Google Sheets"
        >
          <div className="uwang-bd" onClick={() => setSheetsOpen(false)} />
          <form className="uwang-pn" onSubmit={(e) => void handleSubmitAppsScript(e)}>
            <div className="uwang-grab" />
            <h3>Sync Google Sheets</h3>
            <p style={{ fontSize: 13, marginBottom: 14, color: 'var(--mut)' }}>
              Tempel URL Web App Google Apps Script Anda untuk mengirim data periode ini (5
              sheet) secara langsung lewat POST, atau salin CSV lalu tempel ke Google Sheets baru.
            </p>
            <div className="uwang-flds">
              <label className="uwang-f w">
                <span>URL Web App Google Apps Script</span>
                <input
                  type="url"
                  value={sheetsUrl}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  onChange={(e) => setSheetsUrl(e.target.value)}
                />
              </label>
            </div>
            <div
              style={{
                display: 'flex',
                gap: 8,
                flexWrap: 'wrap',
                marginTop: 12,
                paddingTop: 12,
                borderTop: '1px dashed var(--line)',
              }}
            >
              <button
                type="button"
                className="rekap-btn gs sm"
                onPointerDown={spawnRipple}
                onClick={() => void handleCopyCsvAndOpenSheets()}
              >
                Salin CSV ({orderedTx.length} Baris)
              </button>
              <a
                href="https://sheets.new"
                target="_blank"
                rel="noopener noreferrer"
                className="rekap-btn sm"
              >
                Buka Google Sheets Baru
              </a>
            </div>
            <div className="uwang-err" role="alert">
              {sheetsErr}
            </div>
            <div className="uwang-row-end">
              <button
                type="button"
                className="uwang-btn ghost"
                onPointerDown={spawnRipple}
                onClick={() => setSheetsOpen(false)}
              >
                Batal
              </button>
              <button
                type="submit"
                className="uwang-btn pri"
                disabled={sheetsSending}
                onPointerDown={spawnRipple}
              >
                {sheetsSending ? 'Mengirim...' : 'Kirim ke Apps Script'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
