import React, { useState } from 'react';
import { User } from '../types';
import { spawnRipple, uwangApi } from '../lib/store';
import { BrandLogo, EyeIcon, EyeOffIcon, FacebookIcon, GoogleIcon, HeroArt } from './Icons';

interface AuthViewProps {
  onSuccess: (user: User) => Promise<void>;
}

export const AuthView: React.FC<AuthViewProps> = ({ onSuccess }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [showPin2, setShowPin2] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean; shakeKey: number }>({
    text: '',
    ok: false,
    shakeKey: 0,
  });
  const [loading, setLoading] = useState(false);

  const isReg = mode === 'register';

  const showMessage = (text: string, ok = false) => {
    setMsg((prev) => ({ text, ok, shakeKey: ok ? prev.shakeKey : prev.shakeKey + 1 }));
  };

  const handleSwitch = (next: 'login' | 'register') => {
    setMode(next);
    setMsg({ text: '', ok: false, shakeKey: 0 });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !pin) {
      showMessage('Username dan PIN wajib diisi', false);
      return;
    }
    setLoading(true);
    setMsg((prev) => ({ ...prev, text: '' }));
    try {
      const user = isReg
        ? await uwangApi.register({ name, username, pin, pin2 })
        : await uwangApi.login(username.trim(), pin);
      await onSuccess(user);
    } catch (err) {
      showMessage(err instanceof Error ? err.message : 'Gagal masuk', false);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="uwang-auth">
      <div className="uwang-auth-card">
        <aside className="uwang-auth-side">
          <div className="uwang-auth-txt">
            <h2>
              {isReg
                ? 'Mulai kelola proyek lapangan Anda'
                : 'Kelola kas & proyek lapangan dengan mudah'}
            </h2>
            <p>
              {isReg
                ? 'Buat akun gratis dan catat dana masuk, pengeluaran, material, serta upah tukang dalam satu dashboard.'
                : 'Catat dana masuk, pengeluaran, stok material, dan upah tukang dalam satu dashboard yang ramah dipakai di lapangan.'}
            </p>
          </div>
          <HeroArt />
        </aside>

        <section className="uwang-auth-main">
          <div className="uwang-auth-brand">
            <BrandLogo className="" />
            <b>UWANG</b>
          </div>
          <h1>{isReg ? 'Buat Akun Baru' : 'Selamat Datang Kembali'}</h1>
          <p className="uwang-auth-sub">
            {isReg ? 'Lengkapi data berikut untuk mendaftar' : 'Silakan masuk ke akun Anda'}
          </p>

          <form className="uwang-af-form" onSubmit={handleSubmit} noValidate>
            {isReg && (
              <label className="uwang-af">
                <input
                  name="n"
                  placeholder="Nama lengkap"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
            )}
            <label className="uwang-af">
              <input
                name="u"
                placeholder="Username"
                autoComplete="username"
                autoCapitalize="none"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </label>
            <label className="uwang-af has-eye">
              <input
                name="p"
                type={showPin ? 'text' : 'password'}
                placeholder={isReg ? 'PIN / Password (min. 4 karakter)' : 'PIN / Password'}
                autoComplete={isReg ? 'new-password' : 'current-password'}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
              />
              <button
                type="button"
                className="uwang-eye"
                aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                onClick={() => setShowPin((s) => !s)}
              >
                {showPin ? <EyeIcon /> : <EyeOffIcon />}
              </button>
            </label>
            {isReg ? (
              <label className="uwang-af has-eye">
                <input
                  name="p2"
                  type={showPin2 ? 'text' : 'password'}
                  placeholder="Konfirmasi PIN / Password"
                  autoComplete="new-password"
                  value={pin2}
                  onChange={(e) => setPin2(e.target.value)}
                />
                <button
                  type="button"
                  className="uwang-eye"
                  aria-label={showPin2 ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                  onClick={() => setShowPin2((s) => !s)}
                >
                  {showPin2 ? <EyeIcon /> : <EyeOffIcon />}
                </button>
              </label>
            ) : (
              <div className="uwang-auth-forgot">
                <button
                  type="button"
                  onClick={() =>
                    showMessage(
                      'Reset PIN belum tersedia pada mode demo. Hubungi administrator.',
                      true,
                    )
                  }
                >
                  Lupa PIN?
                </button>
              </div>
            )}

            <div
              key={msg.shakeKey}
              className={`uwang-auth-msg ${msg.ok ? 'ok' : msg.text ? 'shake' : ''}`}
              role="alert"
            >
              {msg.text}
            </div>

            <button
              type="submit"
              className="uwang-btn pri uwang-auth-go"
              disabled={loading}
              onPointerDown={spawnRipple}
            >
              {loading
                ? isReg
                  ? 'Mendaftarkan...'
                  : 'Memeriksa...'
                : isReg
                  ? 'Daftar'
                  : 'Masuk'}
            </button>
          </form>

          <div className="uwang-auth-or">
            <span>{isReg ? 'atau daftar dengan' : 'atau masuk dengan'}</span>
          </div>

          <div className="uwang-auth-soc">
            <button
              type="button"
              className="uwang-soc"
              onPointerDown={spawnRipple}
              onClick={() =>
                showMessage(
                  'Masuk dengan Facebook belum tersedia pada mode demo. Gunakan username dan PIN.',
                  true,
                )
              }
            >
              <FacebookIcon />
              Facebook
            </button>
            <button
              type="button"
              className="uwang-soc"
              onPointerDown={spawnRipple}
              onClick={() =>
                showMessage(
                  'Masuk dengan Google belum tersedia pada mode demo. Gunakan username dan PIN.',
                  true,
                )
              }
            >
              <GoogleIcon />
              Google
            </button>
          </div>

          <p className="uwang-auth-alt">
            {isReg ? (
              <>
                Sudah punya akun?{' '}
                <button type="button" onClick={() => handleSwitch('login')}>
                  Masuk
                </button>
              </>
            ) : (
              <>
                Belum punya akun?{' '}
                <button type="button" onClick={() => handleSwitch('register')}>
                  Daftar sekarang
                </button>
              </>
            )}
          </p>
          {!isReg && <p className="uwang-auth-demo">Demo: admin / 1234</p>}
        </section>
      </div>
    </div>
  );
};
