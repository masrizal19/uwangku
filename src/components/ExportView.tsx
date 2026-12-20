import React, { useEffect, useState } from 'react';
import {
  DailyReport,
  FormKind,
  MaterialItem,
  MaterialTx,
  Project,
  Transaction,
  Worker,
  WorkerPayment,
} from '../types';
import { spawnRipple } from '../lib/store';
import { RekapKeuanganView } from './RekapKeuanganView';
import { Icon } from './Icons';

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
  onOpenForm: (kind: FormKind, arg?: string) => void;
  onClose: () => void;
  onNotify: (msg: string, bad?: boolean) => void;
}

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
  onOpenForm,
  onClose,
  onNotify,
}) => {
  const [refreshing, setRefreshing] = useState(false);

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

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
      onNotify('Data rekap berhasil diperbarui');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui data rekap', true);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="uwang-xp" role="dialog" aria-modal="true" aria-label="Rekap & Export">
      <div className="uwang-xph">
        <button
          type="button"
          className="uwang-btn ghost sm"
          onPointerDown={spawnRipple}
          onClick={onClose}
        >
          <Icon name="arrow" size={14} strokeWidth={2.2} />
          Kembali
        </button>
        <b>Rekap & Export</b>
        <span className="uwang-sp" />
        <button
          type="button"
          className="uwang-btn ghost sm"
          disabled={refreshing}
          onPointerDown={spawnRipple}
          onClick={() => void handleManualRefresh()}
        >
          {refreshing ? 'Menyinkronkan...' : 'Refresh Data'}
        </button>
      </div>

      <div className="uwang-xpbox">
        <div className="uwang-xp-inner" style={{ maxWidth: 1180 }}>
          <RekapKeuanganView
            project={project}
            tx={tx}
            mats={mats}
            mlog={mlog}
            workers={workers}
            pays={pays}
            reports={reports}
            exportVersion={exportVersion}
            onRefresh={onRefresh}
            onOpenForm={onOpenForm}
            onNotify={onNotify}
          />
        </div>
      </div>
    </div>
  );
};
