import React, { useCallback, useEffect, useRef } from 'react';
import { Project } from '../types';
import { MUTASI_HTML_URL } from '../lib/theme';
import { API_BASE_URL, SCAN_MUTASI_URL, getUwangToken } from '../lib/uwangApi';
import { spawnRipple } from '../lib/store';

interface MutasiScanViewProps {
  open: boolean;
  projects: Project[];
  activePid: string | null;
  onSelectProject: (pid: string) => void;
  onSynced: (pid?: string) => void;
  onClose: () => void;
}

export const MutasiScanView: React.FC<MutasiScanViewProps> = ({
  open,
  projects,
  activePid,
  onSelectProject,
  onSynced,
  onClose,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const sendInit = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      {
        type: 'uwang:mutasi-init',
        apiBase: API_BASE_URL,
        scanMutasiUrl: SCAN_MUTASI_URL,
        token: getUwangToken(),
        activeProjectId: activePid || '',
        projects: projects.map((p) => ({
          id: p.id,
          name: p.name,
          wallet_id: p.wallet_id,
          status: p.status,
        })),
      },
      window.location.origin,
    );
  }, [activePid, projects]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.source !== iframeRef.current?.contentWindow) return;
      const d = e.data;
      if (!d || typeof d !== 'object') return;
      if (d.type === 'uwang:mutasi-updated') {
        const pid = typeof d.projectId === 'string' && d.projectId.trim() ? d.projectId.trim() : undefined;
        onSynced(pid);
      } else if (d.type === 'uwang:mutasi-project-changed') {
        const pid = typeof d.projectId === 'string' ? d.projectId.trim() : '';
        if (pid && pid !== activePid) onSelectProject(pid);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('message', onMessage);
    };
  }, [open, onClose, onSynced, onSelectProject, activePid]);

  useEffect(() => {
    if (open) {
      sendInit();
    }
  }, [open, sendInit]);

  if (!open) return null;

  return (
    <div className="uwang-xp" role="dialog" aria-modal="true" aria-label="Baca Mutasi">
      <div className="uwang-xph">
        <button
          type="button"
          className="uwang-btn ghost sm"
          onPointerDown={spawnRipple}
          onClick={onClose}
        >
          Kembali
        </button>
        <b>Baca Mutasi</b>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <iframe
          ref={iframeRef}
          src={MUTASI_HTML_URL}
          title="UWANG - Baca Mutasi"
          onLoad={sendInit}
          style={{
            width: '100%',
            height: '100%',
            border: 0,
            display: 'block',
            background: '#eef1fb',
          }}
        />
      </div>
    </div>
  );
};
