import React from 'react';
import { FormKind, MaterialItem, MaterialTx, Project } from '../types';
import { spawnRipple } from '../lib/store';
import { EmptyProjectCard } from './EmptyProjectCard';
import { Icon } from './Icons';

interface MaterialsPageProps {
  project: Project | undefined;
  mats: MaterialItem[];
  mlog: MaterialTx[];
  onOpenForm: (kind: FormKind, arg?: string) => void;
  onDeleteMat: (m: MaterialItem) => void;
  onDeleteLog: (l: MaterialTx) => void;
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
  onOpenForm,
  onDeleteMat,
  onDeleteLog,
}) => {
  if (!project) return <EmptyProjectCard onCreateProject={() => onOpenForm('project')} />;

  const sortedLog = [...mlog].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <div className="uwang-row" style={{ marginBottom: 18, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="uwang-btn pri sm"
          onPointerDown={spawnRipple}
          onClick={() => onOpenForm('min')}
        >
          <Icon name="plus" color="#fff" size={14} strokeWidth={2.4} />
          Barang Masuk
        </button>
        <button
          type="button"
          className="uwang-btn ghost sm"
          onPointerDown={spawnRipple}
          onClick={() => onOpenForm('mout')}
        >
          Keluar
        </button>
        <button
          type="button"
          className="uwang-btn ghost sm"
          onPointerDown={spawnRipple}
          onClick={() => onOpenForm('mused')}
        >
          Terpakai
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

      <h3 className="uwang-sec" style={{ marginTop: 28 }}>
        Riwayat
      </h3>
      <div className="uwang-card">
        {sortedLog.length > 0 ? (
          sortedLog.map((l) => (
            <div key={l.id} className="uwang-li">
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
                onPointerDown={spawnRipple}
                onClick={() => onOpenForm('editlog', l.id)}
              >
                <Icon name="edit" size={15} />
              </button>
              <button
                type="button"
                className="uwang-btn ghost sm"
                aria-label="Hapus"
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
