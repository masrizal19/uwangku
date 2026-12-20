import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DailyReport,
  FinanceFilter,
  FormKind,
  MaterialItem,
  MaterialTx,
  NotifItem,
  PageKey,
  Project,
  ProjectBundle,
  SheetConfig,
  SheetField,
  Transaction,
  User,
  Worker,
  WorkerPayment,
} from './types';
import {
  ACTIVE_PID_KEY,
  ApiAdapter,
  PAYMENT_METHODS,
  SESSION_KEY,
  getSimErr,
  nowTime,
  rp,
  setSimErr,
  storage,
  today,
  uwangApi,
} from './lib/store';
import { THEME_KEY, applySavedTheme } from './lib/theme';
import { AppShell } from './components/AppShell';
import { AuthView } from './components/AuthView';
import { DashboardPage, getWorkerWeeklyStatus } from './components/DashboardPage';
import { ExportView } from './components/ExportView';
import { FinancePage } from './components/FinancePage';
import { C } from './components/Icons';
import { MaterialsPage } from './components/MaterialsPage';
import { ProjectsPage } from './components/ProjectsPage';
import { ReportsPage } from './components/ReportsPage';
import { SettingsSheet, SheetModal } from './components/SheetModal';
import { ThemeSettingsView } from './components/ThemeSettingsView';
import { WorkersPage } from './components/WorkersPage';

const EMPTY_BUNDLE: ProjectBundle = {
  tx: [],
  mats: [],
  mlog: [],
  workers: [],
  pays: [],
  reports: [],
};

const MATERIAL_TYPE_LABELS: Record<MaterialTx['type'], string> = {
  in: 'Barang Masuk',
  out: 'Barang Keluar',
  used: 'Barang Terpakai',
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [booted, setBooted] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [pid, setPid] = useState<string | null>(null);
  const [bundle, setBundle] = useState<ProjectBundle>(EMPTY_BUNDLE);
  const [page, setPage] = useState<PageKey>('home');
  const [filter, setFilter] = useState<FinanceFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [animKey, setAnimKey] = useState(1);
  const [simError, setSimErrorState] = useState(getSimErr());
  const [sheetConfig, setSheetConfig] = useState<SheetConfig | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [toastState, setToastState] = useState<{ msg: string; bad: boolean; id: number } | null>(
    null,
  );

  const toastTimerRef = useRef<number | null>(null);
  const pidRef = useRef<string | null>(null);
  pidRef.current = pid;

  const showToast = useCallback((msg: string, bad = false) => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    setToastState({ msg, bad, id: Date.now() });
    toastTimerRef.current = window.setTimeout(() => {
      setToastState(null);
    }, 2600);
  }, []);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === pid),
    [projects, pid],
  );

  const refetch = useCallback(
    async (targetUser: User | null, preferredPid?: string | null) => {
      if (!targetUser) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const list = await uwangApi.projects(targetUser.id);
        if (!Array.isArray(list) || list.length === 0) {
          setProjects([]);
          setPid(null);
          setBundle(EMPTY_BUNDLE);
          setError(null);
          return;
        }
        setProjects(list);
        setError(null);

        const desired = preferredPid !== undefined ? preferredPid : pidRef.current;
        let nextPid = desired && list.some((p) => p.id === desired) ? desired : null;
        if (!nextPid) {
          const firstActive = list.find((p) => p.status === 'active') || list[0];
          nextPid = firstActive.id;
        }
        setPid(nextPid);
        storage.set(ACTIVE_PID_KEY, nextPid);

        const nextBundle = await uwangApi.projectBundle(nextPid);
        setBundle(nextBundle);
      } catch (err) {
        setError('Gagal memuat proyek: ' + (err instanceof Error ? err.message : 'Error'));
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    const savedUser = storage.get<User>(SESSION_KEY);
    const savedPid = storage.get<string>(ACTIVE_PID_KEY);
    const initialUser: User =
      savedUser && savedUser.id
        ? savedUser
        : ApiAdapter.isEnabled()
          ? { id: 'me', username: 'user', display_name: 'Admin Lapangan', role_title: 'Pengawas lapangan' }
          : { id: 'u1', username: 'admin', display_name: 'Admin Lapangan', role_title: 'Pengawas lapangan' };
    const initialPid = savedPid || (ApiAdapter.isEnabled() ? null : 'p1');

    setUser(initialUser);
    setPid(initialPid);
    setBooted(true);
    applySavedTheme();
    void refetch(initialUser, initialPid);
  }, [refetch]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === THEME_KEY) {
        applySavedTheme();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const navigate = useCallback((next: PageKey) => {
    setPage(next);
    setAnimKey((k) => k + 1);
  }, []);

  const handleSearch = useCallback(
    (q: string) => {
      setSearchQuery(q);
      if (page !== 'fin') {
        setPage('fin');
        setAnimKey((k) => k + 1);
      }
    },
    [page],
  );

  const handleSelectProject = useCallback(async (nextPid: string) => {
    setPid(nextPid);
    storage.set(ACTIVE_PID_KEY, nextPid);
    setBundle(EMPTY_BUNDLE);
    setPage('home');
    setAnimKey((k) => k + 1);
    setLoading(true);
    setError(null);
    try {
      const nextBundle = await uwangApi.projectBundle(nextPid);
      setBundle(nextBundle);
    } catch (err) {
      setError('Gagal memuat data proyek: ' + (err instanceof Error ? err.message : 'Error'));
    } finally {
      setLoading(false);
    }
  }, []);

  const askConfirm = useCallback(
    (
      message: string,
      onConfirm: (values: Record<string, string | number | boolean>) => Promise<unknown>,
      label = 'Hapus',
      fields: SheetField[] = [],
    ) => {
      setSheetConfig({
        title: 'Konfirmasi',
        intro: message,
        fields,
        label,
        danger: true,
        onSave: async (vals) => {
          await onConfirm(vals);
          if (user) await refetch(user, pidRef.current);
        },
      });
    },
    [user, refetch],
  );

  const openForm = useCallback(
    (kind: FormKind, arg?: string) => {
      if (!user) return;
      if (!activeProject && kind !== 'project') {
        showToast('Pilih atau buat proyek dulu', true);
        return;
      }
      if ((kind === 'mout' || kind === 'mused') && bundle.mats.length === 0) {
        showToast('Belum ada stok. Catat Barang Masuk dulu', true);
        return;
      }
      if (kind === 'wage' && bundle.workers.length === 0) {
        showToast('Tambahkan pekerja dulu', true);
        return;
      }

      const num = (n: string, l: string, v?: number): SheetField => ({
        n,
        l,
        t: 'number',
        r: true,
        v,
      });
      const txt = (n: string, l: string, r?: boolean, v?: string): SheetField => ({
        n,
        l,
        t: 'text',
        r,
        v,
      });
      const sel = (
        n: string,
        l: string,
        o: (string | { value: string; label: string })[],
        v?: string,
      ): SheetField => ({ n, l, t: 'select', o, v });
      const dateField = (v = today()): SheetField => ({
        n: 'date',
        l: 'Tanggal',
        t: 'date',
        v,
        r: true,
      });
      const area = (n = 'note', l = 'Catatan', v = ''): SheetField => ({
        n,
        l,
        t: 'textarea',
        v,
      });
      const matOpts = bundle.mats.map((m) => ({
        value: m.id,
        label: `${m.name} (stok ${m.stock} ${m.unit})`,
      }));
      const workerOpts = bundle.workers.map((w) => ({ value: w.id, label: w.name }));

      const wrap =
        (fn: (v: Record<string, string | number | boolean>) => Promise<unknown>) =>
        async (v: Record<string, string | number | boolean>) => {
          await fn(v);
          await refetch(user, pidRef.current);
        };

      switch (kind) {
        case 'income':
          setSheetConfig({
            title: 'Dana Masuk',
            fields: [
              num('amount', 'Nominal (Rp)'),
              sel('category', 'Kategori', ['Termin', 'DP', 'Modal Awal', 'Lainnya']),
              txt('party', 'Sumber dana'),
              sel('method', 'Metode bayar', PAYMENT_METHODS),
              dateField(),
              area(),
            ],
            onSave: wrap((v) =>
              uwangApi.addTx(user.id, activeProject!.id, activeProject!.wallet_id, 'income', {
                amount: Number(v.amount),
                category: String(v.category),
                party: String(v.party),
                method: String(v.method),
                date: String(v.date),
                note: String(v.note),
              }),
            ),
          });
          return;

        case 'expense':
          setSheetConfig({
            title: 'Pengeluaran',
            fields: [
              num('amount', 'Nominal (Rp)'),
              sel('category', 'Kategori', [
                'Operasional',
                'Transport',
                'Konsumsi',
                'Peralatan',
                'Lainnya',
              ]),
              txt('party', 'Penerima'),
              sel('method', 'Metode bayar', PAYMENT_METHODS),
              dateField(),
              area(),
            ],
            onSave: wrap((v) =>
              uwangApi.addTx(user.id, activeProject!.id, activeProject!.wallet_id, 'expense', {
                amount: Number(v.amount),
                category: String(v.category),
                party: String(v.party),
                method: String(v.method),
                date: String(v.date),
                note: String(v.note),
              }),
            ),
          });
          return;

        case 'min':
          setSheetConfig({
            title: 'Barang Masuk',
            fields: [
              txt('name', 'Nama material', true),
              txt('category', 'Kategori'),
              num('qty', 'Jumlah'),
              txt('unit', 'Satuan', true),
              { n: 'price', l: 'Harga satuan', t: 'number' },
              txt('supplier', 'Supplier'),
              dateField(),
              area(),
              { n: 'paid', l: 'Bayar menggunakan kas proyek', t: 'checkbox' },
            ],
            onSave: wrap((v) =>
              uwangApi.matIn(user.id, activeProject!.id, activeProject!.wallet_id, {
                name: String(v.name),
                category: String(v.category),
                qty: Number(v.qty),
                unit: String(v.unit),
                price: Number(v.price),
                supplier: String(v.supplier),
                date: String(v.date),
                note: String(v.note),
                paid: Boolean(v.paid),
              }),
            ),
          });
          return;

        case 'mout':
        case 'mused': {
          const outType = kind === 'mout' ? 'out' : 'used';
          setSheetConfig({
            title: kind === 'mout' ? 'Barang Keluar' : 'Barang Terpakai',
            fields: [
              sel('material_id', 'Material', matOpts),
              num('qty', 'Jumlah'),
              txt('purpose', 'Keperluan / lokasi', true),
              txt('user', 'Pemakai / tukang'),
              dateField(),
              area(),
            ],
            onSave: wrap((v) =>
              uwangApi.matOut(activeProject!.id, outType, {
                material_id: String(v.material_id),
                qty: Number(v.qty),
                purpose: String(v.purpose),
                user: String(v.user),
                date: String(v.date),
                note: String(v.note),
              }),
            ),
          });
          return;
        }

        case 'wage': {
          const w = bundle.workers.find((x) => x.id === arg);
          const remaining = w ? Math.max(0, w.wage - getWorkerWeeklyStatus(w, bundle.pays).paid) : undefined;
          setSheetConfig({
            title: 'Bayar Upah Tukang',
            fields: [
              sel('worker_id', 'Pekerja', workerOpts, arg),
              num('amount', 'Nominal dibayar', remaining),
              sel('method', 'Metode bayar', PAYMENT_METHODS),
              dateField(),
              { n: 'time', l: 'Jam', t: 'time', v: nowTime(), r: true },
            ],
            onSave: wrap((v) =>
              uwangApi.pay(user.id, activeProject!.id, activeProject!.wallet_id, {
                worker_id: String(v.worker_id),
                amount: Number(v.amount),
                method: String(v.method),
                date: String(v.date),
                time: String(v.time),
              }),
            ),
          });
          return;
        }

        case 'report':
          setSheetConfig({
            title: 'Laporan Harian',
            fields: [
              dateField(),
              sel('weather', 'Cuaca', ['Cerah', 'Berawan', 'Hujan']),
              num('crew', 'Jumlah tukang'),
              area('work', 'Pekerjaan hari ini'),
              area('mats', 'Material masuk / terpakai'),
              area('issues', 'Kendala'),
              area(),
            ],
            onSave: wrap((v) =>
              uwangApi.addReport(activeProject!.id, {
                date: String(v.date),
                weather: String(v.weather),
                crew: Number(v.crew),
                work: String(v.work),
                mats: String(v.mats),
                issues: String(v.issues),
                note: String(v.note),
              }),
            ),
          });
          return;

        case 'worker':
          setSheetConfig({
            title: 'Tambah Pekerja',
            fields: [
              txt('name', 'Nama', true),
              txt('role', 'Posisi'),
              { n: 'wage', l: 'Upah per minggu (Rp)', t: 'number' },
            ],
            onSave: wrap((v) =>
              uwangApi.addWorker(activeProject!.id, {
                name: String(v.name),
                role: String(v.role),
                wage: Number(v.wage),
              }),
            ),
          });
          return;

        case 'project':
          setSheetConfig({
            title: 'Buat Proyek Baru',
            fields: [
              txt('name', 'Nama proyek', true),
              { n: 'budget', l: 'Budget (Rp)', t: 'number' },
            ],
            onSave: async (v) => {
              const newId = await uwangApi.addProject(user.id, {
                name: String(v.name),
                budget: Number(v.budget),
              });
              await refetch(user, newId || pidRef.current);
            },
          });
          return;

        case 'edittx': {
          const t = bundle.tx.find((x) => x.id === arg);
          if (!t) {
            showToast('Data tidak ditemukan', true);
            return;
          }
          const inc = t.type === 'income';
          const base = inc
            ? ['Termin', 'DP', 'Modal Awal', 'Lainnya']
            : ['Operasional', 'Transport', 'Konsumsi', 'Peralatan', 'Material', 'Lainnya'];
          const cats = base.includes(t.category) ? base : [...base, t.category];
          setSheetConfig({
            title: inc ? 'Edit Dana Masuk' : 'Edit Pengeluaran',
            fields: [
              num('amount', 'Nominal (Rp)', t.amount),
              sel('category', 'Kategori', cats, t.category),
              txt('party', inc ? 'Sumber dana' : 'Penerima', false, t.party),
              sel('method', 'Metode bayar', PAYMENT_METHODS, t.method),
              dateField(t.date),
              area('note', 'Catatan', t.note),
            ],
            onSave: wrap((v) =>
              uwangApi.editTx(t.id, {
                amount: Number(v.amount),
                category: String(v.category),
                party: String(v.party),
                method: String(v.method),
                date: String(v.date),
                note: String(v.note),
              }),
            ),
          });
          return;
        }

        case 'editpay': {
          const p = bundle.pays.find((x) => x.id === arg);
          if (!p) {
            showToast('Data tidak ditemukan', true);
            return;
          }
          setSheetConfig({
            title: 'Edit Pembayaran Upah',
            fields: [
              sel('worker_id', 'Pekerja', workerOpts, p.worker_id),
              num('amount', 'Nominal dibayar', p.amount),
              sel('method', 'Metode bayar', PAYMENT_METHODS, p.method),
              dateField(p.date),
              { n: 'time', l: 'Jam', t: 'time', v: p.time, r: true },
            ],
            onSave: wrap((v) =>
              uwangApi.editPay(p.id, {
                worker_id: String(v.worker_id),
                amount: Number(v.amount),
                method: String(v.method),
                date: String(v.date),
                time: String(v.time),
              }),
            ),
          });
          return;
        }

        case 'editlog': {
          const l = bundle.mlog.find((x) => x.id === arg);
          if (!l) {
            showToast('Data tidak ditemukan', true);
            return;
          }
          const isIn = l.type === 'in';
          setSheetConfig({
            title: `Edit ${MATERIAL_TYPE_LABELS[l.type]} · ${l.name}`,
            fields: [
              num('qty', `Jumlah (${l.unit})`, l.qty),
              ...(isIn ? [{ n: 'price', l: 'Harga satuan', t: 'number' as const, v: l.price || 0 }] : []),
              txt('party', isIn ? 'Supplier' : 'Pemakai / tukang', false, l.party || ''),
              dateField(l.date),
              area('note', 'Keterangan', l.note || ''),
            ],
            onSave: wrap((v) =>
              uwangApi.editLog(l.id, {
                qty: Number(v.qty),
                price: isIn ? Number(v.price) : undefined,
                party: String(v.party),
                date: String(v.date),
                note: String(v.note),
              }),
            ),
          });
          return;
        }

        case 'editmat': {
          const m = bundle.mats.find((x) => x.id === arg);
          if (!m) {
            showToast('Data tidak ditemukan', true);
            return;
          }
          setSheetConfig({
            title: 'Edit Material',
            fields: [
              txt('name', 'Nama material', true, m.name),
              txt('category', 'Kategori', false, m.category || ''),
              txt('unit', 'Satuan', true, m.unit),
              num('stock', 'Stok saat ini', m.stock),
              num('minimum_stock', 'Stok minimum', m.minimum_stock),
            ],
            onSave: wrap((v) =>
              uwangApi.editMat(m.id, {
                name: String(v.name),
                category: String(v.category),
                unit: String(v.unit),
                stock: Number(v.stock),
                minimum_stock: Number(v.minimum_stock),
              }),
            ),
          });
          return;
        }

        case 'editworker': {
          const w = bundle.workers.find((x) => x.id === arg);
          if (!w) {
            showToast('Data tidak ditemukan', true);
            return;
          }
          setSheetConfig({
            title: 'Edit Pekerja',
            fields: [
              txt('name', 'Nama', true, w.name),
              txt('role', 'Posisi', false, w.role || ''),
              { n: 'wage', l: 'Upah per minggu (Rp)', t: 'number', v: w.wage },
            ],
            onSave: wrap((v) =>
              uwangApi.editWorker(w.id, {
                name: String(v.name),
                role: String(v.role),
                wage: Number(v.wage),
              }),
            ),
          });
          return;
        }

        case 'editreport': {
          const r = bundle.reports.find((x) => x.id === arg);
          if (!r) {
            showToast('Data tidak ditemukan', true);
            return;
          }
          setSheetConfig({
            title: 'Edit Laporan Harian',
            fields: [
              dateField(r.date),
              sel('weather', 'Cuaca', ['Cerah', 'Berawan', 'Hujan'], r.weather),
              num('crew', 'Jumlah tukang', r.crew),
              area('work', 'Pekerjaan hari ini', r.work),
              area('mats', 'Material masuk / terpakai', r.mats),
              area('issues', 'Kendala', r.issues),
              area('note', 'Catatan', r.note),
            ],
            onSave: wrap((v) =>
              uwangApi.editReport(r.id, {
                date: String(v.date),
                weather: String(v.weather),
                crew: Number(v.crew),
                work: String(v.work),
                mats: String(v.mats),
                issues: String(v.issues),
                note: String(v.note),
              }),
            ),
          });
          return;
        }

        case 'editprj': {
          const p = projects.find((x) => x.id === arg);
          if (!p) {
            showToast('Proyek tidak ditemukan', true);
            return;
          }
          setSheetConfig({
            title: 'Edit Proyek',
            fields: [
              txt('name', 'Nama proyek', true, p.name),
              { n: 'budget', l: 'Budget (Rp)', t: 'number', v: p.budget_amount },
            ],
            onSave: wrap((v) =>
              uwangApi.editProject(p.id, {
                name: String(v.name),
                budget: Number(v.budget),
              }),
            ),
          });
          return;
        }
      }
    },
    [user, activeProject, bundle, projects, refetch, showToast],
  );

  const notifs = useMemo<NotifItem[]>(() => {
    const list: NotifItem[] = [];
    if (!activeProject) return list;
    const exp = bundle.tx.filter((x) => x.type === 'expense').reduce((a, x) => a + x.amount, 0);
    const inc = bundle.tx.filter((x) => x.type === 'income').reduce((a, x) => a + x.amount, 0);
    const pct = activeProject.budget_amount > 0 ? (exp / activeProject.budget_amount) * 100 : 0;
    const unpaid = bundle.workers.filter((w) => getWorkerWeeklyStatus(w, bundle.pays).s !== 'LUNAS');

    if (!bundle.reports.some((r) => r.date === today())) {
      list.push({
        color: C.y,
        icon: 'info',
        text: 'Laporan harian hari ini belum dibuat',
        action: () => openForm('report'),
      });
    }
    if (unpaid.length > 0) {
      list.push({
        color: C.r,
        icon: 'info',
        text: `${unpaid.length} pekerja belum lunas minggu ini`,
        action: () => navigate('wrk'),
      });
    }
    bundle.mats
      .filter((m) => m.stock <= m.minimum_stock)
      .forEach((m) =>
        list.push({
          color: C.r,
          icon: 'info',
          text: `Stok ${m.name} menipis (${m.stock} ${m.unit})`,
          action: () => navigate('mat'),
        }),
      );
    if (pct >= 80) {
      list.push({
        color: C.y,
        icon: 'info',
        text: `Budget sudah terpakai ${pct.toFixed(0)}%`,
        action: () => navigate('fin'),
      });
    }
    if (inc - exp < 0) {
      list.push({
        color: C.r,
        icon: 'info',
        text: 'Saldo kas minus',
        action: () => navigate('fin'),
      });
    }
    return list;
  }, [activeProject, bundle, navigate, openForm]);

  const handleAuthSuccess = async (loggedIn: User) => {
    const normalized: User = {
      id: loggedIn.id,
      username: loggedIn.username,
      display_name: loggedIn.display_name,
      role_title: loggedIn.role_title || 'Pengawas lapangan',
    };
    storage.set(SESSION_KEY, normalized);
    setUser(normalized);
    setPage('home');
    setAnimKey((k) => k + 1);
    await refetch(normalized);
  };

  const handleLogout = () => {
    setSettingsOpen(false);
    askConfirm(
      'Keluar dari UWANG?',
      async () => {
        ApiAdapter.clearAuth();
        setUser(null);
        setProjects([]);
        setPid(null);
        setBundle(EMPTY_BUNDLE);
      },
      'Keluar',
    );
  };

  const handleOpenProfile = () => {
    if (!user) return;
    setSettingsOpen(false);
    setSheetConfig({
      title: 'Setting Profil',
      fields: [
        { n: 'display_name', l: 'Nama Tampilan', t: 'text', r: true, v: user.display_name },
        { n: 'username', l: 'Username', t: 'text', r: true, v: user.username },
        {
          n: 'role_title',
          l: 'Jabatan',
          t: 'text',
          v: user.role_title || 'Pengawas lapangan',
        },
      ],
      label: 'Simpan Profil',
      onSave: async (v) => {
        const updated = await uwangApi.updateProfile(user.id, {
          display_name: String(v.display_name),
          username: String(v.username),
          role_title: String(v.role_title),
        });
        setUser(updated);
        storage.set(SESSION_KEY, updated);
      },
    });
  };

  const handleOpenThemeSettings = () => {
    setSettingsOpen(false);
    setThemeOpen(true);
  };

  const handleOpenExport = () => {
    if (!activeProject) {
      showToast('Pilih atau buat proyek dulu', true);
      return;
    }
    setExportOpen(true);
  };

  if (!booted) return null;

  if (!user) {
    return <AuthView onSuccess={handleAuthSuccess} />;
  }

  return (
    <>
      <AppShell
        user={user}
        page={page}
        projects={projects}
        activePid={pid}
        searchQuery={searchQuery}
        notifCount={notifs.length}
        loading={loading}
        error={error}
        animKey={animKey}
        onNavigate={navigate}
        onSearch={handleSearch}
        onSelectProject={(id) => void handleSelectProject(id)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenExport={handleOpenExport}
        onCreateProject={() => openForm('project')}
        onReload={() => {
          setError(null);
          void refetch(user, pidRef.current);
        }}
        onProjectInfo={() => {
          if (activeProject) {
            showToast(`${activeProject.name} · Budget ${rp(activeProject.budget_amount)}`);
          } else {
            showToast('Belum ada proyek aktif', true);
          }
        }}
      >
        {page === 'home' && (
          <DashboardPage
            user={user}
            project={activeProject}
            tx={bundle.tx}
            workers={bundle.workers}
            pays={bundle.pays}
            reports={bundle.reports}
            notifs={notifs}
            onNavigate={navigate}
            onOpenForm={openForm}
          />
        )}

        {page === 'fin' && (
          <FinancePage
            project={activeProject}
            tx={bundle.tx}
            pays={bundle.pays}
            filter={filter}
            searchQuery={searchQuery}
            onFilterChange={setFilter}
            onOpenForm={openForm}
            onDeleteTx={(t: Transaction) =>
              askConfirm(
                `Hapus transaksi ${t.category} senilai ${rp(t.amount)}? Saldo akan dihitung ulang.`,
                () => uwangApi.delTx(activeProject!.id, t.id),
              )
            }
          />
        )}

        {page === 'mat' && (
          <MaterialsPage
            project={activeProject}
            mats={bundle.mats}
            mlog={bundle.mlog}
            onOpenForm={openForm}
            onDeleteMat={(m: MaterialItem) =>
              askConfirm(
                `Hapus material ${m.name} beserta seluruh riwayatnya?`,
                () => uwangApi.delMat(m.id),
              )
            }
            onDeleteLog={(l: MaterialTx) =>
              askConfirm(
                'Hapus log ini? Stok akan dikoreksi otomatis.',
                () => uwangApi.delLog(l.id),
              )
            }
          />
        )}

        {page === 'wrk' && (
          <WorkersPage
            project={activeProject}
            workers={bundle.workers}
            pays={bundle.pays}
            onOpenForm={openForm}
            onDeleteWorker={(w: Worker) =>
              askConfirm(
                `Hapus pekerja ${w.name} beserta riwayat upahnya?`,
                () => uwangApi.delWorker(w.id),
              )
            }
            onDeletePay={(p: WorkerPayment, workerName: string) =>
              askConfirm(
                `Hapus pembayaran upah ${workerName} senilai ${rp(p.amount)}? Saldo akan dihitung ulang.`,
                () => uwangApi.delPay(p.id),
              )
            }
          />
        )}

        {page === 'rep' && (
          <ReportsPage
            project={activeProject}
            reports={bundle.reports}
            onOpenForm={openForm}
            onDeleteReport={(r: DailyReport) =>
              askConfirm(
                `Hapus laporan harian tanggal ${r.date}?`,
                () => uwangApi.delReport(r.id),
              )
            }
          />
        )}

        {page === 'prj' && (
          <ProjectsPage
            projects={projects}
            activePid={pid}
            simError={simError}
            onToggleSimError={(checked) => {
              setSimErr(checked);
              setSimErrorState(checked);
            }}
            onSelectProject={(id) => void handleSelectProject(id)}
            onOpenForm={openForm}
            onToggleStatus={(p: Project) => {
              const nextStatus = p.status === 'active' ? 'archived' : 'active';
              askConfirm(
                `${p.status === 'active' ? 'Arsipkan' : 'Aktifkan kembali'} proyek ini?`,
                () => uwangApi.setStatus(p.id, nextStatus),
                'Ya',
              );
            }}
            onDeleteProject={(p: Project) =>
              askConfirm(
                'Hapus permanen proyek beserta seluruh datanya. Ketik HAPUS untuk lanjut.',
                (v) => uwangApi.delProject(p.id, String(v.confirm || '')),
                'Hapus Permanen',
                [{ n: 'confirm', l: 'Ketik HAPUS', t: 'text', r: true }],
              )
            }
          />
        )}
      </AppShell>

      <SettingsSheet
        open={settingsOpen}
        user={user}
        projectCount={projects.length}
        onClose={() => setSettingsOpen(false)}
        onOpenProfile={handleOpenProfile}
        onOpenTheme={handleOpenThemeSettings}
        onOpenProjects={() => {
          setSettingsOpen(false);
          navigate('prj');
        }}
        onLogout={handleLogout}
      />

      <SheetModal
        config={sheetConfig}
        onClose={() => setSheetConfig(null)}
        onSaved={(msg) => showToast(msg)}
      />

      <ThemeSettingsView
        open={themeOpen}
        onClose={() => {
          setThemeOpen(false);
          applySavedTheme();
        }}
      />

      <ExportView
        open={exportOpen}
        project={activeProject}
        tx={bundle.tx}
        mats={bundle.mats}
        workers={bundle.workers}
        pays={bundle.pays}
        reports={bundle.reports}
        onClose={() => setExportOpen(false)}
        onNotify={showToast}
      />

      {toastState && (
        <div
          key={toastState.id}
          className={`uwang-toast ${toastState.bad ? 'e' : ''}`}
          role="status"
          aria-live="polite"
        >
          {toastState.msg}
        </div>
      )}
    </>
  );
}
