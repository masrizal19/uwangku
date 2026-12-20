import React from 'react';
import { FormKind, Project } from '../types';
import { rp, spawnRipple } from '../lib/store';
import { Icon } from './Icons';

interface ProjectsPageProps {
  projects: Project[];
  activePid: string | null;
  simError: boolean;
  onToggleSimError: (checked: boolean) => void;
  onSelectProject: (pid: string) => void;
  onOpenForm: (kind: FormKind, arg?: string) => void;
  onToggleStatus: (p: Project) => void;
  onDeleteProject: (p: Project) => void;
}

export const ProjectsPage: React.FC<ProjectsPageProps> = ({
  projects,
  activePid,
  simError,
  onToggleSimError,
  onSelectProject,
  onOpenForm,
  onToggleStatus,
  onDeleteProject,
}) => (
  <>
    <div className="uwang-row" style={{ marginBottom: 18 }}>
      <span className="uwang-sp" />
      <button
        type="button"
        className="uwang-btn pri sm"
        onPointerDown={spawnRipple}
        onClick={() => onOpenForm('project')}
      >
        <Icon name="plus" color="#fff" size={14} strokeWidth={2.4} />
        Proyek Baru
      </button>
    </div>

    <div className="uwang-grid3">
      {projects.map((p, i) => (
        <div key={p.id} className="uwang-card" style={{ ['--i' as string]: i }}>
          <div className="uwang-row">
            <b className="uwang-sp" style={{ fontWeight: 500 }}>
              {p.name}
            </b>
            <span className={`uwang-badge ${p.status === 'active' ? 'ok' : ''}`}>
              {p.status === 'active' ? 'Aktif' : 'Diarsipkan'}
            </span>
          </div>
          <div style={{ margin: '8px 0 14px' }}>
            <small>Budget</small>
            <div className="uwang-big" style={{ fontSize: 20 }}>
              {rp(p.budget_amount)}
            </div>
          </div>
          <div className="uwang-row" style={{ flexWrap: 'wrap' }}>
            <button
              type="button"
              className="uwang-btn pri sm"
              onPointerDown={spawnRipple}
              onClick={() => onSelectProject(p.id)}
            >
              {p.id === activePid ? 'Terbuka' : 'Buka'}
            </button>
            <button
              type="button"
              className="uwang-btn ghost sm"
              onPointerDown={spawnRipple}
              onClick={() => onOpenForm('editprj', p.id)}
            >
              Edit
            </button>
            <button
              type="button"
              className="uwang-btn ghost sm"
              onPointerDown={spawnRipple}
              onClick={() => onToggleStatus(p)}
            >
              {p.status === 'active' ? 'Arsip' : 'Aktifkan'}
            </button>
            <button
              type="button"
              className="uwang-btn ghost sm"
              aria-label="Hapus"
              onPointerDown={spawnRipple}
              onClick={() => onDeleteProject(p)}
            >
              <Icon name="trash" size={15} />
            </button>
          </div>
        </div>
      ))}
    </div>

    <div className="uwang-card" style={{ marginTop: 24 }}>
      <label className="uwang-row" style={{ cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={simError}
          onChange={(e) => onToggleSimError(e.target.checked)}
        />
        <span>Simulasikan error database (uji perilaku gagal-simpan)</span>
      </label>
    </div>
  </>
);
