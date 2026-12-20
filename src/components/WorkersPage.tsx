import React from 'react';
import { FormKind, Project, Worker, WorkerPayment } from '../types';
import { rp, spawnRipple, weekKey } from '../lib/store';
import { getWorkerWeeklyStatus } from './DashboardPage';
import { EmptyProjectCard } from './EmptyProjectCard';
import { C, Icon } from './Icons';

interface WorkersPageProps {
  project: Project | undefined;
  workers: Worker[];
  pays: WorkerPayment[];
  onOpenForm: (kind: FormKind, arg?: string) => void;
  onDeleteWorker: (w: Worker) => void;
  onDeletePay: (p: WorkerPayment, workerName: string) => void;
}

export const WorkersPage: React.FC<WorkersPageProps> = ({
  project,
  workers,
  pays,
  onOpenForm,
  onDeleteWorker,
  onDeletePay,
}) => {
  if (!project) return <EmptyProjectCard onCreateProject={() => onOpenForm('project')} />;

  const sortedPays = [...pays].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));

  return (
    <>
      <div className="uwang-row" style={{ marginBottom: 6 }}>
        <small className="uwang-sp">Minggu mulai {weekKey()}</small>
        <button
          type="button"
          className="uwang-btn pri sm"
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
                    onPointerDown={spawnRipple}
                    onClick={() => onOpenForm('wage', w.id)}
                  >
                    Bayar Upah
                  </button>
                  <button
                    type="button"
                    className="uwang-btn ghost sm"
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

      <h3 className="uwang-sec" style={{ marginTop: 28 }}>
        Riwayat Pembayaran Upah
      </h3>
      <div className="uwang-card">
        {sortedPays.length > 0 ? (
          sortedPays.map((p) => {
            const w = workers.find((x) => x.id === p.worker_id);
            const name = w ? w.name : '-';
            return (
              <div key={p.id} className="uwang-li">
                <span className="uwang-sq" style={{ background: `${C.b}22` }}>
                  <Icon name="users" color={C.b} size={18} />
                </span>
                <div className="uwang-li-main">
                  <b style={{ fontWeight: 500 }}>{name}</b>
                  <br />
                  <small>
                    {p.date} {p.time} · {p.method}
                  </small>
                </div>
                <span className="uwang-amt exp">-{rp(p.amount)}</span>
                <button
                  type="button"
                  className="uwang-btn ghost sm"
                  aria-label="Edit"
                  onPointerDown={spawnRipple}
                  onClick={() => onOpenForm('editpay', p.id)}
                >
                  <Icon name="edit" size={15} />
                </button>
                <button
                  type="button"
                  className="uwang-btn ghost sm"
                  aria-label="Hapus"
                  onPointerDown={spawnRipple}
                  onClick={() => onDeletePay(p, w ? w.name : '')}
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
