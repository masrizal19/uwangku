import React, { useState } from 'react';
import { FinanceFilter, FormKind, Project, Transaction, WorkerPayment } from '../types';
import { rp, spawnRipple } from '../lib/store';
import { resolveSafeMediaUrl } from '../lib/uwangApi';
import { uwangService } from '../lib/uwangService';
import { EmptyProjectCard } from './EmptyProjectCard';
import { C, Icon } from './Icons';

interface FinancePageProps {
  project: Project | undefined;
  tx: Transaction[];
  pays: WorkerPayment[];
  filter: FinanceFilter;
  searchQuery: string;
  onFilterChange: (f: FinanceFilter) => void;
  onOpenForm: (kind: FormKind, arg?: string) => void;
  onDeleteTx: (t: Transaction) => void;
}

const CHIPS: { key: FinanceFilter; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'income', label: 'Dana Masuk' },
  { key: 'expense', label: 'Pengeluaran' },
  { key: 'wage', label: 'Upah Tukang' },
];

export const FinancePage: React.FC<FinancePageProps> = ({
  project,
  tx,
  pays,
  filter,
  searchQuery,
  onFilterChange,
  onOpenForm,
  onDeleteTx,
}) => {
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [previewTitle, setPreviewTitle] = useState<string>('');
  const [loadingReceiptId, setLoadingReceiptId] = useState<string | null>(null);
  const [receiptError, setReceiptError] = useState<string>('');

  if (!project) return <EmptyProjectCard onCreateProject={() => onOpenForm('project')} />;

  const q = searchQuery.toLowerCase();
  const filtered = [...tx]
    .filter(
      (t) =>
        (filter === 'all' || (filter === 'wage' ? t.category === 'Upah Tukang' : t.type === filter)) &&
        (!q || `${t.category} ${t.party} ${t.note}`.toLowerCase().includes(q)),
    )
    .sort((a, b) => b.display_order - a.display_order);

  const handleViewReceipt = async (t: Transaction) => {
    setReceiptError('');
    const direct = resolveSafeMediaUrl(t.receipt_url);
    if (direct) {
      setPreviewTitle(`${t.category}${t.party ? ` · ${t.party}` : ''}`);
      setPreviewUrl(direct);
      return;
    }

    setLoadingReceiptId(t.id);
    try {
      const rec = await uwangService.getReceipt(t.id);
      if (rec?.url) {
        setPreviewTitle(`${t.category}${t.party ? ` · ${t.party}` : ''}`);
        setPreviewUrl(rec.url);
      } else {
        setReceiptError('Resi/nota belum tersedia untuk transaksi ini.');
      }
    } catch (err) {
      setReceiptError(err instanceof Error ? err.message : 'Gagal memuat resi');
    } finally {
      setLoadingReceiptId(null);
    }
  };

  return (
    <>
      <div className="uwang-chips">
        {CHIPS.map((c) => (
          <button
            key={c.key}
            type="button"
            className={`uwang-chip ${filter === c.key ? 'on' : ''}`}
            onPointerDown={spawnRipple}
            onClick={() => onFilterChange(c.key)}
          >
            {c.label}
          </button>
        ))}
      </div>

      {receiptError && (
        <div className="uwang-card uwang-errc" role="alert">
          <Icon name="warn" color={C.r} size={18} />
          <span>{receiptError}</span>
          <span className="uwang-sp" />
          <button
            type="button"
            className="uwang-btn ghost sm"
            onClick={() => setReceiptError('')}
          >
            Tutup
          </button>
        </div>
      )}

      <div className="uwang-card" style={{ ['--i' as string]: 1 }}>
        {filtered.length > 0 ? (
          filtered.map((t) => {
            const color = t.type === 'income' ? C.g : t.category === 'Upah Tukang' ? C.b : C.r;
            const linkedPay = pays.find((p) => p.id === t.reference_id);
            const hasReceipt = Boolean(t.receipt_url || t.receipt_id);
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
                {hasReceipt && (
                  <button
                    type="button"
                    className="uwang-btn ghost sm"
                    disabled={loadingReceiptId === t.id}
                    onPointerDown={spawnRipple}
                    onClick={() => void handleViewReceipt(t)}
                  >
                    {loadingReceiptId === t.id ? '...' : 'Resi'}
                  </button>
                )}
                <button
                  type="button"
                  className="uwang-btn ghost sm"
                  aria-label="Edit"
                  onPointerDown={spawnRipple}
                  onClick={() =>
                    linkedPay
                      ? onOpenForm('editpay', linkedPay.id)
                      : onOpenForm('edittx', t.id)
                  }
                >
                  <Icon name="edit" size={15} />
                </button>
                <button
                  type="button"
                  className="uwang-btn ghost sm"
                  aria-label="Hapus"
                  onPointerDown={spawnRipple}
                  onClick={() => onDeleteTx(t)}
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            );
          })
        ) : (
          <small>Tidak ada transaksi.</small>
        )}
      </div>

      {previewUrl && (
        <div
          className="uwang-sheet"
          role="dialog"
          aria-modal="true"
          aria-label={`Resi ${previewTitle}`}
        >
          <div className="uwang-bd" onClick={() => setPreviewUrl('')} />
          <div className="uwang-pn">
            <div className="uwang-grab" />
            <h3>Resi / Nota · {previewTitle}</h3>
            <div style={{ margin: '12px 0 16px', textAlign: 'center' }}>
              <img
                src={previewUrl}
                alt={`Resi ${previewTitle}`}
                loading="lazy"
                decoding="async"
                style={{
                  maxWidth: '100%',
                  maxHeight: '60vh',
                  borderRadius: 12,
                  border: '1px solid var(--line)',
                  objectFit: 'contain',
                }}
              />
            </div>
            <div className="uwang-row-end">
              <button
                type="button"
                className="uwang-btn ghost"
                onPointerDown={spawnRipple}
                onClick={() => setPreviewUrl('')}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
