import React from 'react';
import { spawnRipple } from '../lib/store';

interface EmptyProjectCardProps {
  onCreateProject: () => void;
}

export const EmptyProjectCard: React.FC<EmptyProjectCardProps> = ({ onCreateProject }) => (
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
