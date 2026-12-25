import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BulkDeleteItem,
  FinanceFilter,
  FormKind,
  Project,
  RekapPeriodMode,
  Transaction,
  TxSortDir,
  TxSortField,
  WalletBucket,
  WalletSummary,
  WorkerPayment,
} from '../types';
import {
  PERIOD_OPTIONS,
  isDateInRange,
  isMaterialTx,
  isWageTx,
  resolvePeriodRange,
} from '../lib/rekapUtils';
import {
  DEFAULT_TX_DIR,
  DEFAULT_TX_SORT,
  getTxSortLabel,
  readStoredTxSort,
  saveStoredTxSort,
  sortTxList,
} from '../lib/txSort';
import { computeWalletSummaryFromTx } from '../lib/walletSummary';
import { isWageCategory, rp, spawnRipple } from '../lib/store';
import { navigateToExport } from '../lib/exportNavigation';
import { resolveSafeMediaUrl } from '../lib/uwangApi';
import { uwangService } from '../lib/uwangService';
import { EmptyProjectCard } from './EmptyProjectCard';
import { C, Icon } from './Icons';
import { TxSortMenu } from './TxSortMenu';

interface FinancePageProps {
  project: Project | undefined;
  tx: Transaction[];
  pays: WorkerPayment[];
  walletSummary: WalletSummary | null;
  filter: FinanceFilter;
  searchQuery: string;
  sort?: TxSortField;
  dir?: TxSortDir;
  busy?: boolean;
  selectionVersion?: number;
  onFilterChange: (f: FinanceFilter) => void;
  onChangeSort?: (sort: TxSortField, dir: TxSortDir) => void;
  onOpenForm: (kind: FormKind, arg?: string) => void;
  onAllocate: (bucket: WalletBucket) => void;
  onDeleteTx: (t: Transaction) => void;
  onBulkDelete: (items: BulkDeleteItem[]) => void;
  onResetProject: () => void;
  onNotify?: (msg: string, bad?: boolean) => void;
}

const CHIPS: { key: FinanceFilter; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'income', label: 'Dana Masuk' },
  { key: 'expense', label: 'Pengeluaran' },
  { key: 'material', label: 'Pembelian Material' },
  { key: 'wage', label: 'Upah Tukang' },
];

export const FinancePage: React.FC<FinancePageProps> = ({
  project,
  tx,
  pays,
  walletSummary,
  filter,
  searchQuery,
  sort,
  dir,
  busy = false,
  selectionVersion = 0,
  onFilterChange,
  onChangeSort,
  onOpenForm,
  onAllocate,
  onDeleteTx,
  onBulkDelete,
  onResetProject,
  onNotify,
}) => {
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [previewTitle, setPreviewTitle] = useState<string>('');
  const [loadingReceiptId, setLoadingReceiptId] = useState<string | null>(null);
  const [receiptError, setReceiptError] = useState<string>('');
  const [periodMode, setPeriodMode] = useState<RekapPeriodMode>('all');
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const [exportingMutasi, setExportingMutasi] = useState(false);
  const [localSortPref, setLocalSortPref] = useState(() =>
    readStoredTxSort({ projectId: project?.id }),
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  const activeSort: TxSortField = sort || localSortPref.sort || DEFAULT_TX_SORT;
  const activeDir: TxSortDir = dir || localSortPref.dir || DEFAULT_TX_DIR;

  const handleSortChange = (nextSort: TxSortField, nextDir: TxSortDir) => {
    setLocalSortPref({ sort: nextSort, dir: nextDir });
    if (onChangeSort) {
      onChangeSort(nextSort, nextDir);
    } else {
      saveStoredTxSort(nextSort, nextDir, { projectId: project?.id });
    }
  };

  const periodRange = useMemo(
    () =>
      resolvePeriodRange(periodMode, {
        project,
        transactions: tx,
        selectedWeek: 1,
        customStart,
        customEnd,
      }),
    [periodMode, project, tx, customStart, customEnd],
  );

  const q = searchQuery.toLowerCase();
  const filtered = useMemo(() => {
    const matched = tx
      .filter((t) => isDateInRange(t.date, periodRange))
      .filter(
        (t) =>
          (filter === 'all' ||
            (filter === 'wage'
              ? isWageTx(t)
              : filter === 'material'
                ? isMaterialTx(t)
                : t.type === filter)) &&
          (!q || `${t.category} ${t.party} ${t.note} ${t.date}`.toLowerCase().includes(q)),
      );
    return sortTxList(matched, activeSort, activeDir);
  }, [tx, periodRange, filter, q, activeSort, activeDir]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [project?.id, filter, periodMode, customStart, customEnd, searchQuery, selectionVersion]);

  useEffect(() => {
    const valid = new Set(tx.map((t) => t.id));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (valid.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [tx]);

  const filteredIds = useMemo(() => filtered.map((t) => t.id), [filtered]);
  const selectedInView = useMemo(
    () => filteredIds.filter((id) => selectedIds.has(id)),
    [filteredIds, selectedIds],
  );
  const allSelected = filteredIds.length > 0 && selectedInView.length === filteredIds.length;
  const someSelected = selectedInView.length > 0 && !allSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected;
    }
  }, [someSelected]);

  if (!project) return <EmptyProjectCard onCreateProject={() => onOpenForm('project')} />;

  const toggleAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        filteredIds.forEach((id) => next.delete(id));
      } else {
        filteredIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkDeleteClick = () => {
    if (selectedInView.length === 0) return;
    const items: BulkDeleteItem[] = selectedInView.map((id) => {
      const row = tx.find((t) => t.id === id);
      const linkedPay = row?.reference_id
        ? pays.find((p) => p.id === row.reference_id)
        : undefined;
      if (linkedPay) {
        return { id: linkedPay.id, kind: 'pay' };
      }
      return { id, kind: 'tx' };
    });
    onBulkDelete(items);
  };

  const handleViewReceipt = async (t: Transaction) => {
    setReceiptError('');
    const direct = resolveSafeMediaUrl(t.receipt_url);
    if (direct) {
      setPreviewTitle(`${t.category}${t.party ? ` · ${t.party}` : ''}`);
      setPreviewUrl(direct);
      return;
    }

    setLoadingReceiptId(t.id);
    try {
      const rec = await uwangService.getReceipt(t.id);
      if (rec?.url) {
        setPreviewTitle(`${t.category}${t.party ? ` · ${t.party}` : ''}`);
        setPreviewUrl(rec.url);
      } else {
        setReceiptError('Resi/nota belum tersedia untuk transaksi ini.');
      }
    } catch (err) {
      setReceiptError(err instanceof Error ? err.message : 'Gagal memuat resi');
    } finally {
      setLoadingReceiptId(null);
    }
  };

  const ws =
    walletSummary && walletSummary.project_id === project.id
      ? walletSummary
      : computeWalletSummaryFromTx(project.id, tx);
  const totalExp = ws.operational_expense + ws.material_expense + ws.wage_expense;
  const remainingBalance = ws.remaining_balance;
  const budgetPct = project.budget_amount > 0 ? (totalExp / project.budget_amount) * 100 : 0;

  return (
    <>
      <div className="uwang-fin-wallets-top">
        <div className="uwang-card uwang-st" style={{ ['--i' as string]: 0 }}>
          <div className="t2">
            <Icon name="wallet" color={C.r} size={28} strokeWidth={1.7} />
          </div>
          <p>Total Dana Masuk</p>
          <b className="tabular-nums">{rp(ws.total_income)}</b>
        </div>
        <div className="uwang-card uwang-st" style={{ ['--i' as string]: 1 }}>
          <div className="t2">
            <Icon name="cal" color={C.y} size={28} strokeWidth={1.7} />
            <span
              className={`uwang-badge ${
                ws.cash_balance < 0 ? 'bad' : ws.cash_balance > 0 ? 'ok' : 'warn'
              }`}
            >
              Kas: {rp(ws.cash_balance)}
            </span>
          </div>
          <p>Sisa Saldo</p>
          <b className="tabular-nums" style={{ color: remainingBalance < 0 ? C.r : undefined }}>
            {rp(remainingBalance)}
          </b>
        </div>
        <div className="uwang-card uwang-st" style={{ ['--i' as string]: 2 }}>
          <div className="t2">
            <Icon name="chart" color={C.g} size={28} strokeWidth={1.7} />
          </div>
          <p>Progress Budget</p>
          <b className="tabular-nums">{budgetPct.toFixed(1)}%</b>
        </div>
      </div>

      <div className="uwang-fin-wallets">
        <div className="uwang-card uwang-st" style={{ ['--i' as string]: 3 }}>
          <div className="t2">
            <Icon name="tool" color={C.b} size={28} strokeWidth={1.7} />
            <span
              className={`uwang-badge ${
                ws.operational_balance < 0 ? 'bad' : ws.operational_balance > 0 ? 'ok' : 'warn'
              }`}
            >
              Saldo Operasional: {rp(ws.operational_balance)}
            </span>
          </div>
          <p>Pengeluaran Operasional</p>
          <b className="tabular-nums">{rp(ws.operational_expense)}</b>
          <div className="uwang-st-meta">
            <button
              type="button"
              className="uwang-st-alloc"
              disabled={busy}
              onPointerDown={spawnRipple}
              onClick={() => onAllocate('operational')}
            >
              + Ambil dari Dana Masuk
            </button>
          </div>
        </div>

        <div className="uwang-card uwang-st" style={{ ['--i' as string]: 4 }}>
          <div className="t2">
            <Icon name="box" color="#6f5bc9" size={28} strokeWidth={1.7} />
            <span
              className={`uwang-badge ${
                ws.material_balance < 0 ? 'bad' : ws.material_balance > 0 ? 'ok' : 'warn'
              }`}
            >
              Saldo Material: {rp(ws.material_balance)}
            </span>
          </div>
          <p>Pengeluaran Material</p>
          <b className="tabular-nums">{rp(ws.material_expense)}</b>
          <div className="uwang-st-meta">
            <button
              type="button"
              className="uwang-st-alloc material"
              disabled={busy}
              onPointerDown={spawnRipple}
              onClick={() => onAllocate('material')}
            >
              + Ambil dari Dana Masuk
            </button>
          </div>
        </div>

        <div className="uwang-card uwang-st" style={{ ['--i' as string]: 5 }}>
          <div className="t2">
            <Icon name="users" color={C.g} size={28} strokeWidth={1.7} />
            <span
              className={`uwang-badge ${
                ws.wage_balance < 0 ? 'bad' : ws.wage_balance > 0 ? 'ok' : 'warn'
              }`}
            >
              Saldo Upah Tukang: {rp(ws.wage_balance)}
            </span>
          </div>
          <p>Pengeluaran Upah Kerja</p>
          <b className="tabular-nums">{rp(ws.wage_expense)}</b>
          <div className="uwang-st-meta">
            <button
              type="button"
              className="uwang-st-alloc wage"
              disabled={busy}
              onPointerDown={spawnRipple}
              onClick={() => onAllocate('wage')}
            >
              + Ambil dari Dana Masuk
            </button>
          </div>
        </div>
      </div>

      <div
        className="uwang-row"
        style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}
      >
        <div className="uwang-chips" style={{ marginBottom: 0 }}>
          {CHIPS.map((c) => (
            <button
              key={c.key}
              type="button"
              className={`uwang-chip ${filter === c.key ? 'on' : ''}`}
              onPointerDown={spawnRipple}
              onClick={() => onFilterChange(c.key)}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="uwang-row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <select
            className="uwang-sel"
            style={{ width: 180 }}
            aria-label="Filter periode keuangan"
            value={periodMode}
            onChange={(e) => setPeriodMode(e.target.value as RekapPeriodMode)}
          >
            {PERIOD_OPTIONS.filter((o) => o.value !== 'project_week').map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          {periodMode === 'custom' && (
            <>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                aria-label="Tanggal mulai"
                style={{ width: 148, padding: '7px 10px', fontSize: 12 }}
              />
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                aria-label="Tanggal selesai"
                style={{ width: 148, padding: '7px 10px', fontSize: 12 }}
              />
            </>
          )}
          <button
            type="button"
            className="uwang-btn ghost sm"
            disabled={exportingMutasi || busy}
            onPointerDown={spawnRipple}
            onClick={() => {
              const p =
                periodMode === 'all' ? 'all' : periodMode === 'month' ? 'month' : 'range';
              setExportingMutasi(true);
              void navigateToExport(
                {
                  projectId: project.id,
                  kind: 'mutasi',
                  period: p,
                  from: p === 'range' ? periodRange.start || customStart || '' : '',
                  to: p === 'range' ? periodRange.end || customEnd || '' : '',
                  mode: 'rekap',
                  wk: 'all',
                  sort: activeSort,
                  dir: activeDir,
                },
                { target: 'backend' },
              )
                .catch((err) => {
                  onNotify?.(
                    err instanceof Error ? err.message : 'Gagal membuka halaman export',
                    true,
                  );
                })
                .finally(() => {
                  setExportingMutasi(false);
                });
            }}
          >
            <Icon name="down" size={14} strokeWidth={2.2} />
            {exportingMutasi ? 'Membuka...' : 'Export Mutasi'}
          </button>
        </div>
      </div>

      <div
        className="uwang-row"
        style={{
          marginBottom: 12,
          flexWrap: 'wrap',
          gap: 10,
          justifyContent: 'space-between',
        }}
      >
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 13,
            color: 'var(--mut)',
            cursor: filtered.length > 0 && !busy ? 'pointer' : 'default',
            userSelect: 'none',
          }}
        >
          <input
            ref={selectAllRef}
            type="checkbox"
            checked={allSelected}
            disabled={filtered.length === 0 || busy}
            onChange={toggleAll}
            style={{ width: 16, height: 16, accentColor: 'var(--pri)', cursor: 'pointer' }}
            aria-label="Pilih semua transaksi"
          />
          <span>
            {selectedInView.length > 0
              ? `${selectedInView.length} dipilih`
              : `Pilih semua (${filtered.length})`}
          </span>
        </label>

        <div className="uwang-row" style={{ flexWrap: 'wrap', gap: 8 }}>
          {selectedInView.length > 0 && (
            <button
              type="button"
              className="uwang-btn bad sm"
              disabled={busy}
              onPointerDown={spawnRipple}
              onClick={handleBulkDeleteClick}
            >
              <Icon name="trash" color="#fff" size={14} />
              Hapus Terpilih ({selectedInView.length})
            </button>
          )}
          <button
            type="button"
            className="uwang-btn ghost sm"
            disabled={busy}
            style={{ color: 'var(--red)', borderColor: 'rgba(232, 67, 95, 0.35)' }}
            onPointerDown={spawnRipple}
            onClick={onResetProject}
          >
            <Icon name="warn" color={C.r} size={14} />
            Reset Dana ke Awal
          </button>
        </div>
      </div>

      {receiptError && (
        <div className="uwang-card uwang-errc" role="alert">
          <Icon name="warn" color={C.r} size={18} />
          <span>{receiptError}</span>
          <span className="uwang-sp" />
          <button
            type="button"
            className="uwang-btn ghost sm"
            onClick={() => setReceiptError('')}
          >
            Tutup
          </button>
        </div>
      )}

      <div className="uwang-card" style={{ ['--i' as string]: 1 }}>
        <div className="uwang-tx-head">
          <div className="uwang-tx-head-title">
            <h3>Histori Transaksi ({filtered.length})</h3>
            <small>
              Urutan: {getTxSortLabel(activeSort)} ({activeDir === 'desc' ? 'Terbaru / Besar → Kecil' : 'Ascending ↑'})
            </small>
          </div>
          <TxSortMenu
            sort={activeSort}
            dir={activeDir}
            disabled={busy}
            onChange={handleSortChange}
          />
        </div>
        {filtered.length > 0 ? (
          filtered.map((t) => {
            const isMat = isMaterialTx(t);
            const isWage = isWageCategory(t.category) || t.expense_group === 'labor';
            const color = t.type === 'income' ? C.g : isWage ? C.b : isMat ? '#6f5bc9' : C.r;
            const linkedPay = pays.find((p) => p.id === t.reference_id);
            const hasReceipt = Boolean(t.receipt_url || t.receipt_id);
            const isChecked = selectedIds.has(t.id);
            return (
              <div key={t.id} className="uwang-li">
                <input
                  type="checkbox"
                  checked={isChecked}
                  disabled={busy}
                  onChange={() => toggleOne(t.id)}
                  aria-label={`Pilih ${t.category}${t.party ? ` ${t.party}` : ''}`}
                  style={{
                    width: 16,
                    height: 16,
                    accentColor: 'var(--pri)',
                    cursor: busy ? 'wait' : 'pointer',
                    flexShrink: 0,
                  }}
                />
                <span className="uwang-sq" style={{ background: `${color}22` }}>
                  <Icon
                    name={t.type === 'income' ? 'down' : isWage ? 'users' : isMat ? 'box' : 'up'}
                    color={color}
                    size={18}
                  />
                </span>
                <div className="uwang-li-main">
                  <b style={{ fontWeight: 500 }}>{t.category}</b>
                  {isMat && (
                    <span className="rekap-tg c" style={{ marginLeft: 6, fontSize: 10 }}>
                      Material
                    </span>
                  )}
                  {t.party ? ` · ${t.party}` : ''}
                  <br />
                  <small>
                    {t.date} {t.time} · {t.method}
                    {t.note ? ` · ${t.note}` : ''}
                  </small>
                </div>
                <span className={`uwang-amt ${t.type === 'income' ? 'inc' : 'exp'}`}>
                  {t.type === 'income' ? '+' : '-'}
                  {rp(t.amount)}
                </span>
                {hasReceipt && (
                  <button
                    type="button"
                    className="uwang-btn ghost sm"
                    disabled={loadingReceiptId === t.id || busy}
                    onPointerDown={spawnRipple}
                    onClick={() => void handleViewReceipt(t)}
                  >
                    {loadingReceiptId === t.id ? '...' : 'Resi'}
                  </button>
                )}
                <button
                  type="button"
                  className="uwang-btn ghost sm"
                  aria-label="Edit"
                  disabled={busy}
                  onPointerDown={spawnRipple}
                  onClick={() =>
                    linkedPay
                      ? onOpenForm('editpay', linkedPay.id)
                      : onOpenForm('edittx', t.id)
                  }
                >
                  <Icon name="edit" size={15} />
                </button>
                <button
                  type="button"
                  className="uwang-btn ghost sm"
                  aria-label="Hapus"
                  disabled={busy}
                  onPointerDown={spawnRipple}
                  onClick={() => onDeleteTx(t)}
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            );
          })
        ) : (
          <small>Tidak ada transaksi.</small>
        )}
      </div>

      {previewUrl && (
        <div
          className="uwang-sheet"
          role="dialog"
          aria-modal="true"
          aria-label={`Resi ${previewTitle}`}
        >
          <div className="uwang-bd" onClick={() => setPreviewUrl('')} />
          <div className="uwang-pn">
            <div className="uwang-grab" />
            <h3>Resi / Nota · {previewTitle}</h3>
            <div style={{ margin: '12px 0 16px', textAlign: 'center' }}>
              <img
                src={previewUrl}
                alt={`Resi ${previewTitle}`}
                loading="lazy"
                decoding="async"
                style={{
                  maxWidth: '100%',
                  maxHeight: '60vh',
                  borderRadius: 12,
                  border: '1px solid var(--line)',
                  objectFit: 'contain',
                }}
              />
            </div>
            <div className="uwang-row-end">
              <button
                type="button"
                className="uwang-btn ghost"
                onPointerDown={spawnRipple}
                onClick={() => setPreviewUrl('')}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
