import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BulkDeleteItem, FormKind, MaterialItem, MaterialTx, Project } from '../types';
import { spawnRipple } from '../lib/store';
import { navigateToExport } from '../lib/exportNavigation';
import { EmptyProjectCard } from './EmptyProjectCard';
import { Icon } from './Icons';

interface MaterialsPageProps {
  project: Project | undefined;
  mats: MaterialItem[];
  mlog: MaterialTx[];
  busy?: boolean;
  selectionVersion?: number;
  onOpenForm: (kind: FormKind, arg?: string) => void;
  onDeleteMat: (m: MaterialItem) => void;
  onDeleteLog: (l: MaterialTx) => void;
  onBulkDeleteLogs: (items: BulkDeleteItem[]) => void;
  onNotify?: (msg: string, bad?: boolean) => void;
}

const LOG_LABELS: Record<MaterialTx['type'], string> = {
  in: 'Masuk',
  out: 'Keluar',
  used: 'Terpakai',
};

export const MaterialsPage: React.FC<MaterialsPageProps> = ({
  project,
  mats,
  mlog,
  busy = false,
  selectionVersion = 0,
  onOpenForm,
  onDeleteMat,
  onDeleteLog,
  onBulkDeleteLogs,
  onNotify,
}) => {
  const [selectedLogIds, setSelectedLogIds] = useState<Set<string>>(() => new Set());
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  const sortedLog = useMemo(
    () => [...mlog].sort((a, b) => b.date.localeCompare(a.date)),
    [mlog],
  );

  useEffect(() => {
    setSelectedLogIds(new Set());
  }, [project?.id, selectionVersion]);

  useEffect(() => {
    const valid = new Set(mlog.map((l) => l.id));
    setSelectedLogIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (valid.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [mlog]);

  const logIds = useMemo(() => sortedLog.map((l) => l.id), [sortedLog]);
  const selectedList = useMemo(
    () => logIds.filter((id) => selectedLogIds.has(id)),
    [logIds, selectedLogIds],
  );
  const allSelected = logIds.length > 0 && selectedList.length === logIds.length;
  const someSelected = selectedList.length > 0 && !allSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected;
    }
  }, [someSelected]);

  if (!project) return <EmptyProjectCard onCreateProject={() => onOpenForm('project')} />;

  const toggleAll = () => {
    setSelectedLogIds((prev) => {
      const next = new Set(prev);
      if (allSelected) logIds.forEach((id) => next.delete(id));
      else logIds.forEach((id) => next.add(id));
      return next;
    });
  };

  const toggleOne = (id: string) => {
    setSelectedLogIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <>
      <div className="uwang-row" style={{ marginBottom: 18, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="uwang-btn pri sm"
          disabled={busy}
          onPointerDown={spawnRipple}
          onClick={() => onOpenForm('min')}
        >
          <Icon name="plus" color="#fff" size={14} strokeWidth={2.4} />
          Barang Masuk
        </button>
        <button
          type="button"
          className="uwang-btn ghost sm"
          disabled={busy}
          onPointerDown={spawnRipple}
          onClick={() => onOpenForm('mout')}
        >
          Keluar
        </button>
        <button
          type="button"
          className="uwang-btn ghost sm"
          disabled={busy}
          onPointerDown={spawnRipple}
          onClick={() => onOpenForm('mused')}
        >
          Terpakai
        </button>
        <span className="uwang-sp" />
        <button
          type="button"
          className="uwang-btn ghost sm"
          onPointerDown={spawnRipple}
          onClick={() => {
            void navigateToExport(
              {
                projectId: project.id,
                kind: 'barang',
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
          Export Barang
        </button>
      </div>

      <div className="uwang-grid3">
        {mats.length > 0 ? (
          mats.map((m, i) => (
            <div key={m.id} className="uwang-card" style={{ ['--i' as string]: i }}>
              <div className="uwang-row">
                <b className="uwang-sp" style={{ fontWeight: 500 }}>
                  {m.name}
                </b>
                <span className={`uwang-badge ${m.stock <= m.minimum_stock ? 'bad' : 'ok'}`}>
                  {m.stock <= m.minimum_stock ? 'Stok menipis' : 'Aman'}
                </span>
              </div>
              <div className="uwang-big">
                {m.stock} <small>{m.unit}</small>
              </div>
              <small>
                Minimum {m.minimum_stock} · {m.category || '-'}
              </small>
              <div className="uwang-row" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="uwang-btn ghost sm"
                  disabled={busy}
                  onPointerDown={spawnRipple}
                  onClick={() => onOpenForm('editmat', m.id)}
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
                  onClick={() => onDeleteMat(m)}
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </div>
          ))
        ) : (
          <small>Belum ada material.</small>
        )}
      </div>

      <div
        className="uwang-row"
        style={{ marginTop: 28, marginBottom: 10, flexWrap: 'wrap', gap: 10 }}
      >
        <h3 className="uwang-sec" style={{ margin: 0 }}>
          Riwayat Mutasi Barang
        </h3>
        <span className="uwang-sp" />
        {sortedLog.length > 0 && (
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
              aria-label="Pilih semua mutasi barang"
            />
            <span>
              {selectedList.length > 0
                ? `${selectedList.length} dipilih`
                : `Pilih semua (${sortedLog.length})`}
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
              onBulkDeleteLogs(selectedList.map((id) => ({ id, kind: 'mlog' })))
            }
          >
            <Icon name="trash" color="#fff" size={14} />
            Hapus Terpilih ({selectedList.length})
          </button>
        )}
      </div>

      <div className="uwang-card">
        {sortedLog.length > 0 ? (
          sortedLog.map((l) => (
            <div key={l.id} className="uwang-li">
              <input
                type="checkbox"
                checked={selectedLogIds.has(l.id)}
                disabled={busy}
                onChange={() => toggleOne(l.id)}
                aria-label={`Pilih mutasi ${l.name}`}
                style={{
                  width: 16,
                  height: 16,
                  accentColor: 'var(--pri)',
                  cursor: busy ? 'wait' : 'pointer',
                  flexShrink: 0,
                }}
              />
              <span
                className={`uwang-badge ${l.type === 'in' ? 'ok' : l.type === 'out' ? 'warn' : ''}`}
              >
                {LOG_LABELS[l.type]}
              </span>
              <div className="uwang-li-main">
                {l.name} ·{' '}
                <b style={{ fontWeight: 500 }}>
                  {l.qty} {l.unit}
                </b>
                <br />
                <small>
                  {l.date} · {l.party || ''} {l.note || ''}
                </small>
              </div>
              <button
                type="button"
                className="uwang-btn ghost sm"
                aria-label="Edit"
                disabled={busy}
                onPointerDown={spawnRipple}
                onClick={() => onOpenForm('editlog', l.id)}
              >
                <Icon name="edit" size={15} />
              </button>
              <button
                type="button"
                className="uwang-btn ghost sm"
                aria-label="Hapus"
                disabled={busy}
                onPointerDown={spawnRipple}
                onClick={() => onDeleteLog(l)}
              >
                <Icon name="trash" size={15} />
              </button>
            </div>
          ))
        ) : (
          <small>Belum ada riwayat.</small>
        )}
      </div>
    </>
  );
};
