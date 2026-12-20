import React, { useRef, useState } from 'react';
import { FormKind, Project } from '../types';
import { rp, spawnRipple } from '../lib/store';
import { uwangService } from '../lib/uwangService';
import { Icon } from './Icons';

interface ProjectsPageProps {
  projects: Project[];
  activePid: string | null;
  onSelectProject: (pid: string) => void;
  onOpenForm: (kind: FormKind, arg?: string) => void;
  onToggleStatus: (p: Project) => void;
  onDeleteProject: (p: Project) => void;
  onNotify: (msg: string, bad?: boolean) => void;
  onReload: () => Promise<void>;
}

export const ProjectsPage: React.FC<ProjectsPageProps> = ({
  projects,
  activePid,
  onSelectProject,
  onOpenForm,
  onToggleStatus,
  onDeleteProject,
  onNotify,
  onReload,
}) => {
  const [backingUp, setBackingUp] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleBackupAll = async () => {
    setBackingUp(true);
    try {
      const data = await uwangService.downloadBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `uwang-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Backup data berhasil diunduh');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh backup', true);
    } finally {
      setBackingUp(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoring(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      await uwangService.restoreBackup(parsed);
      await onReload();
      onNotify('Data backup berhasil dipulihkan');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'File backup tidak valid', true);
    } finally {
      setRestoring(false);
    }
  };

  return (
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

      {projects.length > 0 ? (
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
                {(p.start_date || p.end_date) && (
                  <small style={{ display: 'block', marginTop: 4 }}>
                    Periode: {p.start_date || '-'} s.d. {p.end_date || 'Berjalan'}
                  </small>
                )}
                {p.description && (
                  <small
                    style={{
                      display: 'block',
                      marginTop: 2,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={p.description}
                  >
                    {p.description}
                  </small>
                )}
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
      ) : (
        <div className="uwang-card">
          <small>Belum ada proyek. Tekan Proyek Baru untuk membuat proyek pertama Anda.</small>
        </div>
      )}

      <div className="uwang-card" style={{ marginTop: 24 }}>
        <div className="uwang-row" style={{ flexWrap: 'wrap' }}>
          <div className="uwang-sp">
            <b style={{ fontWeight: 500, display: 'block', color: 'var(--hd)' }}>
              Backup & Pemulihan Data
            </b>
            <small>Cadangkan atau pulihkan seluruh data proyek UWANG dalam format JSON.</small>
          </div>
          <button
            type="button"
            className="uwang-btn ghost sm"
            disabled={backingUp}
            onPointerDown={spawnRipple}
            onClick={() => void handleBackupAll()}
          >
            <Icon name="down" size={14} />
            {backingUp ? 'Mengunduh...' : 'Backup JSON'}
          </button>
          <button
            type="button"
            className="uwang-btn ghost sm"
            disabled={restoring}
            onPointerDown={spawnRipple}
            onClick={() => fileInputRef.current?.click()}
          >
            <Icon name="up" size={14} />
            {restoring ? 'Memulihkan...' : 'Pulihkan JSON'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => void handleRestoreFile(e)}
          />
        </div>
      </div>
    </>
  );
};
