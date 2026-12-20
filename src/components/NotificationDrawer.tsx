import React, { useEffect, useMemo } from 'react';
import { NotificationGroup, ServerNotificationItem } from '../types';
import { NOTIFICATION_GROUPS } from '../lib/notifications';
import { rp, spawnRipple } from '../lib/store';
import { Icon } from './Icons';

interface NotificationDrawerProps {
  open: boolean;
  projectName?: string;
  items: ServerNotificationItem[];
  readIds: Set<string>;
  loading: boolean;
  source: 'server' | 'fallback';
  error?: string;
  onClose: () => void;
  onRefresh: () => void;
  onMarkAllRead: () => void;
  onSelectItem: (item: ServerNotificationItem) => void;
}

const GROUP_ICONS: Record<NotificationGroup, 'down' | 'up' | 'users' | 'wallet'> = {
  income: 'down',
  payment: 'up',
  wage: 'users',
  wallet: 'wallet',
};

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  open,
  projectName,
  items,
  readIds,
  loading,
  source,
  error,
  onClose,
  onRefresh,
  onMarkAllRead,
  onSelectItem,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const unreadCount = useMemo(
    () => items.filter((item) => !readIds.has(item.id)).length,
    [items, readIds],
  );

  const grouped = useMemo(() => {
    const map: Record<NotificationGroup, ServerNotificationItem[]> = {
      income: [],
      payment: [],
      wage: [],
      wallet: [],
    };
    items.forEach((item) => {
      map[item.group].push(item);
    });
    return map;
  }, [items]);

  if (!open) return null;

  return (
    <div
      className="uwang-notif-layer"
      role="dialog"
      aria-modal="true"
      aria-label="Panel Notifikasi Proyek"
    >
      <div className="uwang-bd" onClick={onClose} />
      <aside className="uwang-notif-panel">
        <div className="uwang-grab uwang-notif-grab" />

        <div className="uwang-notif-head">
          <div className="uwang-notif-title">
            <div className="uwang-notif-title-row">
              <h3>Notifikasi</h3>
              {unreadCount > 0 && (
                <span className="uwang-badge warn">{unreadCount} baru</span>
              )}
            </div>
            <small>{projectName || 'Proyek aktif'}</small>
          </div>

          <button
            type="button"
            className="uwang-ib"
            aria-label="Muat ulang notifikasi"
            title="Muat ulang"
            disabled={loading}
            onClick={onRefresh}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={loading ? 'uwang-spin' : undefined}
            >
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <polyline points="21 3 21 9 15 9" />
            </svg>
          </button>

          <button
            type="button"
            className="uwang-ib"
            aria-label="Tutup notifikasi"
            onClick={onClose}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="uwang-notif-bar">
          <span className="uwang-notif-sub">
            {source === 'server'
              ? 'Tersinkron dengan server'
              : error
                ? 'Mode cadangan lokal (offline)'
                : 'Ringkasan lokal proyek aktif'}
          </span>
          <button
            type="button"
            className="uwang-btn ghost sm"
            disabled={items.length === 0 || unreadCount === 0}
            onPointerDown={spawnRipple}
            onClick={onMarkAllRead}
          >
            Tandai dibaca
          </button>
        </div>

        <div className="uwang-notif-body">
          {loading && items.length === 0 ? (
            <div className="uwang-notif-empty">
              <small>Memuat notifikasi proyek...</small>
            </div>
          ) : items.length === 0 ? (
            <div className="uwang-notif-empty">
              <Icon name="bell" color="#8a93ad" size={28} />
              <b style={{ fontWeight: 500, color: 'var(--hd)' }}>Semua aman</b>
              <small>Belum ada notifikasi untuk proyek ini.</small>
            </div>
          ) : (
            NOTIFICATION_GROUPS.map((meta) => {
              const list = grouped[meta.key];
              if (list.length === 0) return null;
              const groupUnread = list.filter((it) => !readIds.has(it.id)).length;
              return (
                <section key={meta.key} className="uwang-notif-group">
                  <div className="uwang-notif-ghead">
                    <span
                      className="uwang-notif-gdot"
                      style={{ background: meta.color }}
                    />
                    <span>{meta.label}</span>
                    <span
                      className="uwang-notif-gcnt"
                      style={{ background: meta.badgeBg, color: meta.color }}
                    >
                      {groupUnread > 0 ? `${groupUnread} baru` : list.length}
                    </span>
                  </div>

                  <div className="uwang-notif-list">
                    {list.map((item) => {
                      const isRead = readIds.has(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`uwang-notif-item ${isRead ? 'read' : 'unread'}`}
                          onPointerDown={spawnRipple}
                          onClick={() => onSelectItem(item)}
                        >
                          <span
                            className="uwang-sq"
                            style={{ background: meta.badgeBg }}
                          >
                            <Icon
                              name={GROUP_ICONS[item.group]}
                              color={meta.color}
                              size={16}
                              strokeWidth={2}
                            />
                          </span>
                          <div className="uwang-notif-main">
                            <div className="uwang-notif-row">
                              <b className="uwang-notif-item-title">{item.title}</b>
                              {!isRead && <span className="uwang-unread-dot" aria-label="Belum dibaca" />}
                            </div>
                            {item.description && (
                              <small className="uwang-notif-desc">{item.description}</small>
                            )}
                            {(item.amount !== undefined || item.timestamp) && (
                              <div className="uwang-notif-meta">
                                {item.amount !== undefined && (
                                  <span
                                    className="tabular-nums"
                                    style={{
                                      color:
                                        item.group === 'income'
                                          ? '#2f9a52'
                                          : item.amount < 0
                                            ? '#e8435f'
                                            : 'var(--hd)',
                                      fontWeight: 600,
                                    }}
                                  >
                                    {rp(item.amount)}
                                  </span>
                                )}
                                {item.timestamp && <span>{item.timestamp}</span>}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};
