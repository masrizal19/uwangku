import React, { useState } from 'react';
import { DailyReport, MaterialItem, Project, Transaction, Worker, WorkerPayment } from '../types';
import { rp, spawnRipple } from '../lib/store';
import { uwangService } from '../lib/uwangService';
import { C, Icon } from './Icons';

interface ExportViewProps {
  open: boolean;
  project: Project | undefined;
  tx: Transaction[];
  mats: MaterialItem[];
  workers: Worker[];
  pays: WorkerPayment[];
  reports: DailyReport[];
  onClose: () => void;
  onNotify: (msg: string, bad?: boolean) => void;
}

export const ExportView: React.FC<ExportViewProps> = ({
  open,
  project,
  tx,
  mats,
  workers,
  pays,
  reports,
  onClose,
  onNotify,
}) => {
  const [downloadingCsv, setDownloadingCsv] = useState(false);
  const [downloadingBackup, setDownloadingBackup] = useState(false);

  if (!open || !project) return null;

  const inc = tx.filter((x) => x.type === 'income').reduce((a, x) => a + x.amount, 0);
  const exp = tx.filter((x) => x.type === 'expense').reduce((a, x) => a + x.amount, 0);
  const bal = inc - exp;

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadCsv = async () => {
    setDownloadingCsv(true);
    const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    try {
      const serverBlob = await uwangService.exportProject(project.id, 'csv');
      if (serverBlob instanceof Blob && serverBlob.size > 0) {
        triggerDownload(serverBlob, `rekap-${slug}.csv`);
        onNotify('Rekap CSV berhasil diunduh dari server');
        return;
      }
    } catch {
      // Fallback ke generasi CSV lokal dari data sinkronisasi
    } finally {
      setDownloadingCsv(false);
    }

    const headers = ['Tanggal', 'Jam', 'Tipe', 'Kategori', 'Pihak', 'Metode', 'Nominal', 'Catatan'];
    const rows = [...tx]
      .sort((a, b) => b.display_order - a.display_order)
      .map((t) => [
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

    triggerDownload(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' }), `rekap-${slug}.csv`);
    onNotify('Rekap CSV berhasil diunduh');
  };

  const handleDownloadBackup = async () => {
    setDownloadingBackup(true);
    try {
      const data = await uwangService.downloadBackup(project.id);
      const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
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

  return (
    <div className="uwang-xp" role="dialog" aria-modal="true" aria-label="Export Rekap">
      <div className="uwang-xph">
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
          disabled={downloadingBackup}
          onPointerDown={spawnRipple}
          onClick={() => void handleDownloadBackup()}
        >
          {downloadingBackup ? 'Menyiapkan...' : 'Backup JSON'}
        </button>
        <button
          type="button"
          className="uwang-btn ghost sm"
          onPointerDown={spawnRipple}
          onClick={() => window.print()}
        >
          Cetak
        </button>
        <button
          type="button"
          className="uwang-btn pri sm"
          disabled={downloadingCsv}
          onPointerDown={spawnRipple}
          onClick={() => void handleDownloadCsv()}
        >
          <Icon name="down" color="#fff" size={14} strokeWidth={2.2} />
          {downloadingCsv ? 'Mengunduh...' : 'Unduh CSV'}
        </button>
      </div>

      <div className="uwang-xpbox">
        <div className="uwang-xp-inner">
          <div className="uwang-card">
            <h3 className="uwang-sec">{project.name}</h3>
            <p style={{ marginBottom: 12 }}>
              <small>Ringkasan Kas Proyek · Budget {rp(project.budget_amount)}</small>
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
            <h3 className="uwang-sec">Riwayat Transaksi ({tx.length})</h3>
            {tx.length > 0 ? (
              [...tx]
                .sort((a, b) => b.display_order - a.display_order)
                .map((t) => {
                  const color = t.type === 'income' ? C.g : t.category === 'Upah Tukang' ? C.b : C.r;
                  return (
                    <div key={t.id} className="uwang-li">
                      <span className="uwang-sq" style={{ background: `${color}22` }}>
                        <Icon
                          name={t.type === 'income' ? 'down' : t.category === 'Upah Tukang' ? 'users' : 'up'}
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
            <h3 className="uwang-sec">Laporan Harian ({reports.length})</h3>
            {reports.length > 0 ? (
              [...reports]
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((r) => (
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
