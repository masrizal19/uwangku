/**
 * Utilitas pemformatan ribuan otomatis (titik pemisah id-ID)
 * dan parser ekspresi kalkulator aman (tanpa eval / Function).
 */

/**
 * Mengubah nilai angka/string dari input berformat titik ("1.500.000")
 * atau angka desimal DB ("200000000.00") menjadi angka bulat murni >= 0.
 */
export function parseCurrencyDigits(raw: string | number | null | undefined): number {
  if (raw === null || raw === undefined || raw === '') return 0;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return Math.round(raw);
  }
  const str = String(raw).trim();
  if (!str) return 0;

  // Tangani format desimal murni dari DB / API seperti "200000000.00" atau "50000.5"
  if (/^\d+\.\d{1,2}$/.test(str)) {
    const n = Number(str);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  }

  // Hapus suffix desimal ",00" ala id-ID bila ada di akhir string
  const strippedDec = str.replace(/,\d{1,2}$/, '');
  const digits = strippedDec.replace(/\D+/g, '');
  if (!digits) return 0;
  const n = Number(digits);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Format angka bulat positif menjadi string ribuan bertitik ("50.000", "200.000.000").
 */
export function formatDigitsWithDots(digitsOnly: string): string {
  const cleaned = digitsOnly.replace(/\D+/g, '');
  if (!cleaned) return '';
  const noLeadingZeros = cleaned.replace(/^0+(?=\d)/, '');
  return noLeadingZeros.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function formatRupiahInput(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return raw === 0 ? '' : '';
    return formatDigitsWithDots(String(Math.round(raw)));
  }
  const str = String(raw).trim();
  if (!str) return '';
  if (/^\d+\.\d{1,2}$/.test(str)) {
    const n = Math.round(Number(str));
    return n > 0 ? formatDigitsWithDots(String(n)) : '';
  }
  const withoutDec = str.replace(/,\d{1,2}$/, '');
  return formatDigitsWithDots(withoutDec);
}

export function formatIdNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 2,
  }).format(value);
}

export interface EvalResult {
  ok: boolean;
  value: number;
  error?: string;
}

/**
 * Evaluasi ekspresi aritmatika dasar (+, -, ×/*, ÷//, kurung) secara aman
 * menggunakan recursive-descent parser tanpa eval().
 */
export function evaluateSafeExpression(rawExpr: string): EvalResult {
  const normalized = rawExpr
    .replace(/\s+/g, '')
    .replace(/×/g, '*')
    .replace(/[xX]/g, '*')
    .replace(/÷/g, '/')
    .replace(/:/g, '/')
    // Titik di antara angka dalam kalkulator dianggap pemisah ribuan bila diikuti 3 digit
    .replace(/\.(?=\d{3}(?:\D|$))/g, '')
    .replace(/,/g, '.');

  if (!normalized) {
    return { ok: true, value: 0 };
  }

  // Izinkan hanya angka, titik desimal, operator dasar, dan tanda kurung
  if (!/^[0-9+\-*/().]+$/.test(normalized)) {
    return { ok: false, value: 0, error: 'Karakter tidak valid' };
  }

  // Potong operator menggantung di ujung ekspresi untuk pratinjau langsung
  const trimmed = normalized.replace(/[+\-*/]+$/, '');
  if (!trimmed) {
    return { ok: true, value: 0 };
  }

  let idx = 0;

  const peek = () => trimmed[idx] || '';
  const consume = () => trimmed[idx++];

  function parseNumber(): number {
    let start = idx;
    let seenDot = false;
    while (idx < trimmed.length) {
      const ch = trimmed[idx];
      if (ch >= '0' && ch <= '9') {
        idx++;
      } else if (ch === '.' && !seenDot) {
        seenDot = true;
        idx++;
      } else {
        break;
      }
    }
    const token = trimmed.slice(start, idx);
    if (!token || token === '.') {
      throw new Error('Ekspresi belum lengkap');
    }
    const num = Number(token);
    if (!Number.isFinite(num)) {
      throw new Error('Angka di luar batas');
    }
    return num;
  }

  function parseFactor(): number {
    const ch = peek();
    if (ch === '+') {
      consume();
      return parseFactor();
    }
    if (ch === '-') {
      consume();
      return -parseFactor();
    }
    if (ch === '(') {
      consume();
      const val = parseExpr();
      if (peek() === ')') consume();
      return val;
    }
    return parseNumber();
  }

  function parseTerm(): number {
    let left = parseFactor();
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parseFactor();
      if (op === '*') {
        left *= right;
      } else {
        if (right === 0) {
          throw new Error('Tidak bisa membagi dengan 0');
        }
        left /= right;
      }
      if (!Number.isFinite(left)) {
        throw new Error('Hasil di luar batas');
      }
    }
    return left;
  }

  function parseExpr(): number {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
      if (!Number.isFinite(left)) {
        throw new Error('Hasil di luar batas');
      }
    }
    return left;
  }

  try {
    const result = parseExpr();
    if (idx < trimmed.length) {
      return { ok: false, value: 0, error: 'Format ekspresi tidak valid' };
    }
    return { ok: true, value: Math.round(result * 100) / 100 };
  } catch (err) {
    return {
      ok: false,
      value: 0,
      error: err instanceof Error ? err.message : 'Ekspresi tidak valid',
    };
  }
}

/**
 * Format tampilan ekspresi agar setiap blok angka tampil rapi dengan titik ribuan.
 */
export function formatExpressionDisplay(expr: string): string {
  if (!expr) return '0';
  return expr
    .replace(/\d+/g, (digits) => formatDigitsWithDots(digits))
    .replace(/\*/g, ' × ')
    .replace(/\//g, ' ÷ ')
    .replace(/\+/g, ' + ')
    .replace(/-/g, ' − ')
    .replace(/\s+/g, ' ')
    .trim();
}
