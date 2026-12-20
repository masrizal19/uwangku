export const THEME_KEY = 'uwang_settings_v1';
export const THEME_HTML_URL = '/assets/aistudio/UWANG-pengaturan_1f6fa56f.html';
export const MUTASI_HTML_URL = '/assets/aistudio/uwang-mutasi_6e6312dd.html';

export interface UwangThemeSettings {
  colors: {
    pri: string;
    pri2: string;
    bg: string;
    card: string;
    hd: string;
    ink: string;
    mut: string;
    line: string;
    red: string;
    yel: string;
    grn: string;
    blue: string;
  };
  font: {
    family: string;
    size: number;
    weightH: number;
  };
  shape: {
    rCard: number;
    rBtn: number;
    rInput: number;
  };
  anim: {
    float: boolean;
    glow: boolean;
    shadow: boolean;
    enter: boolean;
    ripple: boolean;
    counter: boolean;
    speed: number;
    amp: number;
  };
  logo: {
    name: string;
    spacing: number;
    size: number;
    showIcon: boolean;
    showName: boolean;
    c1: string;
    c2: string;
    c3: string;
    img: string;
  };
  icon: {
    stroke: number;
    size: number;
    color: string;
    active: string;
    style: 'round' | 'square' | string;
  };
  text: {
    loginTitle: string;
    loginSub: string;
    sideTitle: string;
    sideText: string;
    homeHi: string;
    homeSub: string;
  };
  hero: {
    img: string;
  };
}

const FONTS: Record<string, string | null> = {
  Figtree: 'Figtree',
  Inter: 'Inter',
  Poppins: 'Poppins',
  Nunito: 'Nunito',
  Roboto: 'Roboto',
  Montserrat: 'Montserrat',
  'DM Sans': 'DM+Sans',
  'Plus Jakarta Sans': 'Plus+Jakarta+Sans',
  Lora: 'Lora',
  'Sistem (tanpa unduh)': null,
};

const APPLIED_VARS = [
  '--pri',
  '--pri2',
  '--bg',
  '--card',
  '--hd',
  '--ink',
  '--mut',
  '--line',
  '--red',
  '--yel',
  '--grn',
  '--blue',
  '--pri-rgb',
  '--side1',
  '--side2',
  '--side3',
  '--btn1',
  '--input-bg',
  '--soc-line',
  '--font',
  '--fs',
  '--fwh',
  '--r-card',
  '--r-btn',
  '--r-input',
  '--spd',
  '--amp',
  '--logo-ls',
  '--icon-sw',
  '--icon-size',
  '--icon-c',
  '--icon-on',
  '--icon-cap',
  '--icon-join',
  '--hero-img',
];

function hexToRgb(hex: string): [number, number, number] {
  let clean = String(hex || '').replace('#', '');
  if (clean.length === 3) clean = clean.replace(/./g, '$&$&');
  const n = parseInt(clean, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(rgb: [number, number, number]): string {
  return (
    '#' +
    rgb
      .map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixHex(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex([
    x[0] + (y[0] - x[0]) * t,
    x[1] + (y[1] - x[1]) * t,
    x[2] + (y[2] - x[2]) * t,
  ]);
}

function ensureGoogleFont(family: string): void {
  const slug = FONTS[family];
  if (!slug || typeof document === 'undefined') return;
  const id = `uwang-font-${slug}`;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${slug}:wght@400;500;600;700&display=swap`;
  document.head.appendChild(link);
}

export function getSavedTheme(): UwangThemeSettings | null {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UwangThemeSettings;
    if (!parsed || typeof parsed !== 'object' || !parsed.colors) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function applySavedTheme(): UwangThemeSettings | null {
  if (typeof document === 'undefined') return null;
  const root = document.documentElement;
  const s = getSavedTheme();

  if (!s) {
    APPLIED_VARS.forEach((v) => root.style.removeProperty(v));
    root.style.removeProperty('color-scheme');
    return null;
  }

  const c = s.colors;
  const set = (k: string, v: string) => root.style.setProperty(k, v);

  (Object.keys(c) as Array<keyof typeof c>).forEach((k) => {
    if (c[k]) set(`--${k}`, c[k]);
  });

  if (c.pri) {
    set('--pri-rgb', hexToRgb(c.pri).join(','));
    set('--side1', mixHex(c.pri, '#ffffff', 0.16));
    set('--side2', c.pri);
    set('--side3', mixHex(c.pri, '#000000', 0.2));
    set('--btn1', mixHex(c.pri, '#ffffff', 0.12));
  }

  if (c.card && c.pri) {
    set('--input-bg', mixHex(c.card, c.pri, 0.05));
    set('--soc-line', mixHex(c.card, c.pri, 0.14));
  }

  if (s.font) {
    const fontStack =
      (FONTS[s.font.family] === null ? '' : `"${s.font.family}", `) +
      'system-ui, -apple-system, "Segoe UI", sans-serif';
    ensureGoogleFont(s.font.family);
    set('--font', fontStack);
    if (s.font.size) set('--fs', `${s.font.size}px`);
    if (s.font.weightH) set('--fwh', String(s.font.weightH));
  }

  if (s.shape) {
    if (s.shape.rCard !== undefined) set('--r-card', `${s.shape.rCard}px`);
    if (s.shape.rBtn !== undefined) set('--r-btn', `${s.shape.rBtn}px`);
    if (s.shape.rInput !== undefined) set('--r-input', `${s.shape.rInput}px`);
  }

  if (s.logo && s.logo.spacing !== undefined) {
    set('--logo-ls', `${s.logo.spacing}px`);
  }

  if (s.icon) {
    if (s.icon.stroke !== undefined) set('--icon-sw', String(s.icon.stroke));
    if (s.icon.size !== undefined) set('--icon-size', `${s.icon.size}px`);
    if (s.icon.color) set('--icon-c', s.icon.color);
    if (s.icon.active) set('--icon-on', s.icon.active);
    set('--icon-cap', s.icon.style === 'square' ? 'square' : 'round');
    set('--icon-join', s.icon.style === 'square' ? 'miter' : 'round');
  }

  if (s.hero?.img) {
    set('--hero-img', `url("${s.hero.img}")`);
  } else {
    root.style.removeProperty('--hero-img');
  }

  return s;
}
