import React, { useEffect, useState } from 'react';
import { SheetConfig, User } from '../types';
import { spawnRipple } from '../lib/store';
import { formatRupiahInput, parseCurrencyDigits } from '../lib/currency';
import { resolveSafeMediaUrl } from '../lib/uwangApi';
import { CurrencyField } from './CurrencyField';
import { C, Icon } from './Icons';

interface SheetModalProps {
  config: SheetConfig | null;
  onClose: () => void;
  onSaved: (message: string, bad?: boolean) => void;
}

type FieldValue = string | number | boolean | File | null;

export const SheetModal: React.FC<SheetModalProps> = ({ config, onClose, onSaved }) => {
  const [values, setValues] = useState<Record<string, FieldValue>>({});
  const [filePreviews, setFilePreviews] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!config) return;
    const init: Record<string, FieldValue> = {};
    const previews: Record<string, string> = {};
    config.fields.forEach((f) => {
      if (f.t === 'checkbox') {
        init[f.n] = Boolean(f.v);
      } else if (f.t === 'file') {
        init[f.n] = null;
        if (typeof f.v === 'string' && f.v) {
          const safe = resolveSafeMediaUrl(f.v);
          if (safe) previews[f.n] = safe;
        }
      } else if (f.t === 'select') {
        const first = f.o?.[0];
        const firstVal = first ? (typeof first === 'string' ? first : first.value) : '';
        init[f.n] = f.v !== undefined && f.v !== null ? String(f.v) : firstVal;
      } else if (f.t === 'currency') {
        init[f.n] = formatRupiahInput(f.v !== undefined && f.v !== null ? (f.v as string | number) : '');
      } else if (f.t === 'number') {
        init[f.n] = f.v !== undefined && f.v !== null ? String(f.v) : '';
      } else {
        init[f.n] = f.v !== undefined && f.v !== null ? String(f.v) : '';
      }
    });
    setValues(init);
    setFilePreviews(previews);
    setError('');
    setSaving(false);
  }, [config]);

  useEffect(() => {
    return () => {
      Object.values(filePreviews).forEach((url) => {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url);
      });
    };
  }, [filePreviews]);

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

  const handleFileChange = (fieldName: string, file: File | null) => {
    setValues((prev) => ({ ...prev, [fieldName]: file }));
    setFilePreviews((prev) => {
      const old = prev[fieldName];
      if (old && old.startsWith('blob:')) URL.revokeObjectURL(old);
      if (!file || !file.type.startsWith('image/')) {
        const next = { ...prev };
        delete next[fieldName];
        return next;
      }
      return { ...prev, [fieldName]: URL.createObjectURL(file) };
    });
  };

  const submitValues = async (nextValues: Record<string, FieldValue>) => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const parsed: Record<string, FieldValue> = {};
      for (const f of config.fields) {
        const raw = nextValues[f.n];
        if (f.t === 'checkbox') {
          parsed[f.n] = Boolean(raw);
        } else if (f.t === 'currency') {
          const numVal = parseCurrencyDigits(raw as string | number | null | undefined);
          if (f.r && numVal <= 0) {
            throw new Error(`${f.l} harus lebih dari 0`);
          }
          parsed[f.n] = numVal;
        } else if (f.t === 'number') {
          parsed[f.n] = Number(raw || 0);
        } else if (f.t === 'file') {
          parsed[f.n] = raw instanceof File ? raw : null;
        } else {
          parsed[f.n] = String(raw ?? '');
        }
      }
      const result = await config.onSave(parsed);
      onClose();
      if (result && typeof result === 'object' && result.message) {
        onSaved(result.message, Boolean(result.bad));
      } else {
        onSaved(/^Hapus|^Keluar/.test(submitLabel) ? 'Berhasil' : 'Berhasil disimpan', false);
      }
    } catch (err) {
      setError('Gagal: ' + (err instanceof Error ? err.message : 'Terjadi kesalahan'));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitValues(values);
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
            const cls = `uwang-f ${
              f.t === 'checkbox'
                ? 'ck'
                : f.t === 'textarea' || f.t === 'file' || f.t === 'currency'
                  ? 'w'
                  : ''
            }`;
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
            if (f.t === 'file') {
              const previewUrl = filePreviews[f.n];
              const pickedFile = values[f.n] instanceof File ? (values[f.n] as File) : null;
              return (
                <div key={f.n} className={cls}>
                  <span>{f.l}</span>
                  <input
                    type="file"
                    accept={f.accept || 'image/*,.pdf'}
                    onChange={(e) => handleFileChange(f.n, e.target.files?.[0] || null)}
                  />
                  {pickedFile && (
                    <small style={{ display: 'block', marginTop: 4 }}>{pickedFile.name}</small>
                  )}
                  {previewUrl && (
                    <div style={{ marginTop: 8 }}>
                      <img
                        src={previewUrl}
                        alt="Pratinjau Resi"
                        loading="lazy"
                        decoding="async"
                        style={{
                          maxHeight: 130,
                          maxWidth: '100%',
                          borderRadius: 10,
                          border: '1px solid var(--line)',
                          objectFit: 'contain',
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            }
            if (f.t === 'currency') {
              return (
                <div key={f.n} className={cls}>
                  <span>{f.l}</span>
                  <CurrencyField
                    label={f.l}
                    value={String(values[f.n] ?? '')}
                    required={f.r}
                    onChange={(formatted) => setValues((prev) => ({ ...prev, [f.n]: formatted }))}
                    onApplyAndSave={(numericVal) => {
                      const nextVals = { ...values, [f.n]: formatRupiahInput(numericVal) };
                      setValues(nextVals);
                      void submitValues(nextVals);
                    }}
                  />
                </div>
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
              style={{
                width: '100%',
                background: 'none',
                border: 0,
                borderBottom: '1px solid var(--line)',
                textAlign: 'left',
                cursor: 'pointer',
              }}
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
