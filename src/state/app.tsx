import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { basicHeader, currentAuthHeader, setCredentials, setSessionRejectedHandler } from '../api/http';
import * as api from '../api/real';
import { fail, ok, type Result, type Role } from '../domain/types';

export interface AppUser {
  id: number;
  username: string;
  role: Role;
  studentId: number | null;
}

/** Trang chủ theo vai trò. */
export const homeOf = (role: Role): string => (role === 'ADMIN' ? '/' : '/me');

/** Dọn dữ liệu của phiên đăng nhập. Nhận header cũ để gửi đóng phiên thẻ; có thể trả về lời nhắc cho trang đăng nhập. */
type ResetFn = (authorization: string | null) => string | void;

interface AppState {
  user: AppUser | null;
  /** Thông báo hiển thị ở trang đăng nhập (hết phiên, v.v.). */
  loginNotice: string | null;
  login(username: string, password: string): Promise<Result<AppUser>>;
  logout(): void;
  onReset(fn: ResetFn): () => void;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const resets = useRef(new Set<ResetFn>());

  /** Đăng xuất và 401 đi chung một đường: xóa ngay, không chờ mạng. */
  const end = useCallback((reason: string | null) => {
    const auth = currentAuthHeader();
    setCredentials(null);
    const notes = [...resets.current].map((f) => f(auth)).filter((x): x is string => !!x);
    setUser(null);
    setLoginNotice([reason, ...notes].filter(Boolean).join(' ') || null);
  }, []);
  const logout = useCallback(() => end(null), [end]);

  useEffect(() => {
    setSessionRejectedHandler(() => end('Phiên đăng nhập đã hết hiệu lực hoặc tài khoản bị khóa. Vui lòng đăng nhập lại.'));
    return () => setSessionRejectedHandler(null);
  }, [end]);

  const login = useCallback(async (username: string, password: string): Promise<Result<AppUser>> => {
    const u = username.trim();
    if (!u || !password) return fail('INVALID', 'Nhập tên đăng nhập và mật khẩu.');
    const r = await api.me(u, password);
    if (!r.ok) return r;
    setCredentials(basicHeader(u, password));
    const au: AppUser = { id: r.data.id, username: r.data.username, role: r.data.role, studentId: r.data.studentId ?? null };
    setUser(au);
    setLoginNotice(null);
    return ok(au);
  }, []);

  const onReset = useCallback((fn: ResetFn) => {
    resets.current.add(fn);
    return () => { resets.current.delete(fn); };
  }, []);

  const value = useMemo(() => ({ user, loginNotice, login, logout, onReset }), [user, loginNotice, login, logout, onReset]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('AppProvider missing');
  return v;
}
