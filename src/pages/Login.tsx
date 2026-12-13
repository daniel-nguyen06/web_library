import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { ADMIN_LOGIN, DEMO_PASSWORD } from '../demo/store';
import { type DataMode, useApp } from '../state/app';
import { Button, Note, TextField } from '../ui/kit';
import type { Fail } from '../domain/types';

export function Login() {
  const { login, loginNotice, user } = useApp();
  const [mode, setMode] = useState<DataMode>('real');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Fail | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await login(mode, username, password);
    setBusy(false);
    setPassword('');
    if (!r.ok) setError(r);
  };

  if (user) return <Navigate to="/" replace />;

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit} noValidate>
        <svg width="44" height="44" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#1f3a5f" /><rect x="6" y="9" width="20" height="14" rx="2.5" fill="none" stroke="#f2d06b" strokeWidth="2" /><rect x="9" y="13" width="5" height="4" rx="1" fill="#f2d06b" /></svg>
        <h1>Smart Library — Cổng thủ thư</h1>
        <p className="muted">Quản trị thẻ thư viện thông minh trên máy tính.</p>

        <div className="seg" role="group" aria-label="Nguồn dữ liệu">
          <button type="button" aria-pressed={mode === 'real'} onClick={() => { setMode('real'); setError(null); }}>Backend thật</button>
          <button type="button" aria-pressed={mode === 'demo'} onClick={() => { setMode('demo'); setError(null); }}>Chế độ Demo</button>
        </div>
        <p className="field-hint" style={{ marginBottom: 14 }}>
          {mode === 'real'
            ? 'Đăng nhập bằng tài khoản Thủ thư (ADMIN) trên Backend Spring Boot. Các mục Backend chưa có API sẽ hiển thị dữ liệu mô phỏng.'
            : 'Toàn bộ dữ liệu là mẫu trong trình duyệt, không cần Backend.'}
        </p>

        {loginNotice && <Note tone="amber">{loginNotice}</Note>}

        <TextField label="Mã đăng nhập" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus />
        <TextField label="Mật khẩu" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        {error && <Note tone="red">{error.message}</Note>}

        <Button variant="primary" type="submit" busy={busy} style={{ width: '100%', justifyContent: 'center' }}>Đăng nhập</Button>
        {mode === 'demo' && (
          <p className="field-hint" style={{ marginTop: 12 }}>
            Tài khoản demo: <span className="mono">{ADMIN_LOGIN}</span> / <span className="mono">{DEMO_PASSWORD}</span>{' '}
            <button type="button" className="btn btn-ghost" style={{ padding: '2px 8px' }} onClick={() => { setUsername(ADMIN_LOGIN); setPassword(DEMO_PASSWORD); }}>Điền sẵn</button>
          </p>
        )}
      </form>
    </div>
  );
}
