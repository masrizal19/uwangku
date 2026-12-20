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
  getMonthNameUpper,
  getProjectWeekNumber,
  isDateInRange,
  isValidYmd,
  isWageTxCategory,
  matchesRekapCategory,
  resolvePeriodRange,
  resolveProjectStartDate,
} from '../lib/rekapUtils';
import { rp, storage } from '../lib/store';
import { uwangService } from '../lib/uwangService';
import { ExportKind, ExportPeriod, navigateToExport } from '../lib/exportNavigation';
import { EmptyProjectCard } from './EmptyProjectCard';
import { C, Icon } from './Icons';

interface RekapKeuanganViewProps {
  project: Project | undefined;
  tx: Transaction[];
  mats: MaterialItem[];
  mlog: MaterialTx[];
  workers: Worker[];
  pays: WorkerPayment[];
  reports: DailyReport[];
  exportVersion?: number;
  onRefresh: () => Promise<void>;
  onOpenForm: (kind: FormKind, arg?: string) => void;
  onNotify: (msg: string, bad?: boolean) => void;
}

const LOG_LABELS: Record<MaterialTx['type'], string> = {
  in: 'Masuk',
  out: 'Keluar',
  used: 'Terpakai',
};

const ORDER_STORAGE_PREFIX = 'uwang_tx_order_';

function sortTxDefault(a: Transaction, b: Transaction, orderMap: Record<string, number>): number {
  const oa = orderMap[a.id] ?? a.display_order ?? 0;
  const ob = orderMap[b.id] ?? b.display_order ?? 0;
  if (ob !== oa) return ob - oa;
  const da = `${a.date || ''} ${a.time || ''}`;
  const db = `${b.date || ''} ${b.time || ''}`;
  return db.localeCompare(da);
}

function getLocalOrderMap(pid: string): Record<string, number> {
  if (!pid) return {};
  return storage.get<Record<string, number>>(`${ORDER_STORAGE_PREFIX}${pid}`) || {};
}

function saveLocalOrderMap(pid: string, map: Record<string, number>): void {
  if (!pid) return;
  storage.set(`${ORDER_STORAGE_PREFIX}${pid}`, map);
}

export const RekapKeuanganView: React.FC<RekapKeuanganViewProps> = ({
  project,
  tx,
  mats,
  mlog,
  workers,
  pays,
  reports,
  exportVersion = 0,
  onRefresh,
  onOpenForm,
  onNotify,
}) => {
  const [periodMode, setPeriodMode] = useState<RekapPeriodMode>('all');
  const [selectedWeek, setSelectedWeek] = useState<number>(1);
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<RekapCategoryKey>('all');
  const [searchText, setSearchText] = useState<string>('');
  const [viewMode, setViewMode] = useState<'tree' | 'table'>('tree');

  const [isReordering, setIsReordering] = useState(false);
  const [draftOrderIds, setDraftOrderIds] = useState<string[]>([]);
  const [savingOrder, setSavingOrder] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [localOrderMap, setLocalOrderMap] = useState<Record<string, number>>({});

  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [syncingSheets, setSyncingSheets] = useState(false);
  const [sheetsReady, setSheetsReady] = useState(false);
  const [collapsedNodes, setCollapsedNodes] = useState<Set<string>>(() => new Set());
  const autoInitRef = useRef<string>('');

  // Load saved fallback order per project
  useEffect(() => {
    setLocalOrderMap(project?.id ? getLocalOrderMap(project.id) : {});
    setIsReordering(false);
    setDraftOrderIds([]);
    setSheetsReady(false);
  }, [project?.id, exportVersion]);

  // Smart default: if current month has NO data while project has transactions, default to 'all'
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

  // Period-filtered transactions (for 5 cards + counts)
  const periodTx = useMemo(
    () => tx.filter((t) => isDateInRange(t.date, periodRange)),
    [tx, periodRange],
  );

  // Period + Category + Search filtered transactions
  const filteredTx = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return periodTx
      .filter((t) => matchesRekapCategory(t, categoryFilter))
      .filter((t) => {
        if (!q) return true;
        const meta = getCategoryMeta(t);
        return `${t.category} ${meta.label} ${t.party} ${t.note} ${t.method} ${t.date}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => sortTxDefault(a, b, localOrderMap));
  }, [periodTx, categoryFilter, searchText, localOrderMap]);

  // Apply draft ordering while reordering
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

  // 5 Summary Cards strictly from uwang_transactions (ANTI-DOUBLE COUNTING)
  const summary = useMemo(() => computeRekapSummary(filteredTx), [filteredTx]);

  // Summary Panel 1: Upah Tenaga Kerja (LEFT JOIN workers; fallback parsed wage tx when pays empty)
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

    const out: YearGroup[] = [];
    const sortedYears = Array.from(yearsMap.keys()).sort((a, b) => b.localeCompare(a));
    for (const year of sortedYears) {
      const mMap = yearsMap.get(year)!;
      const months: MonthGroup[] = [];
      const sortedMonths = Array.from(mMap.keys()).sort((a, b) => b - a);
      for (const monthNum of sortedMonths) {
        const wMap = mMap.get(monthNum)!;
        const weeks: WeekGroup[] = [];
        const sortedWeeks = Array.from(wMap.keys()).sort((a, b) => b - a);
        for (const week of sortedWeeks) {
          const dMap = wMap.get(week)!;
          const dates: DateGroup[] = Array.from(dMap.keys())
            .sort((a, b) => b.localeCompare(a))
            .map((date) => ({
              key: `${year}-${monthNum}-${week}-${date}`,
              date,
              label:
                date === '0000-01-01'
                  ? 'Tanpa Tanggal'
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
  }, [orderedTx, projectStartDate]);

  if (!project) {
    return <EmptyProjectCard onCreateProject={() => onOpenForm('project')} />;
  }

  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  const toggleCollapse = (nodeKey: string) => {
    setCollapsedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(nodeKey)) next.delete(nodeKey);
      else next.add(nodeKey);
      return next;
    });
  };

  // Reorder Handlers
  const handleStartReorder = () => {
    if (filteredTx.length < 2) {
      onNotify('Minimal 2 transaksi untuk mengatur urutan', true);
      return;
    }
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
      onNotify('Urutan transaksi berhasil disimpan ke server');
    } catch {
      // Simpan urutan secara lokal jika endpoint backend belum mendukung action 'reorder'
      setLocalOrderMap(nextMap);
      saveLocalOrderMap(project.id, nextMap);
      setIsReordering(false);
      setDraftOrderIds([]);
      onNotify(
        'Urutan disimpan lokal (backend transactions.php belum mendukung action reorder).',
      );
    } finally {
      setSavingOrder(false);
    }
  };

  // Export 1: Full-page Export & Cetak (tanpa iframe / modal)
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
      wk: 'all',
    };
  };

  const handleOpenFullExport = (
    kind: ExportKind = 'mutasi',
    target: 'public' | 'backend' = 'backend',
  ) => {
    void navigateToExport(buildExportQueryPayload(kind), { target }).catch((err) => {
      onNotify(
        err instanceof Error ? err.message : 'Gagal membuka halaman export',
        true,
      );
    });
  };

  // Export 2: Real 5-Sheet .xlsx in Browser
  const handleExportExcel5Sheets = () => {
    setExportingExcel(true);
    try {
      const wb = XLSX.utils.book_new();

      // Sheet 1: Ringkasan
      const summaryRows = [
        ['REKAP KEUANGAN PROYEK', project.name],
        ['Periode', periodRange.periodLabel],
        ['Rentang Tanggal', periodRange.rangeLabel],
        ['Minggu Proyek', periodRange.weekLabel],
        ['Budget Proyek', Number(project.budget_amount) || 0],
        ['Tanggal Mulai', project.start_date || projectStartDate],
        ['Tanggal Selesai', project.end_date || '-'],
        ['Deskripsi', project.description || '-'],
        [],
        ['RINGKASAN KAS (ANTI-DOUBLE COUNTING)', 'NOMINAL (RP)'],
        ['Dana Masuk', summary.income],
        ['Pengeluaran', summary.expense],
        ['Upah Tukang', summary.wage],
        ['Bahan / Material', summary.material],
        ['Sisa Kas (Dana Masuk - Pengeluaran)', summary.balance],
        [],
        ['RINGKASAN PER KATEGORI PENGELUARAN', 'NOMINAL (RP)'],
        ...CATEGORY_OPTIONS.filter((c) => c.value !== 'all' && c.value !== 'income').map((c) => [
          c.label,
          filteredTx
            .filter((t) => matchesRekapCategory(t, c.value))
            .reduce((acc, t) => acc + (Number(t.amount) || 0), 0),
        ]),
      ];
      const ws1 = XLSX.utils.aoa_to_sheet(summaryRows);
      ws1['!cols'] = [{ wch: 38 }, { wch: 24 }];
      XLSX.utils.book_append_sheet(wb, ws1, 'Ringkasan');

      // Sheet 2: Mutasi Dana
      const mutasiRows = orderedTx.map((t, i) => {
        const meta = getCategoryMeta(t);
        return {
          No: i + 1,
          Tanggal: t.date || '',
          Jam: t.time || '',
          Jenis: t.type === 'income' ? 'DANA_MASUK' : 'PENGELUARAN',
          'Kategori Asli': t.category || '',
          'Kategori Standar': meta.label,
          Keterangan: t.note || '-',
          'Sumber / Penerima': t.party || '-',
          Metode: t.method || 'Tunai',
          Nominal: t.type === 'income' ? Number(t.amount) || 0 : -(Number(t.amount) || 0),
          Status: t.status || 'Berhasil',
        };
      });
      const ws2 = XLSX.utils.json_to_sheet(
        mutasiRows.length > 0
          ? mutasiRows
          : [{ No: '', Tanggal: 'Tidak ada data pada periode ini' }],
      );
      ws2['!cols'] = [
        { wch: 5 },
        { wch: 12 },
        { wch: 8 },
        { wch: 14 },
        { wch: 20 },
        { wch: 18 },
        { wch: 32 },
        { wch: 24 },
        { wch: 12 },
        { wch: 16 },
        { wch: 12 },
      ];
      XLSX.utils.book_append_sheet(wb, ws2, 'Mutasi Dana');

      // Sheet 3: Upah Tukang
      const wageRows =
        filteredPays.length > 0
          ? filteredPays.map((p, i) => {
              const w = workers.find((x) => x.id === p.worker_id);
              return {
                No: i + 1,
                Tanggal: p.date || '',
                Jam: p.time || '',
                'Nama Pekerja': (w?.name || p.worker_name || p.note || 'Tukang / Pekerja').trim(),
                Jabatan: (w?.role || p.worker_role || 'Tukang').trim(),
                Metode: p.method || 'Tunai',
                Nominal: Number(p.amount) || 0,
                Catatan: p.note || '-',
                Sumber: 'uwang_worker_pays',
              };
            })
          : periodTx
              .filter((t) => t.type === 'expense' && isWageTxCategory(t.category))
              .map((t, i) => ({
                No: i + 1,
                Tanggal: t.date || '',
                Jam: t.time || '',
                'Nama Pekerja': t.party || t.note || 'Tukang / Pekerja',
                Jabatan: 'Upah Tukang',
                Metode: t.method || 'Tunai',
                Nominal: Number(t.amount) || 0,
                Catatan: t.note || '-',
                Sumber: 'uwang_transactions',
              }));
      const ws3 = XLSX.utils.json_to_sheet(
        wageRows.length > 0
          ? wageRows
          : [{ No: '', Tanggal: 'Tidak ada data upah pada periode ini' }],
      );
      ws3['!cols'] = [
        { wch: 5 },
        { wch: 12 },
        { wch: 8 },
        { wch: 24 },
        { wch: 16 },
        { wch: 12 },
        { wch: 16 },
        { wch: 30 },
        { wch: 20 },
      ];
      XLSX.utils.book_append_sheet(wb, ws3, 'Upah Tukang');

      // Sheet 4: Material
      const matRows = [
        ...mats.map((m) => ({
          Tipe: 'Stok Material',
          Tanggal: '-',
          Nama: m.name,
          Kategori: m.category || '-',
          Jumlah: Number(m.stock) || 0,
          Satuan: m.unit || '',
          Harga: 0,
          Pihak: `Min: ${m.minimum_stock}`,
          Catatan: '',
        })),
        ...filteredMlog.map((l) => ({
          Tipe: `Mutasi ${LOG_LABELS[l.type]}`,
          Tanggal: l.date || '',
          Nama: l.name,
          Kategori: '-',
          Jumlah: Number(l.qty) || 0,
          Satuan: l.unit || '',
          Harga: Number(l.price) || 0,
          Pihak: l.party || '-',
          Catatan: l.note || '',
        })),
      ];
      const ws4 = XLSX.utils.json_to_sheet(
        matRows.length > 0 ? matRows : [{ Tipe: 'Belum ada data material' }],
      );
      ws4['!cols'] = [
        { wch: 16 },
        { wch: 12 },
        { wch: 26 },
        { wch: 16 },
        { wch: 10 },
        { wch: 10 },
        { wch: 14 },
        { wch: 20 },
        { wch: 28 },
      ];
      XLSX.utils.book_append_sheet(wb, ws4, 'Material');

      // Sheet 5: Laporan Harian
      const reportRows = filteredReports.map((r, i) => ({
        No: i + 1,
        Tanggal: r.date || '',
        Cuaca: r.weather || '-',
        'Jumlah Tukang': Number(r.crew) || 0,
        Pekerjaan: r.work || '-',
        Material: r.mats || '-',
        Kendala: r.issues || '-',
        Catatan: r.note || '-',
      }));
      const ws5 = XLSX.utils.json_to_sheet(
        reportRows.length > 0
          ? reportRows
          : [{ No: '', Tanggal: 'Belum ada laporan harian pada periode ini' }],
      );
      ws5['!cols'] = [
        { wch: 5 },
        { wch: 12 },
        { wch: 12 },
        { wch: 14 },
        { wch: 32 },
        { wch: 26 },
        { wch: 22 },
        { wch: 24 },
      ];
      XLSX.utils.book_append_sheet(wb, ws5, 'Laporan Harian');

      XLSX.writeFile(wb, `rekap-${slug}-5-sheet.xlsx`);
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
      const csv = buildCsvContent(orderedTx);
      const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rekap-${slug}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('File CSV berhasil diunduh');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh CSV', true);
    } finally {
      setExportingCsv(false);
    }
  };

  // Export 4: Sync Google Sheets (Copy CSV to clipboard + link to open sheets.new)
  const handleSyncGoogleSheets = async () => {
    setSyncingSheets(true);
    try {
      const csv = buildCsvContent(orderedTx);
      const ok = await copyTextToClipboard(csv);
      setSheetsReady(true);
      if (ok) {
        onNotify(
          'CSV berhasil disalin! Klik "Buka Google Sheets Baru" lalu tekan Ctrl+V / Tempel.',
        );
      } else {
        onNotify('Gagal menyalin otomatis. Unduh CSV lalu impor ke Google Sheets.', true);
      }
    } finally {
      setSyncingSheets(false);
    }
  };

  return (
    <div className="rekap-wrap">
      {/* Header */}
      <div className="rekap-head">
        <div className="rekap-head-left">
          <span className="rekap-kicker">PROYEK: {project.name.toUpperCase()}</span>
          <h2 className="rekap-title">REKAP KEUANGAN PROYEK</h2>
          <p className="rekap-subtitle">
            PERIODE: <strong>{periodRange.periodLabel}</strong>
          </p>
        </div>

        <div className="rekap-actions rekap-no-print">
          <button
            type="button"
            className="rekap-btn pdf"
            onClick={() => handleOpenFullExport('mutasi', 'backend')}
          >
            <Icon name="list" color="#0f172a" size={14} strokeWidth={2.2} />
            Cetak / Export Mutasi
          </button>
          <button
            type="button"
            className="rekap-btn csv"
            onClick={() => handleOpenFullExport('upah', 'backend')}
          >
            <Icon name="users" color="#0f172a" size={14} strokeWidth={2.2} />
            Export Upah
          </button>
          <button
            type="button"
            className="rekap-btn csv"
            onClick={() => handleOpenFullExport('barang', 'backend')}
          >
            <Icon name="box" color="#0f172a" size={14} strokeWidth={2.2} />
            Export Barang
          </button>
          <button
            type="button"
            className="rekap-btn excel"
            disabled={exportingExcel}
            onClick={handleExportExcel5Sheets}
          >
            <Icon name="grid" color="#0f172a" size={14} strokeWidth={2.2} />
            {exportingExcel ? 'Menyiapkan...' : 'Ekspor Excel (5 Sheet)'}
          </button>
          <button
            type="button"
            className="rekap-btn csv"
            disabled={exportingCsv}
            onClick={handleExportCsv}
          >
            <Icon name="down" color="#0f172a" size={14} strokeWidth={2.2} />
            {exportingCsv ? 'Mengunduh...' : 'Ekspor CSV'}
          </button>
          <button
            type="button"
            className="rekap-btn sheets"
            disabled={syncingSheets}
            onClick={() => void handleSyncGoogleSheets()}
          >
            <Icon name="chart" color="#15803d" size={14} strokeWidth={2.2} />
            {syncingSheets ? 'Menyalin...' : 'Sync Google Sheets'}
          </button>
          <button
            type="button"
            className="rekap-btn csv"
            onClick={() => handleOpenFullExport('mutasi', 'backend')}
          >
            <Icon name="arrow" color="#0f172a" size={14} strokeWidth={2.2} />
            Versi PHP
          </button>
        </div>
      </div>

      {sheetsReady && (
        <div className="rekap-sheets-banner rekap-no-print" role="status">
          <span>
            Data CSV ({orderedTx.length} transaksi) siap di clipboard. Buka lembar baru lalu tekan{' '}
            <strong>Ctrl+V</strong> (Windows) atau <strong>Cmd+V</strong> (Mac).
          </span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <a
              href="https://sheets.new"
              target="_blank"
              rel="noopener noreferrer"
              className="rekap-btn sheets sm"
            >
              Buka Google Sheets Baru
            </a>
            <button
              type="button"
              className="rekap-btn csv sm"
              onClick={() => setSheetsReady(false)}
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* 5 Pastel Summary Cards (Anti-Double Counting) */}
      <div className="rekap-cards">
        <div className="rekap-kpi inc">
          <span className="rekap-kpi-label">Dana Masuk</span>
          <span className="rekap-kpi-val">{rp(summary.income)}</span>
          <span className="rekap-kpi-icon">
            <Icon name="down" color="#0284c7" size={16} strokeWidth={2.2} />
          </span>
        </div>

        <div className="rekap-kpi exp">
          <span className="rekap-kpi-label">Pengeluaran</span>
          <span className="rekap-kpi-val">{rp(summary.expense)}</span>
          <span className="rekap-kpi-icon">
            <Icon name="up" color="#dc2626" size={16} strokeWidth={2.2} />
          </span>
        </div>

        <div className="rekap-kpi wage">
          <span className="rekap-kpi-label">Upah Tukang</span>
          <span className="rekap-kpi-val">{rp(summary.wage)}</span>
          <span className="rekap-kpi-icon">
            <Icon name="users" color="#b45309" size={16} strokeWidth={2.2} />
          </span>
        </div>

        <div className="rekap-kpi mat">
          <span className="rekap-kpi-label">Bahan / Material</span>
          <span className="rekap-kpi-val">{rp(summary.material)}</span>
          <span className="rekap-kpi-icon">
            <Icon name="box" color="#334155" size={16} strokeWidth={2.2} />
          </span>
        </div>

        <div className={`rekap-kpi bal ${summary.balance < 0 ? 'neg' : ''}`}>
          <span className="rekap-kpi-label">Sisa Kas</span>
          <span className="rekap-kpi-val">
            {summary.balance < 0 ? '-' : ''}
            {rp(Math.abs(summary.balance))}
          </span>
          <span className="rekap-kpi-icon">
            <Icon
              name="wallet"
              color={summary.balance < 0 ? '#b91c1c' : '#047857'}
              size={16}
              strokeWidth={2.2}
            />
          </span>
        </div>
      </div>

      {/* Metadata Bar */}
      <div className="rekap-box">
        <div className="rekap-meta-grid">
          <div className="rekap-meta-item">
            <span className="rekap-meta-k">Proyek Aktif</span>
            <span className="rekap-meta-v" title={project.name}>
              {project.name.toUpperCase()}
            </span>
          </div>
          <div className="rekap-meta-item">
            <span className="rekap-meta-k">Bulan</span>
            <span className="rekap-meta-v blue" title={periodRange.monthLabel}>
              {periodRange.monthLabel}
            </span>
          </div>
          <div className="rekap-meta-item">
            <span className="rekap-meta-k">Minggu Proyek</span>
            <span className="rekap-meta-v amber">{periodRange.weekLabel}</span>
          </div>
          <div className="rekap-meta-item">
            <span className="rekap-meta-k">Rentang Tanggal Periode</span>
            <span className="rekap-meta-v green" title={periodRange.rangeLabel}>
              {periodRange.rangeLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rekap-box rekap-filter-box rekap-no-print">
        <div className="rekap-filter-grid">
          <div className="rekap-field">
            <label htmlFor="rekap-period-select">Filter Periode</label>
            <select
              id="rekap-period-select"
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
          </div>

          <div className="rekap-field">
            <label htmlFor="rekap-cat-select">Kategori Transaksi</label>
            <select
              id="rekap-cat-select"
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
          </div>

          <div className="rekap-field">
            <label htmlFor="rekap-search-input">Cari Keterangan / Pihak</label>
            <input
              id="rekap-search-input"
              type="search"
              placeholder="Cari transaksi..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>
        </div>

        {periodMode === 'project_week' && (
          <div className="rekap-subfilter">
            <div className="rekap-field" style={{ minWidth: 280, flex: '0 1 420px' }}>
              <label htmlFor="rekap-week-select">Pilih Minggu Proyek</label>
              <select
                id="rekap-week-select"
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
            </div>
          </div>
        )}

        {periodMode === 'custom' && (
          <div className="rekap-subfilter">
            <div className="rekap-field" style={{ minWidth: 180 }}>
              <label htmlFor="rekap-custom-start">Tanggal Mulai</label>
              <input
                id="rekap-custom-start"
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
            </div>
            <div className="rekap-field" style={{ minWidth: 180 }}>
              <label htmlFor="rekap-custom-end">Tanggal Selesai</label>
              <input
                id="rekap-custom-end"
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
            </div>
          </div>
        )}
      </div>

      {/* 3 Summary Panels */}
      <div className="rekap-panels">
        <div className="rekap-panel wage">
          <div className="rekap-panel-hd">
            <h3>Upah Tenaga Kerja</h3>
            <span className="rekap-panel-badge yellow">{laborSummary.length} Tukang</span>
          </div>
          {laborSummary.length > 0 ? (
            <div className="rekap-panel-list">
              {laborSummary.slice(0, 8).map((item) => (
                <div key={item.name} className="rekap-panel-row">
                  <span className="rekap-panel-row-main" title={`${item.name} (${item.role})`}>
                    <strong>{item.name}</strong>{' '}
                    <span style={{ color: '#64748b' }}>({item.count}x)</span>
                  </span>
                  <span className="tabular-nums" style={{ fontWeight: 700, color: '#b45309' }}>
                    {rp(item.total)}
                  </span>
                </div>
              ))}
              {laborSummary.length > 8 && (
                <span className="rekap-panel-empty">
                  +{laborSummary.length - 8} pekerja lainnya
                </span>
              )}
            </div>
          ) : (
            <span className="rekap-panel-empty">Tidak ada data upah tukang di periode ini.</span>
          )}
        </div>

        <div className="rekap-panel">
          <div className="rekap-panel-hd">
            <h3>Ringkasan Material</h3>
            <span className="rekap-panel-badge gray">
              {mats.length > 0 ? mats.length : filteredMlog.length} Item
            </span>
          </div>
          {filteredMlog.length > 0 ? (
            <div className="rekap-panel-list">
              {filteredMlog.slice(0, 8).map((l) => (
                <div key={l.id} className="rekap-panel-row">
                  <span className="rekap-panel-row-main" title={l.name}>
                    <strong>{l.name}</strong>{' '}
                    <span style={{ color: '#64748b' }}>· {LOG_LABELS[l.type]}</span>
                  </span>
                  <span className="tabular-nums" style={{ fontWeight: 700 }}>
                    {l.qty} {l.unit}
                  </span>
                </div>
              ))}
            </div>
          ) : mats.length > 0 ? (
            <div className="rekap-panel-list">
              {mats.slice(0, 8).map((m) => (
                <div key={m.id} className="rekap-panel-row">
                  <span className="rekap-panel-row-main">{m.name}</span>
                  <span className="tabular-nums" style={{ fontWeight: 700 }}>
                    {m.stock} {m.unit}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <span className="rekap-panel-empty">
              {summary.material > 0
                ? `Total belanja material periode ini: ${rp(summary.material)}`
                : 'Belum ada item material di periode ini.'}
            </span>
          )}
        </div>

        <div className="rekap-panel">
          <div className="rekap-panel-hd">
            <h3>Laporan Harian Proyek</h3>
            <span className="rekap-panel-badge blue">{filteredReports.length} Hari</span>
          </div>
          {filteredReports.length > 0 ? (
            <div className="rekap-panel-list">
              {filteredReports.slice(0, 6).map((r) => (
                <div key={r.id} className="rekap-panel-row">
                  <span className="rekap-panel-row-main" title={r.work || r.note}>
                    <strong>{formatIndoDate(r.date)}</strong>{' '}
                    <span style={{ color: '#64748b' }}>· {r.work || r.weather}</span>
                  </span>
                  <span className="tabular-nums" style={{ fontWeight: 700, color: '#1d4ed8' }}>
                    {r.crew} org
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <span className="rekap-panel-empty">Belum ada laporan harian di periode ini.</span>
          )}
        </div>
      </div>

      {/* Mutasi Dana */}
      <div className="rekap-box">
        <div className="rekap-mutasi-hd">
          <div>
            <h3 className="rekap-mutasi-title">
              MUTASI DANA ({orderedTx.length} TRANSAKSI)
            </h3>
            <span className="rekap-mutasi-sub">{periodRange.periodLabel}</span>
          </div>

          <div className="rekap-mutasi-ctrls rekap-no-print">
            {isReordering ? (
              <>
                <button
                  type="button"
                  className="rekap-btn save sm"
                  disabled={savingOrder}
                  onClick={() => void handleSaveReorder()}
                >
                  {savingOrder ? 'Menyimpan...' : 'Simpan Urutan'}
                </button>
                <button
                  type="button"
                  className="rekap-btn cancel sm"
                  disabled={savingOrder}
                  onClick={handleCancelReorder}
                >
                  Batal
                </button>
              </>
            ) : (
              <button
                type="button"
                className="rekap-btn sm"
                disabled={filteredTx.length < 2}
                onClick={handleStartReorder}
              >
                <Icon name="list" color="#0f172a" size={13} strokeWidth={2.2} />
                Atur Urutan
              </button>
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
          <div className="rekap-empty">
            <Icon name="info" color={C.b} size={24} />
            <p style={{ margin: 0, fontSize: 13 }}>
              Tidak ada transaksi pada filter periode/kategori saat ini.
              {tx.length > 0 ? ` (${tx.length} transaksi tersedia pada periode lain)` : ''}
            </p>
            {tx.length > 0 && (periodMode !== 'all' || categoryFilter !== 'all' || searchText) && (
              <button
                type="button"
                className="rekap-btn sm"
                onClick={() => {
                  setPeriodMode('all');
                  setCategoryFilter('all');
                  setSearchText('');
                }}
              >
                Tampilkan Semua Periode ({tx.length})
              </button>
            )}
          </div>
        ) : viewMode === 'tree' ? (
          <div className="rekap-tree">
            {treeGroups.map((yg) => {
              const yCollapsed = collapsedNodes.has(yg.key);
              return (
                <div key={yg.key}>
                  <button
                    type="button"
                    className="rekap-tree-btn"
                    onClick={() => toggleCollapse(yg.key)}
                  >
                    <Icon name={yCollapsed ? 'right' : 'chev'} size={14} strokeWidth={2.4} />
                    <span>TAHUN {yg.year}</span>
                  </button>
                  {!yCollapsed && (
                    <div className="rekap-tree-node">
                      {yg.months.map((mg) => {
                        const mCollapsed = collapsedNodes.has(mg.key);
                        return (
                          <div key={mg.key}>
                            <button
                              type="button"
                              className="rekap-tree-btn month"
                              onClick={() => toggleCollapse(mg.key)}
                            >
                              <Icon
                                name={mCollapsed ? 'right' : 'chev'}
                                size={13}
                                strokeWidth={2.4}
                              />
                              <span>BULAN:</span>
                              <span className="rekap-tag month">{mg.monthLabel}</span>
                            </button>
                            {!mCollapsed && (
                              <div className="rekap-tree-node">
                                {mg.weeks.map((wg) => {
                                  const wCollapsed = collapsedNodes.has(wg.key);
                                  return (
                                    <div key={wg.key}>
                                      <button
                                        type="button"
                                        className="rekap-tree-btn"
                                        onClick={() => toggleCollapse(wg.key)}
                                      >
                                        <span className="rekap-tag week">
                                          {wg.week > 0 ? `MINGGU ${wg.week}` : 'LAINNYA'}
                                        </span>
                                      </button>
                                      {!wCollapsed && (
                                        <div className="rekap-tree-node">
                                          {wg.dates.map((dg) => (
                                            <div key={dg.key} style={{ display: 'grid', gap: 6 }}>
                                              <span
                                                className="rekap-tag date"
                                                style={{ width: 'fit-content' }}
                                              >
                                                {dg.label}
                                              </span>
                                              {dg.items.map((t) => {
                                                const meta = getCategoryMeta(t);
                                                return (
                                                  <div key={t.id} className="rekap-tree-row">
                                                    <span className="rekap-time">
                                                      {t.time || '00:00'}
                                                    </span>
                                                    <span
                                                      className={`rekap-type-pill ${
                                                        t.type === 'income' ? 'inc' : 'exp'
                                                      }`}
                                                    >
                                                      {t.type === 'income'
                                                        ? 'DANA_MASUK'
                                                        : 'PENGELUARAN'}
                                                    </span>
                                                    <div className="rekap-tree-main">
                                                      <div className="rekap-tree-top">
                                                        <strong>
                                                          {t.party && t.party.trim()
                                                            ? t.party
                                                            : t.note && t.note.trim()
                                                              ? t.note
                                                              : meta.label}
                                                        </strong>
                                                        <span aria-hidden="true">·</span>
                                                        <span className="rekap-cat-chip">
                                                          {t.category || meta.shortLabel}
                                                        </span>
                                                      </div>
                                                      {t.note && t.note.trim() && (
                                                        <span className="rekap-tree-note">
                                                          &ldquo;{t.note}&rdquo;
                                                        </span>
                                                      )}
                                                    </div>
                                                    <span
                                                      className={`rekap-amt ${
                                                        t.type === 'income' ? 'inc' : 'exp'
                                                      }`}
                                                    >
                                                      {t.type === 'income' ? '+' : '-'}
                                                      {rp(t.amount)}
                                                    </span>
                                                  </div>
                                                );
                                              })}
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rekap-table-wrap">
            <table className="rekap-table">
              <thead>
                <tr>
                  {isReordering && <th style={{ width: 64 }}>Urut</th>}
                  <th>Tanggal</th>
                  <th>Jenis</th>
                  <th>Kategori</th>
                  <th>Keterangan</th>
                  <th>Sumber / Penerima</th>
                  <th className="num">Nominal</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {orderedTx.map((t, idx) => {
                  const meta = getCategoryMeta(t);
                  const isDragging = draggedId === t.id;
                  return (
                    <tr
                      key={t.id}
                      draggable={isReordering}
                      className={isDragging ? 'dragging' : ''}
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
                      <td style={{ whiteSpace: 'nowrap' }}>{formatIndoDate(t.date)}</td>
                      <td>
                        <span
                          className={`rekap-type-pill ${t.type === 'income' ? 'inc' : 'exp'}`}
                        >
                          {t.type === 'income' ? 'DANA_MASUK' : 'PENGELUARAN'}
                        </span>
                      </td>
                      <td style={{ fontWeight: 700 }}>{t.category || meta.label}</td>
                      <td style={{ fontStyle: 'italic', color: '#475569' }}>
                        &ldquo;{t.note?.trim() ? t.note : '-'}&rdquo;
                      </td>
                      <td style={{ fontWeight: 700 }}>
                        {t.party?.trim() ? t.party.toUpperCase() : '-'}
                      </td>
                      <td className="num">
                        <span
                          className={`rekap-amt ${t.type === 'income' ? 'inc' : 'exp'}`}
                        >
                          {t.type === 'income' ? '+' : '-'} {rp(t.amount)}
                        </span>
                      </td>
                      <td>
                        <span className="rekap-status-ok">{t.status || 'Berhasil'}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
