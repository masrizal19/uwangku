import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  formatDigitsWithDots,
  formatRupiahInput,
  parseCurrencyDigits,
} from '../lib/currency';
import { CurrencyCalculator } from './CurrencyCalculator';

interface CurrencyFieldProps {
  label: string;
  value: string;
  required?: boolean;
  onChange: (formattedValue: string) => void;
  onApplyAndSave?: (numericValue: number) => void;
}

export const CurrencyField: React.FC<CurrencyFieldProps> = ({
  label,
  value,
  required = false,
  onChange,
  onApplyAndSave,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const desiredDigitCaretRef = useRef<number | null>(null);
  const [calcOpen, setCalcOpen] = useState(false);

  useLayoutEffect(() => {
    const targetDigits = desiredDigitCaretRef.current;
    const el = inputRef.current;
    if (targetDigits === null || !el || document.activeElement !== el) return;

    let count = 0;
    let pos = 0;
    for (let i = 0; i < value.length; i++) {
      if (count >= targetDigits) break;
      if (value[i] >= '0' && value[i] <= '9') {
        count++;
      }
      pos = i + 1;
    }
    try {
      el.setSelectionRange(pos, pos);
    } catch {
      // Abaikan bila browser tidak mengizinkan setSelectionRange
    }
    desiredDigitCaretRef.current = null;
  }, [value]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const caret = e.target.selectionStart ?? raw.length;
    const digitsBeforeCaret = raw.slice(0, caret).replace(/\D+/g, '').length;
    const formatted = formatDigitsWithDots(raw);
    desiredDigitCaretRef.current = digitsBeforeCaret;
    onChange(formatted);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (!pasted) return;
    e.preventDefault();
    const formatted = formatRupiahInput(pasted);
    desiredDigitCaretRef.current = formatted.replace(/\D+/g, '').length;
    onChange(formatted);
  };

  const numericValue = parseCurrencyDigits(value);

  return (
    <>
      <div className="uwang-cur-wrap">
        <span className="uwang-cur-prefix" aria-hidden="true">
          Rp
        </span>
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="0"
          className="uwang-cur-input tabular-nums"
          value={value}
          required={required}
          onChange={handleInputChange}
          onPaste={handlePaste}
        />
        <button
          type="button"
          className="uwang-cur-calc-btn"
          title="Buka kalkulator"
          aria-label={`Buka kalkulator ${label}`}
          onClick={() => setCalcOpen(true)}
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="4" y="2" width="16" height="20" rx="3" />
            <line x1="8" y1="6" x2="16" y2="6" />
            <line x1="8" y1="11" x2="8.01" y2="11" />
            <line x1="12" y1="11" x2="12.01" y2="11" />
            <line x1="16" y1="11" x2="16.01" y2="11" />
            <line x1="8" y1="15" x2="8.01" y2="15" />
            <line x1="12" y1="15" x2="12.01" y2="15" />
            <line x1="16" y1="15" x2="16.01" y2="15" />
            <line x1="8" y1="19" x2="12" y2="19" />
            <line x1="16" y1="19" x2="16.01" y2="19" />
          </svg>
        </button>
      </div>

      <CurrencyCalculator
        open={calcOpen}
        label={label}
        initialValue={numericValue}
        allowZero={!required}
        showApplyAndSave={Boolean(onApplyAndSave)}
        onClose={() => setCalcOpen(false)}
        onApply={(val, alsoSave) => {
          const formatted = formatRupiahInput(val);
          onChange(formatted);
          setCalcOpen(false);
          if (alsoSave && onApplyAndSave) {
            onApplyAndSave(val);
          }
        }}
      />
    </>
  );
};
