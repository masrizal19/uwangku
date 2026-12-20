import React from 'react';
import { FinanceFilter, FormKind, Project, Transaction, WorkerPayment } from '../types';
import { rp, spawnRipple } from '../lib/store';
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
  if (!project) return <EmptyProjectCard onCreateProject={() => onOpenForm('project')} />;

  const q = searchQuery.toLowerCase();
  const filtered = [...tx]
    .filter(
      (t) =>
        (filter === 'all' || (filter === 'wage' ? t.category === 'Upah Tukang' : t.type === filter)) &&
        (!q || `${t.category} ${t.party} ${t.note}`.toLowerCase().includes(q)),
    )
    .sort((a, b) => b.display_order - a.display_order);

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

      <div className="uwang-card" style={{ ['--i' as string]: 1 }}>
        {filtered.length > 0 ? (
          filtered.map((t) => {
            const color = t.type === 'income' ? C.g : t.category === 'Upah Tukang' ? C.b : C.r;
            const linkedPay = pays.find((p) => p.id === t.reference_id);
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
    </>
  );
};
