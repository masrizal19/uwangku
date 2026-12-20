import React from 'react';
import { IconName, PageKey, Project, User } from '../types';
import { spawnRipple } from '../lib/store';
import { BrandLogo, C, Icon } from './Icons';

const NAV_ITEMS: { key: PageKey; icon: IconName; label: string }[] = [
  { key: 'home', icon: 'grid', label: 'Beranda' },
  { key: 'fin', icon: 'wallet', label: 'Keuangan' },
  { key: 'mat', icon: 'box', label: 'Material' },
  { key: 'wrk', icon: 'users', label: 'Pekerja' },
  { key: 'rep', icon: 'list', label: 'Laporan' },
  { key: 'rekap', icon: 'chart', label: 'Rekap & Export' },
  { key: 'prj', icon: 'folder', label: 'Proyek' },
];

const PAGE_TITLES: Record<PageKey, string> = {
  home: 'Dashboard',
  fin: 'Keuangan',
  mat: 'Material',
  wrk: 'Pekerja',
  rep: 'Laporan Harian',
  rekap: 'Rekap & Export',
  prj: 'Proyek Saya',
};

interface AppShellProps {
  user: User;
  page: PageKey;
  projects: Project[];
  activePid: string | null;
  searchQuery: string;
  notifCount: number;
  loading: boolean;
  error: string | null;
  animKey: number;
  onNavigate: (page: PageKey) => void;
  onSearch: (q: string) => void;
  onSelectProject: (pid: string) => void;
  onOpenSettings: () => void;
  onOpenNotifications: () => void;
  onOpenExport: () => void;
  onOpenMutasi: () => void;
  onCreateProject: () => void;
  onReload: () => void;
  onProjectInfo: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  user,
  page,
  projects,
  activePid,
  searchQuery,
  notifCount,
  loading,
  error,
  animKey,
  onNavigate,
  onSearch,
  onSelectProject,
  onOpenSettings,
  onOpenNotifications,
  onOpenExport,
  onOpenMutasi,
  onCreateProject,
  onReload,
  onProjectInfo,
  children,
}) => {
  const dateLabel = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="uwang-app">
      <nav className="uwang-nav" aria-label="Navigasi Utama">
        <BrandLogo />
        {NAV_ITEMS.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`uwang-nav-btn ${page === item.key ? 'on' : ''}`}
            title={item.label}
            aria-label={item.label}
            aria-current={page === item.key ? 'page' : undefined}
            onPointerDown={spawnRipple}
            onClick={() => onNavigate(item.key)}
          >
            <Icon name={item.icon} size={22} />
          </button>
        ))}
        <button
          type="button"
          className="uwang-nav-btn gear"
          title="Pengaturan"
          aria-label="Pengaturan"
          onPointerDown={spawnRipple}
          onClick={onOpenSettings}
        >
          <Icon name="gear" size={22} />
        </button>
      </nav>

      <div className="uwang-main">
        <header className="uwang-top">
          <label className="uwang-sb">
            <Icon name="search" color="#8a93ad" size={15} />
            <input
              type="search"
              placeholder="Cari transaksi..."
              value={searchQuery}
              onChange={(e) => onSearch(e.target.value)}
            />
          </label>

          <div className="uwang-dt">
            <span className={`uwang-live ${loading ? 'sync' : ''}`} />
            <Icon name="cal" color="#6b7694" size={15} />
            <span>{dateLabel}</span>
            <Icon name="chev" color="#8a93ad" size={13} strokeWidth={2.2} />
          </div>

          <span className="uwang-sp" />

          <button
            type="button"
            className="uwang-ib"
            aria-label="Pesan"
            onPointerDown={spawnRipple}
            onClick={() => onNavigate('home')}
          >
            <Icon name="chat" size={19} />
          </button>

          <button
            type="button"
            className="uwang-ib"
            aria-label="Notifikasi"
            onPointerDown={spawnRipple}
            onClick={onOpenNotifications}
          >
            <Icon name="bell" size={19} />
            {notifCount > 0 && <span className="uwang-bdg">{notifCount > 99 ? '99+' : notifCount}</span>}
          </button>

          <button type="button" className="uwang-us" onClick={onOpenSettings}>
            <span className="uwang-av">{(user.display_name || 'A')[0].toUpperCase()}</span>
            <div className="uwang-us-info">
              <b>{user.display_name}</b>
              <small>{user.role_title || 'Pengawas lapangan'}</small>
            </div>
            <Icon
              name="chev"
              color="#8a93ad"
              size={13}
              strokeWidth={2.2}
              className="uwang-us-chev"
            />
          </button>
        </header>

        <div className="uwang-hd">
          <h1>{PAGE_TITLES[page]}</h1>
          <div className="uwang-hr">
            <div className="uwang-proj-pick">
              <select
                className="uwang-sel"
                aria-label="Proyek Aktif"
                value={activePid || ''}
                onChange={(e) => {
                  if (e.target.value) onSelectProject(e.target.value);
                }}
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

              <button
                type="button"
                className="uwang-inf"
                title="Info Proyek"
                aria-label="Info Proyek"
                onClick={onProjectInfo}
              >
                <Icon name="info" size={14} strokeWidth={2} />
              </button>
            </div>

            <button
              type="button"
              className="uwang-btn ghost"
              onPointerDown={spawnRipple}
              onClick={onOpenMutasi}
            >
              <Icon name="search" size={15} strokeWidth={2} />
              Baca Mutasi
            </button>

            <button
              type="button"
              className="uwang-btn ghost"
              onPointerDown={spawnRipple}
              onClick={onOpenExport}
            >
              <Icon name="down" size={15} strokeWidth={2} />
              Export
            </button>

            <button
              type="button"
              className="uwang-btn pri"
              onPointerDown={spawnRipple}
              onClick={onCreateProject}
            >
              <Icon name="plus" color="#fff" size={15} strokeWidth={2.2} />
              Buat Baru
            </button>
          </div>
        </div>

        {error && (
          <div className="uwang-card uwang-errc" role="alert">
            <Icon name="warn" color={C.r} size={20} />
            <span>{error}</span>
            <span className="uwang-sp" />
            <button
              type="button"
              className="uwang-btn pri sm"
              onPointerDown={spawnRipple}
              onClick={onReload}
            >
              Muat Ulang Proyek
            </button>
          </div>
        )}

        <section key={animKey} className="uwang-in">
          {children}
        </section>
      </div>
    </div>
  );
};
