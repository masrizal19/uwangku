import React, { useEffect, useState } from 'react';
import {
  DailyReport,
  MaterialItem,
  MaterialTx,
  Project,
  Transaction,
  Worker,
  WorkerPayment,
} from '../types';
import { isWageCategory, rp, spawnRipple } from '../lib/store';
import { uwangService } from '../lib/uwangService';
import { C, Icon } from './Icons';

interface ExportViewProps {
  open: boolean;
  project: Project | undefined;
  tx: Transaction[];
  mats: MaterialItem[];
  mlog: MaterialTx[];
  workers: Worker[];
  pays: WorkerPayment[];
  reports: DailyReport[];
  exportVersion: number;
  onRefresh: () => Promise<void>;
  onClose: () => void;
  onNotify: (msg: string, bad?: boolean) => void;
}

const escapeHtml = (val: string | number | null | undefined): string =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const LOG_LABELS: Record<MaterialTx['type'], string> = {
  in: 'Masuk',
  out: 'Keluar',
  used: 'Terpakai',
};

export const ExportView: React.FC<ExportViewProps> = ({
  open,
  project,
  tx,
  mats,
  mlog,
  workers,
  pays,
  reports,
  exportVersion,
  onRefresh,
  onClose,
  onNotify,
}) => {
  const [refreshing, setRefreshing] = useState(false);
  const [downloadingCsv, setDownloadingCsv] = useState(false);
  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [downloadingJpeg, setDownloadingJpeg] = useState(false);
  const [downloadingBackup, setDownloadingBackup] = useState(false);

  useEffect(() => {
    if (!open || !project?.id) return;
    let cancelled = false;
    setRefreshing(true);
    void onRefresh().finally(() => {
      if (!cancelled) setRefreshing(false);
    });
    return () => {
      cancelled = true;
    };
  }, [open, project?.id, onRefresh]);

  if (!open || !project) return null;

  const sortedTx = [...tx].sort((a, b) => b.display_order - a.display_order);
  const sortedLogs = [...mlog].sort((a, b) => b.date.localeCompare(a.date));
  const sortedReports = [...reports].sort((a, b) => b.date.localeCompare(a.date));

  const inc = tx.filter((x) => x.type === 'income').reduce((a, x) => a + x.amount, 0);
  const exp = tx.filter((x) => x.type === 'expense').reduce((a, x) => a + x.amount, 0);
  const bal = inc - exp;
  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
      onNotify('Data export berhasil diperbarui');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui data export', true);
    } finally {
      setRefreshing(false);
    }
  };

  const handleDownloadCsv = async () => {
    setDownloadingCsv(true);
    try {
      const serverBlob = await uwangService.exportProject(project.id, 'csv');
      if (serverBlob instanceof Blob && serverBlob.size > 0) {
        triggerDownload(serverBlob, `rekap-${slug}.csv`);
        onNotify('Rekap CSV berhasil diunduh dari server');
        return;
      }
    } catch {
      // Fallback ke generasi CSV lokal dari data sinkronisasi terbaru
    } finally {
      setDownloadingCsv(false);
    }

    const headers = ['Tanggal', 'Jam', 'Tipe', 'Kategori', 'Pihak', 'Metode', 'Nominal', 'Catatan'];
    const rows = sortedTx.map((t) => [
      t.date,
      t.time,
      t.type === 'income' ? 'Dana Masuk' : 'Pengeluaran',
      t.category,
      t.party,
      t.method,
      String(t.amount),
      t.note,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');

    triggerDownload(
      new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' }),
      `rekap-${slug}.csv`,
    );
    onNotify('Rekap CSV berhasil diunduh');
  };

  const handleDownloadExcel = () => {
    setDownloadingExcel(true);
    try {
      const txRows = sortedTx
        .map(
          (t) => `<tr>
            <td>${escapeHtml(t.date)}</td>
            <td>${escapeHtml(t.time)}</td>
            <td>${escapeHtml(t.type === 'income' ? 'Dana Masuk' : 'Pengeluaran')}</td>
            <td>${escapeHtml(t.category)}</td>
            <td>${escapeHtml(t.party)}</td>
            <td>${escapeHtml(t.method)}</td>
            <td>${t.type === 'income' ? t.amount : -t.amount}</td>
            <td>${escapeHtml(t.note)}</td>
          </tr>`,
        )
        .join('');

      const logRows = sortedLogs
        .map(
          (l) => `<tr>
            <td>${escapeHtml(l.date)}</td>
            <td>${escapeHtml(LOG_LABELS[l.type])}</td>
            <td>${escapeHtml(l.name)}</td>
            <td>${l.qty}</td>
            <td>${escapeHtml(l.unit)}</td>
            <td>${escapeHtml(l.party)}</td>
            <td>${escapeHtml(l.note)}</td>
          </tr>`,
        )
        .join('');

      const html = `<!doctype html>
<html>
<head><meta charset="utf-8" /><title>Rekap ${escapeHtml(project.name)}</title></head>
<body>
  <h2>${escapeHtml(project.name)}</h2>
  <p>Budget: ${escapeHtml(rp(project.budget_amount))} | Dana Masuk: ${escapeHtml(rp(inc))} | Pengeluaran: ${escapeHtml(rp(exp))} | Sisa Saldo: ${escapeHtml(rp(bal))}</p>
  <h3>Transaksi (${sortedTx.length})</h3>
  <table border="1" cellspacing="0" cellpadding="4">
    <tr><th>Tanggal</th><th>Jam</th><th>Tipe</th><th>Kategori</th><th>Pihak</th><th>Metode</th><th>Nominal</th><th>Catatan</th></tr>
    ${txRows}
  </table>
  <h3>Mutasi Barang (${sortedLogs.length})</h3>
  <table border="1" cellspacing="0" cellpadding="4">
    <tr><th>Tanggal</th><th>Jenis</th><th>Material</th><th>Jumlah</th><th>Satuan</th><th>Pihak</th><th>Catatan</th></tr>
    ${logRows}
  </table>
</body>
</html>`;

      triggerDownload(
        new Blob([`\uFEFF${html}`], { type: 'application/vnd.ms-excel;charset=utf-8;' }),
        `rekap-${slug}.xls`,
      );
      onNotify('Rekap Excel berhasil diunduh');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat file Excel', true);
    } finally {
      setDownloadingExcel(false);
    }
  };

  const handleDownloadJpeg = () => {
    setDownloadingJpeg(true);
    try {
      const width = 1080;
      const visibleTx = sortedTx.slice(0, 18);
      const rowH = 38;
      const baseH = 340 + visibleTx.length * rowH + (visibleTx.length === 0 ? 48 : 0) + 70;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = baseH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas tidak tersedia di browser ini');

      ctx.fillStyle = '#f4f7fc';
      ctx.fillRect(0, 0, width, baseH);

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(40, 36, width - 80, baseH - 72);

      ctx.fillStyle = '#1f2b47';
      ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
      ctx.fillText(`UWANG · ${project.name}`, 76, 98);

      ctx.fillStyle = '#6b7694';
      ctx.font = '20px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        `Budget ${rp(project.budget_amount)} · Transaksi ${sortedTx.length} · Mutasi ${sortedLogs.length}`,
        76,
        132,
      );

      const summary = [
        { label: 'Dana Masuk', val: `+${rp(inc)}`, color: '#16a34a' },
        { label: 'Pengeluaran', val: `-${rp(exp)}`, color: '#e8435f' },
        { label: 'Sisa Saldo', val: rp(bal), color: '#2b59c3' },
      ];
      summary.forEach((item, idx) => {
        const x = 76 + idx * 316;
        ctx.fillStyle = '#f7f9fe';
        ctx.fillRect(x, 162, 296, 92);
        ctx.fillStyle = '#6b7694';
        ctx.font = '18px system-ui, -apple-system, sans-serif';
        ctx.fillText(item.label, x + 20, 196);
        ctx.fillStyle = item.color;
        ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
        ctx.fillText(item.val, x + 20, 234);
      });

      ctx.fillStyle = '#1f2b47';
      ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
      ctx.fillText('Ringkasan Transaksi Terbaru', 76, 304);

      if (visibleTx.length === 0) {
        ctx.fillStyle = '#6b7694';
        ctx.font = '20px system-ui, -apple-system, sans-serif';
        ctx.fillText('Belum ada transaksi.', 76, 348);
      } else {
        visibleTx.forEach((t, idx) => {
          const y = 342 + idx * rowH;
          ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#fafbff';
          ctx.fillRect(76, y - 24, width - 152, rowH);
          ctx.fillStyle = '#1f2b47';
          ctx.font = '18px system-ui, -apple-system, sans-serif';
          const left = `${t.date} · ${t.category}${t.party ? ` · ${t.party}` : ''}`.slice(0, 62);
          ctx.fillText(left, 90, y);
          ctx.fillStyle = t.type === 'income' ? '#16a34a' : '#e8435f';
          ctx.textAlign = 'right';
          ctx.fillText(`${t.type === 'income' ? '+' : '-'}${rp(t.amount)}`, width - 90, y);
          ctx.textAlign = 'left';
        });
      }

      canvas.toBlob(
        (blob) => {
          try {
            if (!blob) {
              onNotify('Gagal membuat file JPEG', true);
              return;
            }
            triggerDownload(blob, `rekap-${slug}.jpg`);
            onNotify('Rekap JPEG berhasil diunduh');
          } finally {
            setDownloadingJpeg(false);
          }
        },
        'image/jpeg',
        0.92,
      );
      return;
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat file JPEG', true);
      setDownloadingJpeg(false);
    }
  };

  const handleDownloadBackup = async () => {
    setDownloadingBackup(true);
    try {
      const data = await uwangService.downloadBackup(project.id);
      triggerDownload(
        new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
        `uwang-backup-${slug}.json`,
      );
      onNotify('Backup JSON berhasil diunduh');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh backup', true);
    } finally {
      setDownloadingBackup(false);
    }
  };

  const anyBusy =
    refreshing || downloadingCsv || downloadingExcel || downloadingJpeg || downloadingBackup;

  return (
    <div
      className="uwang-xp"
      role="dialog"
      aria-modal="true"
      aria-label="Export Rekap"
      data-export-version={exportVersion}
    >
      <div className="uwang-xph" style={{ flexWrap: 'wrap' }}>
        <button
          type="button"
          className="uwang-btn ghost sm"
          onPointerDown={spawnRipple}
          onClick={onClose}
        >
          Kembali
        </button>
        <b>Export Rekap</b>
        <span className="uwang-sp" />
        <button
          type="button"
          className="uwang-btn ghost sm"
          disabled={anyBusy}
          onPointerDown={spawnRipple}
          onClick={() => void handleManualRefresh()}
        >
          {refreshing ? 'Menyegarkan...' : 'Perbarui Data'}
        </button>
        <button
          type="button"
          className="uwang-btn ghost sm"
          disabled={anyBusy}
          onPointerDown={spawnRipple}
          onClick={() => void handleDownloadBackup()}
        >
          {downloadingBackup ? 'Menyiapkan...' : 'Backup JSON'}
        </button>
        <button
          type="button"
          className="uwang-btn ghost sm"
          disabled={refreshing}
          onPointerDown={spawnRipple}
          onClick={() => window.print()}
        >
          Cetak / PDF
        </button>
        <button
          type="button"
          className="uwang-btn ghost sm"
          disabled={anyBusy}
          onPointerDown={spawnRipple}
          onClick={handleDownloadJpeg}
        >
          {downloadingJpeg ? 'Memproses...' : 'Unduh JPEG'}
        </button>
        <button
          type="button"
          className="uwang-btn ghost sm"
          disabled={anyBusy}
          onPointerDown={spawnRipple}
          onClick={handleDownloadExcel}
        >
          {downloadingExcel ? 'Memproses...' : 'Unduh Excel'}
        </button>
        <button
          type="button"
          className="uwang-btn pri sm"
          disabled={anyBusy}
          onPointerDown={spawnRipple}
          onClick={() => void handleDownloadCsv()}
        >
          <Icon name="down" color="#fff" size={14} strokeWidth={2.2} />
          {downloadingCsv ? 'Mengunduh...' : 'Unduh CSV'}
        </button>
      </div>

      <div className="uwang-xpbox">
        <div key={exportVersion} className="uwang-xp-inner">
          <div className="uwang-card">
            <h3 className="uwang-sec">{project.name}</h3>
            <p style={{ marginBottom: 12 }}>
              <small>
                Ringkasan Kas Proyek · Budget {rp(project.budget_amount)}
                {refreshing ? ' · Menyinkronkan data terbaru...' : ''}
              </small>
            </p>
            <div className="uwang-li">
              <span className="uwang-li-main">Dana Masuk</span>
              <span className="uwang-amt inc">+{rp(inc)}</span>
            </div>
            <div className="uwang-li">
              <span className="uwang-li-main">Pengeluaran</span>
              <span className="uwang-amt exp">-{rp(exp)}</span>
            </div>
            <div className="uwang-li">
              <span className="uwang-li-main">Sisa Saldo</span>
              <span className="uwang-amt">{rp(bal)}</span>
            </div>
          </div>

          <div className="uwang-card">
            <h3 className="uwang-sec">Riwayat Transaksi ({sortedTx.length})</h3>
            {sortedTx.length > 0 ? (
              sortedTx.map((t) => {
                const color = t.type === 'income' ? C.g : isWageCategory(t.category) ? C.b : C.r;
                return (
                  <div key={t.id} className="uwang-li">
                    <span className="uwang-sq" style={{ background: `${color}22` }}>
                      <Icon
                        name={t.type === 'income' ? 'down' : isWageCategory(t.category) ? 'users' : 'up'}
                        color={color}
                        size={18}
                      />
                    </span>
                    <div className="uwang-li-main">
                      <b style={{ fontWeight: 500 }}>{t.category}</b>
                      {t.party ? ` · ${t.party}` : ''}
                      <br />
                      <small>
                        {t.date} {t.time} · {t.method}
                        {t.note ? ` · ${t.note}` : ''}
                      </small>
                    </div>
                    <span className={`uwang-amt ${t.type === 'income' ? 'inc' : 'exp'}`}>
                      {t.type === 'income' ? '+' : '-'}
                      {rp(t.amount)}
                    </span>
                  </div>
                );
              })
            ) : (
              <small>Belum ada transaksi.</small>
            )}
          </div>

          <div className="uwang-r2" style={{ marginBottom: 0 }}>
            <div className="uwang-card">
              <h3 className="uwang-sec">Stok Material ({mats.length})</h3>
              {mats.length > 0 ? (
                mats.map((m) => (
                  <div key={m.id} className="uwang-li">
                    <div className="uwang-li-main">
                      <b style={{ fontWeight: 500 }}>{m.name}</b>
                      <br />
                      <small>{m.category || '-'} · Min {m.minimum_stock} {m.unit}</small>
                    </div>
                    <span className={`uwang-badge ${m.stock <= m.minimum_stock ? 'bad' : 'ok'}`}>
                      {m.stock} {m.unit}
                    </span>
                  </div>
                ))
              ) : (
                <small>Belum ada material.</small>
              )}
            </div>

            <div className="uwang-card">
              <h3 className="uwang-sec">Pekerja ({workers.length})</h3>
              {workers.length > 0 ? (
                workers.map((w) => {
                  const totalPaid = pays
                    .filter((p) => p.worker_id === w.id)
                    .reduce((a, p) => a + p.amount, 0);
                  return (
                    <div key={w.id} className="uwang-li">
                      <div className="uwang-li-main">
                        <b style={{ fontWeight: 500 }}>{w.name}</b>
                        <br />
                        <small>{w.role || '-'} · Upah {rp(w.wage)}/minggu</small>
                      </div>
                      <span className="uwang-amt">{rp(totalPaid)}</span>
                    </div>
                  );
                })
              ) : (
                <small>Belum ada pekerja.</small>
              )}
            </div>
          </div>

          <div className="uwang-card">
            <h3 className="uwang-sec">Mutasi Barang ({sortedLogs.length})</h3>
            {sortedLogs.length > 0 ? (
              sortedLogs.map((l) => (
                <div key={l.id} className="uwang-li">
                  <span
                    className={`uwang-badge ${l.type === 'in' ? 'ok' : l.type === 'out' ? 'warn' : ''}`}
                  >
                    {LOG_LABELS[l.type]}
                  </span>
                  <div className="uwang-li-main">
                    <b style={{ fontWeight: 500 }}>{l.name}</b> · {l.qty} {l.unit}
                    <br />
                    <small>
                      {l.date} {l.party ? `· ${l.party}` : ''} {l.note ? `· ${l.note}` : ''}
                    </small>
                  </div>
                </div>
              ))
            ) : (
              <small>Belum ada mutasi barang.</small>
            )}
          </div>

          <div className="uwang-card">
            <h3 className="uwang-sec">Laporan Harian ({sortedReports.length})</h3>
            {sortedReports.length > 0 ? (
              sortedReports.map((r) => (
                <div key={r.id} className="uwang-li">
                  <div className="uwang-li-main">
                    <b style={{ fontWeight: 500 }}>{r.date}</b> · {r.weather || '-'} · {r.crew || 0} tukang
                    {r.work && (
                      <>
                        <br />
                        <small>{r.work}</small>
                      </>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <small>Belum ada laporan harian.</small>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
