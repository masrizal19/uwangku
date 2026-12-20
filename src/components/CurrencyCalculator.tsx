import React, { useEffect, useMemo, useState } from 'react';
import {
  evaluateSafeExpression,
  formatExpressionDisplay,
  formatIdNumber,
} from '../lib/currency';
import { spawnRipple } from '../lib/store';

interface CurrencyCalculatorProps {
  open: boolean;
  label: string;
  initialValue: number;
  allowZero?: boolean;
  showApplyAndSave?: boolean;
  onClose: () => void;
  onApply: (value: number, alsoSave: boolean) => void;
}

const MULTIPLIER_PRESETS = [
  { label: '×1.000', factor: 1000 },
  { label: '×10.000', factor: 10000 },
  { label: '×100.000', factor: 100000 },
];

export const CurrencyCalculator: React.FC<CurrencyCalculatorProps> = ({
  open,
  label,
  initialValue,
  allowZero = false,
  showApplyAndSave = true,
  onClose,
  onApply,
}) => {
  const [expr, setExpr] = useState('');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (!open) return;
    setExpr(initialValue > 0 ? String(Math.round(initialValue)) : '');
    setLocalError('');
  }, [open, initialValue]);

  const evaluated = useMemo(() => evaluateSafeExpression(expr), [expr]);
  const roundedResult = Math.round(evaluated.value);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        setLocalError('');
        setExpr((prev) => (prev === '0' ? e.key : prev + e.key));
      } else if (e.key === '+' || e.key === '-' || e.key === '*' || e.key === '/') {
        e.preventDefault();
        setLocalError('');
        appendOperator(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setLocalError('');
        setExpr((prev) => prev.slice(0, -1));
      } else if (e.key === 'Delete') {
        e.preventDefault();
        setLocalError('');
        setExpr('');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        handleApply(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  });

  if (!open) return null;

  const appendDigits = (d: string) => {
    setLocalError('');
    setExpr((prev) => {
      if (!prev && /^0+$/.test(d)) return '';
      if (prev === '0') return d;
      if (prev.length > 48) return prev;
      return prev + d;
    });
  };

  const appendOperator = (op: string) => {
    setLocalError('');
    setExpr((prev) => {
      if (!prev) {
        return op === '-' ? '-' : '';
      }
      if (/[+\-*/]$/.test(prev)) {
        return prev.slice(0, -1) + op;
      }
      return prev + op;
    });
  };

  const handleClear = () => {
    setLocalError('');
    setExpr('');
  };

  const handleBackspace = () => {
    setLocalError('');
    setExpr((prev) => prev.slice(0, -1));
  };

  const handleEquals = () => {
    if (!evaluated.ok) {
      setLocalError(evaluated.error || 'Ekspresi tidak valid');
      return;
    }
    setLocalError('');
    const next = Math.round(evaluated.value);
    setExpr(next === 0 ? '' : String(next));
  };

  const handlePresetMultiply = (factor: number) => {
    if (!evaluated.ok) {
      setLocalError(evaluated.error || 'Ekspresi tidak valid');
      return;
    }
    setLocalError('');
    const base = evaluated.value === 0 ? 1 : evaluated.value;
    const next = Math.round(base * factor);
    if (!Number.isFinite(next) || next > 9999999999999) {
      setLocalError('Hasil melebihi batas nominal');
      return;
    }
    setExpr(String(next));
  };

  const handleApply = (alsoSave: boolean) => {
    if (!evaluated.ok) {
      setLocalError(evaluated.error || 'Ekspresi tidak valid');
      return;
    }
    const finalVal = Math.round(evaluated.value);
    if (finalVal < 0) {
      setLocalError('Nominal tidak boleh negatif');
      return;
    }
    if (!allowZero && finalVal <= 0) {
      setLocalError('Nominal harus lebih dari 0');
      return;
    }
    setLocalError('');
    onApply(finalVal, alsoSave);
  };

  const previewBad = !evaluated.ok || roundedResult < 0 || (!allowZero && expr !== '' && roundedResult === 0);

  return (
    <div
      className="uwang-calc-layer"
      role="dialog"
      aria-modal="true"
      aria-label={`Kalkulator ${label}`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="uwang-calc-bd" onClick={onClose} />
      <div className="uwang-calc-panel">
        <div className="uwang-grab uwang-calc-grab" />

        <div className="uwang-calc-head">
          <div>
            <b>Kalkulator Nominal</b>
            <small>{label}</small>
          </div>
          <button
            type="button"
            className="uwang-ib"
            aria-label="Tutup kalkulator"
            onClick={onClose}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className={`uwang-calc-screen ${previewBad ? 'bad' : ''}`}>
          <div className="uwang-calc-expr tabular-nums">
            {expr ? formatExpressionDisplay(expr) : '0'}
          </div>
          <div className="uwang-calc-res tabular-nums">
            {!evaluated.ok
              ? evaluated.error
              : `= Rp ${formatIdNumber(roundedResult)}`}
          </div>
        </div>

        <div className="uwang-calc-presets">
          {MULTIPLIER_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className="uwang-calc-preset"
              onPointerDown={spawnRipple}
              onClick={() => handlePresetMultiply(p.factor)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="uwang-calc-grid">
          <button type="button" className="uwang-ck fn" onClick={handleClear}>
            C
          </button>
          <button type="button" className="uwang-ck fn" onClick={handleBackspace} aria-label="Hapus satu digit">
            ⌫
          </button>
          <button type="button" className="uwang-ck op" onClick={() => appendOperator('/')}>
            ÷
          </button>
          <button type="button" className="uwang-ck op" onClick={() => appendOperator('*')}>
            ×
          </button>

          <button type="button" className="uwang-ck" onClick={() => appendDigits('7')}>7</button>
          <button type="button" className="uwang-ck" onClick={() => appendDigits('8')}>8</button>
          <button type="button" className="uwang-ck" onClick={() => appendDigits('9')}>9</button>
          <button type="button" className="uwang-ck op" onClick={() => appendOperator('-')}>−</button>

          <button type="button" className="uwang-ck" onClick={() => appendDigits('4')}>4</button>
          <button type="button" className="uwang-ck" onClick={() => appendDigits('5')}>5</button>
          <button type="button" className="uwang-ck" onClick={() => appendDigits('6')}>6</button>
          <button type="button" className="uwang-ck op" onClick={() => appendOperator('+')}>+</button>

          <button type="button" className="uwang-ck" onClick={() => appendDigits('1')}>1</button>
          <button type="button" className="uwang-ck" onClick={() => appendDigits('2')}>2</button>
          <button type="button" className="uwang-ck" onClick={() => appendDigits('3')}>3</button>
          <button type="button" className="uwang-ck eq" onClick={handleEquals}>=</button>

          <button type="button" className="uwang-ck" onClick={() => appendDigits('0')}>0</button>
          <button type="button" className="uwang-ck" onClick={() => appendDigits('00')}>00</button>
          <button type="button" className="uwang-ck span2" onClick={() => appendDigits('000')}>000</button>
        </div>

        <div className="uwang-calc-err" role="alert">
          {localError}
        </div>

        <div className="uwang-calc-actions">
          <button
            type="button"
            className="uwang-btn ghost"
            onPointerDown={spawnRipple}
            onClick={() => handleApply(false)}
          >
            Terapkan
          </button>
          {showApplyAndSave && (
            <button
              type="button"
              className="uwang-btn pri"
              onPointerDown={spawnRipple}
              onClick={() => handleApply(true)}
            >
              Terapkan &amp; Simpan
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
