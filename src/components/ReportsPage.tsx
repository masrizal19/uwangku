import React from 'react';
import { DailyReport, FormKind, Project } from '../types';
import { spawnRipple } from '../lib/store';
import { EmptyProjectCard } from './EmptyProjectCard';
import { Icon } from './Icons';

interface ReportsPageProps {
  project: Project | undefined;
  reports: DailyReport[];
  onOpenForm: (kind: FormKind, arg?: string) => void;
  onDeleteReport: (r: DailyReport) => void;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({
  project,
  reports,
  onOpenForm,
  onDeleteReport,
}) => {
  if (!project) return <EmptyProjectCard onCreateProject={() => onOpenForm('project')} />;

  const sorted = [...reports].sort((a, b) => b.date.localeCompare(a.date));

  const renderBlock = (label: string, text: string) =>
    text ? (
      <p style={{ marginTop: 10, whiteSpace: 'pre-wrap' }}>
        <small>{label}</small>
        <br />
        {text}
      </p>
    ) : null;

  return (
    <>
      <div className="uwang-row" style={{ marginBottom: 18 }}>
        <span className="uwang-sp" />
        <button
          type="button"
          className="uwang-btn pri sm"
          onPointerDown={spawnRipple}
          onClick={() => onOpenForm('report')}
        >
          <Icon name="plus" color="#fff" size={14} strokeWidth={2.4} />
          Laporan Baru
        </button>
      </div>

      <div className="uwang-grid3">
        {sorted.length > 0 ? (
          sorted.map((r, i) => (
            <div key={r.id} className="uwang-card" style={{ ['--i' as string]: i }}>
              <div className="uwang-row">
                <b className="uwang-sp" style={{ fontWeight: 500 }}>
                  {r.date}
                </b>
                <span className="uwang-badge">{r.weather || '-'}</span>
              </div>
              <small>{r.crew || 0} tukang</small>
              {renderBlock('Pekerjaan', r.work)}
              {renderBlock('Material', r.mats)}
              {renderBlock('Kendala', r.issues)}
              {renderBlock('Catatan', r.note)}
              <div className="uwang-row" style={{ marginTop: 14 }}>
                <button
                  type="button"
                  className="uwang-btn ghost sm"
                  onPointerDown={spawnRipple}
                  onClick={() => onOpenForm('editreport', r.id)}
                >
                  <Icon name="edit" size={14} />
                  Edit
                </button>
                <button
                  type="button"
                  className="uwang-btn ghost sm"
                  aria-label="Hapus"
                  onPointerDown={spawnRipple}
                  onClick={() => onDeleteReport(r)}
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </div>
          ))
        ) : (
          <small>Belum ada laporan harian.</small>
        )}
      </div>
    </>
  );
};
