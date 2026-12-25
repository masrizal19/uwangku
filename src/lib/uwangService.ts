import {
  AuthActionResult,
  BulkDeleteItem,
  DailyReport,
  ExpenseGroup,
  MaterialItem,
  MaterialTx,
  Project,
  ProjectBundle,
  ReceiptRecord,
  SyncResult,
  Transaction,
  TxSortDir,
  TxSortField,
  TxSortPreference,
  User,
  Worker,
  WorkerPayment,
} from '../types';
import { inferExpenseGroup } from './rekapUtils';
import {
  DEFAULT_TX_DIR,
  DEFAULT_TX_SORT,
  normalizeTxSortDir,
  normalizeTxSortField,
} from './txSort';
import {
  UWANG_SESSION_KEY,
  clearUwangAuth,
  resolveSafeMediaUrl,
  setActiveProjectId,
  setUwangToken,
  uwangApiClient,
} from './uwangApi';

type RawObj = Record<string, unknown>;
let cachedServerSettings: RawObj | null = null;

function unwrap<T = RawObj>(res: unknown): T {
  if (res && typeof res === 'object' && 'data' in (res as RawObj) && (res as RawObj).data !== undefined) {
    return (res as RawObj).data as T;
  }
  return res as T;
}

function asArray<T>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function str(v: unknown, fallback = ''): string {
  return v === undefined || v === null ? fallback : String(v);
}

function requireProjectId(pid: string | null | undefined): string {
  const clean = typeof pid === 'string' ? pid.trim() : '';
  if (!clean) {
    throw new Error('Proyek aktif belum dipilih');
  }
  return clean;
}

function normalizeUser(raw: unknown): User | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as RawObj;
  const id = str(r.id ?? r.user_id ?? '');
  const username = str(r.username ?? '');
  if (!id && !username) return null;
  return {
    id: id || username,
    username: username || str(r.email ?? ''),
    email: r.email ? str(r.email) : undefined,
    email_verified:
      r.email_verified !== undefined
        ? Boolean(Number(r.email_verified) || r.email_verified === true)
        : undefined,
    display_name: str(r.display_name ?? r.name ?? username ?? 'Admin Lapangan'),
    role_title: str(r.role_title ?? r.role ?? 'Pengawas lapangan'),
  };
}

function normalizeProject(raw: RawObj): Project {
  const id = str(raw.id);
  const startDate = str(raw.start_date ?? '').trim();
  const endDate = str(raw.end_date ?? '').trim();
  const description = str(raw.description ?? '').trim();
  return {
    id,
    user_id: str(raw.user_id ?? ''),
    name: str(raw.name ?? ''),
    budget_amount: num(raw.budget_amount ?? raw.budget ?? 0),
    wallet_id: str(raw.wallet_id ?? `w_${id}`),
    status: raw.status === 'archived' ? 'archived' : 'active',
    ...(startDate ? { start_date: startDate } : {}),
    ...(endDate ? { end_date: endDate } : {}),
    ...(description ? { description } : {}),
  };
}

function normalizeTransaction(raw: RawObj): Transaction {
  const receiptRaw = str(raw.receipt_url ?? raw.receipt ?? '');
  const importHash = str(raw.import_hash ?? '').trim();
  const status = str(raw.status ?? 'Berhasil').trim();
  const createdAt = str(raw.created_at ?? raw.createdAt ?? '').trim();
  const updatedAt = str(raw.updated_at ?? raw.updatedAt ?? '').trim();
  const txType: 'income' | 'expense' = raw.type === 'income' ? 'income' : 'expense';
  const category = str(raw.category ?? 'Lainnya');
  const rawGroup = str(raw.expense_group ?? '').trim().toLowerCase();
  const expense_group: ExpenseGroup | undefined =
    txType === 'expense' ? inferExpenseGroup(category, txType, rawGroup || undefined) : undefined;
  return {
    id: str(raw.id),
    user_id: str(raw.user_id ?? ''),
    project_id: str(raw.project_id ?? ''),
    wallet_id: str(raw.wallet_id ?? ''),
    type: txType,
    amount: num(raw.amount ?? 0),
    category,
    ...(expense_group ? { expense_group } : {}),
    party: str(raw.party ?? ''),
    method: str(raw.method ?? 'Tunai'),
    date: str(raw.date ?? ''),
    time: str(raw.time ?? '00:00'),
    note: str(raw.note ?? ''),
    display_order: num(raw.display_order, 0),
    reference_id:
      raw.reference_id !== undefined && raw.reference_id !== null && raw.reference_id !== ''
        ? str(raw.reference_id)
        : null,
    receipt_url: receiptRaw ? resolveSafeMediaUrl(receiptRaw) : null,
    receipt_id:
      raw.receipt_id !== undefined && raw.receipt_id !== null && raw.receipt_id !== ''
        ? str(raw.receipt_id)
        : null,
    ...(importHash ? { import_hash: importHash } : {}),
    status: status || 'Berhasil',
    ...(createdAt ? { created_at: createdAt } : {}),
    ...(updatedAt ? { updated_at: updatedAt } : {}),
  };
}

function normalizeMaterial(raw: RawObj): MaterialItem {
  return {
    id: str(raw.id),
    project_id: str(raw.project_id ?? ''),
    name: str(raw.name ?? ''),
    category: str(raw.category ?? ''),
    unit: str(raw.unit ?? ''),
    stock: num(raw.stock ?? 0),
    minimum_stock: num(raw.minimum_stock ?? 0),
  };
}

function normalizeMaterialTx(raw: RawObj): MaterialTx {
  const t = str(raw.type);
  return {
    id: str(raw.id),
    project_id: str(raw.project_id ?? ''),
    material_id: str(raw.material_id ?? ''),
    name: str(raw.name ?? raw.material_name ?? ''),
    type: t === 'in' || t === 'out' || t === 'used' ? t : 'out',
    qty: num(raw.qty ?? 0),
    unit: str(raw.unit ?? ''),
    price: num(raw.price ?? 0),
    party: str(raw.party ?? ''),
    date: str(raw.date ?? ''),
    note: str(raw.note ?? ''),
  };
}

function normalizeWorker(raw: RawObj): Worker {
  const phone = str(raw.phone ?? '').trim();
  return {
    id: str(raw.id),
    project_id: str(raw.project_id ?? ''),
    name: str(raw.name ?? ''),
    role: str(raw.role ?? ''),
    wage: num(raw.wage ?? 0),
    ...(phone ? { phone } : {}),
    is_active: raw.is_active !== undefined ? Boolean(Number(raw.is_active) || raw.is_active === true) : true,
  };
}

function normalizeWorkerPayment(raw: RawObj): WorkerPayment {
  const workerObj = raw.worker && typeof raw.worker === 'object' ? (raw.worker as RawObj) : null;
  const workerName = str(raw.worker_name ?? raw.name ?? workerObj?.name ?? '').trim();
  const workerRole = str(raw.worker_role ?? raw.role ?? workerObj?.role ?? '').trim();
  const note = str(raw.note ?? raw.description ?? '').trim();
  const importHash = str(raw.import_hash ?? '').trim();
  return {
    id: str(raw.id),
    project_id: str(raw.project_id ?? ''),
    worker_id: str(raw.worker_id ?? ''),
    ...(workerName ? { worker_name: workerName } : {}),
    ...(workerRole ? { worker_role: workerRole } : {}),
    ...(note ? { note } : {}),
    ...(importHash ? { import_hash: importHash } : {}),
    amount: num(raw.amount ?? 0),
    method: str(raw.method ?? 'Tunai'),
    date: str(raw.date ?? ''),
    time: str(raw.time ?? '00:00'),
    week: str(raw.week ?? ''),
  };
}

function normalizeReport(raw: RawObj): DailyReport {
  return {
    id: str(raw.id),
    project_id: str(raw.project_id ?? ''),
    date: str(raw.date ?? ''),
    weather: str(raw.weather ?? 'Cerah'),
    crew: num(raw.crew ?? 0),
    work: str(raw.work ?? ''),
    mats: str(raw.mats ?? ''),
    issues: str(raw.issues ?? ''),
    note: str(raw.note ?? ''),
  };
}

function saveSessionUser(user: User | null): void {
  try {
    if (!user) localStorage.removeItem(UWANG_SESSION_KEY);
    else localStorage.setItem(UWANG_SESSION_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage quota errors
  }
}

function emptyBundle(): ProjectBundle {
  return { tx: [], mats: [], mlog: [], workers: [], pays: [], reports: [] };
}

function extractBundle(raw: RawObj, fallback?: RawObj): ProjectBundle {
  const b = (raw.bundle && typeof raw.bundle === 'object' ? raw.bundle : raw) as RawObj;
  const fb = (
    fallback && fallback.bundle && typeof fallback.bundle === 'object'
      ? fallback.bundle
      : fallback || {}
  ) as RawObj;
  return {
    tx: asArray<RawObj>(b.tx ?? b.transactions ?? fb.tx ?? fb.transactions).map(
      normalizeTransaction,
    ),
    mats: asArray<RawObj>(b.mats ?? b.materials ?? fb.mats ?? fb.materials).map(normalizeMaterial),
    mlog: asArray<RawObj>(
      b.mlog ?? b.material_tx ?? b.materialLogs ?? fb.mlog ?? fb.material_tx ?? fb.materialLogs,
    ).map(normalizeMaterialTx),
    workers: asArray<RawObj>(b.workers ?? fb.workers).map(normalizeWorker),
    pays: asArray<RawObj>(
      b.pays ?? b.worker_payments ?? b.payments ?? fb.pays ?? fb.worker_payments ?? fb.payments,
    ).map(normalizeWorkerPayment),
    reports: asArray<RawObj>(
      b.reports ?? b.daily_reports ?? fb.reports ?? fb.daily_reports,
    ).map(normalizeReport),
  };
}

export const uwangService = {
  // ===== Auth: auth.php =====
  async login(identifier: string, pin: string): Promise<AuthActionResult> {
    const cleanId = identifier.trim();
    const res = await uwangApiClient.post<RawObj>(
      '/auth.php',
      {
        action: 'login',
        identifier: cleanId,
        username: cleanId,
        email: cleanId,
        pin,
        password: pin,
      },
      { query: { action: 'login' }, skipAuth: true },
    );

    const inner = unwrap<RawObj>(res);
    const token = str(res.token ?? inner.token ?? '');
    const user = normalizeUser(inner.user ?? res.user ?? (inner.id || inner.username ? inner : null));
    const requiresVerification = Boolean(
      res.requires_verification ??
        inner.requires_verification ??
        res.needs_verification ??
        inner.needs_verification,
    );

    if (token) setUwangToken(token);
    if (user && token) saveSessionUser(user);

    return {
      token: token || undefined,
      user,
      requiresVerification,
      email: str(inner.email ?? res.email ?? user?.email ?? '') || undefined,
      message: typeof res.message === 'string' ? res.message : undefined,
    };
  },

  async register(v: {
    name: string;
    username: string;
    email: string;
    pin: string;
    pin2: string;
  }): Promise<AuthActionResult> {
    const name = v.name.trim();
    const username = v.username.trim();
    const email = v.email.trim();
    if (!name || !username || !email) {
      throw new Error('Nama, username, dan email wajib diisi');
    }
    if (v.pin.length < 4) throw new Error('PIN / Password minimal 4 karakter');
    if (v.pin !== v.pin2) throw new Error('Konfirmasi PIN / Password tidak cocok');

    const res = await uwangApiClient.post<RawObj>(
      '/auth.php',
      {
        action: 'register',
        name,
        display_name: name,
        username,
        email,
        pin: v.pin,
        password: v.pin,
        password_confirmation: v.pin2,
        pin2: v.pin2,
      },
      { query: { action: 'register' }, skipAuth: true },
    );

    const inner = unwrap<RawObj>(res);
    const token = str(res.token ?? inner.token ?? '');
    const user = normalizeUser(inner.user ?? res.user ?? (inner.id || inner.username ? inner : null));
    const requiresVerification = Boolean(
      res.requires_verification ??
        inner.requires_verification ??
        res.needs_verification ??
        inner.needs_verification ??
        !token,
    );

    if (token) setUwangToken(token);
    if (user && token) saveSessionUser(user);

    return {
      token: token || undefined,
      user,
      requiresVerification,
      email: str(inner.email ?? res.email ?? email),
      message: typeof res.message === 'string' ? res.message : undefined,
    };
  },

  async verifyEmail(v: { email?: string; username?: string; code: string }): Promise<AuthActionResult> {
    const code = v.code.trim();
    if (!code) throw new Error('Kode verifikasi wajib diisi');

    const res = await uwangApiClient.post<RawObj>(
      '/auth.php',
      {
        action: 'verify_email',
        email: v.email?.trim() || undefined,
        username: v.username?.trim() || undefined,
        code,
        otp: code,
      },
      { query: { action: 'verify_email' }, skipAuth: true },
    );

    const inner = unwrap<RawObj>(res);
    const token = str(res.token ?? inner.token ?? '');
    const user = normalizeUser(inner.user ?? res.user ?? (inner.id || inner.username ? inner : null));

    if (token) setUwangToken(token);
    if (user && token) saveSessionUser(user);

    return {
      token: token || undefined,
      user,
      message: typeof res.message === 'string' ? res.message : 'Email berhasil diverifikasi',
    };
  },

  async resendCode(v: { email?: string; username?: string }): Promise<{ message: string }> {
    const res = await uwangApiClient.post<RawObj>(
      '/auth.php',
      {
        action: 'resend_code',
        email: v.email?.trim() || undefined,
        username: v.username?.trim() || undefined,
      },
      { query: { action: 'resend_code' }, skipAuth: true },
    );
    return {
      message:
        typeof res.message === 'string' && res.message
          ? res.message
          : 'Kode verifikasi baru telah dikirim ke email Anda',
    };
  },

  async me(): Promise<User> {
    const res = await uwangApiClient.get<RawObj>('/auth.php', {
      query: { action: 'me' },
    });
    const inner = unwrap<RawObj>(res);
    const user = normalizeUser(inner.user ?? res.user ?? inner);
    if (!user) throw new Error('Data sesi pengguna tidak valid');
    saveSessionUser(user);
    return user;
  },

  async logout(): Promise<void> {
    try {
      if (uwangApiClient.getToken()) {
        await uwangApiClient.post('/auth.php', { action: 'logout' }, { query: { action: 'logout' } });
      }
    } catch {
      // Tetap bersihkan token lokal walaupun request logout gagal
    } finally {
      clearUwangAuth();
    }
  },

  // ===== Sync & Daily Reports: sync.php =====
  async sync(
    projectId?: string | null,
    sortOpts?: { sort?: TxSortField; dir?: TxSortDir },
  ): Promise<SyncResult> {
    const cleanPid = projectId ? projectId.trim() : '';
    const sort = normalizeTxSortField(sortOpts?.sort || DEFAULT_TX_SORT);
    const dir = normalizeTxSortDir(sortOpts?.dir || DEFAULT_TX_DIR);
    const query: Record<string, string> = { sort, dir };
    if (cleanPid) query.project_id = cleanPid;
    const res = await uwangApiClient.get<RawObj>('/sync.php', {
      query,
    });
    const inner = unwrap<RawObj>(res);
    const rawProjects = asArray<RawObj>(
      inner.projects ?? res.projects ?? (Array.isArray(inner) ? inner : []),
    );
    const projects = rawProjects.map(normalizeProject);
    const rawActive =
      inner.active_project_id ??
      inner.project_id ??
      res.active_project_id ??
      res.project_id ??
      null;
    const activeProjectId =
      rawActive !== null && rawActive !== undefined && str(rawActive).trim() !== ''
        ? str(rawActive).trim()
        : cleanPid && projects.some((p) => p.id === cleanPid)
          ? cleanPid
          : (projects.find((p) => p.status === 'active') || projects[0])?.id || null;

    const user = normalizeUser(inner.user ?? res.user ?? null);
    if (user) saveSessionUser(user);

    // Do NOT auto-create empty/dummy projects or records when backend returns none
    const bundle = activeProjectId ? extractBundle(inner, res) : emptyBundle();
    const rawSummary =
      inner.summary && typeof inner.summary === 'object' && !Array.isArray(inner.summary)
        ? (inner.summary as RawObj)
        : res.summary && typeof res.summary === 'object' && !Array.isArray(res.summary)
          ? (res.summary as RawObj)
          : null;

    return {
      user,
      projects,
      activeProjectId,
      bundle,
      summary: rawSummary,
    };
  },

  async projectBundle(pid: string): Promise<ProjectBundle> {
    const validPid = pid ? pid.trim() : '';
    if (!validPid) return emptyBundle();
    try {
      const synced = await this.sync(validPid);
      return synced.bundle;
    } catch (syncErr) {
      // Fallback ke endpoint resource individual jika sync.php hanya mengembalikan metadata
      const [txRes, matRes, wrkRes] = await Promise.all([
        this.getTransactions(validPid).catch(() => null),
        this.getMaterials(validPid).catch(() => null),
        this.getWorkers(validPid).catch(() => null),
      ]);
      if (!txRes && !matRes && !wrkRes) throw syncErr;
      return {
        tx: txRes || [],
        mats: matRes?.mats || [],
        mlog: matRes?.mlog || [],
        workers: wrkRes?.workers || [],
        pays: wrkRes?.pays || [],
        reports: [],
      };
    }
  },

  async addReport(
    pid: string,
    v: { date: string; weather: string; crew: number; work: string; mats: string; issues: string; note: string },
  ) {
    const validPid = requireProjectId(pid);
    return uwangApiClient.post(
      '/reports.php',
      { action: 'save', project_id: validPid, ...v },
      { query: { action: 'save', project_id: validPid } },
    );
  },

  async editReport(
    id: string,
    v: { date: string; weather: string; crew: number; work: string; mats: string; issues: string; note: string },
    pid?: string,
  ) {
    const validPid = requireProjectId(pid);
    return uwangApiClient.post(
      '/reports.php',
      { action: 'update', id, project_id: validPid, ...v },
      { query: { action: 'update', id, project_id: validPid } },
    );
  },

  async delReport(id: string, pid?: string) {
    const validPid = requireProjectId(pid);
    return uwangApiClient.post(
      '/reports.php',
      { action: 'delete', id, project_id: validPid },
      { query: { action: 'delete', id, project_id: validPid } },
    );
  },

  // ===== Projects: projects.php =====
  async projects(): Promise<Project[]> {
    const res = await uwangApiClient.get<RawObj | RawObj[]>('/projects.php');
    const inner = unwrap<RawObj | RawObj[]>(res);
    const list = Array.isArray(inner)
      ? inner
      : asArray<RawObj>((inner as RawObj).projects ?? (res as RawObj).projects);
    return list.map(normalizeProject);
  },

  async addProject(v: {
    name: string;
    budget: number;
    start_date?: string;
    end_date?: string;
    description?: string;
  }): Promise<Project> {
    const cleanName = v.name.trim();
    if (!cleanName) throw new Error('Nama proyek wajib diisi');
    const budget = Number.isFinite(v.budget) ? v.budget : 0;

    const payload: RawObj = {
      name: cleanName,
      budget,
      budget_amount: budget,
    };
    if (v.start_date?.trim()) payload.start_date = v.start_date.trim();
    if (v.end_date?.trim()) payload.end_date = v.end_date.trim();
    if (v.description?.trim()) payload.description = v.description.trim();

    const res = await uwangApiClient.post<RawObj>('/projects.php', payload);

    const dataObj =
      res.data && typeof res.data === 'object' ? (res.data as RawObj) : null;
    const candidate =
      (res.project && typeof res.project === 'object' ? (res.project as RawObj) : null) ||
      (res.item && typeof res.item === 'object' ? (res.item as RawObj) : null) ||
      (dataObj?.project && typeof dataObj.project === 'object'
        ? (dataObj.project as RawObj)
        : null) ||
      (dataObj?.item && typeof dataObj.item === 'object' ? (dataObj.item as RawObj) : null) ||
      dataObj ||
      (res.id !== undefined && res.id !== null && str(res.id).trim() !== '' ? res : null);

    const rawId = candidate?.id ?? candidate?.project_id ?? res.id ?? res.project_id ?? '';
    const project = normalizeProject({
      ...(candidate || {}),
      id: str(rawId).trim(),
      name: candidate?.name ?? cleanName,
      budget_amount: candidate?.budget_amount ?? candidate?.budget ?? budget,
      status: candidate?.status ?? 'active',
      start_date: candidate?.start_date ?? v.start_date ?? '',
      end_date: candidate?.end_date ?? v.end_date ?? '',
      description: candidate?.description ?? v.description ?? '',
    });

    if (!project.id) {
      throw new Error('Server tidak mengembalikan ID proyek yang baru dibuat');
    }

    setActiveProjectId(project.id);
    return project;
  },

  async editProject(
    id: string,
    v: {
      name: string;
      budget: number;
      start_date?: string;
      end_date?: string;
      description?: string;
    },
  ) {
    if (!v.name.trim()) throw new Error('Nama proyek wajib diisi');
    const payload: RawObj = {
      action: 'update',
      id,
      name: v.name.trim(),
      budget: v.budget || 0,
      budget_amount: v.budget || 0,
    };
    if (v.start_date !== undefined) payload.start_date = v.start_date.trim() || null;
    if (v.end_date !== undefined) payload.end_date = v.end_date.trim() || null;
    if (v.description !== undefined) payload.description = v.description.trim();

    return uwangApiClient.post('/projects.php', payload, { query: { action: 'update', id } });
  },

  async setStatus(id: string, status: 'active' | 'archived') {
    return uwangApiClient.patch(
      '/projects.php',
      { id, status, action: 'status' },
      { query: { id, action: 'status' } },
    );
  },

  async delProject(id: string, confirmText: string) {
    if (confirmText !== 'HAPUS') {
      throw new Error('Ketik HAPUS (huruf besar) untuk konfirmasi');
    }
    return uwangApiClient.delete(
      '/projects.php',
      { id, confirm: confirmText },
      { query: { id } },
    );
  },

  // ===== Transactions: transactions.php =====
  async getTransactions(
    pid: string,
    sortOpts?: { sort?: TxSortField; dir?: TxSortDir },
  ): Promise<Transaction[]> {
    const sort = normalizeTxSortField(sortOpts?.sort || DEFAULT_TX_SORT);
    const dir = normalizeTxSortDir(sortOpts?.dir || DEFAULT_TX_DIR);
    const res = await uwangApiClient.get<RawObj | RawObj[]>('/transactions.php', {
      query: { project_id: pid, sort, dir },
    });
    const inner = unwrap<RawObj | RawObj[]>(res);
    const list = Array.isArray(inner)
      ? inner
      : asArray<RawObj>((inner as RawObj).transactions ?? (inner as RawObj).tx);
    return list.map(normalizeTransaction);
  },

  async addTx(
    pid: string,
    walletId: string,
    type: 'income' | 'expense',
    v: {
      amount: number;
      category: string;
      expense_group?: ExpenseGroup;
      party: string;
      method: string;
      date: string;
      time?: string;
      note: string;
      receipt_url?: string | null;
      receipt_id?: string | null;
    },
  ) {
    const validPid = requireProjectId(pid);
    if (!(v.amount > 0)) throw new Error('Nominal harus lebih dari 0');
    const resolvedGroup =
      type === 'expense' ? inferExpenseGroup(v.category, type, v.expense_group) : undefined;
    return uwangApiClient.post<RawObj>(
      '/transactions.php',
      {
        action: 'save',
        project_id: validPid,
        wallet_id: walletId || `w_${validPid}`,
        type,
        sort: DEFAULT_TX_SORT,
        dir: DEFAULT_TX_DIR,
        ...v,
        ...(resolvedGroup ? { expense_group: resolvedGroup } : {}),
      },
      { query: { action: 'save', project_id: validPid, sort: DEFAULT_TX_SORT, dir: DEFAULT_TX_DIR } },
    );
  },

  async editTx(
    id: string,
    v: {
      amount: number;
      category: string;
      expense_group?: ExpenseGroup;
      type?: 'income' | 'expense';
      party: string;
      method: string;
      date: string;
      note: string;
      receipt_url?: string | null;
      receipt_id?: string | null;
    },
    pid?: string,
  ) {
    if (!(v.amount > 0)) throw new Error('Nominal harus lebih dari 0');
    const validPid = requireProjectId(pid);
    const resolvedGroup =
      v.type === 'expense' || (!v.type && v.expense_group)
        ? inferExpenseGroup(v.category, v.type || 'expense', v.expense_group)
        : undefined;
    return uwangApiClient.post<RawObj>(
      '/transactions.php',
      {
        action: 'update',
        id,
        project_id: validPid,
        sort: DEFAULT_TX_SORT,
        dir: DEFAULT_TX_DIR,
        ...v,
        ...(resolvedGroup ? { expense_group: resolvedGroup } : {}),
      },
      {
        query: {
          action: 'update',
          id,
          project_id: validPid,
          sort: DEFAULT_TX_SORT,
          dir: DEFAULT_TX_DIR,
        },
      },
    );
  },

  async delTx(pid: string, id: string) {
    const validPid = requireProjectId(pid);
    return uwangApiClient.post(
      '/transactions.php',
      { action: 'delete', id, project_id: validPid, sort: DEFAULT_TX_SORT, dir: DEFAULT_TX_DIR },
      {
        query: {
          action: 'delete',
          id,
          project_id: validPid,
          sort: DEFAULT_TX_SORT,
          dir: DEFAULT_TX_DIR,
        },
      },
    );
  },

  async bulkDeleteTransactions(pid: string, items: BulkDeleteItem[]) {
    const validPid = requireProjectId(pid);
    const seen = new Set<string>();
    const cleanItems: BulkDeleteItem[] = [];
    for (const item of items) {
      const cleanId = str(item.id).trim();
      if (!cleanId) continue;
      const key = `${item.kind}:${cleanId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      cleanItems.push({ id: cleanId, kind: item.kind });
    }
    if (cleanItems.length === 0) {
      throw new Error('Pilih minimal satu item untuk dihapus');
    }
    return uwangApiClient.post(
      '/transactions.php',
      {
        action: 'bulk_delete',
        project_id: validPid,
        items: cleanItems,
        sort: DEFAULT_TX_SORT,
        dir: DEFAULT_TX_DIR,
      },
      {
        query: {
          action: 'bulk_delete',
          project_id: validPid,
          sort: DEFAULT_TX_SORT,
          dir: DEFAULT_TX_DIR,
        },
      },
    );
  },

  async resetProjectFunds(pid: string, resetStock = false) {
    const validPid = requireProjectId(pid);
    return uwangApiClient.post(
      '/transactions.php',
      {
        action: 'reset_project',
        project_id: validPid,
        reset_stock: resetStock,
      },
      { query: { action: 'reset_project', project_id: validPid } },
    );
  },

  async saveTransactionOrder(
    pid: string,
    orders: { id: string; display_order: number }[],
  ) {
    const validPid = requireProjectId(pid);
    return uwangApiClient.post(
      '/transactions.php',
      {
        action: 'reorder',
        project_id: validPid,
        orders,
        items: orders,
      },
      { query: { action: 'reorder', project_id: validPid } },
    );
  },

  // ===== Materials: materials.php =====
  async getMaterials(pid: string): Promise<{ mats: MaterialItem[]; mlog: MaterialTx[] }> {
    const res = await uwangApiClient.get<RawObj>('/materials.php', {
      query: { project_id: pid },
    });
    const inner = unwrap<RawObj>(res);
    return {
      mats: asArray<RawObj>(inner.materials ?? inner.mats ?? (Array.isArray(inner) ? inner : [])).map(
        normalizeMaterial,
      ),
      mlog: asArray<RawObj>(inner.material_tx ?? inner.mlog ?? inner.logs ?? []).map(
        normalizeMaterialTx,
      ),
    };
  },

  async matIn(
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
    const validPid = requireProjectId(pid);
    if (!v.name.trim() || !(v.qty > 0)) throw new Error('Nama dan jumlah wajib diisi');
    return uwangApiClient.post(
      '/materials.php',
      {
        action: 'log',
        type: 'in',
        project_id: validPid,
        wallet_id: walletId || `w_${validPid}`,
        ...v,
      },
      { query: { action: 'log', project_id: validPid } },
    );
  },

  async matOut(
    pid: string,
    type: 'out' | 'used',
    v: { material_id: string; qty: number; purpose: string; user: string; date: string; note: string },
  ) {
    const validPid = requireProjectId(pid);
    if (!(v.qty > 0)) throw new Error('Jumlah harus lebih dari 0');
    return uwangApiClient.post(
      '/materials.php',
      { action: 'log', project_id: validPid, type, ...v },
      { query: { action: 'log', project_id: validPid } },
    );
  },

  async editMat(
    id: string,
    v: { name: string; category: string; unit: string; stock: number; minimum_stock: number },
    pid?: string,
  ) {
    if (!v.name.trim() || !v.unit.trim()) throw new Error('Nama dan satuan wajib diisi');
    const validPid = requireProjectId(pid);
    return uwangApiClient.post(
      '/materials.php',
      { action: 'update', id, project_id: validPid, ...v },
      { query: { action: 'update', id, project_id: validPid } },
    );
  },

  async delMat(id: string, pid?: string) {
    const validPid = requireProjectId(pid);
    return uwangApiClient.post(
      '/materials.php',
      { action: 'delete', id, project_id: validPid },
      { query: { action: 'delete', id, project_id: validPid } },
    );
  },

  async editLog(
    id: string,
    v: { qty: number; price?: number; party: string; date: string; note: string },
    pid?: string,
  ) {
    if (!(v.qty > 0)) throw new Error('Jumlah harus lebih dari 0');
    const validPid = requireProjectId(pid);
    return uwangApiClient.post(
      '/materials.php',
      { action: 'update_log', id, log_id: id, project_id: validPid, ...v },
      { query: { action: 'update_log', log_id: id, project_id: validPid } },
    );
  },

  async delLog(id: string, pid?: string) {
    const validPid = requireProjectId(pid);
    return uwangApiClient.post(
      '/materials.php',
      { action: 'delete_log', id, log_id: id, project_id: validPid },
      { query: { action: 'delete_log', log_id: id, project_id: validPid } },
    );
  },

  // ===== Workers & Wages: workers.php =====
  async getWorkers(pid: string): Promise<{ workers: Worker[]; pays: WorkerPayment[] }> {
    const res = await uwangApiClient.get<RawObj>('/workers.php', {
      query: { project_id: pid },
    });
    const inner = unwrap<RawObj>(res);
    return {
      workers: asArray<RawObj>(inner.workers ?? (Array.isArray(inner) ? inner : [])).map(
        normalizeWorker,
      ),
      pays: asArray<RawObj>(inner.worker_payments ?? inner.pays ?? inner.payments ?? []).map(
        normalizeWorkerPayment,
      ),
    };
  },

  async addWorker(pid: string, v: { name: string; role: string; wage: number }) {
    const validPid = requireProjectId(pid);
    if (!v.name.trim()) throw new Error('Nama wajib diisi');
    return uwangApiClient.post(
      '/workers.php',
      { action: 'save', project_id: validPid, ...v },
      { query: { action: 'save', project_id: validPid } },
    );
  },

  async editWorker(id: string, v: { name: string; role: string; wage: number }, pid?: string) {
    if (!v.name.trim()) throw new Error('Nama wajib diisi');
    const validPid = requireProjectId(pid);
    return uwangApiClient.post(
      '/workers.php',
      { action: 'update', id, project_id: validPid, ...v },
      { query: { action: 'update', id, project_id: validPid } },
    );
  },

  async delWorker(id: string, pid?: string) {
    const validPid = requireProjectId(pid);
    return uwangApiClient.post(
      '/workers.php',
      { action: 'delete', id, project_id: validPid },
      { query: { action: 'delete', id, project_id: validPid } },
    );
  },

  async pay(
    pid: string,
    walletId: string,
    v: { worker_id: string; amount: number; method: string; date: string; time: string },
  ) {
    const validPid = requireProjectId(pid);
    if (!(v.amount > 0)) throw new Error('Nominal harus lebih dari 0');
    return uwangApiClient.post(
      '/workers.php',
      { action: 'pay', project_id: validPid, wallet_id: walletId || `w_${validPid}`, ...v },
      { query: { action: 'pay', project_id: validPid } },
    );
  },

  async editPay(
    id: string,
    v: { worker_id: string; amount: number; method: string; date: string; time: string },
    pid?: string,
  ) {
    if (!(v.amount > 0)) throw new Error('Nominal harus lebih dari 0');
    const validPid = requireProjectId(pid);
    return uwangApiClient.post(
      '/workers.php',
      { action: 'update_payment', id, payment_id: id, project_id: validPid, ...v },
      { query: { action: 'update_payment', payment_id: id, project_id: validPid } },
    );
  },

  async delPay(id: string, pid?: string) {
    const validPid = requireProjectId(pid);
    return uwangApiClient.post(
      '/workers.php',
      { action: 'delete_payment', id, payment_id: id, project_id: validPid },
      { query: { action: 'delete_payment', payment_id: id, project_id: validPid } },
    );
  },

  async syncWorkersFromWageTx(
    pid: string,
    items: {
      tx_id: string;
      name: string;
      role: string;
      amount: number;
      date: string;
      time: string;
      method: string;
      note: string;
      import_hash: string;
    }[],
    existingWorkers: Worker[],
  ): Promise<{
    mode: 'server' | 'workers_only';
    workersAdded: number;
    paysAdded: number;
    skipped: number;
    message: string;
  }> {
    const validPid = requireProjectId(pid);
    if (items.length === 0) {
      return {
        mode: 'server',
        workersAdded: 0,
        paysAdded: 0,
        skipped: 0,
        message: 'Tidak ada transaksi Upah Tukang untuk disinkronkan.',
      };
    }

    try {
      const res = await uwangApiClient.post<RawObj>(
        '/workers.php',
        {
          action: 'sync_from_tx',
          project_id: validPid,
          skip_transaction: true,
          items,
        },
        { query: { action: 'sync_from_tx', project_id: validPid } },
      );
      if (res && res.ok !== false) {
        const inner = unwrap<RawObj>(res);
        const workersAdded = num(inner.workers_added ?? res.workers_added ?? 0);
        const paysAdded = num(inner.pays_added ?? inner.inserted ?? res.pays_added ?? 0);
        const skipped = num(inner.skipped ?? res.skipped ?? 0);
        return {
          mode: 'server',
          workersAdded,
          paysAdded,
          skipped,
          message:
            str(res.message ?? inner.message) ||
            `Sinkronisasi selesai: ${workersAdded} pekerja baru, ${paysAdded} riwayat upah masuk, ${skipped} dilewati.`,
        };
      }
    } catch {
      // Backend workers.php belum mendukung action sync_from_tx -> sinkronkan pekerja baru saja
      // agar tidak memicu double-counting di uwang_transactions.
    }

    const existingNames = new Set(
      existingWorkers.map((w) => w.name.trim().toLowerCase()).filter(Boolean),
    );
    const uniqueNew = new Map<string, { name: string; role: string }>();
    for (const item of items) {
      const key = item.name.trim().toLowerCase();
      if (!key || existingNames.has(key) || uniqueNew.has(key)) continue;
      uniqueNew.set(key, { name: item.name.trim(), role: item.role.trim() || 'Tukang' });
    }

    let workersAdded = 0;
    let skipped = items.length;
    for (const entry of uniqueNew.values()) {
      await uwangApiClient.post(
        '/workers.php',
        {
          action: 'save',
          project_id: validPid,
          name: entry.name,
          role: entry.role,
          wage: 0,
        },
        { query: { action: 'save', project_id: validPid } },
      );
      workersAdded += 1;
      skipped = Math.max(0, skipped - 1);
    }

    return {
      mode: 'workers_only',
      workersAdded,
      paysAdded: 0,
      skipped,
      message:
        workersAdded > 0
          ? `${workersAdded} pekerja baru ditambahkan (tanpa menggandakan transaksi). Jalankan SQL sync untuk melengkapi riwayat upah di uwang_worker_pays.`
          : 'Semua nama pekerja sudah terdaftar. Jalankan SQL sync di phpMyAdmin untuk melengkapi uwang_worker_pays tanpa double counting.',
    };
  },

  // ===== Settings & Profile: settings.php =====
  async getSettings(): Promise<RawObj | null> {
    const res = await uwangApiClient.get<RawObj>('/settings.php');
    const inner = unwrap<RawObj>(res);
    const settingsObj =
      inner && typeof inner === 'object' && inner.settings && typeof inner.settings === 'object'
        ? (inner.settings as RawObj)
        : inner && typeof inner === 'object'
          ? inner
          : null;
    if (settingsObj) {
      cachedServerSettings = { ...(cachedServerSettings || {}), ...settingsObj };
    }
    return inner;
  },

  extractTxSortFromSettings(
    raw: RawObj | null | undefined,
    projectId?: string | null,
  ): TxSortPreference | null {
    if (!raw || typeof raw !== 'object') return null;
    const nested =
      raw.settings && typeof raw.settings === 'object' ? (raw.settings as RawObj) : raw;
    const cleanPid = (projectId || '').trim();
    if (
      cleanPid &&
      nested.tx_sort_by_project &&
      typeof nested.tx_sort_by_project === 'object'
    ) {
      const map = nested.tx_sort_by_project as Record<string, unknown>;
      const entry = map[cleanPid];
      if (entry && typeof entry === 'object') {
        const e = entry as RawObj;
        if (e.tx_sort || e.tx_dir) {
          return {
            sort: normalizeTxSortField(e.tx_sort),
            dir: normalizeTxSortDir(e.tx_dir),
          };
        }
      }
    }
    const txSort = nested.tx_sort ?? raw.tx_sort;
    const txDir = nested.tx_dir ?? raw.tx_dir;
    if (!txSort && !txDir) return null;
    return {
      sort: normalizeTxSortField(txSort),
      dir: normalizeTxSortDir(txDir),
    };
  },

  async saveSettings(settings: unknown): Promise<void> {
    const incoming =
      settings && typeof settings === 'object' && !Array.isArray(settings)
        ? (settings as RawObj)
        : {};
    const merged: RawObj = { ...(cachedServerSettings || {}), ...incoming };
    cachedServerSettings = merged;
    await uwangApiClient.post('/settings.php', {
      settings: merged,
      ...(merged.tx_sort ? { tx_sort: merged.tx_sort } : {}),
      ...(merged.tx_dir ? { tx_dir: merged.tx_dir } : {}),
    });
  },

  async saveTxSortSettings(
    sort: TxSortField,
    dir: TxSortDir,
    projectId?: string | null,
  ): Promise<void> {
    const cleanSort = normalizeTxSortField(sort);
    const cleanDir = normalizeTxSortDir(dir);
    const cleanPid = (projectId || '').trim();
    const prev = cachedServerSettings || {};
    const prevMap =
      prev.tx_sort_by_project && typeof prev.tx_sort_by_project === 'object'
        ? (prev.tx_sort_by_project as RawObj)
        : {};
    const nextMap: RawObj = cleanPid
      ? { ...prevMap, [cleanPid]: { tx_sort: cleanSort, tx_dir: cleanDir } }
      : prevMap;
    const merged: RawObj = {
      ...prev,
      tx_sort: cleanSort,
      tx_dir: cleanDir,
      tx_sort_by_project: nextMap,
    };
    cachedServerSettings = merged;
    await uwangApiClient.post(
      '/settings.php',
      {
        tx_sort: cleanSort,
        tx_dir: cleanDir,
        ...(cleanPid ? { project_id: cleanPid } : {}),
        settings: merged,
      },
      { query: cleanPid ? { project_id: cleanPid } : undefined },
    );
  },

  async updateProfile(v: {
    display_name: string;
    username: string;
    role_title: string;
  }): Promise<User> {
    const display_name = v.display_name.trim();
    const username = v.username.trim();
    const role_title = (v.role_title || 'Pengawas lapangan').trim();
    if (!display_name || !username) throw new Error('Nama dan username wajib diisi');

    const res = await uwangApiClient.post<RawObj>(
      '/settings.php',
      { action: 'profile', display_name, username, role_title },
      { query: { action: 'profile' } },
    );
    const inner = unwrap<RawObj>(res);
    const user = normalizeUser(inner.user ?? res.user ?? inner) || {
      id: str(inner.id ?? 'me'),
      username,
      display_name,
      role_title,
    };
    saveSessionUser(user);
    return user;
  },

  // ===== Upload Multipart (Resi/Nota): upload.php =====
  async uploadReceipt(
    file: File,
    meta?: { project_id?: string; transaction_id?: string },
  ): Promise<{ id?: string; url: string }> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('kind', 'receipt');
    if (meta?.project_id) formData.append('project_id', meta.project_id);
    if (meta?.transaction_id) formData.append('transaction_id', meta.transaction_id);

    const res = await uwangApiClient.upload<RawObj>('/upload.php', formData);
    const inner = unwrap<RawObj>(res);
    const rawUrl = str(inner.url ?? inner.file_url ?? inner.path ?? res.url ?? '');
    const safeUrl = resolveSafeMediaUrl(rawUrl);
    if (!safeUrl) throw new Error('URL resi dari server tidak valid');
    return {
      id: inner.id ? str(inner.id) : undefined,
      url: safeUrl,
    };
  },

  // ===== Receipt Metadata: receipt.php =====
  async getReceipt(transactionId: string): Promise<ReceiptRecord | null> {
    const res = await uwangApiClient.get<RawObj>('/receipt.php', {
      query: { transaction_id: transactionId },
    });
    const inner = unwrap<RawObj>(res);
    const rec = (inner.receipt as RawObj | undefined) || inner;
    const url = resolveSafeMediaUrl(str(rec?.url ?? rec?.receipt_url ?? ''));
    if (!url) return null;
    return {
      id: str(rec.id ?? transactionId),
      transaction_id: transactionId,
      project_id: rec.project_id ? str(rec.project_id) : undefined,
      url,
      file_name: rec.file_name ? str(rec.file_name) : undefined,
      mime_type: rec.mime_type ? str(rec.mime_type) : undefined,
      created_at: rec.created_at ? str(rec.created_at) : undefined,
    };
  },

  async saveReceipt(payload: {
    transaction_id: string;
    project_id: string;
    url: string;
    file_name?: string;
  }) {
    return uwangApiClient.post('/receipt.php', payload);
  },

  async deleteReceipt(id: string) {
    return uwangApiClient.delete('/receipt.php', { id }, { query: { id } });
  },

  // ===== Export: export.php =====
  async exportProject(pid: string, format: 'csv' | 'json' = 'csv'): Promise<Blob | RawObj> {
    if (format === 'csv') {
      return uwangApiClient.get<Blob>('/export.php', {
        query: { project_id: pid, format: 'csv' },
        responseType: 'blob',
      });
    }
    return uwangApiClient.get<RawObj>('/export.php', {
      query: { project_id: pid, format: 'json' },
    });
  },

  // ===== Backup: backup.php =====
  async downloadBackup(pid?: string | null): Promise<RawObj> {
    return uwangApiClient.get<RawObj>('/backup.php', {
      query: pid ? { project_id: pid } : undefined,
    });
  },

  async restoreBackup(payload: unknown): Promise<RawObj> {
    return uwangApiClient.post<RawObj>('/backup.php', payload);
  },
};
