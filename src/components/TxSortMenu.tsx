import React, { useEffect, useRef, useState } from 'react';
import { TxSortDir, TxSortField } from '../types';
import { TX_SORT_OPTIONS, getTxSortLabel } from '../lib/txSort';
import { spawnRipple } from '../lib/store';
import { Icon } from './Icons';

interface TxSortMenuProps {
  sort: TxSortField;
  dir: TxSortDir;
  manualActive?: boolean;
  disabled?: boolean;
  compact?: boolean;
  onChange: (nextSort: TxSortField, nextDir: TxSortDir) => void;
  extraMenuItem?: {
    label: string;
    active?: boolean;
    onClick: () => void;
  };
}

export const TxSortMenu: React.FC<TxSortMenuProps> = ({
  sort,
  dir,
  manualActive = false,
  disabled = false,
  compact = false,
  onChange,
  extraMenuItem,
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('click', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const activeLabel = manualActive ? 'Manual' : getTxSortLabel(sort);
  const dirLabel = dir === 'desc' ? 'DESC ↓' : 'ASC ↑';

  return (
    <div className="uwang-sort-wrap" ref={wrapRef}>
      <div className="uwang-sort-group">
        <button
          type="button"
          className={`uwang-btn ghost sm uwang-sort-trigger ${open ? 'open' : ''}`}
          disabled={disabled}
          aria-expanded={open}
          aria-haspopup="menu"
          onPointerDown={spawnRipple}
          onClick={(e) => {
            e.stopPropagation();
            setOpen((v) => !v);
          }}
        >
          <Icon name="list" size={14} strokeWidth={2.1} />
          <span>{compact ? activeLabel : `Sort by: ${activeLabel}`}</span>
          <Icon name="chev" size={12} strokeWidth={2.2} />
        </button>

        <button
          type="button"
          className="uwang-btn ghost sm uwang-sort-dir-btn"
          disabled={disabled || manualActive}
          title={dir === 'desc' ? 'Urutan Descending (klik untuk Ascending)' : 'Urutan Ascending (klik untuk Descending)'}
          aria-label={`Ubah arah urutan, saat ini ${dir === 'desc' ? 'Descending' : 'Ascending'}`}
          onPointerDown={spawnRipple}
          onClick={() => onChange(sort, dir === 'desc' ? 'asc' : 'desc')}
        >
          <span>{dir === 'desc' ? '↓' : '↑'}</span>
          <span>{dir === 'desc' ? 'DESC' : 'ASC'}</span>
        </button>
      </div>

      {open && (
        <div className="rekap-pop uwang-sort-pop" role="menu" aria-label="Sort by histori transaksi">
          <div className="uwang-sort-pop-head">
            <span>Sort by</span>
            <button
              type="button"
              className="uwang-sort-toggle"
              onClick={() => onChange(sort, dir === 'desc' ? 'asc' : 'desc')}
            >
              {dir === 'desc' ? 'Descending ↓' : 'Ascending ↑'}
            </button>
          </div>

          {TX_SORT_OPTIONS.map((opt) => {
            const isActive = !manualActive && sort === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="menuitemradio"
                aria-checked={isActive}
                className={`uwang-sort-opt ${isActive ? 'on' : ''}`}
                onClick={() => {
                  const nextDir =
                    opt.value === 'created'
                      ? isActive
                        ? dir === 'desc'
                          ? 'asc'
                          : 'desc'
                        : 'desc'
                      : isActive
                        ? dir === 'asc'
                          ? 'desc'
                          : 'asc'
                        : opt.defaultDir;
                  onChange(opt.value, nextDir);
                  setOpen(false);
                }}
              >
                <span className="uwang-sort-opt-main">
                  <b>
                    {opt.label}
                    {opt.value === 'created' ? ' (Default)' : ''}
                  </b>
                  <small>{opt.hint}</small>
                </span>
                <span className="uwang-sort-opt-badge">
                  {isActive ? dirLabel : opt.defaultDir === 'desc' ? 'DESC' : 'ASC'}
                </span>
              </button>
            );
          })}

          <div className="rekap-pop-div" />

          <div className="uwang-sort-dir-row">
            <button
              type="button"
              role="menuitemradio"
              aria-checked={!manualActive && dir === 'asc'}
              className={`uwang-sort-dir-pill ${!manualActive && dir === 'asc' ? 'on' : ''}`}
              onClick={() => {
                onChange(sort, 'asc');
                setOpen(false);
              }}
            >
              ↑ Ascending
            </button>
            <button
              type="button"
              role="menuitemradio"
              aria-checked={!manualActive && dir === 'desc'}
              className={`uwang-sort-dir-pill ${!manualActive && dir === 'desc' ? 'on' : ''}`}
              onClick={() => {
                onChange(sort, 'desc');
                setOpen(false);
              }}
            >
              ↓ Descending
            </button>
          </div>

          {extraMenuItem && (
            <>
              <div className="rekap-pop-div" />
              <button
                type="button"
                role="menuitem"
                className={extraMenuItem.active ? 'on' : ''}
                onClick={() => {
                  setOpen(false);
                  extraMenuItem.onClick();
                }}
              >
                {extraMenuItem.label}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
