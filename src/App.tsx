import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BulkDeleteItem,
  DailyReport,
  FinanceFilter,
  FormKind,
  MaterialItem,
  MaterialTx,
  NotifItem,
  PageKey,
  Project,
  ProjectBundle,
  ServerNotificationItem,
  SheetConfig,
  SheetField,
  SheetSaveResult,
  Transaction,
  TxSortDir,
  TxSortField,
  User,
  WalletBucket,
  WalletSummary,
  Worker,
  WorkerPayment,
} from './types';
import {
  PAYMENT_METHODS,
  SESSION_KEY,
  nowTime,
  rp,
  storage,
  today,
} from './lib/store';
import { THEME_KEY, applySavedTheme, getSavedTheme } from './lib/theme';
import {
  DEFAULT_TX_DIR,
  DEFAULT_TX_SORT,
  readStoredTxSort,
  saveStoredTxSort,
  sortTxList,
} from './lib/txSort';
import {
  UwangApiError,
  clearUwangAuth,
  getActiveProjectId,
  getUwangToken,
  setActiveProjectId,
} from './lib/uwangApi';
import { uwangService } from './lib/uwangService';
import { exportApi, isExportRoutePath, navigateToExport } from './lib/exportNavigation';
import { inferExpenseGroup } from './lib/rekapUtils';
import {
  clearCachedWalletSummary,
  computeWalletSummaryFromTx,
  extractSummaryFromApiResponse,
  hasExplicitWalletSummaryFields,
  loadCachedWalletSummary,
  normalizeWalletSummaryResponse,
  saveCachedWalletSummary,
  submitWalletAllocation,
} from './lib/walletSummary';
import {
  fetchProjectNotifications,
  loadReadNotificationIds,
  saveReadNotificationIds,
} from './lib/notifications';
import { AppShell } from './components/AppShell';
import { AuthView } from './components/AuthView';
import { DashboardPage, getWorkerWeeklyStatus } from './components/DashboardPage';
import { FinancePage } from './components/FinancePage';
import { C } from './components/Icons';
import { MaterialsPage } from './components/MaterialsPage';
import { MutasiScanView } from './components/MutasiScanView';
import { NotificationDrawer } from './components/NotificationDrawer';
import { QuickActionFab } from './components/QuickActionFab';
import { RekapKeuanganView } from './components/RekapKeuanganView';
import { ProjectsPage } from './components/ProjectsPage';
import { ReportsPage } from './components/ReportsPage';
import { SettingsSheet, SheetModal } from './components/SheetModal';
import { StandaloneExportPage } from './components/StandaloneExportPage';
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
  const [authMessage, setAuthMessage] = useState('');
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
  const [sheetConfig, setSheetConfig] = useState<SheetConfig | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [mutasiOpen, setMutasiOpen] = useState(false);
  const [exportVersion, setExportVersion] = useState(0);
  const [selectionVersion, setSelectionVersion] = useState(0);
  const [walletSummary, setWalletSummary] = useState<WalletSummary | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [serverNotifs, setServerNotifs] = useState<ServerNotificationItem[]>([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifSource, setNotifSource] = useState<'server' | 'fallback'>('fallback');
  const [notifError, setNotifError] = useState<string | undefined>(undefined);
  const [readNotifIds, setReadNotifIds] = useState<Set<string>>(() => new Set());
  const [actionBusy, setActionBusy] = useState(false);
  const [txSort, setTxSort] = useState<TxSortField>(
    () =>
      readStoredTxSort({
        userId: storage.get<User>(SESSION_KEY)?.id,
        projectId: getActiveProjectId(),
      }).sort,
  );
  const [txDir, setTxDir] = useState<TxSortDir>(
    () =>
      readStoredTxSort({
        userId: storage.get<User>(SESSION_KEY)?.id,
        projectId: getActiveProjectId(),
      }).dir,
  );
  const [toastState, setToastState] = useState<{ msg: string; bad: boolean; id: number } | null>(
    null,
  );

  const toastTimerRef = useRef<number | null>(null);
  const pidRef = useRef<string | null>(null);
  const syncSeqRef = useRef(0);
  const notifSeqRef = useRef(0);
  const walletSeqRef = useRef(0);
  const walletSummaryRef = useRef<WalletSummary | null>(null);
  const inFlightRef = useRef(0);
  const txSortRef = useRef<TxSortField>(txSort);
  const txDirRef = useRef<TxSortDir>(txDir);
  const userChangedSortRef = useRef(false);
  pidRef.current = pid;
  walletSummaryRef.current = walletSummary;
  txSortRef.current = txSort;
  txDirRef.current = txDir;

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

  const resetSessionToAuth = useCallback((notice = '') => {
    syncSeqRef.current += 1;
    notifSeqRef.current += 1;
    walletSeqRef.current += 1;
    clearUwangAuth();
    clearCachedWalletSummary();
    setActiveProjectId(null);
    pidRef.current = null;
    walletSummaryRef.current = null;
    setUser(null);
    setProjects([]);
    setPid(null);
    setBundle(EMPTY_BUNDLE);
    setWalletSummary(null);
    setNotifOpen(false);
    setServerNotifs([]);
    setNotifError(undefined);
    setNotifSource('fallback');
    setReadNotifIds(new Set());
    setError(null);
    setAuthMessage(notice);
  }, []);

  const applyTxSortState = useCallback(
    (
      nextSort: TxSortField,
      nextDir: TxSortDir,
      opts?: { persistRemote?: boolean; userId?: string | null; projectId?: string | null },
    ) => {
      txSortRef.current = nextSort;
      txDirRef.current = nextDir;
      setTxSort(nextSort);
      setTxDir(nextDir);
      const cleanUid = opts?.userId !== undefined ? opts.userId : user?.id;
      const cleanPid = opts?.projectId !== undefined ? opts.projectId : pidRef.current;
      saveStoredTxSort(nextSort, nextDir, { userId: cleanUid, projectId: cleanPid });
      if (opts?.persistRemote && getUwangToken()) {
        void uwangService.saveTxSortSettings(nextSort, nextDir, cleanPid).catch(() => null);
      }
    },
    [user?.id],
  );

  const handleChangeTxSort = useCallback(
    (nextSort: TxSortField, nextDir: TxSortDir) => {
      userChangedSortRef.current = true;
      applyTxSortState(nextSort, nextDir, {
        persistRemote: true,
        userId: user?.id,
        projectId: pidRef.current,
      });
    },
    [applyTxSortState, user?.id],
  );

  const hydrateSortFromServer = useCallback(
    async (targetUser: User | null, targetPid?: string | null) => {
      if (!targetUser || !getUwangToken()) return;
      try {
        const rawSettings = await uwangService.getSettings();
        if (userChangedSortRef.current) return;
        const extracted = uwangService.extractTxSortFromSettings(
          rawSettings,
          targetPid ?? pidRef.current,
        );
        if (extracted) {
          applyTxSortState(extracted.sort, extracted.dir, {
            persistRemote: false,
            userId: targetUser.id,
            projectId: targetPid ?? pidRef.current,
          });
        }
      } catch {
        // Pertahankan preferensi lokal jika settings.php gagal diakses
      }
    },
    [applyTxSortState],
  );

  const sortedTx = useMemo(
    () => sortTxList(bundle.tx, txSort, txDir),
    [bundle.tx, txSort, txDir],
  );

  const refetch = useCallback(
    async (
      targetUser: User | null,
      preferredPid?: string | null,
      options?: { preserveProject?: Project; sort?: TxSortField; dir?: TxSortDir },
    ): Promise<{ ok: boolean; error?: string; unauthorized?: boolean }> => {
      if (!targetUser || !getUwangToken()) {
        setLoading(inFlightRef.current > 0);
        return { ok: false, unauthorized: true, error: 'Sesi tidak aktif' };
      }

      const seq = ++syncSeqRef.current;
      inFlightRef.current += 1;
      setLoading(true);
      try {
        const desired = (preferredPid !== undefined ? preferredPid : pidRef.current)?.trim() || null;
        const activeSortOpts = {
          sort: options?.sort || txSortRef.current || DEFAULT_TX_SORT,
          dir: options?.dir || txDirRef.current || DEFAULT_TX_DIR,
        };
        const synced = await uwangService.sync(desired, activeSortOpts);
        if (seq !== syncSeqRef.current) {
          return { ok: true };
        }

        const preserved = options?.preserveProject;
        const list =
          preserved && !synced.projects.some((p) => p.id === preserved.id)
            ? [preserved, ...synced.projects]
            : synced.projects;

        if (synced.user) {
          setUser(synced.user);
        }

        if (!Array.isArray(list) || list.length === 0) {
          setProjects([]);
          setPid(null);
          pidRef.current = null;
          setActiveProjectId(null);
          setBundle(EMPTY_BUNDLE);
          setWalletSummary(null);
          setError(null);
          setExportVersion((v) => v + 1);
          return { ok: true };
        }

        setProjects(list);
        setError(null);

        const nextPid =
          preserved && list.some((p) => p.id === preserved.id)
            ? preserved.id
            : desired && list.some((p) => p.id === desired)
              ? desired
              : synced.activeProjectId && list.some((p) => p.id === synced.activeProjectId)
                ? synced.activeProjectId
                : (list.find((p) => p.status === 'active') || list[0]).id;

        setPid(nextPid);
        pidRef.current = nextPid;
        setActiveProjectId(nextPid);

        if (nextPid === desired || nextPid === synced.activeProjectId || !desired) {
          setBundle(synced.bundle);
          if (synced.summary && hasExplicitWalletSummaryFields({ summary: synced.summary })) {
            const mergedWs = normalizeWalletSummaryResponse(
              nextPid,
              { summary: synced.summary },
              synced.bundle.tx,
              walletSummaryRef.current,
            );
            saveCachedWalletSummary(mergedWs);
            walletSummaryRef.current = mergedWs;
            setWalletSummary(mergedWs);
          }
        } else {
          const follow = await uwangService.sync(nextPid, activeSortOpts);
          if (seq !== syncSeqRef.current) {
            return { ok: true };
          }
          if (follow.projects.length > 0) {
            setProjects(
              preserved && !follow.projects.some((p) => p.id === preserved.id)
                ? [preserved, ...follow.projects]
                : follow.projects,
            );
          }
          setBundle(follow.bundle);
          if (follow.summary && hasExplicitWalletSummaryFields({ summary: follow.summary })) {
            const mergedWs = normalizeWalletSummaryResponse(
              nextPid,
              { summary: follow.summary },
              follow.bundle.tx,
              walletSummaryRef.current,
            );
            saveCachedWalletSummary(mergedWs);
            walletSummaryRef.current = mergedWs;
            setWalletSummary(mergedWs);
          }
        }
        setExportVersion((v) => v + 1);
        return { ok: true };
      } catch (err) {
        if (seq !== syncSeqRef.current) {
          return { ok: true };
        }
        if (err instanceof UwangApiError && err.status === 401) {
          resetSessionToAuth(err.message);
          return { ok: false, unauthorized: true, error: err.message };
        }
        const msg = err instanceof Error ? err.message : 'Error';
        setError('Gagal memuat proyek: ' + msg);
        return { ok: false, error: msg };
      } finally {
        inFlightRef.current = Math.max(0, inFlightRef.current - 1);
        setLoading(inFlightRef.current > 0);
      }
    },
    [resetSessionToAuth],
  );

  const syncAll = useCallback(
    async (
      activeProjectId?: string | null,
      options?: { preserveProject?: Project; sort?: TxSortField; dir?: TxSortDir },
    ): Promise<{ ok: boolean; error?: string; unauthorized?: boolean }> => {
      const targetPid = (activeProjectId !== undefined ? activeProjectId : pidRef.current)?.trim() || null;
      return refetch(user, targetPid, options);
    },
    [refetch, user],
  );

  const handleRefreshExport = useCallback(async () => {
    const res = await syncAll(pidRef.current);
    if (!res.ok && !res.unauthorized && res.error) {
      showToast(`Gagal memperbarui data export: ${res.error}`, true);
    }
  }, [syncAll, showToast]);

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      applySavedTheme();
      const token = getUwangToken();
      if (!token) {
        if (!cancelled) {
          setUser(null);
          setBooted(true);
        }
        return;
      }

      const savedPid = getActiveProjectId();
      const cachedUser = storage.get<User>(SESSION_KEY);
      inFlightRef.current += 1;
      setLoading(true);
      try {
        const meUser = await uwangService.me();
        if (cancelled) return;
        setUser(meUser);
        setBooted(true);
        const storedPref = readStoredTxSort({ userId: meUser.id, projectId: savedPid });
        applyTxSortState(storedPref.sort, storedPref.dir, {
          persistRemote: false,
          userId: meUser.id,
          projectId: savedPid,
        });
        await refetch(meUser, savedPid, { sort: storedPref.sort, dir: storedPref.dir });
        if (!cancelled) {
          void hydrateSortFromServer(meUser, pidRef.current || savedPid);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof UwangApiError && err.status === 401) {
          resetSessionToAuth(err.message);
        } else if (cachedUser && cachedUser.id) {
          setUser(cachedUser);
          setError('Gagal terhubung ke server: ' + (err instanceof Error ? err.message : 'Error'));
        } else {
          resetSessionToAuth(err instanceof Error ? err.message : 'Gagal memverifikasi sesi');
        }
      } finally {
        inFlightRef.current = Math.max(0, inFlightRef.current - 1);
        setLoading(inFlightRef.current > 0);
        if (!cancelled) {
          setBooted(true);
        }
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [applyTxSortState, hydrateSortFromServer, refetch, resetSessionToAuth]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === THEME_KEY) {
        applySavedTheme();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!user || !pid || !getUwangToken()) {
      walletSummaryRef.current = null;
      setWalletSummary(null);
      return;
    }
    const cleanPid = pid.trim();
    if (!cleanPid) {
      walletSummaryRef.current = null;
      setWalletSummary(null);
      return;
    }
    const prevForProject =
      walletSummaryRef.current && walletSummaryRef.current.project_id === cleanPid
        ? walletSummaryRef.current
        : loadCachedWalletSummary(cleanPid);
    if (prevForProject && (!walletSummaryRef.current || walletSummaryRef.current.project_id !== cleanPid)) {
      walletSummaryRef.current = prevForProject;
      setWalletSummary(prevForProject);
    }

    const seq = ++walletSeqRef.current;
    void (async () => {
      try {
        const raw = await exportApi.getWalletSummary(cleanPid);
        if (cancelled || seq !== walletSeqRef.current || pidRef.current?.trim() !== cleanPid) {
          return;
        }
        const normalized = normalizeWalletSummaryResponse(
          cleanPid,
          raw,
          bundle.tx,
          walletSummaryRef.current,
        );
        saveCachedWalletSummary(normalized);
        walletSummaryRef.current = normalized;
        setWalletSummary(normalized);
      } catch {
        // Error 500/jaringan pada wallet_summary.php tidak boleh menimpa saldo terbaru dari allocate.php
        if (cancelled || seq !== walletSeqRef.current || pidRef.current?.trim() !== cleanPid) {
          return;
        }
        const preserved =
          walletSummaryRef.current && walletSummaryRef.current.project_id === cleanPid
            ? walletSummaryRef.current
            : loadCachedWalletSummary(cleanPid);
        if (preserved && preserved.source === 'server') {
          setWalletSummary(preserved);
        } else {
          setWalletSummary(computeWalletSummaryFromTx(cleanPid, bundle.tx));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, pid, bundle.tx, exportVersion]);

  const refreshNotifications = useCallback(
    async (targetPid?: string | null, summaryOverride?: WalletSummary | null) => {
      const cleanPid = (targetPid !== undefined ? targetPid : pidRef.current)?.trim() || '';
      if (!user || !cleanPid || !getUwangToken()) {
        setServerNotifs([]);
        setNotifError(undefined);
        setNotifLoading(false);
        return;
      }
      const seq = ++notifSeqRef.current;
      setNotifLoading(true);
      try {
        const res = await fetchProjectNotifications(cleanPid, {
          project: projects.find((p) => p.id === cleanPid),
          tx: bundle.tx,
          workers: bundle.workers,
          pays: bundle.pays,
          mats: bundle.mats,
          reports: bundle.reports,
          walletSummary: summaryOverride !== undefined ? summaryOverride : walletSummary,
        });
        if (seq !== notifSeqRef.current || pidRef.current?.trim() !== cleanPid) return;
        setServerNotifs(res.items);
        setNotifSource(res.source);
        setNotifError(res.error);
      } finally {
        if (seq === notifSeqRef.current) {
          setNotifLoading(false);
        }
      }
    },
    [user, projects, bundle, walletSummary],
  );

  useEffect(() => {
    setReadNotifIds(loadReadNotificationIds(pid));
  }, [pid]);

  useEffect(() => {
    if (!user || !pid || !getUwangToken()) {
      setServerNotifs([]);
      setNotifError(undefined);
      return;
    }
    void refreshNotifications(pid);
  }, [user, pid, exportVersion, refreshNotifications]);

  const unreadNotifCount = useMemo(
    () => serverNotifs.filter((item) => !readNotifIds.has(item.id)).length,
    [serverNotifs, readNotifIds],
  );

  const navigate = useCallback((next: PageKey) => {
    setPage(next);
    setAnimKey((k) => k + 1);
  }, []);

  const handleSearch = useCallback(
    (q: string) => {
      setSearchQuery(q);
      if (page !== 'fin' && page !== 'rekap') {
        setPage('fin');
        setAnimKey((k) => k + 1);
      }
    },
    [page],
  );

  const handleSelectProject = useCallback(
    async (nextPid: string) => {
      const cleanPid = nextPid.trim();
      if (!cleanPid) return;
      const seq = ++syncSeqRef.current;
      notifSeqRef.current += 1;
      userChangedSortRef.current = false;
      const nextSortPref = readStoredTxSort({ userId: user?.id, projectId: cleanPid });
      applyTxSortState(nextSortPref.sort, nextSortPref.dir, {
        persistRemote: false,
        userId: user?.id,
        projectId: cleanPid,
      });
      pidRef.current = cleanPid;
      setPid(cleanPid);
      setActiveProjectId(cleanPid);
      setBundle(EMPTY_BUNDLE);
      setWalletSummary(null);
      setServerNotifs([]);
      setNotifError(undefined);
      setReadNotifIds(loadReadNotificationIds(cleanPid));
      setPage('home');
      setAnimKey((k) => k + 1);
      inFlightRef.current += 1;
      setLoading(true);
      setError(null);
      try {
        const synced = await uwangService.sync(cleanPid, {
          sort: nextSortPref.sort,
          dir: nextSortPref.dir,
        });
        if (seq !== syncSeqRef.current) return;
        if (Array.isArray(synced.projects) && synced.projects.length > 0) {
          setProjects(synced.projects);
        }
        setBundle(synced.bundle);
        if (synced.summary && hasExplicitWalletSummaryFields({ summary: synced.summary })) {
          const mergedWs = normalizeWalletSummaryResponse(
            cleanPid,
            { summary: synced.summary },
            synced.bundle.tx,
            walletSummaryRef.current,
          );
          saveCachedWalletSummary(mergedWs);
          walletSummaryRef.current = mergedWs;
          setWalletSummary(mergedWs);
        }
        setExportVersion((v) => v + 1);
        void hydrateSortFromServer(user, cleanPid);
      } catch (err) {
        if (seq !== syncSeqRef.current) return;
        if (err instanceof UwangApiError && err.status === 401) {
          resetSessionToAuth(err.message);
          return;
        }
        setError('Gagal memuat data proyek: ' + (err instanceof Error ? err.message : 'Error'));
      } finally {
        inFlightRef.current = Math.max(0, inFlightRef.current - 1);
        setLoading(inFlightRef.current > 0);
      }
    },
    [applyTxSortState, hydrateSortFromServer, resetSessionToAuth, user],
  );

  const askConfirm = useCallback(
    (
      message: string,
      onConfirm: (values: Record<string, string | number | boolean | File | null>) => Promise<unknown>,
      label = 'Hapus',
      fields: SheetField[] = [],
    ) => {
      setSheetConfig({
        title: 'Konfirmasi',
        intro: message,
        fields,
        label,
        danger: true,
        onSave: async (vals): Promise<void | SheetSaveResult> => {
          setActionBusy(true);
          try {
            await onConfirm(vals);
            if (user && getUwangToken()) {
              const syncRes = await syncAll(pidRef.current);
              if (!syncRes.ok && !syncRes.unauthorized) {
                return {
                  message: `Perubahan tersimpan, namun gagal sinkronisasi: ${syncRes.error}`,
                  bad: true,
                };
              }
            }
          } finally {
            setActionBusy(false);
          }
        },
      });
    },
    [user, syncAll],
  );

  const handleBulkDelete = useCallback(
    (items: BulkDeleteItem[]) => {
      if (!activeProject || items.length === 0) return;
      askConfirm(
        `Hapus ${items.length} data terpilih dari proyek "${activeProject.name}"? Saldo dan laporan export akan dihitung ulang.`,
        async () => {
          const validPid = (pidRef.current || activeProject.id || '').trim();
          await uwangService.bulkDeleteTransactions(validPid, items);
          setSelectionVersion((v) => v + 1);
        },
        'Hapus Terpilih',
      );
    },
    [activeProject, askConfirm],
  );

  const handleResetProjectFunds = useCallback(() => {
    if (!activeProject) return;
    askConfirm(
      `Reset seluruh dana masuk, pengeluaran, dan riwayat pembayaran upah pada proyek "${activeProject.name}" ke awal (Rp 0)? Stok material tetap dipertahankan.`,
      async () => {
        const validPid = (pidRef.current || activeProject.id || '').trim();
        await uwangService.resetProjectFunds(validPid, false);
        setSelectionVersion((v) => v + 1);
      },
      'Reset Dana',
    );
  }, [activeProject, askConfirm]);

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
      const money = (n: string, l: string, v?: number, r = true): SheetField => ({
        n,
        l,
        t: 'currency',
        r,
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

      const applyApiSummaryIfPresent = (resData: unknown, validPid: string) => {
        const rawSummary = extractSummaryFromApiResponse(resData);
        if (rawSummary && hasExplicitWalletSummaryFields({ summary: rawSummary })) {
          const mergedWs = normalizeWalletSummaryResponse(
            validPid,
            { summary: rawSummary },
            bundle.tx,
            walletSummaryRef.current,
          );
          saveCachedWalletSummary(mergedWs);
          walletSummaryRef.current = mergedWs;
          setWalletSummary(mergedWs);
        }
      };

      const wrap =
        (
          fn: (
            v: Record<string, string | number | boolean | File | null>,
            validPid: string,
          ) => Promise<unknown>,
          wrapOpts?: { resetSortToDefault?: boolean },
        ) =>
        async (
          v: Record<string, string | number | boolean | File | null>,
        ): Promise<void | SheetSaveResult> => {
          const validPid = (pidRef.current || activeProject?.id || '').trim();
          if (!validPid) {
            throw new Error('Proyek aktif belum dipilih');
          }
          const fnResult = await fn(v, validPid);
          applyApiSummaryIfPresent(fnResult, validPid);
          if (wrapOpts?.resetSortToDefault) {
            userChangedSortRef.current = false;
            applyTxSortState(DEFAULT_TX_SORT, DEFAULT_TX_DIR, {
              persistRemote: true,
              userId: user?.id,
              projectId: validPid,
            });
          }
          const syncRes = await syncAll(
            validPid,
            wrapOpts?.resetSortToDefault
              ? { sort: DEFAULT_TX_SORT, dir: DEFAULT_TX_DIR }
              : undefined,
          );
          if (!syncRes.ok && !syncRes.unauthorized) {
            return {
              message: `Data tersimpan, namun gagal sinkronisasi: ${syncRes.error}`,
              bad: true,
            };
          }
        };

      switch (kind) {
        case 'tx':
          setSheetConfig({
            title: 'Buat Transaksi Baru',
            fields: [
              sel(
                'type',
                'Jenis',
                [
                  { value: 'income', label: 'Dana Masuk' },
                  { value: 'expense', label: 'Pengeluaran' },
                ],
                arg === 'expense' ? 'expense' : 'income',
              ),
              sel('category', 'Kategori', [
                'Pembayaran Termin',
                'Pembelian Material',
                'Upah Tukang',
                'Transportasi',
                'Konsumsi',
                'Operasional',
                'Lainnya',
              ]),
              txt('party', 'Pihak / Sumber / Penerima', true),
              money('amount', 'Nominal (Rp)'),
              dateField(),
              { n: 'time', l: 'Jam', t: 'time', v: nowTime(), r: true },
              sel('method', 'Metode bayar', PAYMENT_METHODS),
              area('note', 'Keterangan'),
              { n: 'receipt_file', l: 'Resi / Nota (opsional)', t: 'file', accept: 'image/*,.pdf' },
            ],
            onSave: wrap(
              async (v, validPid) => {
                let receipt_url: string | undefined;
                let receipt_id: string | undefined;
                if (v.receipt_file instanceof File) {
                  const uploaded = await uwangService.uploadReceipt(v.receipt_file, {
                    project_id: validPid,
                  });
                  receipt_url = uploaded.url;
                  receipt_id = uploaded.id;
                }
                const txType = String(v.type) === 'expense' ? 'expense' : 'income';
                const cat = String(v.category);
                return uwangService.addTx(
                  validPid,
                  activeProject?.wallet_id || `w_${validPid}`,
                  txType,
                  {
                    amount: Number(v.amount),
                    category: cat,
                    expense_group:
                      txType === 'expense' ? inferExpenseGroup(cat, txType) : undefined,
                    party: String(v.party),
                    method: String(v.method || 'Tunai'),
                    date: String(v.date || today()),
                    time: String(v.time || nowTime()),
                    note: String(v.note || ''),
                    receipt_url,
                    receipt_id,
                  },
                );
              },
              { resetSortToDefault: true },
            ),
          });
          return;

        case 'income':
          setSheetConfig({
            title: 'Dana Masuk',
            fields: [
              money('amount', 'Nominal (Rp)'),
              sel('category', 'Kategori', ['Termin', 'DP', 'Modal Awal', 'Lainnya']),
              txt('party', 'Sumber dana'),
              sel('method', 'Metode bayar', PAYMENT_METHODS),
              dateField(),
              area(),
              { n: 'receipt_file', l: 'Resi / Nota (opsional)', t: 'file', accept: 'image/*,.pdf' },
            ],
            onSave: wrap(
              async (v, validPid) => {
                let receipt_url: string | undefined;
                let receipt_id: string | undefined;
                if (v.receipt_file instanceof File) {
                  const uploaded = await uwangService.uploadReceipt(v.receipt_file, {
                    project_id: validPid,
                  });
                  receipt_url = uploaded.url;
                  receipt_id = uploaded.id;
                }
                await uwangService.addTx(
                  validPid,
                  activeProject?.wallet_id || `w_${validPid}`,
                  'income',
                  {
                    amount: Number(v.amount),
                    category: String(v.category),
                    party: String(v.party),
                    method: String(v.method),
                    date: String(v.date),
                    note: String(v.note),
                    receipt_url,
                    receipt_id,
                  },
                );
              },
              { resetSortToDefault: true },
            ),
          });
          return;

        case 'expense':
          setSheetConfig({
            title: 'Pengeluaran',
            fields: [
              money('amount', 'Nominal (Rp)'),
              sel(
                'category',
                'Kategori',
                [
                  'Operasional',
                  'Pembelian Material',
                  'Transport',
                  'Konsumsi',
                  'Peralatan',
                  'Lainnya',
                ],
                arg === 'material' ? 'Pembelian Material' : 'Operasional',
              ),
              txt('party', 'Penerima'),
              sel('method', 'Metode bayar', PAYMENT_METHODS),
              dateField(),
              area(),
              { n: 'receipt_file', l: 'Resi / Nota (opsional)', t: 'file', accept: 'image/*,.pdf' },
            ],
            onSave: wrap(
              async (v, validPid) => {
                let receipt_url: string | undefined;
                let receipt_id: string | undefined;
                if (v.receipt_file instanceof File) {
                  const uploaded = await uwangService.uploadReceipt(v.receipt_file, {
                    project_id: validPid,
                  });
                  receipt_url = uploaded.url;
                  receipt_id = uploaded.id;
                }
                const cat = String(v.category);
                return uwangService.addTx(
                  validPid,
                  activeProject?.wallet_id || `w_${validPid}`,
                  'expense',
                  {
                    amount: Number(v.amount),
                    category: cat,
                    expense_group: inferExpenseGroup(cat, 'expense'),
                    party: String(v.party),
                    method: String(v.method),
                    date: String(v.date),
                    note: String(v.note),
                    receipt_url,
                    receipt_id,
                  },
                );
              },
              { resetSortToDefault: true },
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
              money('price', 'Harga satuan', undefined, false),
              txt('supplier', 'Supplier'),
              dateField(),
              area(),
              { n: 'paid', l: 'Bayar menggunakan kas proyek', t: 'checkbox' },
            ],
            onSave: wrap(
              (v, validPid) =>
                uwangService.matIn(validPid, activeProject?.wallet_id || `w_${validPid}`, {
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
              { resetSortToDefault: true },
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
            onSave: wrap((v, validPid) =>
              uwangService.matOut(validPid, outType, {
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
              money('amount', 'Nominal dibayar', remaining),
              sel('method', 'Metode bayar', PAYMENT_METHODS),
              dateField(),
              { n: 'time', l: 'Jam', t: 'time', v: nowTime(), r: true },
            ],
            onSave: wrap(
              (v, validPid) =>
                uwangService.pay(validPid, activeProject?.wallet_id || `w_${validPid}`, {
                  worker_id: String(v.worker_id),
                  amount: Number(v.amount),
                  method: String(v.method),
                  date: String(v.date),
                  time: String(v.time),
                }),
              { resetSortToDefault: true },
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
            onSave: wrap((v, validPid) =>
              uwangService.addReport(validPid, {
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
              money('wage', 'Upah per minggu (Rp)', undefined, false),
            ],
            onSave: wrap((v, validPid) =>
              uwangService.addWorker(validPid, {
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
              money('budget', 'Budget (Rp)', undefined, false),
              { n: 'start_date', l: 'Tanggal mulai', t: 'date' },
              { n: 'end_date', l: 'Target selesai', t: 'date' },
              area('description', 'Deskripsi / Lokasi proyek'),
            ],
            onSave: async (v): Promise<SheetSaveResult> => {
              const created = await uwangService.addProject({
                name: String(v.name),
                budget: Number(v.budget),
                start_date: String(v.start_date || ''),
                end_date: String(v.end_date || ''),
                description: String(v.description || ''),
              });
              setActiveProjectId(created.id);
              pidRef.current = created.id;
              setPid(created.id);
              setProjects((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
              setBundle(EMPTY_BUNDLE);
              setError(null);
              setPage('home');
              setAnimKey((k) => k + 1);

              const syncRes = await syncAll(created.id, { preserveProject: created });
              if (!syncRes.ok && !syncRes.unauthorized) {
                return {
                  message: `Proyek dibuat, namun gagal sinkronisasi: ${syncRes.error}`,
                  bad: true,
                };
              }
              return { message: 'Proyek berhasil dibuat', bad: false };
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
            : ['Operasional', 'Pembelian Material', 'Transport', 'Konsumsi', 'Peralatan', 'Lainnya'];
          const cats = base.includes(t.category) ? base : [...base, t.category];
          setSheetConfig({
            title: inc ? 'Edit Dana Masuk' : 'Edit Pengeluaran',
            fields: [
              money('amount', 'Nominal (Rp)', t.amount),
              sel('category', 'Kategori', cats, t.category),
              txt('party', inc ? 'Sumber dana' : 'Penerima', false, t.party),
              sel('method', 'Metode bayar', PAYMENT_METHODS, t.method),
              dateField(t.date),
              area('note', 'Catatan', t.note),
              {
                n: 'receipt_file',
                l: 'Resi / Nota (opsional)',
                t: 'file',
                accept: 'image/*,.pdf',
                v: t.receipt_url || '',
              },
            ],
            onSave: wrap(
              async (v, validPid) => {
                let receipt_url = t.receipt_url || undefined;
                let receipt_id = t.receipt_id || undefined;
                if (v.receipt_file instanceof File) {
                  const uploaded = await uwangService.uploadReceipt(v.receipt_file, {
                    project_id: validPid,
                    transaction_id: t.id,
                  });
                  receipt_url = uploaded.url;
                  receipt_id = uploaded.id;
                  await uwangService
                    .saveReceipt({
                      transaction_id: t.id,
                      project_id: validPid,
                      url: uploaded.url,
                      file_name: v.receipt_file.name,
                    })
                    .catch(() => null);
                }
                const cat = String(v.category);
                return uwangService.editTx(
                  t.id,
                  {
                    amount: Number(v.amount),
                    category: cat,
                    type: t.type,
                    expense_group: inc ? undefined : inferExpenseGroup(cat, 'expense'),
                    party: String(v.party),
                    method: String(v.method),
                    date: String(v.date),
                    note: String(v.note),
                    receipt_url,
                    receipt_id,
                  },
                  validPid,
                );
              },
              { resetSortToDefault: true },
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
          const editWorkerOpts =
            p.worker_id && !workerOpts.some((o) => o.value === p.worker_id)
              ? [
                  {
                    value: p.worker_id,
                    label: p.worker_name || p.note || `Tukang (${p.worker_id})`,
                  },
                  ...workerOpts,
                ]
              : workerOpts;
          setSheetConfig({
            title: 'Edit Pembayaran Upah',
            fields: [
              sel('worker_id', 'Pekerja', editWorkerOpts, p.worker_id),
              money('amount', 'Nominal dibayar', p.amount),
              sel('method', 'Metode bayar', PAYMENT_METHODS, p.method),
              dateField(p.date),
              { n: 'time', l: 'Jam', t: 'time', v: p.time, r: true },
            ],
            onSave: wrap(
              (v, validPid) =>
                uwangService.editPay(
                  p.id,
                  {
                    worker_id: String(v.worker_id),
                    amount: Number(v.amount),
                    method: String(v.method),
                    date: String(v.date),
                    time: String(v.time),
                  },
                  validPid,
                ),
              { resetSortToDefault: true },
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
              ...(isIn ? [money('price', 'Harga satuan', l.price || 0, false)] : []),
              txt('party', isIn ? 'Supplier' : 'Pemakai / tukang', false, l.party || ''),
              dateField(l.date),
              area('note', 'Keterangan', l.note || ''),
            ],
            onSave: wrap((v, validPid) =>
              uwangService.editLog(
                l.id,
                {
                  qty: Number(v.qty),
                  price: isIn ? Number(v.price) : undefined,
                  party: String(v.party),
                  date: String(v.date),
                  note: String(v.note),
                },
                validPid,
              ),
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
            onSave: wrap((v, validPid) =>
              uwangService.editMat(
                m.id,
                {
                  name: String(v.name),
                  category: String(v.category),
                  unit: String(v.unit),
                  stock: Number(v.stock),
                  minimum_stock: Number(v.minimum_stock),
                },
                validPid,
              ),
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
              money('wage', 'Upah per minggu (Rp)', w.wage, false),
            ],
            onSave: wrap((v, validPid) =>
              uwangService.editWorker(
                w.id,
                {
                  name: String(v.name),
                  role: String(v.role),
                  wage: Number(v.wage),
                },
                validPid,
              ),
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
            onSave: wrap((v, validPid) =>
              uwangService.editReport(
                r.id,
                {
                  date: String(v.date),
                  weather: String(v.weather),
                  crew: Number(v.crew),
                  work: String(v.work),
                  mats: String(v.mats),
                  issues: String(v.issues),
                  note: String(v.note),
                },
                validPid,
              ),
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
              money('budget', 'Budget (Rp)', p.budget_amount, false),
              { n: 'start_date', l: 'Tanggal mulai', t: 'date', v: p.start_date || '' },
              { n: 'end_date', l: 'Target selesai', t: 'date', v: p.end_date || '' },
              area('description', 'Deskripsi / Lokasi proyek', p.description || ''),
            ],
            onSave: wrap((v) =>
              uwangService.editProject(p.id, {
                name: String(v.name),
                budget: Number(v.budget),
                start_date: String(v.start_date || ''),
                end_date: String(v.end_date || ''),
                description: String(v.description || ''),
              }),
            ),
          });
          return;
        }

        case 'allocate': {
          const defaultBucket: WalletBucket =
            arg === 'wage' ? 'wage' : arg === 'material' ? 'material' : 'operational';
          const cur =
            walletSummary && activeProject && walletSummary.project_id === activeProject.id
              ? walletSummary
              : computeWalletSummaryFromTx(activeProject?.id || '', bundle.tx);
          setSheetConfig({
            title: 'Ambil dari Dana Masuk',
            intro: `Kas Belum Dialokasi: ${rp(cur.cash_balance)} · Operasional: ${rp(cur.operational_balance)} · Material: ${rp(cur.material_balance)} · Upah Tukang: ${rp(cur.wage_balance)}`,
            label: 'Simpan Alokasi',
            fields: [
              sel(
                'target_bucket',
                'Pos Tujuan',
                [
                  { value: 'operational', label: 'Operasional' },
                  { value: 'material', label: 'Material' },
                  { value: 'wage', label: 'Upah Tukang' },
                ],
                defaultBucket,
              ),
              money('amount', 'Nominal Alokasi (Rp)'),
              dateField(),
              area('note', 'Catatan alokasi (opsional)'),
            ],
            onSave: wrap(async (v, validPid) => {
              const rawBucket = String(v.target_bucket);
              const bucket: WalletBucket =
                rawBucket === 'wage'
                  ? 'wage'
                  : rawBucket === 'material'
                    ? 'material'
                    : 'operational';
              const resData = await submitWalletAllocation({
                project_id: validPid,
                target_bucket: bucket,
                amount: Number(v.amount),
                date: String(v.date || today()),
                note: String(v.note || ''),
              });

              // 1. Jika ok: true dan membawa summary, terapkan langsung ke state/kartu dashboard terlebih dahulu
              walletSeqRef.current += 1;
              let latestSummary: WalletSummary | null =
                walletSummaryRef.current && walletSummaryRef.current.project_id === validPid
                  ? walletSummaryRef.current
                  : loadCachedWalletSummary(validPid);

              if (resData?.ok !== false && hasExplicitWalletSummaryFields(resData)) {
                latestSummary = normalizeWalletSummaryResponse(
                  validPid,
                  resData,
                  bundle.tx,
                  latestSummary,
                );
                saveCachedWalletSummary(latestSummary);
                walletSummaryRef.current = latestSummary;
                setWalletSummary(latestSummary);
              }

              // 2. Refresh wallet_summary.php terpisah dengan try/catch agar HTTP 500 tidak menimpa saldo baru
              const refreshSeq = walletSeqRef.current;
              try {
                const rawWs = await exportApi.getWalletSummary(validPid);
                if (refreshSeq === walletSeqRef.current && pidRef.current?.trim() === validPid) {
                  const syncedWs = normalizeWalletSummaryResponse(
                    validPid,
                    rawWs,
                    bundle.tx,
                    latestSummary,
                  );
                  saveCachedWalletSummary(syncedWs);
                  latestSummary = syncedWs;
                  walletSummaryRef.current = syncedWs;
                  setWalletSummary(syncedWs);
                }
              } catch {
                // Pertahankan saldo yang baru diterapkan dari respons allocate.php
              }

              // 3. Refresh notifications.php terpisah dengan try/catch agar HTTP 500 tidak menimpa/menyembunyikan saldo
              try {
                await refreshNotifications(validPid, latestSummary);
              } catch {
                // Abaikan error notifikasi agar pembaruan saldo tetap aman
              }
            }),
          });
          return;
        }
      }
    },
    [user, activeProject, bundle, projects, walletSummary, syncAll, applyTxSortState, showToast, refreshNotifications],
  );

  const handleAllocate = useCallback(
    (bucket: WalletBucket) => {
      openForm('allocate', bucket);
    },
    [openForm],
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
      email: loggedIn.email,
      email_verified: loggedIn.email_verified,
      display_name: loggedIn.display_name,
      role_title: loggedIn.role_title || 'Pengawas lapangan',
    };
    storage.set(SESSION_KEY, normalized);
    setAuthMessage('');
    setUser(normalized);
    setPage('home');
    setAnimKey((k) => k + 1);
    userChangedSortRef.current = false;
    const savedPref = readStoredTxSort({ userId: normalized.id, projectId: getActiveProjectId() });
    applyTxSortState(savedPref.sort, savedPref.dir, {
      persistRemote: false,
      userId: normalized.id,
      projectId: getActiveProjectId(),
    });
    await refetch(normalized, undefined, { sort: savedPref.sort, dir: savedPref.dir });
    void hydrateSortFromServer(normalized, pidRef.current);
  };

  const handleLogout = () => {
    setSettingsOpen(false);
    askConfirm(
      'Keluar dari UWANG?',
      async () => {
        try {
          await uwangService.logout();
        } finally {
          resetSessionToAuth('');
        }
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
        const updated = await uwangService.updateProfile({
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

  const handleCloseThemeSettings = () => {
    setThemeOpen(false);
    applySavedTheme();
    const saved = getSavedTheme();
    if (saved && user && getUwangToken()) {
      void uwangService.saveSettings(saved).catch(() => null);
    }
  };

  const handleOpenExport = async () => {
    if (!getUwangToken()) {
      showToast('Sesi login tidak aktif', true);
      return;
    }
    const targetPid = (pidRef.current || activeProject?.id || '').trim();
    if (!targetPid) {
      showToast('Pilih atau buat proyek terlebih dahulu', true);
      return;
    }
    setActionBusy(true);
    try {
      await navigateToExport(
        {
          projectId: targetPid,
          kind: 'mutasi',
          period: 'all',
          mode: 'rekap',
          wk: 'all',
          sort: txSortRef.current,
          dir: txDirRef.current,
        },
        { target: 'backend' },
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuka halaman export', true);
    } finally {
      setActionBusy(false);
    }
  };

  const handleOpenMutasi = () => {
    if (!getUwangToken()) {
      showToast('Sesi login tidak aktif', true);
      return;
    }
    setMutasiOpen(true);
  };

  const handleMutasiSynced = useCallback(
    (targetPid?: string) => {
      if (!user) return;
      const nextPid = (targetPid || pidRef.current || activeProject?.id || '').trim() || null;
      void refetch(user, nextPid);
    },
    [user, activeProject?.id, refetch],
  );

  const handleOpenNotifications = useCallback(() => {
    setNotifOpen(true);
    void refreshNotifications(pidRef.current);
  }, [refreshNotifications]);

  const handleMarkAllNotifsRead = useCallback(() => {
    const cleanPid = (pidRef.current || '').trim();
    if (!cleanPid) return;
    setReadNotifIds((prev) => {
      const next = new Set(prev);
      serverNotifs.forEach((it) => next.add(it.id));
      saveReadNotificationIds(cleanPid, next);
      return next;
    });
    showToast('Semua notifikasi ditandai dibaca');
  }, [serverNotifs, showToast]);

  const handleSelectNotificationItem = useCallback(
    (item: ServerNotificationItem) => {
      const cleanPid = (pidRef.current || item.project_id || '').trim();
      if (cleanPid) {
        setReadNotifIds((prev) => {
          const next = new Set(prev);
          next.add(item.id);
          saveReadNotificationIds(cleanPid, next);
          return next;
        });
      }
      setNotifOpen(false);

      const lowerTitle = item.title.toLowerCase();
      if (item.group === 'income') {
        setFilter('income');
        navigate('fin');
      } else if (item.group === 'wage') {
        if (item.reference_id && bundle.workers.some((w) => w.id === item.reference_id)) {
          openForm('wage', item.reference_id);
        } else {
          navigate('wrk');
        }
      } else if (item.group === 'wallet') {
        if (item.target_bucket) {
          openForm('allocate', item.target_bucket);
        } else if (lowerTitle.includes('stok')) {
          navigate('mat');
        } else {
          navigate('fin');
        }
      } else if (lowerTitle.includes('laporan harian')) {
        openForm('report');
      } else {
        setFilter('expense');
        navigate('fin');
      }
    },
    [bundle.workers, navigate, openForm],
  );

  if (isExportRoutePath()) {
    return <StandaloneExportPage />;
  }

  if (!booted) return null;

  if (!user) {
    return <AuthView onSuccess={handleAuthSuccess} initialMessage={authMessage} />;
  }

  return (
    <>
      <AppShell
        user={user}
        page={page}
        projects={projects}
        activePid={pid}
        searchQuery={searchQuery}
        notifCount={unreadNotifCount}
        loading={loading}
        error={error}
        animKey={animKey}
        onNavigate={navigate}
        onSearch={handleSearch}
        onSelectProject={(id) => void handleSelectProject(id)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenNotifications={handleOpenNotifications}
        onOpenExport={() => void handleOpenExport()}
        onOpenMutasi={handleOpenMutasi}
        onCreateProject={() => openForm(page === 'rekap' ? 'tx' : 'project')}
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
            tx={sortedTx}
            workers={bundle.workers}
            pays={bundle.pays}
            reports={bundle.reports}
            notifs={notifs}
            walletSummary={walletSummary}
            onNavigate={navigate}
            onOpenForm={openForm}
            onAllocate={handleAllocate}
            onOpenNotifications={handleOpenNotifications}
          />
        )}

        {page === 'fin' && (
          <FinancePage
            project={activeProject}
            tx={sortedTx}
            pays={bundle.pays}
            walletSummary={walletSummary}
            filter={filter}
            searchQuery={searchQuery}
            sort={txSort}
            dir={txDir}
            busy={actionBusy}
            selectionVersion={selectionVersion}
            onFilterChange={setFilter}
            onChangeSort={handleChangeTxSort}
            onOpenForm={openForm}
            onAllocate={handleAllocate}
            onDeleteTx={(t: Transaction) => {
              const linkedPay = t.reference_id
                ? bundle.pays.find((p) => p.id === t.reference_id)
                : undefined;
              askConfirm(
                `Hapus transaksi ${t.category} senilai ${rp(t.amount)}? Saldo akan dihitung ulang.`,
                () => {
                  const validPid = (pidRef.current || activeProject?.id || '').trim();
                  return linkedPay
                    ? uwangService.delPay(linkedPay.id, validPid)
                    : uwangService.delTx(validPid, t.id);
                },
              );
            }}
            onBulkDelete={handleBulkDelete}
            onResetProject={handleResetProjectFunds}
            onNotify={showToast}
          />
        )}

        {page === 'mat' && (
          <MaterialsPage
            project={activeProject}
            mats={bundle.mats}
            mlog={bundle.mlog}
            busy={actionBusy}
            selectionVersion={selectionVersion}
            onOpenForm={openForm}
            onDeleteMat={(m: MaterialItem) =>
              askConfirm(
                `Hapus material ${m.name} beserta seluruh riwayatnya?`,
                () => uwangService.delMat(m.id, (pidRef.current || activeProject?.id || '').trim()),
              )
            }
            onDeleteLog={(l: MaterialTx) =>
              askConfirm(
                'Hapus log ini? Stok akan dikoreksi otomatis.',
                () => uwangService.delLog(l.id, (pidRef.current || activeProject?.id || '').trim()),
              )
            }
            onBulkDeleteLogs={handleBulkDelete}
            onNotify={showToast}
          />
        )}

        {page === 'wrk' && (
          <WorkersPage
            project={activeProject}
            tx={sortedTx}
            workers={bundle.workers}
            pays={bundle.pays}
            busy={actionBusy}
            selectionVersion={selectionVersion}
            onOpenForm={openForm}
            onDeleteWorker={(w: Worker) =>
              askConfirm(
                `Hapus pekerja ${w.name} beserta riwayat upahnya?`,
                () =>
                  uwangService.delWorker(w.id, (pidRef.current || activeProject?.id || '').trim()),
              )
            }
            onDeletePay={(p: WorkerPayment, workerName: string) =>
              askConfirm(
                `Hapus pembayaran upah ${workerName} senilai ${rp(p.amount)}? Saldo akan dihitung ulang.`,
                () => uwangService.delPay(p.id, (pidRef.current || activeProject?.id || '').trim()),
              )
            }
            onBulkDeletePays={handleBulkDelete}
            onSyncWorkersFromTx={async (items) => {
              const validPid = (pidRef.current || activeProject?.id || '').trim();
              if (!validPid) {
                showToast('Pilih proyek aktif terlebih dahulu', true);
                return;
              }
              setActionBusy(true);
              try {
                const result = await uwangService.syncWorkersFromWageTx(
                  validPid,
                  items.map((x) => ({
                    tx_id: x.txId,
                    name: x.name,
                    role: x.role,
                    amount: x.amount,
                    date: x.date,
                    time: x.time,
                    method: x.method,
                    note: x.note,
                    import_hash: x.importHash,
                  })),
                  bundle.workers,
                );
                await syncAll(validPid);
                showToast(result.message, false);
              } catch (err) {
                showToast(
                  err instanceof Error ? err.message : 'Gagal menyinkronkan pekerja',
                  true,
                );
              } finally {
                setActionBusy(false);
              }
            }}
            onNotify={showToast}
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
                () =>
                  uwangService.delReport(r.id, (pidRef.current || activeProject?.id || '').trim()),
              )
            }
          />
        )}

        {page === 'rekap' && (
          <RekapKeuanganView
            project={activeProject}
            tx={sortedTx}
            mats={bundle.mats}
            mlog={bundle.mlog}
            workers={bundle.workers}
            pays={bundle.pays}
            reports={bundle.reports}
            walletSummary={walletSummary}
            searchQuery={searchQuery}
            txSort={txSort}
            txDir={txDir}
            exportVersion={exportVersion}
            onRefresh={handleRefreshExport}
            onChangeTxSort={handleChangeTxSort}
            onOpenForm={openForm}
            onAllocate={handleAllocate}
            onSearchChange={setSearchQuery}
            onNotify={showToast}
          />
        )}

        {page === 'prj' && (
          <ProjectsPage
            projects={projects}
            activePid={pid}
            onSelectProject={(id) => void handleSelectProject(id)}
            onOpenForm={openForm}
            onToggleStatus={(p: Project) => {
              const nextStatus = p.status === 'active' ? 'archived' : 'active';
              askConfirm(
                `${p.status === 'active' ? 'Arsipkan' : 'Aktifkan kembali'} proyek ini?`,
                () => uwangService.setStatus(p.id, nextStatus),
                'Ya',
              );
            }}
            onDeleteProject={(p: Project) =>
              askConfirm(
                'Hapus permanen proyek beserta seluruh datanya. Ketik HAPUS untuk lanjut.',
                (v) => uwangService.delProject(p.id, String(v.confirm || '')),
                'Hapus Permanen',
                [{ n: 'confirm', l: 'Ketik HAPUS', t: 'text', r: true }],
              )
            }
            onNotify={showToast}
            onReload={async () => {
              await refetch(user, pidRef.current);
            }}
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
        onSaved={(msg, bad) => showToast(msg, bad)}
      />

      <ThemeSettingsView
        open={themeOpen}
        onClose={handleCloseThemeSettings}
      />

      <MutasiScanView
        open={mutasiOpen}
        projects={projects}
        activePid={pid}
        onSelectProject={(id) => void handleSelectProject(id)}
        onSynced={handleMutasiSynced}
        onClose={() => setMutasiOpen(false)}
      />

      <NotificationDrawer
        open={notifOpen}
        projectName={activeProject?.name}
        items={serverNotifs}
        readIds={readNotifIds}
        loading={notifLoading}
        source={notifSource}
        error={notifError}
        onClose={() => setNotifOpen(false)}
        onRefresh={() => void refreshNotifications(pidRef.current)}
        onMarkAllRead={handleMarkAllNotifsRead}
        onSelectItem={handleSelectNotificationItem}
      />

      {!mutasiOpen && !themeOpen && !settingsOpen && !sheetConfig && !notifOpen && (
        <QuickActionFab
          disabled={actionBusy}
          onAction={(kind) => openForm(kind)}
        />
      )}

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
