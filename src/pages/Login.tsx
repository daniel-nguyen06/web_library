import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import type { Fail } from '../domain/types';
import { homeOf, useApp } from '../state/app';
import { Button, Note, TextField } from '../ui/kit';

export function Login() {
  const { login, loginNotice, user } = useApp();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Fail | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await login(username, password);
    setBusy(false);
    setPassword('');
    if (!r.ok) setError(r);
  };

  if (user) return <Navigate to={homeOf(user.role)} replace />;

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit} noValidate>
        <svg width="44" height="44" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#1f3a5f" /><rect x="6" y="9" width="20" height="14" rx="2.5" fill="none" stroke="#f2d06b" strokeWidth="2" /><rect x="9" y="13" width="5" height="4" rx="1" fill="#f2d06b" /></svg>
        <h1>Smart Library</h1>
        <p className="muted" style={{ marginBottom: 16 }}>Thư viện dùng thẻ thông minh. Thủ thư và sinh viên đăng nhập chung tại đây.</p>

        {loginNotice && <Note tone="amber">{loginNotice}</Note>}

        <TextField label="Tên đăng nhập" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" autoFocus />
        <TextField label="Mật khẩu" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        {error && <Note tone="red">{error.message}</Note>}

        <Button variant="primary" type="submit" busy={busy} style={{ width: '100%', justifyContent: 'center' }}>Đăng nhập</Button>
      </form>
    </div>
  );
}
