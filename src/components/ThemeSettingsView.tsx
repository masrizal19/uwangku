import React, { useEffect } from 'react';
import { THEME_HTML_URL } from '../lib/theme';
import { spawnRipple } from '../lib/store';

interface ThemeSettingsViewProps {
  open: boolean;
  onClose: () => void;
}

export const ThemeSettingsView: React.FC<ThemeSettingsViewProps> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="uwang-xp" role="dialog" aria-modal="true" aria-label="Setting Tema">
      <div className="uwang-xph">
        <button
          type="button"
          className="uwang-btn ghost sm"
          onPointerDown={spawnRipple}
          onClick={onClose}
        >
          Kembali
        </button>
        <b>Setting Tema</b>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <iframe
          src={THEME_HTML_URL}
          title="UWANG - Pengaturan Tampilan"
          style={{
            width: '100%',
            height: '100%',
            border: 0,
            display: 'block',
            background: '#f1f4fb',
          }}
        />
      </div>
    </div>
  );
};
