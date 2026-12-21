import React from 'react';
import { IconName } from '../types';

export const C = {
  r: '#e8435f',
  b: '#5a7dbf',
  y: '#f6c21b',
  g: '#4db36d',
} as const;

interface IconProps {
  name: IconName;
  color?: string;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

function renderPaths(name: IconName) {
  switch (name) {
    case 'grid':
      return (
        <>
          <rect x="3" y="3" width="7" height="7" rx="2" />
          <rect x="14" y="3" width="7" height="7" rx="2" />
          <rect x="3" y="14" width="7" height="7" rx="2" />
          <rect x="14" y="14" width="7" height="7" rx="2" />
        </>
      );
    case 'wallet':
      return (
        <>
          <rect x="3" y="5" width="18" height="15" rx="4.5" />
          <path d="M15.5 12.5H21" />
          <path d="M7 5V4.5A1.5 1.5 0 0 1 8.5 3H17" />
        </>
      );
    case 'list':
      return (
        <>
          <rect x="4" y="3" width="16" height="18" rx="4.5" />
          <path d="M8.5 9h7M8.5 13h7M8.5 17h4" />
        </>
      );
    case 'cal':
      return (
        <>
          <rect x="3.5" y="5" width="17" height="16" rx="4.5" />
          <path d="M8 3v4M16 3v4M3.5 10h17M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01" />
        </>
      );
    case 'chart':
      return (
        <>
          <rect x="3" y="4" width="17" height="17" rx="5" />
          <path d="M7 16l3.5-3.5 2.5 2.5 4-4.5" />
          <circle cx="19.5" cy="4.5" r="2" fill="#fff" />
        </>
      );
    case 'bell':
      return (
        <>
          <path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z" />
          <path d="M10 21h4" />
        </>
      );
    case 'search':
      return (
        <>
          <circle cx="11" cy="11" r="6.5" />
          <path d="M16 16l4.5 4.5" />
        </>
      );
    case 'users':
      return (
        <>
          <circle cx="9" cy="8" r="3.5" />
          <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
          <circle cx="17.5" cy="9" r="2.5" />
          <path d="M17 14c2.6 0 4.5 1.8 4.5 4.5" />
        </>
      );
    case 'uplus':
      return (
        <>
          <circle cx="9" cy="8" r="3.5" />
          <path d="M2.5 20c0-3.6 2.9-6 6.5-6 1.5 0 2.8.4 3.9 1.1M18 14v6M15 17h6" />
        </>
      );
    case 'gear':
      return (
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="M19 12a7 7 0 0 0-.1-1.3l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2.2-1.3L14 3h-4l-.4 2.5A7 7 0 0 0 7.4 6.8l-2.3-1-2 3.4 2 1.5a7 7 0 0 0 0 2.6l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2.2 1.3L10 21h4l.4-2.5a7 7 0 0 0 2.2-1.3l2.3 1 2-3.4-2-1.5c.1-.4.1-.9.1-1.3z" />
        </>
      );
    case 'box':
      return (
        <>
          <path d="M3.5 8L12 3.5 20.5 8v8L12 20.5 3.5 16z" />
          <path d="M3.5 8L12 12.5 20.5 8M12 12.5v8" />
        </>
      );
    case 'folder':
      return <path d="M3 7a3 3 0 0 1 3-3h3.5l2 2.5H18a3 3 0 0 1 3 3V17a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z" />;
    case 'chat':
      return (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M8.5 12h.01M12 12h.01M15.5 12h.01" />
        </>
      );
    case 'chev':
      return <path d="M6 9l6 6 6-6" />;
    case 'right':
      return <path d="M9 6l6 6-6 6" />;
    case 'plus':
      return <path d="M12 5v14M5 12h14" />;
    case 'arrow':
      return (
        <>
          <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
          <path d="M8 12h8M13 8.5l3.5 3.5-3.5 3.5" />
        </>
      );
    case 'info':
      return (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 7.8h.01" />
        </>
      );
    case 'dots':
      return (
        <>
          <circle cx="12" cy="5" r="1.5" fill="currentColor" />
          <circle cx="12" cy="12" r="1.5" fill="currentColor" />
          <circle cx="12" cy="19" r="1.5" fill="currentColor" />
        </>
      );
    case 'edit':
      return (
        <>
          <path d="M4 20h4L19 9l-4-4L4 16z" />
          <path d="M13.5 6.5l4 4" />
        </>
      );
    case 'trash':
      return <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />;
    case 'down':
      return <path d="M12 4v12M7 11l5 5 5-5M5 20h14" />;
    case 'up':
      return <path d="M12 20V8M7 13l5-5 5 5M5 4h14" />;
    case 'out':
      return <path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />;
    case 'tool':
      return <path d="M14.7 6.3a4 4 0 0 0 5 5L9.5 21.5a2.1 2.1 0 0 1-3-3z" />;
    case 'warn':
      return (
        <>
          <path d="M12 4l9 16H3z" />
          <path d="M12 10v4M12 17h.01" />
        </>
      );
    case 'scale':
      return (
        <path d="M12 4v16M5 8h14M5 8l-2 6a3 3 0 0 0 4 0zM19 8l-2 6a3 3 0 0 0 4 0z" />
      );
  }
}

export const Icon: React.FC<IconProps> = ({
  name,
  color = 'currentColor',
  size = 22,
  strokeWidth = 1.8,
  className,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {renderPaths(name)}
  </svg>
);

export const BrandLogo: React.FC<{ className?: string }> = ({ className = 'lg' }) => (
  <svg
    className={className}
    width="34"
    height="34"
    viewBox="0 0 34 34"
    fill="none"
    strokeWidth="4"
    strokeLinecap="round"
    aria-label="UWANG Logo"
  >
    <path d="M9 6c2 7 2 14-3 22" stroke="#e8435f" />
    <path d="M11 22c5-2 10-4 12-14" stroke="#4d73b8" />
    <path d="M15 27c4 0 9-1 13-6" stroke="#f6c21b" />
  </svg>
);

export const EyeIcon: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

export const EyeOffIcon: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17.9 17.9A10.1 10.1 0 0 1 12 19c-6.4 0-10-7-10-7a18.5 18.5 0 0 1 5.1-5.9M9.9 4.2A9.1 9.1 0 0 1 12 4c6.4 0 10 7 10 7a18.6 18.6 0 0 1-2.2 3.2M1 1l22 22" />
    <path d="M14.1 14.1a3 3 0 1 1-4.2-4.2" />
  </svg>
);

export const FacebookIcon: React.FC = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#1877F2"
      d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.7 4.53-4.7 1.31 0 2.69.24 2.69.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z"
    />
  </svg>
);

export const GoogleIcon: React.FC = () => (
  <svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

export const HeroArt: React.FC = () => (
  <div className="uwang-hero-art" role="img" aria-label="Karakter UWANG">
    <i />
  </div>
);
