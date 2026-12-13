import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { basicHeader, currentAuthHeader, setCredentials, setSessionRejectedHandler } from '../api/http';
import * as api from '../api/real';
import { demoBackend } from '../demo/backend';
import { ERR, fail, ok, type Result } from '../domain/types';

/** real = Backend Spring Boot thật (phần Backend chưa có API chạy bằng dữ liệu mô phỏng); demo = toàn bộ mô phỏng. */
export type DataMode = 'real' | 'demo';

export interface AppUser {
  name: string;
  username: string;
}

interface AppState {
  mode: DataMode;
  user: AppUser | null;
  /** Thông báo hiển thị ở trang đăng nhập (hết phiên, v.v.). */
  loginNotice: string | null;
  login(mode: DataMode, username: string, password: string): Promise<Result<AppUser>>;
  logout(reason?: string): Promise<void>;
  /** Đăng ký việc cần làm TRƯỚC khi xóa credentials (vd: đóng phiên thẻ). */
  onBeforeLogout(fn: (authorization: string | null) => Promise<void>): () => void;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<DataMode>('real');
  const [user, setUser] = useState<AppUser | null>(null);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const hooks = useRef(new Set<(a: string | null) => Promise<void>>());

  const logout = useCallback(async (reason?: string) => {
    const auth = currentAuthHeader();
    await Promise.allSettled([...hooks.current].map((h) => h(auth)));
    setCredentials(null);
    setUser(null);
    setLoginNotice(reason ?? null);
  }, []);

  // 401 giữa phiên → về trang đăng nhập (phiên thẻ chỉ bỏ cục bộ vì credentials không còn hợp lệ).
  useEffect(() => {
    setSessionRejectedHandler(() => {
      setCredentials(null);
      setUser(null);
      setLoginNotice('Phiên đăng nhập đã hết hiệu lực hoặc tài khoản bị khóa. Vui lòng đăng nhập lại.');
    });
    return () => setSessionRejectedHandler(null);
  }, []);

  const login = useCallback(async (m: DataMode, username: string, password: string): Promise<Result<AppUser>> => {
    const u = username.trim();
    if (!u || !password) return fail(ERR.INVALID, 'Nhập mã đăng nhập và mật khẩu.');
    if (m === 'demo') {
      const r = demoBackend.login(u, password);
      if (!r.ok) return r;
      const au = { name: r.data.displayName, username: r.data.loginId };
      demoBackend.operator = au.name;
      setMode('demo');
      setUser(au);
      setLoginNotice(null);
      return ok(au);
    }
    const r = await api.me(u, password);
    if (!r.ok) return r;
    setCredentials(basicHeader(u, password));
    const au = { name: r.data.username, username: r.data.username };
    demoBackend.operator = au.name;
    setMode('real');
    setUser(au);
    setLoginNotice(null);
    return ok(au);
  }, []);

  const onBeforeLogout = useCallback((fn: (a: string | null) => Promise<void>) => {
    hooks.current.add(fn);
    return () => { hooks.current.delete(fn); };
  }, []);

  const value = useMemo(
    () => ({ mode, user, loginNotice, login, logout, onBeforeLogout }),
    [mode, user, loginNotice, login, logout, onBeforeLogout],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('AppProvider missing');
  return v;
}
