import React, { useState } from 'react';
import { User } from '../types';
import { spawnRipple } from '../lib/store';
import { UwangApiError } from '../lib/uwangApi';
import { uwangService } from '../lib/uwangService';
import { BrandLogo, EyeIcon, EyeOffIcon, FacebookIcon, GoogleIcon, HeroArt } from './Icons';

interface AuthViewProps {
  onSuccess: (user: User) => Promise<void>;
  initialMessage?: string;
}

type AuthMode = 'login' | 'register' | 'verify';

export const AuthView: React.FC<AuthViewProps> = ({ onSuccess, initialMessage = '' }) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [code, setCode] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [showPin2, setShowPin2] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean; shakeKey: number }>({
    text: initialMessage,
    ok: false,
    shakeKey: 0,
  });
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

  const isReg = mode === 'register';
  const isVerify = mode === 'verify';

  const showMessage = (text: string, ok = false) => {
    setMsg((prev) => ({ text, ok, shakeKey: ok ? prev.shakeKey : prev.shakeKey + 1 }));
  };

  const handleSwitch = (next: AuthMode) => {
    setMode(next);
    setMsg({ text: '', ok: false, shakeKey: 0 });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isVerify) {
      if (!code.trim()) {
        showMessage('Kode verifikasi wajib diisi', false);
        return;
      }
      setLoading(true);
      setMsg((prev) => ({ ...prev, text: '' }));
      try {
        const result = await uwangService.verifyEmail({
          email: email.trim() || undefined,
          username: username.trim() || undefined,
          code: code.trim(),
        });
        if (result.user && result.token) {
          await onSuccess(result.user);
          return;
        }
        setCode('');
        setMode('login');
        showMessage(result.message || 'Email terverifikasi. Silakan masuk.', true);
      } catch (err) {
        showMessage(err instanceof Error ? err.message : 'Verifikasi email gagal', false);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (isReg) {
      if (!name.trim() || !username.trim() || !email.trim() || !pin) {
        showMessage('Nama, username, email, dan PIN wajib diisi', false);
        return;
      }
      setLoading(true);
      setMsg((prev) => ({ ...prev, text: '' }));
      try {
        const result = await uwangService.register({ name, username, email, pin, pin2 });
        if (result.requiresVerification || !result.token) {
          if (result.email) setEmail(result.email);
          setMode('verify');
          showMessage(
            result.message || 'Kode verifikasi telah dikirim ke email Anda.',
            true,
          );
          return;
        }
        if (result.user) {
          await onSuccess(result.user);
          return;
        }
        const verifiedUser = await uwangService.me();
        await onSuccess(verifiedUser);
      } catch (err) {
        showMessage(err instanceof Error ? err.message : 'Pendaftaran gagal', false);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!username.trim() || !pin) {
      showMessage('Username / email dan PIN wajib diisi', false);
      return;
    }
    setLoading(true);
    setMsg((prev) => ({ ...prev, text: '' }));
    try {
      const result = await uwangService.login(username.trim(), pin);
      if (result.requiresVerification) {
        if (result.email) setEmail(result.email);
        else if (username.includes('@')) setEmail(username.trim());
        setMode('verify');
        showMessage(result.message || 'Silakan verifikasi email Anda terlebih dahulu.', true);
        return;
      }
      if (result.user) {
        await onSuccess(result.user);
        return;
      }
      const meUser = await uwangService.me();
      await onSuccess(meUser);
    } catch (err) {
      if (err instanceof UwangApiError && err.requiresVerification) {
        if (err.email) setEmail(err.email);
        else if (username.includes('@')) setEmail(username.trim());
        setMode('verify');
        showMessage(err.message, false);
        return;
      }
      showMessage(err instanceof Error ? err.message : 'Gagal masuk', false);
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    const targetEmail = email.trim() || (username.includes('@') ? username.trim() : '');
    const targetUser = username.trim();
    if (!targetEmail && !targetUser) {
      showMessage('Masukkan email atau username Anda terlebih dahulu', false);
      return;
    }
    setResending(true);
    try {
      const res = await uwangService.resendCode({
        email: targetEmail || undefined,
        username: targetUser || undefined,
      });
      showMessage(res.message, true);
    } catch (err) {
      showMessage(err instanceof Error ? err.message : 'Gagal mengirim ulang kode', false);
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="uwang-auth">
      <div className="uwang-auth-card">
        <aside className="uwang-auth-side">
          <div className="uwang-auth-txt">
            <h2>
              {isVerify
                ? 'Verifikasi email akun Anda'
                : isReg
                  ? 'Mulai kelola proyek lapangan Anda'
                  : 'Kelola kas & proyek lapangan dengan mudah'}
            </h2>
            <p>
              {isVerify
                ? 'Masukkan kode verifikasi yang telah kami kirimkan ke alamat email Anda untuk mengaktifkan akun UWANG.'
                : isReg
                  ? 'Buat akun dan catat dana masuk, pengeluaran, material, serta upah tukang dalam satu dashboard.'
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
          <h1>
            {isVerify
              ? 'Verifikasi Email'
              : isReg
                ? 'Buat Akun Baru'
                : 'Selamat Datang Kembali'}
          </h1>
          <p className="uwang-auth-sub">
            {isVerify
              ? `Masukkan kode verifikasi${email ? ` untuk ${email}` : ''}`
              : isReg
                ? 'Lengkapi data berikut untuk mendaftar'
                : 'Silakan masuk ke akun Anda'}
          </p>

          <form className="uwang-af-form" onSubmit={handleSubmit} noValidate>
            {isVerify ? (
              <>
                {!email && (
                  <label className="uwang-af">
                    <input
                      name="e"
                      type="email"
                      placeholder="Email terdaftar"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                )}
                <label className="uwang-af">
                  <input
                    name="code"
                    placeholder="Kode Verifikasi"
                    autoComplete="one-time-code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                  />
                </label>
                <div className="uwang-auth-forgot">
                  <button type="button" disabled={resending} onClick={() => void handleResendCode()}>
                    {resending ? 'Mengirim kode...' : 'Kirim ulang kode'}
                  </button>
                </div>
              </>
            ) : (
              <>
                {isReg && (
                  <>
                    <label className="uwang-af">
                      <input
                        name="n"
                        placeholder="Nama lengkap"
                        autoComplete="name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                      />
                    </label>
                    <label className="uwang-af">
                      <input
                        name="e"
                        type="email"
                        placeholder="Email"
                        autoComplete="email"
                        autoCapitalize="none"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </label>
                  </>
                )}
                <label className="uwang-af">
                  <input
                    name="u"
                    placeholder={isReg ? 'Username' : 'Username atau Email'}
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
                    <button type="button" onClick={() => handleSwitch('verify')}>
                      Verifikasi email?
                    </button>
                  </div>
                )}
              </>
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
                ? isVerify
                  ? 'Memverifikasi...'
                  : isReg
                    ? 'Mendaftarkan...'
                    : 'Memeriksa...'
                : isVerify
                  ? 'Verifikasi Email'
                  : isReg
                    ? 'Daftar'
                    : 'Masuk'}
            </button>
          </form>

          {!isVerify && (
            <>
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
                      'Masuk dengan Facebook belum aktif. Gunakan username/email dan PIN.',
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
                      'Masuk dengan Google belum aktif. Gunakan username/email dan PIN.',
                      true,
                    )
                  }
                >
                  <GoogleIcon />
                  Google
                </button>
              </div>
            </>
          )}

          <p className="uwang-auth-alt">
            {isVerify ? (
              <>
                Sudah terverifikasi?{' '}
                <button type="button" onClick={() => handleSwitch('login')}>
                  Kembali masuk
                </button>
              </>
            ) : isReg ? (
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
        </section>
      </div>
    </div>
  );
};
