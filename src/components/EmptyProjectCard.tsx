import React from 'react';
import { spawnRipple } from '../lib/store';

interface EmptyProjectCardProps {
  onCreateProject: () => void;
  loadError?: string | null;
  onReload?: () => void;
}

export const EmptyProjectCard: React.FC<EmptyProjectCardProps> = ({
  onCreateProject,
  loadError,
  onReload,
}) => {
  if (loadError) {
    return (
      <div className="uwang-card" role="alert">
        <h3 className="uwang-sec">Tidak dapat memuat daftar proyek</h3>
        <p style={{ marginBottom: 8 }}>
          Data proyek Anda tidak terhapus. Terjadi kendala jaringan, CORS, atau server saat mengambil
          daftar proyek:
        </p>
        <p
          style={{
            marginBottom: 14,
            fontSize: 12.5,
            color: 'var(--red)',
            wordBreak: 'break-word',
          }}
        >
          {loadError}
        </p>
        <div className="uwang-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {onReload && (
            <button
              type="button"
              className="uwang-btn pri"
              onPointerDown={spawnRipple}
              onClick={onReload}
            >
              Muat Ulang Proyek
            </button>
          )}
          <button
            type="button"
            className="uwang-btn ghost"
            onPointerDown={spawnRipple}
            onClick={onCreateProject}
          >
            Buat Proyek
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="uwang-card">
      <h3 className="uwang-sec">Belum ada proyek aktif</h3>
      <p style={{ marginBottom: 14 }}>Buat proyek pertama Anda untuk mulai mencatat.</p>
      <button
        type="button"
        className="uwang-btn pri"
        onPointerDown={spawnRipple}
        onClick={onCreateProject}
      >
        Buat Proyek
      </button>
    </div>
  );
};
