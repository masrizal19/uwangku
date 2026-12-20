import React, { useEffect, useState } from 'react';
import {
  DailyReport,
  FormKind,
  IconName,
  NotifItem,
  PageKey,
  Project,
  Transaction,
  User,
  Worker,
  WorkerPayment,
} from '../types';
import { rp, spawnRipple, today, weekKey } from '../lib/store';
import { AnimatedAmount } from './AnimatedAmount';
import { EmptyProjectCard } from './EmptyProjectCard';
import { C, HeroArt, Icon } from './Icons';

interface DashboardPageProps {
  user: User;
  project: Project | undefined;
  tx: Transaction[];
  workers: Worker[];
  pays: WorkerPayment[];
  reports: DailyReport[];
  notifs: NotifItem[];
  onNavigate: (page: PageKey) => void;
  onOpenForm: (kind: FormKind, arg?: string) => void;
}

export const getWorkerWeeklyStatus = (
  w: Worker,
  pays: WorkerPayment[],
): { paid: number; s: 'LUNAS' | 'SEBAGIAN' | 'BELUM' } => {
  const wk = weekKey();
  const paid = pays
    .filter((p) => p.worker_id === w.id && p.week === wk)
    .reduce((a, p) => a + p.amount, 0);
  const s = paid >= w.wage && w.wage > 0 ? 'LUNAS' : paid > 0 ? 'SEBAGIAN' : 'BELUM';
  return { paid, s };
};

export const DashboardPage: React.FC<DashboardPageProps> = ({
  user,
  project,
  tx,
  workers,
  pays,
  reports,
  notifs,
  onNavigate,
  onOpenForm,
}) => {
  const [barWidth, setBarWidth] = useState(0);

  const inc = tx.filter((x) => x.type === 'income').reduce((a, x) => a + x.amount, 0);
  const exp = tx.filter((x) => x.type === 'expense').reduce((a, x) => a + x.amount, 0);
  const bal = inc - exp;
  const pct = project && project.budget_amount > 0 ? (exp / project.budget_amount) * 100 : 0;

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setBarWidth(Math.min(100, pct));
      });
    });
    return () => cancelAnimationFrame(id);
  }, [pct]);

  if (!project) {
    return <EmptyProjectCard onCreateProject={() => onOpenForm('project')} />;
  }

  const hasTodayReport = reports.some((r) => r.date === today());
  const unpaidWorkers = workers.filter((w) => getWorkerWeeklyStatus(w, pays).s !== 'LUNAS');

  const displayNotifs: NotifItem[] =
    notifs.length > 0
      ? notifs.slice(0, 4)
      : [
          {
            color: C.g,
            icon: 'info',
            text: 'Semua aman, tidak ada peringatan',
            action: () => onNavigate('home'),
          },
        ];

  const stats: {
    i: number;
    icon: IconName;
    color: string;
    label: React.ReactNode;
    key: string;
    value: number;
    isPct?: boolean;
  }[] = [
    { i: 1, icon: 'wallet', color: C.r, label: <>Total Dana<br />Masuk</>, key: 'inc', value: inc },
    { i: 2, icon: 'list', color: C.b, label: <>Total<br />Pengeluaran</>, key: 'exp', value: exp },
    { i: 3, icon: 'cal', color: C.y, label: <>Sisa<br />Saldo</>, key: 'bal', value: bal },
    { i: 4, icon: 'chart', color: C.g, label: <>Progress<br />Budget</>, key: 'pct', value: pct, isPct: true },
  ];

  const tiles: { kind: FormKind; icon: IconName; color: string; label: string }[] = [
    { kind: 'income', icon: 'down', color: C.g, label: 'Dana Masuk' },
    { kind: 'expense', icon: 'up', color: C.r, label: 'Pengeluaran' },
    { kind: 'min', icon: 'box', color: C.b, label: 'Barang Masuk' },
    { kind: 'mout', icon: 'out', color: C.y, label: 'Barang Keluar' },
    { kind: 'mused', icon: 'tool', color: C.r, label: 'Barang Terpakai' },
    { kind: 'wage', icon: 'wallet', color: C.g, label: 'Bayar Upah' },
    { kind: 'report', icon: 'list', color: C.b, label: 'Laporan Harian' },
    { kind: 'worker', icon: 'uplus', color: C.y, label: 'Tambah Pekerja' },
    { kind: 'project', icon: 'folder', color: C.r, label: 'Proyek Baru' },
  ];

  const firstName = (user.display_name || 'Admin').split(' ')[0];

  return (
    <>
      <div className="uwang-g1">
        <div className="uwang-card uwang-hero" style={{ ['--i' as string]: 0 }}>
          <div className="uwang-hero-content">
            <h1>Hai, {firstName}!</h1>
            <p>Apa yang kita kerjakan hari ini?</p>
            <div className="uwang-lk">
              <button type="button" onClick={() => onOpenForm('report')}>
                <Icon name="arrow" color={C.b} size={18} strokeWidth={1.7} />
                Laporan Harian
              </button>
              <button type="button" onClick={() => onNavigate('fin')}>
                <Icon name="arrow" color={C.y} size={18} strokeWidth={1.7} />
                Kelola Keuangan
              </button>
              <button type="button" className="u" onClick={() => onNavigate('wrk')}>
                <Icon name="arrow" color={C.r} size={18} strokeWidth={1.7} />
                Kelola Pekerja
              </button>
              <button type="button" onClick={() => onNavigate('prj')}>
                <Icon name="arrow" color={C.b} size={18} strokeWidth={1.7} />
                Kelola Proyek
              </button>
            </div>
          </div>
          <HeroArt />
        </div>

        <div>
          <div className="uwang-nh">
            <Icon name="bell" color="#6b7694" size={18} />
            <span>Notifikasi</span>
            <button type="button" onClick={() => onNavigate('fin')}>
              Lihat semua
            </button>
          </div>
          {displayNotifs.map((n, idx) => (
            <button
              key={`${n.text}-${idx}`}
              type="button"
              className="uwang-nt"
              style={{ ['--i' as string]: idx + 1 }}
              onClick={n.action}
            >
              <span className="uwang-sq" style={{ background: n.color }}>
                <Icon name={n.icon} color="#fff" size={18} strokeWidth={2} />
              </span>
              <span>{n.text}</span>
              <span className="uwang-cv">
                <Icon name="right" size={12} strokeWidth={2.4} />
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="uwang-stats">
        {stats.map((st) => (
          <div key={st.key} className="uwang-card uwang-st" style={{ ['--i' as string]: st.i }}>
            <div className="t2">
              <Icon name={st.icon} color={st.color} size={34} strokeWidth={1.7} />
              <button
                type="button"
                className="uwang-dots"
                aria-label="Lihat detail"
                onClick={() => onNavigate('fin')}
              >
                <Icon name="dots" size={18} />
              </button>
            </div>
            <p>{st.label}</p>
            {st.isPct ? (
              <b className="tabular-nums">{pct.toFixed(1)}%</b>
            ) : (
              <AnimatedAmount value={st.value} cacheKey={`${project.id}_${st.key}`} />
            )}
          </div>
        ))}
      </div>

      <div className="uwang-r2">
        <div className="uwang-card" style={{ ['--i' as string]: 5 }}>
          <h3 className="uwang-sec">Progress Budget</h3>
          <div className="uwang-bar-w">
            <i
              className={`uwang-bar ${pct >= 80 ? 'hot' : ''}`}
              style={{ width: `${barWidth}%` }}
            />
          </div>
          <small className="tabular-nums">
            {rp(exp)} terpakai ·{' '}
            {project.budget_amount > 0
              ? `sisa ${rp(project.budget_amount - exp)}`
              : 'budget belum diisi'}
          </small>
          <div className="uwang-li" style={{ marginTop: 14, border: 0, paddingBottom: 0 }}>
            <span>Laporan harian hari ini</span>
            <span className="uwang-sp" />
            <span className={`uwang-badge ${hasTodayReport ? 'ok' : 'bad'}`}>
              {hasTodayReport ? 'Sudah Dibuat' : 'Belum Dibuat'}
            </span>
          </div>
        </div>

        <div className="uwang-card" style={{ ['--i' as string]: 6 }}>
          <h3 className="uwang-sec">Upah belum lunas minggu ini</h3>
          {unpaidWorkers.length > 0 ? (
            unpaidWorkers.map((w) => {
              const x = getWorkerWeeklyStatus(w, pays);
              return (
                <div key={w.id} className="uwang-li">
                  <div className="uwang-li-main">
                    {w.name}
                    <br />
                    <small className="tabular-nums">
                      {rp(x.paid)} / {rp(w.wage)}
                    </small>
                  </div>
                  <span className={`uwang-badge ${x.s === 'SEBAGIAN' ? 'warn' : 'bad'}`}>
                    {x.s}
                  </span>
                </div>
              );
            })
          ) : (
            <small>Semua pekerja sudah lunas.</small>
          )}
        </div>
      </div>

      <h3 className="uwang-sec">Aksi Cepat Lapangan</h3>
      <div className="uwang-tiles">
        {tiles.map((t, idx) => (
          <button
            key={t.kind}
            type="button"
            className="uwang-tile"
            style={{ ['--i' as string]: idx + 7 }}
            onPointerDown={spawnRipple}
            onClick={() => onOpenForm(t.kind)}
          >
            <Icon name={t.icon} color={t.color} size={30} strokeWidth={1.7} />
            {t.label}
          </button>
        ))}
      </div>
    </>
  );
};
