import React from 'react';
import {
  UWANG_ACTIVE_PID_KEY,
  UWANG_SESSION_KEY,
  UWANG_TOKEN_KEY,
  uwangApiClient,
} from './uwangApi';

export const TOKEN_KEY = UWANG_TOKEN_KEY;
export const SESSION_KEY = UWANG_SESSION_KEY;
export const ACTIVE_PID_KEY = UWANG_ACTIVE_PID_KEY;

export const PAYMENT_METHODS = ['Tunai', 'Transfer', 'QRIS'];

export const rp = (n: number | undefined | null): string =>
  'Rp ' + Math.round(n || 0).toLocaleString('id-ID');

export const ymd = (d: Date): string =>
  new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);

export const today = (): string => ymd(new Date());

export const nowTime = (): string => new Date().toTimeString().slice(0, 5);

export const weekKey = (): string => {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return ymd(d);
};

export const isWageCategory = (category: string | null | undefined): boolean => {
  const normalized = String(category || '').trim().toLowerCase();
  return normalized === 'upah tukang' || normalized === 'upah_tukang';
};

export const storage = {
  get<T>(key: string): T | null {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },
  set(key: string, val: unknown): void {
    try {
      if (val === null || val === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // Ignore storage quota errors
    }
  },
  getRaw(key: string): string {
    try {
      return localStorage.getItem(key) || '';
    } catch {
      return '';
    }
  },
  setRaw(key: string, val: string): void {
    try {
      if (!val) localStorage.removeItem(key);
      else localStorage.setItem(key, String(val));
    } catch {
      // Ignore storage errors
    }
  },
};

export function spawnRipple(e: React.PointerEvent<HTMLElement>): void {
  const target = e.currentTarget;
  const r = target.getBoundingClientRect();
  const s = Math.max(r.width, r.height);
  const span = document.createElement('span');
  span.className = 'uwang-rip';
  span.style.width = `${s}px`;
  span.style.height = `${s}px`;
  span.style.left = `${e.clientX - r.left - s / 2}px`;
  span.style.top = `${e.clientY - r.top - s / 2}px`;
  target.appendChild(span);
  window.setTimeout(() => span.remove(), 650);
}

export const ApiAdapter = uwangApiClient;
