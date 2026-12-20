import React, { useEffect, useState } from 'react';
import { FormKind } from '../types';
import { spawnRipple } from '../lib/store';
import { C, Icon } from './Icons';

interface QuickActionFabProps {
  disabled?: boolean;
  onAction: (kind: FormKind) => void;
}

const FAB_ACTIONS: {
  kind: FormKind;
  label: string;
  shortTag: string;
  color: string;
  bg: string;
  icon: 'down' | 'up' | 'wallet' | 'swap';
}[] = [
  {
    kind: 'income',
    label: 'Dana Masuk',
    shortTag: '+',
    color: C.g,
    bg: 'rgba(77, 179, 109, 0.14)',
    icon: 'down',
  },
  {
    kind: 'expense',
    label: 'Biaya Operasional',
    shortTag: '-',
    color: C.r,
    bg: 'rgba(232, 67, 95, 0.14)',
    icon: 'up',
  },
  {
    kind: 'wage',
    label: 'Bayar Upah Tukang',
    shortTag: '+',
    color: C.b,
    bg: 'rgba(90, 125, 191, 0.14)',
    icon: 'wallet',
  },
  {
    kind: 'allocate',
    label: 'Alokasi Kas ke Pos',
    shortTag: '⇄',
    color: '#c47f00',
    bg: 'rgba(246, 194, 27, 0.22)',
    icon: 'swap',
  },
];

export const QuickActionFab: React.FC<QuickActionFabProps> = ({
  disabled = false,
  onAction,
}) => {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const handlePick = (kind: FormKind) => {
    setOpen(false);
    onAction(kind);
  };

  return (
    <>
      {open && (
        <div
          className="uwang-fab-bd"
          aria-hidden="true"
          onClick={() => setOpen(false)}
        />
      )}

      <div className="uwang-fab-wrap">
        {open && (
          <div className="uwang-fab-menu" role="menu" aria-label="Aksi Cepat Lapangan">
            {FAB_ACTIONS.map((item, idx) => (
              <button
                key={item.kind}
                type="button"
                role="menuitem"
                className="uwang-fab-item"
                style={{ ['--i' as string]: idx }}
                disabled={disabled}
                onPointerDown={spawnRipple}
                onClick={() => handlePick(item.kind)}
              >
                <span className="uwang-fab-label">
                  <strong style={{ color: item.color }}>{item.shortTag}</strong> {item.label}
                </span>
                <span className="uwang-fab-ic" style={{ background: item.bg, color: item.color }}>
                  {item.icon === 'swap' ? (
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M17 2l4 4-4 4" />
                      <path d="M3 11V9a3 3 0 0 1 3-3h15" />
                      <path d="M7 22l-4-4 4-4" />
                      <path d="M21 13v2a3 3 0 0 1-3 3H3" />
                    </svg>
                  ) : (
                    <Icon name={item.icon} color={item.color} size={18} strokeWidth={2.1} />
                  )}
                </span>
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          className={`uwang-fab-btn ${open ? 'open' : ''}`}
          aria-label={open ? 'Tutup menu aksi cepat' : 'Buka menu aksi cepat'}
          aria-expanded={open}
          disabled={disabled}
          onPointerDown={spawnRipple}
          onClick={() => setOpen((v) => !v)}
        >
          <Icon name="plus" color="#fff" size={26} strokeWidth={2.4} />
        </button>
      </div>
    </>
  );
};
