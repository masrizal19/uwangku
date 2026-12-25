import { Transaction, TxSortDir, TxSortField, TxSortPreference } from '../types';
import { formatIndoDate, getCategoryMeta } from './rekapUtils';
import { rp } from './store';

export const TX_SORT_STORAGE_KEY = 'uwang_tx_sort';
export const TX_DIR_STORAGE_KEY = 'uwang_tx_dir';
export const TX_SORT_SCOPED_KEY = 'uwang_tx_sort_prefs_v1';

export const DEFAULT_TX_SORT: TxSortField = 'created';
export const DEFAULT_TX_DIR: TxSortDir = 'desc';

export interface TxSortOptionMeta {
  value: TxSortField;
  label: string;
  hint: string;
  defaultDir: TxSortDir;
}

export const TX_SORT_OPTIONS: TxSortOptionMeta[] = [
  {
    value: 'created',
    label: 'Terbaru',
    hint: 'Waktu input terbaru',
    defaultDir: 'desc',
  },
  {
    value: 'name',
    label: 'Name',
    hint: 'Pihak / kategori (A–Z)',
    defaultDir: 'asc',
  },
  {
    value: 'date',
    label: 'Date',
    hint: 'Tanggal transaksi',
    defaultDir: 'desc',
  },
  {
    value: 'type',
    label: 'Type',
    hint: 'Masuk / Pengeluaran',
    defaultDir: 'asc',
  },
  {
    value: 'amount',
    label: 'Amount / Size',
    hint: 'Nominal (Rp)',
    defaultDir: 'desc',
  },
];

export function normalizeTxSortField(value: unknown): TxSortField {
  const s = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (s === 'name' || s === 'date' || s === 'type' || s === 'amount' || s === 'created') {
    return s;
  }
  return DEFAULT_TX_SORT;
}

export function normalizeTxSortDir(value: unknown): TxSortDir {
  const s = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (s === 'asc' || s === 'desc') return s;
  return DEFAULT_TX_DIR;
}

export function getTxSortLabel(sort: TxSortField): string {
  return TX_SORT_OPTIONS.find((o) => o.value === sort)?.label || 'Terbaru';
}

function buildScopeKey(userId?: string | null, projectId?: string | null): string {
  const u = (userId || '').trim() || 'anon';
  const p = (projectId || '').trim() || 'default';
  return `${u}::${p}`;
}

export function readStoredTxSort(opts?: {
  userId?: string | null;
  projectId?: string | null;
}): TxSortPreference {
  try {
    if (opts?.userId || opts?.projectId) {
      const rawMap = localStorage.getItem(TX_SORT_SCOPED_KEY);
      if (rawMap) {
        const parsed = JSON.parse(rawMap) as Record<string, { tx_sort?: unknown; tx_dir?: unknown }>;
        const scoped = parsed?.[buildScopeKey(opts.userId, opts.projectId)];
        if (scoped && (scoped.tx_sort || scoped.tx_dir)) {
          return {
            sort: normalizeTxSortField(scoped.tx_sort),
            dir: normalizeTxSortDir(scoped.tx_dir),
          };
        }
      }
    }

    const rawSort = localStorage.getItem(TX_SORT_STORAGE_KEY);
    const rawDir = localStorage.getItem(TX_DIR_STORAGE_KEY);
    return {
      sort: rawSort ? normalizeTxSortField(rawSort) : DEFAULT_TX_SORT,
      dir: rawDir ? normalizeTxSortDir(rawDir) : DEFAULT_TX_DIR,
    };
  } catch {
    return { sort: DEFAULT_TX_SORT, dir: DEFAULT_TX_DIR };
  }
}

export function saveStoredTxSort(
  sort: TxSortField,
  dir: TxSortDir,
  opts?: { userId?: string | null; projectId?: string | null },
): void {
  const cleanSort = normalizeTxSortField(sort);
  const cleanDir = normalizeTxSortDir(dir);
  try {
    localStorage.setItem(TX_SORT_STORAGE_KEY, cleanSort);
    localStorage.setItem(TX_DIR_STORAGE_KEY, cleanDir);
    if (opts?.userId || opts?.projectId) {
      const rawMap = localStorage.getItem(TX_SORT_SCOPED_KEY);
      const parsed: Record<string, { tx_sort: TxSortField; tx_dir: TxSortDir }> = rawMap
        ? (JSON.parse(rawMap) as Record<string, { tx_sort: TxSortField; tx_dir: TxSortDir }>)
        : {};
      parsed[buildScopeKey(opts.userId, opts.projectId)] = {
        tx_sort: cleanSort,
        tx_dir: cleanDir,
      };
      localStorage.setItem(TX_SORT_SCOPED_KEY, JSON.stringify(parsed));
    }
  } catch {
    // Ignore localStorage quota/privacy errors
  }
}

function parseTimestampMs(raw: string | undefined): number {
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  // Support SQL "YYYY-MM-DD HH:MM:SS" or ISO strings
  const normalized = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
  const ms = Date.parse(normalized);
  if (Number.isFinite(ms)) return ms;
  const msRaw = Date.parse(trimmed);
  return Number.isFinite(msRaw) ? msRaw : 0;
}

function parseNumericIdOrder(id: string): number | null {
  const clean = (id || '').trim();
  if (/^\d+$/.test(clean)) {
    const n = Number(clean);
    return Number.isFinite(n) ? n : null;
  }
  const m = clean.match(/^[a-zA-Z]+_(\d{10,})$/);
  if (m) {
    const n = Number(m[1]);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function compareCreatedRecency(a: Transaction, b: Transaction): number {
  const msA = parseTimestampMs(a.created_at);
  const msB = parseTimestampMs(b.created_at);
  if (msA > 0 && msB > 0 && msA !== msB) {
    return msA - msB;
  }
  if (msA !== msB) {
    if (msA > 0 && !msB) return 1;
    if (msB > 0 && !msA) return -1;
  }

  const dtA = `${a.date || ''} ${a.time || '00:00'}`.trim();
  const dtB = `${b.date || ''} ${b.time || '00:00'}`.trim();
  const dtCmp = dtA.localeCompare(dtB);
  if (dtCmp !== 0) return dtCmp;

  const numA = parseNumericIdOrder(a.id);
  const numB = parseNumericIdOrder(b.id);
  if (numA !== null && numB !== null && numA !== numB) {
    return numA - numB;
  }

  return 0;
}

export function sortTxList(
  txs: Transaction[],
  sort: TxSortField = DEFAULT_TX_SORT,
  dir: TxSortDir = DEFAULT_TX_DIR,
): Transaction[] {
  const mul = dir === 'asc' ? 1 : -1;
  return [...txs].sort((a, b) => {
    if (sort === 'name') {
      const nameA = (a.party || a.category || '').trim();
      const nameB = (b.party || b.category || '').trim();
      const cmp = nameA.localeCompare(nameB, 'id-ID', { sensitivity: 'base', numeric: true });
      if (cmp !== 0) return cmp * mul;
      return compareCreatedRecency(b, a);
    }

    if (sort === 'date') {
      const dtA = `${a.date || ''} ${a.time || '00:00'}`.trim();
      const dtB = `${b.date || ''} ${b.time || '00:00'}`.trim();
      const cmp = dtA.localeCompare(dtB);
      if (cmp !== 0) return cmp * mul;
      return compareCreatedRecency(b, a);
    }

    if (sort === 'type') {
      const typeA = a.type === 'income' ? 'Dana Masuk' : 'Pengeluaran';
      const typeB = b.type === 'income' ? 'Dana Masuk' : 'Pengeluaran';
      const cmp = typeA.localeCompare(typeB, 'id-ID');
      if (cmp !== 0) return cmp * mul;
      return compareCreatedRecency(b, a);
    }

    if (sort === 'amount') {
      const diff = (Number(a.amount) || 0) - (Number(b.amount) || 0);
      if (diff !== 0) return diff * mul;
      return compareCreatedRecency(b, a);
    }

    // Default: 'created'
    return compareCreatedRecency(a, b) * mul;
  });
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  const s = String(text || '');
  if (ctx.measureText(s).width <= maxWidth) return s;
  let out = s;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

export interface RekapJpegExportOptions {
  projectName: string;
  periodLabel: string;
  sort: TxSortField;
  dir: TxSortDir;
  summary: {
    income: number;
    expense: number;
    operational?: number;
    wage: number;
    material: number;
    balance: number;
  };
  tx: Transaction[];
  filename?: string;
}

export async function exportRekapJpeg(opts: RekapJpegExportOptions): Promise<string> {
  const maxRows = 60;
  const rows = opts.tx.slice(0, maxRows);
  const scale = 2;
  const width = 1200;
  const padding = 44;
  const rowHeight = 46;
  const headerHeight = 292;
  const tableHeaderHeight = 44;
  const footerHeight = 64;
  const bodyHeight = Math.max(1, rows.length) * rowHeight;
  const height = headerHeight + tableHeaderHeight + bodyHeight + footerHeight + padding;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung rendering JPEG');
  }
  ctx.scale(scale, scale);

  // Soft UWANG background
  ctx.fillStyle = '#eef1fb';
  ctx.fillRect(0, 0, width, height);

  // Main card container
  ctx.fillStyle = '#ffffff';
  drawRoundRect(ctx, padding / 2, padding / 2, width - padding, height - padding, 24);
  ctx.fill();

  const innerX = padding;
  const innerW = width - padding * 2;

  // Title & Metadata
  ctx.fillStyle = '#4d73b8';
  ctx.font = '600 13px Figtree, system-ui, sans-serif';
  ctx.fillText(`PROYEK: ${opts.projectName.toUpperCase()}`, innerX, 66);

  ctx.fillStyle = '#1f2b49';
  ctx.font = '700 28px Figtree, system-ui, sans-serif';
  ctx.fillText('REKAP KEUANGAN PROYEK', innerX, 102);

  ctx.fillStyle = '#6f7c9b';
  ctx.font = '500 13px Figtree, system-ui, sans-serif';
  const sortLabel = `${getTxSortLabel(opts.sort)} (${opts.dir === 'desc' ? 'DESC' : 'ASC'})`;
  ctx.fillText(
    `Periode: ${opts.periodLabel} · Urutan: ${sortLabel} · ${opts.tx.length} transaksi`,
    innerX,
    126,
  );

  // 5 KPI Cards + Separate Material Summary Strip
  const opsVal =
    opts.summary.operational !== undefined
      ? opts.summary.operational
      : Math.max(0, opts.summary.expense - opts.summary.material - opts.summary.wage);
  const kpis = [
    { label: 'DANA MASUK', value: rp(opts.summary.income), bg: '#e3ecfd', color: '#4d73b8' },
    { label: 'OPERASIONAL', value: rp(opsVal), bg: '#fde7ea', color: '#e8435f' },
    { label: 'PEMBELIAN MATERIAL', value: rp(opts.summary.material), bg: '#f1ecfb', color: '#6f5bc9' },
    { label: 'UPAH TUKANG', value: rp(opts.summary.wage), bg: '#fff1c2', color: '#9c7800' },
    {
      label: 'SISA SALDO',
      value: `${opts.summary.balance < 0 ? '-' : ''}${rp(Math.abs(opts.summary.balance))}`,
      bg: opts.summary.balance < 0 ? '#fde7ea' : '#e3f5ea',
      color: opts.summary.balance < 0 ? '#e8435f' : '#2f9e68',
    },
  ];
  const gap = 12;
  const cardW = (innerW - gap * 4) / 5;
  kpis.forEach((k, idx) => {
    const cx = innerX + idx * (cardW + gap);
    const cy = 148;
    ctx.fillStyle = k.bg;
    drawRoundRect(ctx, cx, cy, cardW, 74, 14);
    ctx.fill();

    ctx.fillStyle = '#5a6685';
    ctx.font = '600 11px Figtree, system-ui, sans-serif';
    ctx.fillText(k.label, cx + 14, cy + 25);

    ctx.fillStyle = k.color;
    ctx.font = '700 17px Figtree, system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, k.value, cardW - 24), cx + 14, cy + 53);
  });

  // Ringkasan Total Pembelian Material bar
  ctx.fillStyle = '#f5f2fc';
  drawRoundRect(ctx, innerX, 234, innerW, 42, 10);
  ctx.fill();
  ctx.fillStyle = '#4e3c9c';
  ctx.font = '600 12.5px Figtree, system-ui, sans-serif';
  ctx.fillText(
    `Total Pembelian Material: ${rp(opts.summary.material)}   ·   Total Pengeluaran (Ops + Material + Upah): ${rp(opts.summary.expense)}`,
    innerX + 16,
    260,
  );

  // Table header
  const tableTop = headerHeight;
  ctx.fillStyle = '#f3f6fd';
  drawRoundRect(ctx, innerX, tableTop, innerW, tableHeaderHeight, 10);
  ctx.fill();

  const cols = {
    no: innerX + 14,
    date: innerX + 60,
    type: innerX + 230,
    party: innerX + 410,
    note: innerX + 640,
    amount: innerX + innerW - 16,
  };

  ctx.fillStyle = '#5a6685';
  ctx.font = '700 12px Figtree, system-ui, sans-serif';
  const hy = tableTop + 27;
  ctx.fillText('NO', cols.no, hy);
  ctx.fillText('TANGGAL & JAM', cols.date, hy);
  ctx.fillText('TIPE / KATEGORI', cols.type, hy);
  ctx.fillText('PIHAK', cols.party, hy);
  ctx.fillText('KETERANGAN', cols.note, hy);
  ctx.textAlign = 'right';
  ctx.fillText('NOMINAL (RP)', cols.amount, hy);
  ctx.textAlign = 'left';

  if (rows.length === 0) {
    ctx.fillStyle = '#6f7c9b';
    ctx.font = '500 14px Figtree, system-ui, sans-serif';
    ctx.fillText('Tidak ada transaksi pada filter ini.', innerX + 14, tableTop + tableHeaderHeight + 30);
  } else {
    rows.forEach((t, idx) => {
      const ry = tableTop + tableHeaderHeight + idx * rowHeight;
      if (idx % 2 === 1) {
        ctx.fillStyle = '#fafbfe';
        ctx.fillRect(innerX, ry, innerW, rowHeight);
      }
      ctx.strokeStyle = '#e7ecf7';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(innerX, ry + rowHeight);
      ctx.lineTo(innerX + innerW, ry + rowHeight);
      ctx.stroke();

      const ty = ry + 28;
      const inc = t.type === 'income';
      const meta = getCategoryMeta(t);

      ctx.fillStyle = '#6f7c9b';
      ctx.font = '500 12px Figtree, system-ui, sans-serif';
      ctx.fillText(String(idx + 1), cols.no, ty);

      ctx.fillStyle = '#334062';
      ctx.fillText(
        truncateText(ctx, `${formatIndoDate(t.date)}${t.time ? `, ${t.time}` : ''}`, 160),
        cols.date,
        ty,
      );

      ctx.fillStyle = inc ? '#2f9e68' : '#e8435f';
      ctx.font = '600 12px Figtree, system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, t.category || meta.label, 170), cols.type, ty);

      ctx.fillStyle = '#1f2b49';
      ctx.font = '600 13px Figtree, system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, t.party || '-', 215), cols.party, ty);

      ctx.fillStyle = '#5a6685';
      ctx.font = '400 12px Figtree, system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, t.note || '-', 265), cols.note, ty);

      ctx.textAlign = 'right';
      ctx.fillStyle = inc ? '#2f9e68' : '#e8435f';
      ctx.font = '700 13px Figtree, system-ui, sans-serif';
      ctx.fillText(`${inc ? '+' : '-'}${rp(t.amount)}`, cols.amount, ty);
      ctx.textAlign = 'left';
    });
  }

  // Footer
  const fy = height - padding - 6;
  ctx.fillStyle = '#6f7c9b';
  ctx.font = '500 12px Figtree, system-ui, sans-serif';
  const noteExtra =
    opts.tx.length > maxRows
      ? ` · Menampilkan ${maxRows} dari ${opts.tx.length} transaksi teratas sesuai urutan`
      : '';
  ctx.fillText(
    `UWANG · Dicetak ${new Date().toLocaleString('id-ID')}${noteExtra}`,
    innerX,
    fy,
  );

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Gagal membuat file JPEG'));
      },
      'image/jpeg',
      0.92,
    );
  });

  const slug = opts.projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'proyek';
  const filename = opts.filename || `UWANG_rekap_${slug}.jpg`;
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    URL.revokeObjectURL(url);
  }
  return filename;
}
