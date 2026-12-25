import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  MaterialItem,
  MaterialTx,
  Project,
  ProjectBundle,
  Transaction,
  TxSortDir,
  TxSortField,
  User,
  Worker,
  WorkerPayment,
} from '../types';
import {
  ExportKind,
  ExportMode,
  ExportPeriod,
  ExportSettingPayload,
  NormalizedExportParams,
  buildExportQueryString,
  exportApi,
  navigateToExport,
  parseExportQueryParams,
} from '../lib/exportNavigation';
import {
  buildCsvContent,
  computeRekapSummary,
  formatIndoDate,
  getCategoryMeta,
  isDateInRange,
  isValidYmd,
  isWageTxCategory,
  toYmdLocal,
} from '../lib/rekapUtils';
import {
  TX_SORT_OPTIONS,
  exportRekapJpeg,
  readStoredTxSort,
  saveStoredTxSort,
  sortTxList,
} from '../lib/txSort';
import { rp, storage } from '../lib/store';
import {
  UwangApiError,
  getUwangToken,
  resolveSafeMediaUrl,
  setActiveProjectId,
} from '../lib/uwangApi';
import { uwangService } from '../lib/uwangService';
import { C, Icon } from './Icons';

const EMPTY_BUNDLE: ProjectBundle = {
  tx: [],
  mats: [],
  mlog: [],
  workers: [],
  pays: [],
  reports: [],
};

const PREF_STORAGE_PREFIX = 'uwang_export_pref_';

const LOG_LABELS: Record<MaterialTx['type'], string> = {
  in: 'Masuk',
  out: 'Keluar',
  used: 'Terpakai',
};

const DEFAULT_PREF: Required<Pick<ExportSettingPayload, 'scale' | 'paper' | 'orientation'>> = {
  scale: 100,
  paper: 'A4',
  orientation: 'portrait',
};

function readLocalPref(pid: string) {
  if (!pid) return DEFAULT_PREF;
  const saved = storage.get<ExportSettingPayload>(`${PREF_STORAGE_PREFIX}${pid}`);
  return {
    scale:
      typeof saved?.scale === 'number' && saved.scale >= 60 && saved.scale <= 130
        ? saved.scale
        : DEFAULT_PREF.scale,
    paper:
      saved?.paper === 'F4' || saved?.paper === 'Letter' ? saved.paper : DEFAULT_PREF.paper,
    orientation: saved?.orientation === 'landscape' ? 'landscape' : DEFAULT_PREF.orientation,
  };
}

function saveLocalPref(
  pid: string,
  pref: Required<Pick<ExportSettingPayload, 'scale' | 'paper' | 'orientation'>>,
) {
  if (!pid) return;
  storage.set(`${PREF_STORAGE_PREFIX}${pid}`, pref);
}

function resolveSimpleRange(
  period: ExportPeriod,
  from: string,
  to: string,
): { start: string | null; end: string | null; label: string } {
  if (period === 'all') {
    return { start: null, end: null, label: 'SEMUA PERIODE PROYEK' };
  }
  if (period === 'month') {
    const now = new Date();
    const start = toYmdLocal(new Date(now.getFullYear(), now.getMonth(), 1));
    const end = toYmdLocal(new Date(now.getFullYear(), now.getMonth() + 1, 0));
    return {
      start,
      end,
      label: `BULAN INI (${formatIndoDate(start)} - ${formatIndoDate(end)})`.toUpperCase(),
    };
  }
  const s = isValidYmd(from) ? from : null;
  const e = isValidYmd(to) ? to : null;
  const low = s && e && s > e ? e : s;
  const high = s && e && s > e ? s : e;
  return {
    start: low,
    end: high,
    label:
      low && high
        ? `${formatIndoDate(low)} - ${formatIndoDate(high)}`.toUpperCase()
        : low
          ? `MULAI ${formatIndoDate(low)}`.toUpperCase()
          : high
            ? `SAMPAI ${formatIndoDate(high)}`.toUpperCase()
            : 'RENTANG TANGGAL',
  };
}

function csvCell(value: unknown): string {
  const s = String(value ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const StandaloneExportPage: React.FC = () => {
  const [params, setParams] = useState<NormalizedExportParams>(() => {
    const parsed = parseExportQueryParams(window.location.search);
    const sp = new URLSearchParams(window.location.search || '');
    if (!sp.has('sort') && !sp.has('dir')) {
      const stored = readStoredTxSort({ projectId: parsed.project_id });
      return { ...parsed, sort: stored.sort, dir: stored.dir };
    }
    return parsed;
  });
  const [user, setUser] = useState<User | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [bundle, setBundle] = useState<ProjectBundle>(EMPTY_BUNDLE);
  const [loading, setLoading] = useState(true);
  const [authState, setAuthState] = useState<'checking' | 'ok' | 'unauth' | 'forbidden'>('checking');
  const [errorMsg, setErrorMsg] = useState('');
  const [notice, setNotice] = useState<{ msg: string; bad?: boolean } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [pref, setPref] = useState(DEFAULT_PREF);

  const showNotice = useCallback((msg: string, bad = false) => {
    setNotice({ msg, bad });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.msg === msg ? null : prev));
    }, 3200);
  }, []);

  const updateParams = useCallback((patch: Partial<NormalizedExportParams>) => {
    setParams((prev) => {
      const next: NormalizedExportParams = { ...prev, ...patch };
      const qs = buildExportQueryString({
        projectId: next.project_id,
        kind: next.kind,
        period: next.period,
        from: next.from,
        to: next.to,
        mode: next.mode,
        wk: next.wk,
        sort: next.sort,
        dir: next.dir,
      });
      const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
      window.history.replaceState(null, '', nextUrl);
      if (next.project_id) {
        setActiveProjectId(next.project_id);
      }
      if (patch.sort !== undefined || patch.dir !== undefined) {
        saveStoredTxSort(next.sort, next.dir, { projectId: next.project_id });
      }
      return next;
    });
  }, []);

  const loadExportData = useCallback(async (targetProjectId: string) => {
    const token = getUwangToken();
    if (!token) {
      setAuthState('unauth');
      setErrorMsg('Sesi login tidak ditemukan. Silakan masuk terlebih dahulu melalui aplikasi UWANG.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg('');
    try {
      const meUser = await uwangService.me();
      setUser(meUser);

      const synced = await uwangService.sync(targetProjectId || null, {
        sort: params.sort,
        dir: params.dir,
      });
      if (synced.user) setUser(synced.user);

      const ownedProjects = Array.isArray(synced.projects) ? synced.projects : [];
      setProjects(ownedProjects);

      // Strict per-account isolation check: reject unauthorized/foreign project_id
      if (targetProjectId && !ownedProjects.some((p) => p.id === targetProjectId)) {
        setBundle(EMPTY_BUNDLE);
        setAuthState('forbidden');
        setErrorMsg(
          '403 Forbidden: Proyek yang diminta tidak dimiliki oleh akun yang sedang login.',
        );
        return;
      }

      const effectivePid =
        targetProjectId ||
        synced.activeProjectId ||
        ownedProjects.find((p) => p.status === 'active')?.id ||
        ownedProjects[0]?.id ||
        '';

      if (effectivePid && effectivePid !== targetProjectId) {
        const follow = await uwangService.sync(effectivePid, {
          sort: params.sort,
          dir: params.dir,
        });
        setBundle(follow.bundle);
        updateParams({ project_id: effectivePid });
      } else {
        setBundle(synced.bundle);
      }

      setAuthState('ok');

      if (effectivePid) {
        setPref(readLocalPref(effectivePid));
        exportApi
          .getSetting(effectivePid)
          .then((res) => {
            if (res?.setting) {
              const merged = {
                scale:
                  typeof res.setting.scale === 'number' &&
                  res.setting.scale >= 60 &&
                  res.setting.scale <= 130
                    ? res.setting.scale
                    : readLocalPref(effectivePid).scale,
                paper:
                  res.setting.paper === 'F4' || res.setting.paper === 'Letter'
                    ? res.setting.paper
                    : readLocalPref(effectivePid).paper,
                orientation:
                  res.setting.orientation === 'landscape'
                    ? ('landscape' as const)
                    : ('portrait' as const),
              };
              setPref(merged);
              saveLocalPref(effectivePid, merged);
            }
          })
          .catch(() => {
            // Backend setting.php opsional jika belum di-upload
          });
      }
    } catch (err) {
      if (err instanceof UwangApiError && err.status === 401) {
        setAuthState('unauth');
        setErrorMsg('Sesi berakhir atau token tidak valid. Silakan login kembali di UWANG.');
      } else if (err instanceof UwangApiError && err.status === 403) {
        setBundle(EMPTY_BUNDLE);
        setAuthState('forbidden');
        setErrorMsg('403 Forbidden: Anda tidak memiliki akses ke proyek ini.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat data export.');
        setAuthState('ok');
      }
    } finally {
      setLoading(false);
    }
  }, [updateParams]);

  useEffect(() => {
    void loadExportData(params.project_id);
    // Load only when project_id changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.project_id]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === params.project_id),
    [projects, params.project_id],
  );

  const range = useMemo(
    () => resolveSimpleRange(params.period, params.from, params.to),
    [params.period, params.from, params.to],
  );

  const filteredTx: Transaction[] = useMemo(
    () =>
      sortTxList(
        bundle.tx.filter((t) => isDateInRange(t.date, range)),
        params.sort,
        params.dir,
      ),
    [bundle.tx, range, params.sort, params.dir],
  );

  // Anti-double counting: 5 cards strictly from uwang_transactions
  const summary = useMemo(() => computeRekapSummary(filteredTx), [filteredTx]);

  const filteredPays: WorkerPayment[] = useMemo(() => {
    const byDate = bundle.pays.filter((p) => isDateInRange(p.date, range));
    const byWorker =
      params.wk && params.wk !== 'all'
        ? byDate.filter((p) => p.worker_id === params.wk)
        : byDate;
    return byWorker.sort((a, b) =>
      `${b.date || ''} ${b.time || ''}`.localeCompare(`${a.date || ''} ${a.time || ''}`),
    );
  }, [bundle.pays, range, params.wk]);

  const wageFallbackTx: Transaction[] = useMemo(
    () => filteredTx.filter((t) => t.type === 'expense' && isWageTxCategory(t.category)),
    [filteredTx],
  );

  const filteredMlog: MaterialTx[] = useMemo(
    () =>
      bundle.mlog
        .filter((l) => isDateInRange(l.date, range))
        .sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    [bundle.mlog, range],
  );

  const workersMap = useMemo(() => {
    const m = new Map<string, Worker>();
    bundle.workers.forEach((w) => m.set(w.id, w));
    return m;
  }, [bundle.workers]);

  const totalUpahList = useMemo(() => {
    if (filteredPays.length > 0) {
      return filteredPays.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
    }
    return wageFallbackTx.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
  }, [filteredPays, wageFallbackTx]);

  const handleSaveSetting = async (
    patch: Partial<Required<Pick<ExportSettingPayload, 'scale' | 'paper' | 'orientation'>>>,
  ) => {
    const next = { ...pref, ...patch };
    setPref(next);
    if (!activeProject) return;
    saveLocalPref(activeProject.id, next);
    try {
      if (patch.scale !== undefined && Object.keys(patch).length === 1) {
        await exportApi.saveScale(activeProject.id, next.scale);
      } else {
        await exportApi.saveSetting(activeProject.id, next);
      }
      showNotice('Pengaturan cetak disimpan');
    } catch {
      showNotice('Pengaturan disimpan lokal (server setting belum aktif)');
    }
  };

  const handleDownloadCsv = async () => {
    if (!activeProject) return;
    setBusyAction('csv');
    const slug = activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const filename = `uwang-${params.kind}-${slug}.csv`;
    try {
      const blob = await exportApi.download(
        {
          projectId: activeProject.id,
          kind: params.kind,
          period: params.period,
          from: params.from,
          to: params.to,
          mode: params.mode,
          wk: params.wk,
          sort: params.sort,
          dir: params.dir,
        },
        'csv',
      );
      triggerBlobDownload(blob, filename);
      showNotice(`CSV ${params.kind} diunduh dari server`);
    } catch {
      // Fallback pembuatan CSV langsung dari data yang sudah difilter & terverifikasi milik akun
      let csv = '';
      if (params.kind === 'mutasi') {
        csv = buildCsvContent(filteredTx, summary);
      } else if (params.kind === 'upah') {
        const headers = ['Tanggal', 'Jam', 'Pekerja', 'Jabatan', 'Metode', 'Nominal', 'Catatan'];
        const rows =
          filteredPays.length > 0
            ? filteredPays.map((p) => {
                const w = workersMap.get(p.worker_id);
                return [
                  p.date || '',
                  p.time || '',
                  w?.name || p.worker_name || p.note || 'Tukang / Pekerja',
                  w?.role || p.worker_role || 'Tukang',
                  p.method || 'Tunai',
                  String(p.amount || 0),
                  p.note || '-',
                ];
              })
            : wageFallbackTx.map((t) => [
                t.date || '',
                t.time || '',
                t.party || t.note || 'Tukang / Pekerja',
                'Upah Tukang',
                t.method || 'Tunai',
                String(t.amount || 0),
                t.note || '-',
              ]);
        csv = [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
      } else {
        const headers = ['Tipe', 'Tanggal', 'Nama Material', 'Jumlah', 'Satuan', 'Harga', 'Pihak', 'Catatan'];
        const rows = [
          ...bundle.mats.map((m: MaterialItem) => [
            'Stok',
            '-',
            m.name,
            String(m.stock || 0),
            m.unit || '',
            '0',
            `Min: ${m.minimum_stock}`,
            m.category || '-',
          ]),
          ...filteredMlog.map((l) => [
            LOG_LABELS[l.type],
            l.date || '',
            l.name,
            String(l.qty || 0),
            l.unit || '',
            String(l.price || 0),
            l.party || '-',
            l.note || '-',
          ]),
        ];
        csv = [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
      }
      const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
      triggerBlobDownload(blob, filename);
      showNotice(`CSV ${params.kind} berhasil diunduh`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadJpeg = async () => {
    if (!activeProject) return;
    setBusyAction('jpeg');
    try {
      const slug = activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      await exportRekapJpeg({
        projectName: activeProject.name,
        periodLabel: range.label,
        sort: params.sort,
        dir: params.dir,
        summary,
        tx: filteredTx,
        filename: `uwang-${params.kind}-${slug}.jpg`,
      });
      showNotice(`JPEG ${params.kind} berhasil diunduh`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Gagal membuat JPEG export', true);
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenBackendPhp = async () => {
    if (!activeProject) return;
    setBusyAction('php');
    try {
      await navigateToExport(
        {
          projectId: activeProject.id,
          kind: params.kind,
          period: params.period,
          from: params.from,
          to: params.to,
          mode: params.mode,
          wk: params.wk,
          sort: params.sort,
          dir: params.dir,
        },
        { target: 'backend' },
      );
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Gagal membuka halaman export PHP',
        true,
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleBackToApp = () => {
    window.location.assign('/');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f4f6fb] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl px-8 py-7 shadow-sm text-center max-w-md w-full">
          <div className="w-8 h-8 border-2 border-slate-200 border-t-blue-600 rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700">Memverifikasi sesi & memuat rekap export...</p>
        </div>
      </div>
    );
  }

  if (authState === 'unauth') {
    return (
      <div className="min-h-screen bg-[#f4f6fb] flex items-center justify-center p-6">
        <div className="bg-white border-2 border-slate-900 rounded-2xl p-8 max-w-md w-full shadow-[4px_4px_0_#0f172a] text-center">
          <div className="w-12 h-12 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center mx-auto mb-4">
            <Icon name="warn" color="#b45309" size={24} />
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-2">Login Diperlukan</h1>
          <p className="text-sm text-slate-600 mb-6">{errorMsg}</p>
          <button
            type="button"
            onClick={handleBackToApp}
            className="w-full py-2.5 px-4 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 transition cursor-pointer"
          >
            Kembali ke Halaman Login UWANG
          </button>
        </div>
      </div>
    );
  }

  if (authState === 'forbidden') {
    return (
      <div className="min-h-screen bg-[#f4f6fb] flex items-center justify-center p-6">
        <div className="bg-white border-2 border-slate-900 rounded-2xl p-8 max-w-lg w-full shadow-[4px_4px_0_#0f172a]">
          <div className="w-12 h-12 rounded-xl bg-rose-100 border border-rose-300 flex items-center justify-center mb-4">
            <Icon name="warn" color="#dc2626" size={24} />
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-2">403 · Akses Ditolak</h1>
          <p className="text-sm text-slate-600 mb-2">{errorMsg}</p>
          {user && (
            <p className="text-xs text-slate-500 mb-6">
              Akun aktif: <strong>{user.display_name}</strong> ({user.email || user.username})
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {projects.length > 0 && (
              <button
                type="button"
                onClick={() => updateParams({ project_id: projects[0].id })}
                className="py-2 px-4 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 transition cursor-pointer"
              >
                Buka Proyek Saya ({projects[0].name})
              </button>
            )}
            <button
              type="button"
              onClick={handleBackToApp}
              className="py-2 px-4 rounded-xl border border-slate-300 bg-white text-slate-800 font-semibold text-sm hover:bg-slate-50 transition cursor-pointer"
            >
              Kembali ke UWANG
            </button>
          </div>
        </div>
      </div>
    );
  }

  const printedAt = new Date().toLocaleString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const receiptItems = filteredTx.filter((t) => Boolean(resolveSafeMediaUrl(t.receipt_url)));

  return (
    <div className="min-h-screen bg-[#f1f5f9] text-slate-900">
      {/* Toolbar (No Print) */}
      <header className="rekap-no-print sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 py-3">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center gap-3 justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleBackToApp}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
            >
              <Icon name="arrow" size={14} strokeWidth={2.2} />
              Kembali ke UWANG
            </button>
            <div>
              <div className="text-sm font-bold text-slate-900 leading-tight">
                UWANG Export Rekap
              </div>
              {user && (
                <div className="text-[11px] text-slate-500">
                  {user.display_name} · {user.email || user.username} ({user.role_title || 'Pengawas lapangan'})
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-400 border border-slate-900 text-slate-900 text-sm font-bold shadow-[2px_2px_0_#0f172a] hover:bg-amber-300 cursor-pointer"
            >
              <Icon name="list" color="#0f172a" size={14} strokeWidth={2.2} />
              Cetak / Save PDF
            </button>
            <button
              type="button"
              disabled={busyAction !== null || !activeProject}
              onClick={() => void handleDownloadCsv()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-900 text-slate-900 text-sm font-semibold shadow-[2px_2px_0_#0f172a] hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <Icon name="down" color="#0f172a" size={14} strokeWidth={2.2} />
              {busyAction === 'csv' ? 'Mengunduh...' : 'Download CSV'}
            </button>
            <button
              type="button"
              disabled={busyAction !== null || !activeProject}
              onClick={() => void handleDownloadJpeg()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-900 text-slate-900 text-sm font-semibold shadow-[2px_2px_0_#0f172a] hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <Icon name="down" color="#0f172a" size={14} strokeWidth={2.2} />
              {busyAction === 'jpeg' ? 'Menyiapkan...' : 'Export JPEG'}
            </button>
            <button
              type="button"
              disabled={busyAction !== null || !activeProject}
              onClick={() => void handleOpenBackendPhp()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <Icon name="chart" color="#fff" size={14} strokeWidth={2.2} />
              {busyAction === 'php' ? 'Membuka...' : 'Versi PHP (index-export.php)'}
            </button>
          </div>
        </div>
      </header>

      {/* Filter & Print Controls (No Print) */}
      <section className="rekap-no-print max-w-6xl mx-auto px-4 sm:px-6 pt-4">
        {notice && (
          <div
            role="status"
            className={`mb-3 px-4 py-2.5 rounded-xl text-sm font-medium border ${
              notice.bad
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-emerald-50 border-emerald-200 text-emerald-700'
            }`}
          >
            {notice.msg}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mb-3 px-4 py-2.5 rounded-xl text-sm font-medium border bg-rose-50 border-rose-200 text-rose-700"
          >
            {errorMsg}
          </div>
        )}

        <div className="bg-white border-2 border-slate-900 rounded-2xl p-4 shadow-[3px_3px_0_#0f172a] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3">
          <label className="flex flex-col gap-1 lg:col-span-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Proyek (Milik Akun)
            </span>
            <select
              value={params.project_id}
              onChange={(e) => updateParams({ project_id: e.target.value, wk: 'all' })}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm font-semibold bg-white"
            >
              {projects.length > 0 ? (
                projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.status !== 'active' ? ' (arsip)' : ''}
                  </option>
                ))
              ) : (
                <option value="">Belum ada proyek</option>
              )}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Jenis Rekap
            </span>
            <select
              value={params.kind}
              onChange={(e) => updateParams({ kind: e.target.value as ExportKind })}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm font-semibold bg-white"
            >
              <option value="mutasi">Mutasi Dana</option>
              <option value="upah">Upah Tukang</option>
              <option value="barang">Barang / Material</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Periode
            </span>
            <select
              value={params.period}
              onChange={(e) => updateParams({ period: e.target.value as ExportPeriod })}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm font-semibold bg-white"
            >
              <option value="all">Semua</option>
              <option value="month">Bulan Ini</option>
              <option value="range">Rentang Tanggal</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Mode Tampilan
            </span>
            <select
              value={params.mode}
              onChange={(e) => updateParams({ mode: e.target.value as ExportMode })}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm font-semibold bg-white"
            >
              <option value="rekap">Rekap Tabel</option>
              <option value="bukti">Lampiran Bukti / Nota</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Skala Cetak ({pref.scale}%)
            </span>
            <input
              type="range"
              min={70}
              max={120}
              step={5}
              value={pref.scale}
              onChange={(e) => setPref((p) => ({ ...p, scale: Number(e.target.value) }))}
              onMouseUp={(e) =>
                void handleSaveSetting({ scale: Number((e.target as HTMLInputElement).value) })
              }
              onTouchEnd={(e) =>
                void handleSaveSetting({ scale: Number((e.target as HTMLInputElement).value) })
              }
              className="mt-2 accent-blue-600"
            />
          </label>

          {params.period === 'range' && (
            <>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Dari Tanggal
                </span>
                <input
                  type="date"
                  value={params.from}
                  onChange={(e) => updateParams({ from: e.target.value })}
                  className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm bg-white"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Sampai Tanggal
                </span>
                <input
                  type="date"
                  value={params.to}
                  onChange={(e) => updateParams({ to: e.target.value })}
                  className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm bg-white"
                />
              </label>
            </>
          )}

          {params.kind === 'upah' && (
            <label className="flex flex-col gap-1 lg:col-span-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Filter Tukang
              </span>
              <select
                value={params.wk}
                onChange={(e) => updateParams({ wk: e.target.value })}
                className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm bg-white"
              >
                <option value="all">Semua Tukang</option>
                {bundle.workers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.role || 'Tukang'})
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Kertas
            </span>
            <select
              value={pref.paper}
              onChange={(e) =>
                void handleSaveSetting({ paper: e.target.value as 'A4' | 'F4' | 'Letter' })
              }
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm bg-white"
            >
              <option value="A4">A4</option>
              <option value="F4">F4</option>
              <option value="Letter">Letter</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Sort By
            </span>
            <select
              value={params.sort}
              onChange={(e) => {
                const nextSort = e.target.value as TxSortField;
                const defaultDir: TxSortDir =
                  nextSort === 'name' || nextSort === 'type' ? 'asc' : 'desc';
                updateParams({ sort: nextSort, dir: defaultDir });
              }}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm bg-white"
            >
              {TX_SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Arah Urutan
            </span>
            <select
              value={params.dir}
              onChange={(e) => updateParams({ dir: e.target.value as TxSortDir })}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm bg-white"
            >
              <option value="desc">Descending (↓)</option>
              <option value="asc">Ascending (↑)</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Orientasi
            </span>
            <select
              value={pref.orientation}
              onChange={(e) =>
                void handleSaveSetting({
                  orientation: e.target.value as 'portrait' | 'landscape',
                })
              }
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm bg-white"
            >
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </label>
        </div>
      </section>

      {/* Printable Document Sheet */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
        <article
          className="bg-white border-2 border-slate-900 rounded-2xl p-6 sm:p-8 shadow-[4px_4px_0_#0f172a]"
          style={{
            fontSize: `${pref.scale}%`,
          }}
        >
          {/* Document Header */}
          <div className="border-b-2 border-slate-900 pb-4 mb-5 flex flex-wrap justify-between gap-4 items-start">
            <div>
              <div className="text-xs font-bold tracking-widest text-slate-500 uppercase">
                UWANG · Rekap Keuangan & Laporan Proyek
              </div>
              <h1 className="text-2xl font-extrabold text-slate-900 mt-1">
                {params.kind === 'mutasi'
                  ? 'REKAP MUTASI DANA'
                  : params.kind === 'upah'
                    ? 'REKAP UPAH TUKANG'
                    : 'REKAP BARANG & MATERIAL'}
              </h1>
              <p className="text-sm font-semibold text-blue-700 mt-1">
                {activeProject ? activeProject.name.toUpperCase() : 'TIDAK ADA PROYEK'}
              </p>
            </div>
            <div className="text-right text-xs text-slate-600 space-y-1">
              <div>
                Periode: <strong className="text-slate-900">{range.label}</strong>
              </div>
              <div>
                Budget:{' '}
                <strong className="text-slate-900">
                  {rp(activeProject?.budget_amount || 0)}
                </strong>
              </div>
              <div>
                Dicetak oleh:{' '}
                <strong className="text-slate-900">
                  {user?.display_name || '-'} ({user?.email || user?.username || '-'})
                </strong>
              </div>
              <div>Waktu Cetak: {printedAt}</div>
            </div>
          </div>

          {!activeProject ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Belum ada proyek pada akun ini. Buat proyek terlebih dahulu di halaman utama UWANG.
            </div>
          ) : params.mode === 'bukti' ? (
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800 mb-3">
                Lampiran Bukti / Nota ({receiptItems.length})
              </h2>
              {receiptItems.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-300 rounded-xl">
                  Belum ada lampiran bukti/nota pada periode ini.
                  {params.period !== 'all' && (
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() => updateParams({ period: 'all' })}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold cursor-pointer rekap-no-print"
                      >
                        Tampilkan Semua Periode
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {receiptItems.map((t) => {
                    const safeUrl = resolveSafeMediaUrl(t.receipt_url);
                    return (
                      <div
                        key={t.id}
                        className="border border-slate-300 rounded-xl overflow-hidden flex flex-col"
                      >
                        <img
                          src={safeUrl}
                          alt={`Bukti ${t.category}`}
                          className="w-full h-48 object-cover bg-slate-100"
                          loading="lazy"
                        />
                        <div className="p-3 text-xs space-y-1">
                          <div className="font-bold text-slate-900">
                            {t.category} {t.party ? `· ${t.party}` : ''}
                          </div>
                          <div className="text-slate-500">
                            {formatIndoDate(t.date)} {t.time}
                          </div>
                          <div className="font-bold text-slate-900">{rp(t.amount)}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : params.kind === 'mutasi' ? (
            <>
              {/* 5 Summary Cards (Anti-Double Counting) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-3">
                <div className="rounded-xl border-2 border-slate-900 bg-sky-50 p-3">
                  <div className="text-[11px] font-bold uppercase text-sky-700">Dana Masuk</div>
                  <div className="text-base font-extrabold text-slate-900 mt-1 tabular-nums">
                    {rp(summary.income)}
                  </div>
                </div>
                <div className="rounded-xl border-2 border-slate-900 bg-rose-50 p-3">
                  <div className="text-[11px] font-bold uppercase text-rose-700">
                    Operasional
                  </div>
                  <div className="text-base font-extrabold text-rose-600 mt-1 tabular-nums">
                    {rp(summary.operational)}
                  </div>
                </div>
                <div className="rounded-xl border-2 border-slate-900 bg-violet-50 p-3">
                  <div className="text-[11px] font-bold uppercase text-violet-800">
                    Pembelian Material
                  </div>
                  <div className="text-base font-extrabold text-violet-800 mt-1 tabular-nums">
                    {rp(summary.material)}
                  </div>
                </div>
                <div className="rounded-xl border-2 border-slate-900 bg-amber-50 p-3">
                  <div className="text-[11px] font-bold uppercase text-amber-800">Upah Tukang</div>
                  <div className="text-base font-extrabold text-amber-900 mt-1 tabular-nums">
                    {rp(summary.wage)}
                  </div>
                </div>
                <div className="rounded-xl border-2 border-slate-900 bg-emerald-50 p-3 col-span-2 sm:col-span-1">
                  <div className="text-[11px] font-bold uppercase text-emerald-700">Sisa Saldo</div>
                  <div
                    className={`text-base font-extrabold mt-1 tabular-nums ${
                      summary.balance < 0 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {summary.balance < 0 ? '-' : ''}
                    {rp(Math.abs(summary.balance))}
                  </div>
                </div>
              </div>

              <div className="mb-5 px-4 py-2.5 rounded-xl border border-violet-300 bg-violet-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-violet-900">
                  Total Pembelian Material:{' '}
                  <span className="tabular-nums">{rp(summary.material)}</span>
                </span>
                <span className="font-semibold text-slate-700">
                  Total Semua Pengeluaran:{' '}
                  <span className="tabular-nums text-rose-700">{rp(summary.expense)}</span>
                </span>
              </div>

              {filteredTx.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-300 rounded-xl">
                  Tidak ada transaksi pada periode ini.
                  {bundle.tx.length > 0 && params.period !== 'all' && (
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() => updateParams({ period: 'all' })}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold cursor-pointer rekap-no-print"
                      >
                        Tampilkan Semua Periode ({bundle.tx.length})
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 border-y-2 border-slate-900 text-left">
                        <th className="py-2 px-2">No</th>
                        <th className="py-2 px-2">Tanggal & Jam</th>
                        <th className="py-2 px-2">Jenis / Kategori</th>
                        <th className="py-2 px-2">Keterangan / Pihak</th>
                        <th className="py-2 px-2 text-right">Jumlah (Rp)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTx.map((t, i) => {
                        const meta = getCategoryMeta(t);
                        const isInc = t.type === 'income';
                        return (
                          <tr key={t.id} className="border-b border-slate-200">
                            <td className="py-2 px-2 text-slate-500 tabular-nums">{i + 1}</td>
                            <td className="py-2 px-2 whitespace-nowrap tabular-nums">
                              {formatIndoDate(t.date)}
                              {t.time ? `, ${t.time}` : ''}
                            </td>
                            <td className="py-2 px-2">
                              <span
                                className={`inline-block px-2 py-0.5 rounded font-bold text-[10px] uppercase ${
                                  isInc
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {t.category || meta.label}
                              </span>
                            </td>
                            <td className="py-2 px-2">
                              <div className="font-medium text-slate-900">{t.note || '-'}</div>
                              {t.party && (
                                <div className="text-[11px] text-slate-500">{t.party}</div>
                              )}
                            </td>
                            <td
                              className={`py-2 px-2 text-right font-bold whitespace-nowrap tabular-nums ${
                                isInc ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {isInc ? '+' : '-'}
                              {rp(t.amount)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-slate-900 bg-slate-50 font-semibold">
                        <td colSpan={4} className="py-2 px-2 text-right text-slate-700">
                          Total Pengeluaran Operasional
                        </td>
                        <td className="py-2 px-2 text-right text-rose-700 whitespace-nowrap tabular-nums">
                          -{rp(summary.operational)}
                        </td>
                      </tr>
                      <tr className="bg-violet-50 font-bold">
                        <td colSpan={4} className="py-2 px-2 text-right text-violet-900">
                          Total Pembelian Material
                        </td>
                        <td className="py-2 px-2 text-right text-violet-800 whitespace-nowrap tabular-nums">
                          -{rp(summary.material)}
                        </td>
                      </tr>
                      <tr className="bg-amber-50 font-semibold">
                        <td colSpan={4} className="py-2 px-2 text-right text-amber-900">
                          Total Pengeluaran Upah Kerja
                        </td>
                        <td className="py-2 px-2 text-right text-amber-800 whitespace-nowrap tabular-nums">
                          -{rp(summary.wage)}
                        </td>
                      </tr>
                      <tr className="border-t border-slate-300 bg-emerald-50 font-extrabold">
                        <td colSpan={4} className="py-2.5 px-2 text-right text-slate-900">
                          Sisa Saldo (Dana Masuk - Semua Pengeluaran)
                        </td>
                        <td
                          className={`py-2.5 px-2 text-right whitespace-nowrap tabular-nums ${
                            summary.balance < 0 ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {summary.balance < 0 ? '-' : ''}
                          {rp(Math.abs(summary.balance))}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </>
          ) : params.kind === 'upah' ? (
            <>
              <div className="mb-4 p-3 rounded-xl border-2 border-slate-900 bg-amber-50 flex flex-wrap justify-between items-center gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase text-amber-800">
                    Total Pembayaran Upah
                  </div>
                  <div className="text-lg font-extrabold text-amber-900 tabular-nums">
                    {rp(totalUpahList)}
                  </div>
                </div>
                <div className="text-xs text-amber-900 font-semibold">
                  {filteredPays.length > 0
                    ? `${filteredPays.length} baris dari Riwayat Pembayaran Upah`
                    : `${wageFallbackTx.length} baris dari Transaksi Upah`}
                </div>
              </div>

              {filteredPays.length === 0 && wageFallbackTx.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-300 rounded-xl">
                  Belum ada data pembayaran upah pada periode ini.
                  {params.period !== 'all' && (
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() => updateParams({ period: 'all' })}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold cursor-pointer rekap-no-print"
                      >
                        Tampilkan Semua Periode
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 border-y-2 border-slate-900 text-left">
                        <th className="py-2 px-2">No</th>
                        <th className="py-2 px-2">Tanggal & Jam</th>
                        <th className="py-2 px-2">Nama Pekerja</th>
                        <th className="py-2 px-2">Jabatan</th>
                        <th className="py-2 px-2">Catatan / Metode</th>
                        <th className="py-2 px-2 text-right">Nominal (Rp)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPays.length > 0
                        ? filteredPays.map((p, i) => {
                            const w = workersMap.get(p.worker_id);
                            const name = (w?.name || p.worker_name || p.note || 'Tukang / Pekerja').trim();
                            const role = (w?.role || p.worker_role || 'Tukang').trim();
                            return (
                              <tr key={p.id} className="border-b border-slate-200">
                                <td className="py-2 px-2 text-slate-500 tabular-nums">{i + 1}</td>
                                <td className="py-2 px-2 whitespace-nowrap tabular-nums">
                                  {formatIndoDate(p.date)}
                                  {p.time ? `, ${p.time}` : ''}
                                </td>
                                <td className="py-2 px-2 font-semibold">{name}</td>
                                <td className="py-2 px-2 text-slate-600">{role}</td>
                                <td className="py-2 px-2 text-slate-600">
                                  {p.method || 'Tunai'}
                                  {p.note && p.note !== name ? ` · ${p.note}` : ''}
                                </td>
                                <td className="py-2 px-2 text-right font-bold text-rose-700 whitespace-nowrap tabular-nums">
                                  -{rp(p.amount)}
                                </td>
                              </tr>
                            );
                          })
                        : wageFallbackTx.map((t, i) => (
                            <tr key={t.id} className="border-b border-slate-200">
                              <td className="py-2 px-2 text-slate-500 tabular-nums">{i + 1}</td>
                              <td className="py-2 px-2 whitespace-nowrap tabular-nums">
                                {formatIndoDate(t.date)}
                                {t.time ? `, ${t.time}` : ''}
                              </td>
                              <td className="py-2 px-2 font-semibold">
                                {t.party || t.note || 'Tukang / Pekerja'}
                              </td>
                              <td className="py-2 px-2 text-slate-600">Upah Tukang</td>
                              <td className="py-2 px-2 text-slate-600">
                                {t.method || 'Tunai'}
                                {t.note ? ` · ${t.note}` : ''}
                              </td>
                              <td className="py-2 px-2 text-right font-bold text-rose-700 whitespace-nowrap tabular-nums">
                                -{rp(t.amount)}
                              </td>
                            </tr>
                          ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <>
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800 mb-2">
                Stok Material Saat Ini ({bundle.mats.length})
              </h2>
              {bundle.mats.length === 0 ? (
                <p className="text-xs text-slate-500 mb-5">Belum ada data stok material.</p>
              ) : (
                <div className="overflow-x-auto mb-6">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 border-y-2 border-slate-900 text-left">
                        <th className="py-2 px-2">No</th>
                        <th className="py-2 px-2">Nama Material</th>
                        <th className="py-2 px-2">Kategori</th>
                        <th className="py-2 px-2 text-right">Stok</th>
                        <th className="py-2 px-2 text-right">Minimum</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bundle.mats.map((m, i) => (
                        <tr key={m.id} className="border-b border-slate-200">
                          <td className="py-2 px-2 text-slate-500">{i + 1}</td>
                          <td className="py-2 px-2 font-semibold">{m.name}</td>
                          <td className="py-2 px-2 text-slate-600">{m.category || '-'}</td>
                          <td className="py-2 px-2 text-right font-bold tabular-nums">
                            {m.stock} {m.unit}
                          </td>
                          <td className="py-2 px-2 text-right text-slate-500 tabular-nums">
                            {m.minimum_stock} {m.unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800 mb-2">
                Riwayat Mutasi Barang ({filteredMlog.length})
              </h2>
              {filteredMlog.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded-xl">
                  Belum ada riwayat mutasi barang pada periode ini.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 border-y-2 border-slate-900 text-left">
                        <th className="py-2 px-2">No</th>
                        <th className="py-2 px-2">Tanggal</th>
                        <th className="py-2 px-2">Status</th>
                        <th className="py-2 px-2">Material</th>
                        <th className="py-2 px-2 text-right">Jumlah</th>
                        <th className="py-2 px-2">Pihak / Catatan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredMlog.map((l, i) => (
                        <tr key={l.id} className="border-b border-slate-200">
                          <td className="py-2 px-2 text-slate-500">{i + 1}</td>
                          <td className="py-2 px-2 whitespace-nowrap">{formatIndoDate(l.date)}</td>
                          <td className="py-2 px-2 font-bold">{LOG_LABELS[l.type]}</td>
                          <td className="py-2 px-2 font-semibold">{l.name}</td>
                          <td className="py-2 px-2 text-right tabular-nums">
                            {l.qty} {l.unit}
                          </td>
                          <td className="py-2 px-2 text-slate-600">
                            {l.party || '-'} {l.note ? `· ${l.note}` : ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {/* Footer Signoff */}
          <footer className="mt-10 pt-4 border-t border-slate-300 flex flex-wrap justify-between items-end gap-6 text-xs text-slate-600">
            <div>
              Dicetak melalui UWANG · {printedAt} · Kertas {pref.paper} ({pref.orientation})
            </div>
            <div className="text-center min-w-[160px]">
              <div>Dicetak oleh,</div>
              <div className="h-10" />
              <div className="font-bold text-slate-900 border-t border-slate-400 pt-1">
                {user?.display_name || 'Pengawas'}
              </div>
              <div className="text-[11px]">{user?.role_title || 'Pengawas lapangan'}</div>
            </div>
          </footer>
        </article>
      </main>
    </div>
  );
};

export const ExportErrorIcon = () => <Icon name="warn" color={C.r} size={18} />;
