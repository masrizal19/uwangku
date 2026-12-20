import {
  DailyReport,
  Database,
  MaterialItem,
  MaterialTx,
  Project,
  ProjectBundle,
  Transaction,
  User,
  Worker,
  WorkerPayment,
} from '../types';

export const TOKEN_KEY = 'uwang_token';
export const SESSION_KEY = 'uwang_session';
export const ACTIVE_PID_KEY = 'uwang_active';
export const API_BASE_KEY = 'uwang_api_base';
export const DB_KEY = 'uwang_db_v1';

export const PAYMENT_METHODS = ['Tunai', 'Transfer', 'QRIS'];

export const rp = (n: number | undefined | null): string =>
  'Rp ' + Math.round(n || 0).toLocaleString('id-ID');

export const uid = (): string => Math.random().toString(36).slice(2, 10);

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export const ymd = (d: Date): string =>
  new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);

export const today = (): string => ymd(new Date());

export const nowTime = (): string => new Date().toTimeString().slice(0, 5);

export const weekKey = (): string => {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return ymd(d);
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

export function createInitialData(): Database {
  const t = today();
  const p = 'p1';
  const base = { user_id: 'u1', project_id: p, wallet_id: 'w_p1' };
  return {
    users: [
      {
        id: 'u1',
        username: 'admin',
        pin: '1234',
        display_name: 'Admin Lapangan',
        role_title: 'Pengawas lapangan',
      },
    ],
    projects: [
      {
        id: p,
        user_id: 'u1',
        name: 'Renovasi Ruko Medan',
        budget_amount: 250000000,
        wallet_id: 'w_p1',
        status: 'active',
      },
    ],
    transactions: [
      {
        ...base,
        id: 't1',
        type: 'income',
        amount: 100000000,
        category: 'Termin',
        party: 'Pemilik',
        method: 'Transfer',
        date: t,
        time: '08:00',
        note: 'Termin 1',
        display_order: 1,
        reference_id: null,
      },
      {
        ...base,
        id: 't2',
        type: 'expense',
        amount: 22000000,
        category: 'Material',
        party: 'Toko Bangunan Jaya',
        method: 'Transfer',
        date: t,
        time: '09:30',
        note: '',
        display_order: 2,
        reference_id: null,
      },
    ],
    materials: [
      {
        id: 'm1',
        project_id: p,
        name: 'Semen',
        category: 'Struktur',
        unit: 'sak',
        stock: 8,
        minimum_stock: 20,
      },
      {
        id: 'm2',
        project_id: p,
        name: 'Pasir',
        category: 'Struktur',
        unit: 'm3',
        stock: 30,
        minimum_stock: 10,
      },
    ],
    material_tx: [],
    workers: [
      {
        id: 'k1',
        project_id: p,
        name: 'Pak Budi',
        role: 'Kepala Tukang',
        wage: 1500000,
      },
      {
        id: 'k2',
        project_id: p,
        name: 'Andi',
        role: 'Tukang Batu',
        wage: 1000000,
      },
    ],
    worker_payments: [],
    daily_reports: [],
  };
}

let dbCache: Database = storage.get<Database>(DB_KEY) || createInitialData();
let simErr = false;

export const getSimErr = (): boolean => simErr;
export const setSimErr = (val: boolean): void => {
  simErr = val;
};

function persistDb() {
  storage.set(DB_KEY, dbCache);
}

export const ApiAdapter = {
  getBaseUrl(): string {
    return storage.getRaw(API_BASE_KEY).replace(/\/+$/, '');
  },
  isEnabled(): boolean {
    return Boolean(this.getBaseUrl());
  },
  getToken(): string {
    return storage.getRaw(TOKEN_KEY);
  },
  setToken(token: string): void {
    storage.setRaw(TOKEN_KEY, token || '');
  },
  clearAuth(): void {
    this.setToken('');
    storage.set(SESSION_KEY, null);
  },
  async request<T>(
    path: string,
    options: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
  ): Promise<T> {
    const base = this.getBaseUrl();
    if (!base) throw new Error('API backend belum dikonfigurasi');

    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    };
    const token = this.getToken();
    if (token) headers.Authorization = 'Bearer ' + token;

    const res = await fetch(base + path, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    let payload: { data?: T; message?: string; error?: string } | T | null = null;
    const text = await res.text();
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = { message: text };
      }
    }

    if (res.status === 401) {
      this.clearAuth();
      const msg =
        payload && typeof payload === 'object' && 'message' in payload && payload.message
          ? payload.message
          : 'Sesi berakhir, silakan masuk kembali';
      throw new Error(msg);
    }
    if (!res.ok) {
      const msg =
        payload && typeof payload === 'object'
          ? ('message' in payload && payload.message) ||
            ('error' in payload && payload.error) ||
            `HTTP ${res.status}`
          : `HTTP ${res.status}`;
      throw new Error(String(msg));
    }
    if (payload && typeof payload === 'object' && 'data' in payload && payload.data !== undefined) {
      return payload.data as T;
    }
    return payload as T;
  },
};

async function localRead<T>(fn: (db: Database) => T): Promise<T> {
  await sleep(60);
  if (simErr) throw new Error('Simulasi: query database gagal (HTTP 500)');
  return fn(dbCache);
}

async function localWrite<T>(fn: (db: Database) => T): Promise<T> {
  await sleep(160);
  if (simErr) throw new Error('Simulasi: koneksi database gagal (HTTP 500)');
  const res = fn(dbCache);
  persistDb();
  return res;
}

function renumberTransactions(db: Database, pid: string): void {
  let n = 0;
  db.transactions
    .filter((x) => x.project_id === pid)
    .sort((a, b) => a.display_order - b.display_order)
    .forEach((x) => {
      x.display_order = ++n;
    });
}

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

export const uwangApi = {
  async login(username: string, pin: string): Promise<User> {
    if (ApiAdapter.isEnabled()) {
      const res = await ApiAdapter.request<{ token?: string; user?: User } & User>('/auth/login', {
        method: 'POST',
        body: { username, pin },
      });
      if (res && res.token) ApiAdapter.setToken(res.token);
      return (res && res.user) || res;
    }
    return localRead((db) => {
      const u = db.users.find(
        (x) => x.username.toLowerCase() === username.toLowerCase() && x.pin === pin,
      );
      if (!u) throw new Error('Username atau PIN salah');
      return {
        id: u.id,
        username: u.username,
        display_name: u.display_name,
        role_title: u.role_title || 'Pengawas lapangan',
      };
    });
  },

  async register(v: { name: string; username: string; pin: string; pin2: string }): Promise<User> {
    if (ApiAdapter.isEnabled()) {
      const res = await ApiAdapter.request<{ token?: string; user?: User } & User>(
        '/auth/register',
        { method: 'POST', body: v },
      );
      if (res && res.token) ApiAdapter.setToken(res.token);
      return (res && res.user) || res;
    }
    return localWrite((db) => {
      const n = v.name.trim();
      const u = v.username.trim();
      if (!n || !u) throw new Error('Nama dan username wajib diisi');
      if (v.pin.length < 4) throw new Error('PIN minimal 4 karakter');
      if (v.pin !== v.pin2) throw new Error('Konfirmasi PIN tidak cocok');
      if (db.users.some((x) => x.username.toLowerCase() === u.toLowerCase())) {
        throw new Error('Username sudah terdaftar');
      }
      const id = uid();
      const usr = { id, username: u, pin: v.pin, display_name: n, role_title: 'Pengawas lapangan' };
      db.users.push(usr);
      return {
        id: usr.id,
        username: usr.username,
        display_name: usr.display_name,
        role_title: usr.role_title,
      };
    });
  },

  async updateProfile(
    userId: string,
    v: { display_name: string; username: string; role_title: string },
  ): Promise<User> {
    const name = v.display_name.trim();
    const uname = v.username.trim();
    const role = (v.role_title || 'Pengawas lapangan').trim();
    if (!name || !uname) throw new Error('Nama dan username wajib diisi');
    return localWrite((db) => {
      const mem = db.users.find((x) => x.id === userId);
      if (mem) {
        mem.display_name = name;
        mem.username = uname;
        mem.role_title = role;
      }
      return { id: userId, username: uname, display_name: name, role_title: role };
    });
  },

  async projects(userId: string): Promise<Project[]> {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request<Project[]>('/projects');
    }
    return localRead((db) => db.projects.filter((p) => p.user_id === userId));
  },

  async projectBundle(pid: string): Promise<ProjectBundle> {
    if (ApiAdapter.isEnabled()) {
      const [tx, mats, mlog, workers, pays, reports] = await Promise.all([
        ApiAdapter.request<Transaction[]>(`/projects/${pid}/transactions`),
        ApiAdapter.request<MaterialItem[]>(`/projects/${pid}/materials`),
        ApiAdapter.request<MaterialTx[]>(`/projects/${pid}/material-tx`),
        ApiAdapter.request<Worker[]>(`/projects/${pid}/workers`),
        ApiAdapter.request<WorkerPayment[]>(`/projects/${pid}/worker-payments`),
        ApiAdapter.request<DailyReport[]>(`/projects/${pid}/daily-reports`),
      ]);
      return { tx, mats, mlog, workers, pays, reports };
    }
    return localRead((db) => ({
      tx: db.transactions.filter((r) => r.project_id === pid).map((r) => ({ ...r })),
      mats: db.materials.filter((r) => r.project_id === pid).map((r) => ({ ...r })),
      mlog: db.material_tx.filter((r) => r.project_id === pid).map((r) => ({ ...r })),
      workers: db.workers.filter((r) => r.project_id === pid).map((r) => ({ ...r })),
      pays: db.worker_payments.filter((r) => r.project_id === pid).map((r) => ({ ...r })),
      reports: db.daily_reports.filter((r) => r.project_id === pid).map((r) => ({ ...r })),
    }));
  },

  async addTx(
    userId: string,
    pid: string,
    walletId: string,
    type: 'income' | 'expense',
    v: { amount: number; category: string; party: string; method: string; date: string; note: string },
  ) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/projects/${pid}/transactions`, {
        method: 'POST',
        body: { type, ...v },
      });
    }
    return localWrite((db) => {
      if (!(v.amount > 0)) throw new Error('Nominal harus lebih dari 0');
      const n = db.transactions.filter((x) => x.project_id === pid).length + 1;
      db.transactions.push({
        id: uid(),
        user_id: userId,
        project_id: pid,
        wallet_id: walletId,
        type,
        amount: v.amount,
        category: v.category,
        party: v.party || '',
        method: v.method,
        date: v.date,
        time: nowTime(),
        note: v.note || '',
        display_order: n,
        reference_id: null,
      });
    });
  },

  async editTx(
    id: string,
    v: { amount: number; category: string; party: string; method: string; date: string; note: string },
  ) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/transactions/${id}`, { method: 'PUT', body: v });
    }
    return localWrite((db) => {
      const t = db.transactions.find((x) => x.id === id);
      if (!t) throw new Error('Transaksi tidak ditemukan');
      if (!(v.amount > 0)) throw new Error('Nominal harus lebih dari 0');
      Object.assign(t, {
        amount: v.amount,
        category: v.category,
        party: v.party || '',
        method: v.method,
        date: v.date,
        note: v.note || '',
      });
    });
  },

  async delTx(pid: string, id: string) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/transactions/${id}`, { method: 'DELETE' });
    }
    return localWrite((db) => {
      const t = db.transactions.find((x) => x.id === id);
      db.transactions = db.transactions.filter((x) => x.id !== id);
      if (t && t.reference_id) {
        db.worker_payments = db.worker_payments.filter((p) => p.id !== t.reference_id);
      }
      renumberTransactions(db, pid);
    });
  },

  async matIn(
    userId: string,
    pid: string,
    walletId: string,
    v: {
      name: string;
      category: string;
      qty: number;
      unit: string;
      price: number;
      supplier: string;
      date: string;
      note: string;
      paid: boolean;
    },
  ) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/projects/${pid}/materials/in`, { method: 'POST', body: v });
    }
    return localWrite((db) => {
      if (!v.name.trim() || !(v.qty > 0)) throw new Error('Nama dan jumlah wajib diisi');
      let m = db.materials.find(
        (x) => x.project_id === pid && x.name.toLowerCase() === v.name.trim().toLowerCase(),
      );
      if (!m) {
        m = {
          id: uid(),
          project_id: pid,
          name: v.name.trim(),
          category: v.category || '',
          unit: v.unit.trim(),
          stock: 0,
          minimum_stock: 10,
        };
        db.materials.push(m);
      }
      m.stock += v.qty;
      const lg: MaterialTx = {
        id: uid(),
        project_id: pid,
        material_id: m.id,
        name: m.name,
        type: 'in',
        qty: v.qty,
        unit: m.unit,
        price: v.price || 0,
        party: v.supplier || '',
        date: v.date,
        note: v.note || '',
      };
      db.material_tx.push(lg);
      if (v.paid && v.qty * (v.price || 0) > 0) {
        db.transactions.push({
          id: uid(),
          user_id: userId,
          project_id: pid,
          wallet_id: walletId,
          type: 'expense',
          amount: v.qty * v.price,
          category: 'Material',
          party: v.supplier || '',
          method: 'Tunai',
          date: v.date,
          time: nowTime(),
          note: 'Barang masuk: ' + m.name,
          display_order: db.transactions.filter((x) => x.project_id === pid).length + 1,
          reference_id: lg.id,
        });
      }
    });
  },

  async matOut(
    pid: string,
    type: 'out' | 'used',
    v: { material_id: string; qty: number; purpose: string; user: string; date: string; note: string },
  ) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/projects/${pid}/materials/out`, {
        method: 'POST',
        body: { type, ...v },
      });
    }
    return localWrite((db) => {
      const m = db.materials.find((x) => x.id === v.material_id && x.project_id === pid);
      if (!m) throw new Error('Material tidak ditemukan');
      if (!(v.qty > 0)) throw new Error('Jumlah harus lebih dari 0');
      if (v.qty > m.stock) {
        throw new Error(`Stok tidak cukup (tersisa ${m.stock} ${m.unit})`);
      }
      m.stock = Math.max(0, m.stock - v.qty);
      db.material_tx.push({
        id: uid(),
        project_id: pid,
        material_id: m.id,
        name: m.name,
        type,
        qty: v.qty,
        unit: m.unit,
        price: 0,
        party: v.user || '',
        date: v.date,
        note: v.purpose + (v.note ? ' - ' + v.note : ''),
      });
    });
  },

  async editMat(
    id: string,
    v: { name: string; category: string; unit: string; stock: number; minimum_stock: number },
  ) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/materials/${id}`, { method: 'PUT', body: v });
    }
    return localWrite((db) => {
      const m = db.materials.find((x) => x.id === id);
      if (!m) throw new Error('Material tidak ditemukan');
      const n = v.name.trim();
      const u = v.unit.trim();
      if (!n || !u) throw new Error('Nama dan satuan wajib diisi');
      if (
        db.materials.some(
          (x) =>
            x.id !== id && x.project_id === m.project_id && x.name.toLowerCase() === n.toLowerCase(),
        )
      ) {
        throw new Error('Nama material sudah ada');
      }
      if (v.stock < 0 || v.minimum_stock < 0) throw new Error('Stok tidak boleh negatif');
      Object.assign(m, {
        name: n,
        category: v.category || '',
        unit: u,
        stock: v.stock,
        minimum_stock: v.minimum_stock,
      });
      db.material_tx
        .filter((l) => l.material_id === id)
        .forEach((l) => {
          l.name = n;
          l.unit = u;
        });
    });
  },

  async delMat(id: string) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/materials/${id}`, { method: 'DELETE' });
    }
    return localWrite((db) => {
      const m = db.materials.find((x) => x.id === id);
      if (!m) return;
      const ids = db.material_tx.filter((l) => l.material_id === id).map((l) => l.id);
      db.materials = db.materials.filter((x) => x.id !== id);
      db.material_tx = db.material_tx.filter((l) => l.material_id !== id);
      db.transactions = db.transactions.filter(
        (t) => !t.reference_id || !ids.includes(t.reference_id),
      );
      renumberTransactions(db, m.project_id);
    });
  },

  async editLog(
    id: string,
    v: { qty: number; price?: number; party: string; date: string; note: string },
  ) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/material-tx/${id}`, { method: 'PUT', body: v });
    }
    return localWrite((db) => {
      const l = db.material_tx.find((x) => x.id === id);
      if (!l) throw new Error('Riwayat tidak ditemukan');
      if (!(v.qty > 0)) throw new Error('Jumlah harus lebih dari 0');
      const m = db.materials.find((x) => x.id === l.material_id);
      const d = v.qty - l.qty;
      if (m) {
        const ns = m.stock + (l.type === 'in' ? d : -d);
        if (ns < 0) throw new Error('Stok tidak cukup untuk perubahan ini');
        m.stock = ns;
      }
      Object.assign(l, { qty: v.qty, party: v.party || '', date: v.date, note: v.note || '' });
      if (l.type === 'in') {
        l.price = v.price || 0;
        const t = db.transactions.find((x) => x.reference_id === id);
        if (t) {
          const a = l.qty * l.price;
          if (a > 0) Object.assign(t, { amount: a, date: v.date, party: l.party });
          else {
            db.transactions = db.transactions.filter((x) => x !== t);
            renumberTransactions(db, l.project_id);
          }
        }
      }
    });
  },

  async delLog(id: string) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/material-tx/${id}`, { method: 'DELETE' });
    }
    return localWrite((db) => {
      const l = db.material_tx.find((x) => x.id === id);
      if (!l) return;
      const m = db.materials.find((x) => x.id === l.material_id);
      if (m) m.stock = Math.max(0, m.stock + (l.type === 'in' ? -l.qty : l.qty));
      db.material_tx = db.material_tx.filter((x) => x.id !== id);
      db.transactions = db.transactions.filter((t) => t.reference_id !== id);
      renumberTransactions(db, l.project_id);
    });
  },

  async pay(
    userId: string,
    pid: string,
    walletId: string,
    v: { worker_id: string; amount: number; method: string; date: string; time: string },
  ) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/projects/${pid}/worker-payments`, { method: 'POST', body: v });
    }
    return localWrite((db) => {
      const w = db.workers.find((x) => x.id === v.worker_id && x.project_id === pid);
      if (!w) throw new Error('Pekerja tidak ditemukan');
      if (!(v.amount > 0)) throw new Error('Nominal harus lebih dari 0');
      const p: WorkerPayment = {
        id: uid(),
        project_id: pid,
        worker_id: w.id,
        amount: v.amount,
        method: v.method,
        date: v.date,
        time: v.time,
        week: weekKey(),
      };
      db.worker_payments.push(p);
      db.transactions.push({
        id: uid(),
        user_id: userId,
        project_id: pid,
        wallet_id: walletId,
        type: 'expense',
        amount: p.amount,
        category: 'Upah Tukang',
        party: w.name,
        method: v.method,
        date: v.date,
        time: v.time,
        note: '',
        display_order: db.transactions.filter((x) => x.project_id === pid).length + 1,
        reference_id: p.id,
      });
    });
  },

  async editPay(
    id: string,
    v: { worker_id: string; amount: number; method: string; date: string; time: string },
  ) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/worker-payments/${id}`, { method: 'PUT', body: v });
    }
    return localWrite((db) => {
      const p = db.worker_payments.find((x) => x.id === id);
      if (!p) throw new Error('Pembayaran tidak ditemukan');
      const w = db.workers.find((x) => x.id === v.worker_id && x.project_id === p.project_id);
      if (!w) throw new Error('Pekerja tidak ditemukan');
      if (!(v.amount > 0)) throw new Error('Nominal harus lebih dari 0');
      Object.assign(p, {
        worker_id: w.id,
        amount: v.amount,
        method: v.method,
        date: v.date,
        time: v.time,
      });
      const t = db.transactions.find((x) => x.reference_id === id);
      if (t) {
        Object.assign(t, {
          amount: v.amount,
          method: v.method,
          date: v.date,
          time: v.time,
          party: w.name,
        });
      }
    });
  },

  async delPay(id: string) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/worker-payments/${id}`, { method: 'DELETE' });
    }
    return localWrite((db) => {
      const p = db.worker_payments.find((x) => x.id === id);
      if (!p) return;
      db.worker_payments = db.worker_payments.filter((x) => x.id !== id);
      db.transactions = db.transactions.filter((t) => t.reference_id !== id);
      renumberTransactions(db, p.project_id);
    });
  },

  async addWorker(pid: string, v: { name: string; role: string; wage: number }) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/projects/${pid}/workers`, { method: 'POST', body: v });
    }
    return localWrite((db) => {
      if (!v.name.trim()) throw new Error('Nama wajib diisi');
      db.workers.push({
        id: uid(),
        project_id: pid,
        name: v.name.trim(),
        role: v.role || '',
        wage: v.wage || 0,
      });
    });
  },

  async editWorker(id: string, v: { name: string; role: string; wage: number }) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/workers/${id}`, { method: 'PUT', body: v });
    }
    return localWrite((db) => {
      const w = db.workers.find((x) => x.id === id);
      if (!w) throw new Error('Pekerja tidak ditemukan');
      if (!v.name.trim()) throw new Error('Nama wajib diisi');
      Object.assign(w, { name: v.name.trim(), role: v.role || '', wage: v.wage || 0 });
      const ids = db.worker_payments.filter((p) => p.worker_id === id).map((p) => p.id);
      db.transactions
        .filter((t) => t.reference_id && ids.includes(t.reference_id))
        .forEach((t) => {
          t.party = w.name;
        });
    });
  },

  async delWorker(id: string) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/workers/${id}`, { method: 'DELETE' });
    }
    return localWrite((db) => {
      const w = db.workers.find((x) => x.id === id);
      if (!w) return;
      const ids = db.worker_payments.filter((p) => p.worker_id === id).map((p) => p.id);
      db.workers = db.workers.filter((x) => x.id !== id);
      db.worker_payments = db.worker_payments.filter((p) => p.worker_id !== id);
      db.transactions = db.transactions.filter(
        (t) => !t.reference_id || !ids.includes(t.reference_id),
      );
      renumberTransactions(db, w.project_id);
    });
  },

  async addReport(
    pid: string,
    v: { date: string; weather: string; crew: number; work: string; mats: string; issues: string; note: string },
  ) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/projects/${pid}/daily-reports`, { method: 'POST', body: v });
    }
    return localWrite((db) => {
      db.daily_reports.push({ id: uid(), project_id: pid, ...v });
    });
  },

  async editReport(
    id: string,
    v: { date: string; weather: string; crew: number; work: string; mats: string; issues: string; note: string },
  ) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/daily-reports/${id}`, { method: 'PUT', body: v });
    }
    return localWrite((db) => {
      const r = db.daily_reports.find((x) => x.id === id);
      if (!r) throw new Error('Laporan tidak ditemukan');
      Object.assign(r, v);
    });
  },

  async delReport(id: string) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/daily-reports/${id}`, { method: 'DELETE' });
    }
    return localWrite((db) => {
      db.daily_reports = db.daily_reports.filter((x) => x.id !== id);
    });
  },

  async addProject(userId: string, v: { name: string; budget: number }): Promise<string> {
    if (ApiAdapter.isEnabled()) {
      const res = await ApiAdapter.request<{ id?: string }>('/projects', {
        method: 'POST',
        body: v,
      });
      return res?.id || '';
    }
    return localWrite((db) => {
      if (!v.name.trim()) throw new Error('Nama proyek wajib diisi');
      const id = uid();
      db.projects.push({
        id,
        user_id: userId,
        name: v.name.trim(),
        budget_amount: v.budget || 0,
        wallet_id: 'w_' + id,
        status: 'active',
      });
      return id;
    });
  },

  async editProject(id: string, v: { name: string; budget: number }) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/projects/${id}`, { method: 'PUT', body: v });
    }
    return localWrite((db) => {
      const p = db.projects.find((x) => x.id === id);
      if (!p) throw new Error('Proyek tidak ditemukan');
      if (!v.name.trim()) throw new Error('Nama proyek wajib diisi');
      Object.assign(p, { name: v.name.trim(), budget_amount: v.budget || 0 });
    });
  },

  async setStatus(id: string, status: 'active' | 'archived') {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/projects/${id}/status`, { method: 'PATCH', body: { status } });
    }
    return localWrite((db) => {
      const p = db.projects.find((x) => x.id === id);
      if (p) p.status = status;
    });
  },

  async delProject(id: string, confirmText: string) {
    if (ApiAdapter.isEnabled()) {
      return ApiAdapter.request(`/projects/${id}`, {
        method: 'DELETE',
        body: { confirm: confirmText },
      });
    }
    return localWrite((db) => {
      if (confirmText !== 'HAPUS') {
        throw new Error('Ketik HAPUS (huruf besar) untuk konfirmasi');
      }
      db.projects = db.projects.filter((p) => p.id !== id);
      db.transactions = db.transactions.filter((r) => r.project_id !== id);
      db.materials = db.materials.filter((r) => r.project_id !== id);
      db.material_tx = db.material_tx.filter((r) => r.project_id !== id);
      db.workers = db.workers.filter((r) => r.project_id !== id);
      db.worker_payments = db.worker_payments.filter((r) => r.project_id !== id);
      db.daily_reports = db.daily_reports.filter((r) => r.project_id !== id);
    });
  },
};
