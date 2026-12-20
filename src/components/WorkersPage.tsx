import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BulkDeleteItem, FormKind, Project, Transaction, Worker, WorkerPayment } from '../types';
import { extractWorkersFromWageTransactions } from '../lib/rekapUtils';
import { rp, spawnRipple, weekKey } from '../lib/store';
import { navigateToExport } from '../lib/exportNavigation';
import { getWorkerWeeklyStatus } from './DashboardPage';
import { EmptyProjectCard } from './EmptyProjectCard';
import { C, Icon } from './Icons';

interface WorkersPageProps {
  project: Project | undefined;
  tx: Transaction[];
  workers: Worker[];
  pays: WorkerPayment[];
  busy?: boolean;
  selectionVersion?: number;
  onOpenForm: (kind: FormKind, arg?: string) => void;
  onDeleteWorker: (w: Worker) => void;
  onDeletePay: (p: WorkerPayment, workerName: string) => void;
  onBulkDeletePays: (items: BulkDeleteItem[]) => void;
  onSyncWorkersFromTx: (
    items: ReturnType<typeof extractWorkersFromWageTransactions>,
  ) => Promise<void>;
  onNotify?: (msg: string, bad?: boolean) => void;
}

export const WorkersPage: React.FC<WorkersPageProps> = ({
  project,
  tx,
  workers,
  pays,
  busy = false,
  selectionVersion = 0,
  onOpenForm,
  onDeleteWorker,
  onDeletePay,
  onBulkDeletePays,
  onSyncWorkersFromTx,
  onNotify,
}) => {
  const [selectedPayIds, setSelectedPayIds] = useState<Set<string>>(() => new Set());
  const [syncingWorkers, setSyncingWorkers] = useState(false);
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  const wageTxCandidates = useMemo(
    () => (project ? extractWorkersFromWageTransactions(project.id, tx) : []),
    [project, tx],
  );

  const sortedPays = useMemo(
    () =>
      [...pays].sort((a, b) =>
        `${b.date || ''} ${b.time || ''}`.localeCompare(`${a.date || ''} ${a.time || ''}`),
      ),
    [pays],
  );

  useEffect(() => {
    setSelectedPayIds(new Set());
  }, [project?.id, selectionVersion]);

  useEffect(() => {
    const valid = new Set(pays.map((p) => p.id));
    setSelectedPayIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (valid.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [pays]);

  const payIds = useMemo(() => sortedPays.map((p) => p.id), [sortedPays]);
  const selectedList = useMemo(
    () => payIds.filter((id) => selectedPayIds.has(id)),
    [payIds, selectedPayIds],
  );
  const allSelected = payIds.length > 0 && selectedList.length === payIds.length;
  const someSelected = selectedList.length > 0 && !allSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected;
    }
  }, [someSelected]);

  if (!project) return <EmptyProjectCard onCreateProject={() => onOpenForm('project')} />;

  const toggleAll = () => {
    setSelectedPayIds((prev) => {
      const next = new Set(prev);
      if (allSelected) payIds.forEach((id) => next.delete(id));
      else payIds.forEach((id) => next.add(id));
      return next;
    });
  };

  const toggleOne = (id: string) => {
    setSelectedPayIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <>
      <div className="uwang-row" style={{ marginBottom: 6, flexWrap: 'wrap', gap: 8 }}>
        <small className="uwang-sp">Minggu mulai {weekKey()}</small>
        <button
          type="button"
          className="uwang-btn ghost sm"
          disabled={busy || syncingWorkers || wageTxCandidates.length === 0}
          onPointerDown={spawnRipple}
          onClick={async () => {
            setSyncingWorkers(true);
            try {
              await onSyncWorkersFromTx(wageTxCandidates);
            } finally {
              setSyncingWorkers(false);
            }
          }}
        >
          <Icon name="uplus" size={14} strokeWidth={2.2} />
          {syncingWorkers
            ? 'Menyinkronkan...'
            : `Sinkronkan dari Transaksi Upah (${wageTxCandidates.length})`}
        </button>
        <button
          type="button"
          className="uwang-btn ghost sm"
          onPointerDown={spawnRipple}
          onClick={() => {
            void navigateToExport(
              {
                projectId: project.id,
                kind: 'upah',
                period: 'all',
                mode: 'rekap',
                wk: 'all',
              },
              { target: 'backend' },
            ).catch((err) => {
              onNotify?.(
                err instanceof Error ? err.message : 'Gagal membuka halaman export',
                true,
              );
            });
          }}
        >
          <Icon name="down" size={14} strokeWidth={2.2} />
          Export Upah
        </button>
        <button
          type="button"
          className="uwang-btn pri sm"
          disabled={busy}
          onPointerDown={spawnRipple}
          onClick={() => onOpenForm('worker')}
        >
          <Icon name="plus" color="#fff" size={14} strokeWidth={2.4} />
          Pekerja
        </button>
      </div>

      <div className="uwang-grid3" style={{ marginTop: 14 }}>
        {workers.length > 0 ? (
          workers.map((w, i) => {
            const x = getWorkerWeeklyStatus(w, pays);
            return (
              <div key={w.id} className="uwang-card" style={{ ['--i' as string]: i }}>
                <div className="uwang-row">
                  <b className="uwang-sp" style={{ fontWeight: 500 }}>
                    {w.name}
                  </b>
                  <span
                    className={`uwang-badge ${
                      x.s === 'LUNAS' ? 'ok' : x.s === 'SEBAGIAN' ? 'warn' : 'bad'
                    }`}
                  >
                    {x.s}
                  </span>
                </div>
                <small>{w.role || '-'}</small>
                <div className="uwang-big" style={{ fontSize: 20 }}>
                  {rp(x.paid)} <small>/ {rp(w.wage)}</small>
                </div>
                <div className="uwang-row" style={{ flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="uwang-btn pri sm"
                    disabled={busy}
                    onPointerDown={spawnRipple}
                    onClick={() => onOpenForm('wage', w.id)}
                  >
                    Bayar Upah
                  </button>
                  <button
                    type="button"
                    className="uwang-btn ghost sm"
                    disabled={busy}
                    onPointerDown={spawnRipple}
                    onClick={() => onOpenForm('editworker', w.id)}
                  >
                    <Icon name="edit" size={14} />
                    Edit
                  </button>
                  <button
                    type="button"
                    className="uwang-btn ghost sm"
                    aria-label="Hapus"
                    disabled={busy}
                    onPointerDown={spawnRipple}
                    onClick={() => onDeleteWorker(w)}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </div>
            );
          })
        ) : (
          <small>Belum ada pekerja.</small>
        )}
      </div>

      <div
        className="uwang-row"
        style={{ marginTop: 28, marginBottom: 10, flexWrap: 'wrap', gap: 10 }}
      >
        <h3 className="uwang-sec" style={{ margin: 0 }}>
          Riwayat Pembayaran Upah
        </h3>
        <span className="uwang-sp" />
        {sortedPays.length > 0 && (
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 13,
              color: 'var(--mut)',
              cursor: !busy ? 'pointer' : 'default',
              userSelect: 'none',
            }}
          >
            <input
              ref={selectAllRef}
              type="checkbox"
              checked={allSelected}
              disabled={busy}
              onChange={toggleAll}
              style={{ width: 16, height: 16, accentColor: 'var(--pri)', cursor: 'pointer' }}
              aria-label="Pilih semua pembayaran upah"
            />
            <span>
              {selectedList.length > 0
                ? `${selectedList.length} dipilih`
                : `Pilih semua (${sortedPays.length})`}
            </span>
          </label>
        )}
        {selectedList.length > 0 && (
          <button
            type="button"
            className="uwang-btn bad sm"
            disabled={busy}
            onPointerDown={spawnRipple}
            onClick={() =>
              onBulkDeletePays(selectedList.map((id) => ({ id, kind: 'pay' })))
            }
          >
            <Icon name="trash" color="#fff" size={14} />
            Hapus Terpilih ({selectedList.length})
          </button>
        )}
      </div>

      <div className="uwang-card">
        {sortedPays.length > 0 ? (
          sortedPays.map((p) => {
            const w = workers.find((x) => x.id === p.worker_id);
            const name = (w?.name || p.worker_name || p.note || 'Tukang / Pekerja').trim();
            const roleText = (w?.role || p.worker_role || '').trim();
            const noteText =
              p.note && p.note.trim() && p.note.trim() !== name ? ` · ${p.note.trim()}` : '';
            return (
              <div key={p.id} className="uwang-li">
                <input
                  type="checkbox"
                  checked={selectedPayIds.has(p.id)}
                  disabled={busy}
                  onChange={() => toggleOne(p.id)}
                  aria-label={`Pilih upah ${name}`}
                  style={{
                    width: 16,
                    height: 16,
                    accentColor: 'var(--pri)',
                    cursor: busy ? 'wait' : 'pointer',
                    flexShrink: 0,
                  }}
                />
                <span className="uwang-sq" style={{ background: `${C.b}22` }}>
                  <Icon name="users" color={C.b} size={18} />
                </span>
                <div className="uwang-li-main">
                  <b style={{ fontWeight: 500 }}>{name}</b>
                  {roleText ? (
                    <small style={{ marginLeft: 6, color: 'var(--pri)' }}>({roleText})</small>
                  ) : null}
                  <br />
                  <small>
                    {p.date || '-'} {p.time || ''} · {p.method}
                    {noteText}
                  </small>
                </div>
                <span className="uwang-amt exp">-{rp(p.amount)}</span>
                <button
                  type="button"
                  className="uwang-btn ghost sm"
                  aria-label="Edit"
                  disabled={busy}
                  onPointerDown={spawnRipple}
                  onClick={() => onOpenForm('editpay', p.id)}
                >
                  <Icon name="edit" size={15} />
                </button>
                <button
                  type="button"
                  className="uwang-btn ghost sm"
                  aria-label="Hapus"
                  disabled={busy}
                  onPointerDown={spawnRipple}
                  onClick={() => onDeletePay(p, w?.name || p.worker_name || '')}
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            );
          })
        ) : (
          <small>Belum ada pembayaran upah.</small>
        )}
      </div>
    </>
  );
};
