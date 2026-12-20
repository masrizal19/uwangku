import React, { useEffect, useState } from 'react';
import { SheetConfig, User } from '../types';
import { spawnRipple } from '../lib/store';
import { C, Icon } from './Icons';

interface SheetModalProps {
  config: SheetConfig | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export const SheetModal: React.FC<SheetModalProps> = ({ config, onClose, onSaved }) => {
  const [values, setValues] = useState<Record<string, string | number | boolean>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!config) return;
    const init: Record<string, string | number | boolean> = {};
    config.fields.forEach((f) => {
      if (f.t === 'checkbox') {
        init[f.n] = Boolean(f.v);
      } else if (f.t === 'select') {
        const first = f.o?.[0];
        const firstVal = first ? (typeof first === 'string' ? first : first.value) : '';
        init[f.n] = f.v !== undefined && f.v !== null ? String(f.v) : firstVal;
      } else if (f.t === 'number') {
        init[f.n] = f.v !== undefined && f.v !== null ? String(f.v) : '';
      } else {
        init[f.n] = f.v !== undefined && f.v !== null ? String(f.v) : '';
      }
    });
    setValues(init);
    setError('');
    setSaving(false);
  }, [config]);

  useEffect(() => {
    if (!config) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [config, onClose]);

  if (!config) return null;

  const submitLabel = config.label || 'Simpan';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const parsed: Record<string, string | number | boolean> = {};
      config.fields.forEach((f) => {
        const raw = values[f.n];
        if (f.t === 'checkbox') parsed[f.n] = Boolean(raw);
        else if (f.t === 'number') parsed[f.n] = Number(raw || 0);
        else parsed[f.n] = String(raw ?? '');
      });
      await config.onSave(parsed);
      onClose();
      onSaved(/^Hapus|^Keluar/.test(submitLabel) ? 'Berhasil' : 'Berhasil disimpan');
    } catch (err) {
      setError('Gagal: ' + (err instanceof Error ? err.message : 'Terjadi kesalahan'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="uwang-sheet" role="dialog" aria-modal="true" aria-label={config.title}>
      <div className="uwang-bd" onClick={onClose} />
      <form className="uwang-pn" onSubmit={handleSubmit}>
        <div className="uwang-grab" />
        <h3>{config.title}</h3>
        {config.intro && <p style={{ marginBottom: 14, color: 'var(--mut)' }}>{config.intro}</p>}
        <div className="uwang-flds">
          {config.fields.map((f) => {
            const cls = `uwang-f ${f.t === 'checkbox' ? 'ck' : f.t === 'textarea' ? 'w' : ''}`;
            if (f.t === 'checkbox') {
              return (
                <label key={f.n} className={cls}>
                  <input
                    type="checkbox"
                    checked={Boolean(values[f.n])}
                    onChange={(e) => setValues((prev) => ({ ...prev, [f.n]: e.target.checked }))}
                  />
                  <span>{f.l}</span>
                </label>
              );
            }
            return (
              <label key={f.n} className={cls}>
                <span>{f.l}</span>
                {f.t === 'select' ? (
                  <select
                    value={String(values[f.n] ?? '')}
                    onChange={(e) => setValues((prev) => ({ ...prev, [f.n]: e.target.value }))}
                  >
                    {(f.o || []).map((opt) => {
                      const val = typeof opt === 'string' ? opt : opt.value;
                      const lbl = typeof opt === 'string' ? opt : opt.label;
                      return (
                        <option key={val} value={val}>
                          {lbl}
                        </option>
                      );
                    })}
                  </select>
                ) : f.t === 'textarea' ? (
                  <textarea
                    rows={2}
                    value={String(values[f.n] ?? '')}
                    onChange={(e) => setValues((prev) => ({ ...prev, [f.n]: e.target.value }))}
                  />
                ) : (
                  <input
                    type={f.t || 'text'}
                    value={String(values[f.n] ?? '')}
                    min={f.t === 'number' ? '0' : undefined}
                    step={f.t === 'number' ? 'any' : undefined}
                    inputMode={f.t === 'number' ? 'decimal' : undefined}
                    required={f.r}
                    onChange={(e) => setValues((prev) => ({ ...prev, [f.n]: e.target.value }))}
                  />
                )}
              </label>
            );
          })}
        </div>
        <div className="uwang-err" role="alert">
          {error}
        </div>
        <div className="uwang-row-end">
          <button
            type="button"
            className="uwang-btn ghost"
            onPointerDown={spawnRipple}
            onClick={onClose}
          >
            Batal
          </button>
          <button
            type="submit"
            className={`uwang-btn ${config.danger ? 'bad' : 'pri'}`}
            disabled={saving}
            onPointerDown={spawnRipple}
          >
            {saving ? 'Menyimpan...' : submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
};

interface SettingsSheetProps {
  open: boolean;
  user: User;
  projectCount: number;
  onClose: () => void;
  onOpenProfile: () => void;
  onOpenTheme: () => void;
  onOpenProjects: () => void;
  onLogout: () => void;
}

export const SettingsSheet: React.FC<SettingsSheetProps> = ({
  open,
  user,
  projectCount,
  onClose,
  onOpenProfile,
  onOpenTheme,
  onOpenProjects,
  onLogout,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const items = [
    {
      icon: 'users' as const,
      color: C.b,
      title: 'Setting Profil',
      sub: `${user.display_name} · ${user.role_title || 'Pengawas lapangan'}`,
      onClick: onOpenProfile,
    },
    {
      icon: 'gear' as const,
      color: C.g,
      title: 'Setting Tema',
      sub: 'Sesuaikan warna, font, logo, dan tampilan',
      onClick: onOpenTheme,
    },
    {
      icon: 'folder' as const,
      color: C.y,
      title: 'Kelola Proyek',
      sub: `${projectCount} proyek tersedia`,
      onClick: onOpenProjects,
    },
    {
      icon: 'out' as const,
      color: C.r,
      title: 'Keluar',
      sub: 'Kembali ke halaman masuk UWANG',
      onClick: onLogout,
    },
  ];

  return (
    <div className="uwang-sheet" role="dialog" aria-modal="true" aria-label="Pengaturan">
      <div className="uwang-bd" onClick={onClose} />
      <div className="uwang-pn">
        <div className="uwang-grab" />
        <h3>Pengaturan</h3>
        <p style={{ marginBottom: 10, color: 'var(--mut)' }}>
          Kelola profil, tema tampilan, dan sesi akun Anda.
        </p>
        <div>
          {items.map((it) => (
            <button
              key={it.title}
              type="button"
              className="uwang-li"
              style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--line)', textAlign: 'left', cursor: 'pointer' }}
              onClick={it.onClick}
            >
              <span className="uwang-sq" style={{ background: `${it.color}22` }}>
                <Icon name={it.icon} color={it.color} size={18} />
              </span>
              <span className="uwang-li-main">
                <b style={{ fontWeight: 500, display: 'block', color: 'var(--hd)' }}>{it.title}</b>
                <small>{it.sub}</small>
              </span>
              <Icon name="right" color="#8a93ad" size={14} strokeWidth={2.2} />
            </button>
          ))}
        </div>
        <div className="uwang-row-end" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="uwang-btn ghost"
            onPointerDown={spawnRipple}
            onClick={onClose}
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
