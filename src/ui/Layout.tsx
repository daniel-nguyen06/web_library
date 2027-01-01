import { NavLink, Outlet } from 'react-router-dom';
import type { Role } from '../domain/types';
import { homeOf, useApp } from '../state/app';
import { Button } from './kit';

interface NavItem { to: string; label: string; badge?: number; end?: boolean }
interface NavGroup { title: string; items: NavItem[] }

const ADMIN_NAV: NavGroup[] = [
  { title: 'Vận hành quầy', items: [{ to: '/reader', label: 'Đầu đọc thẻ' }] },
  { title: 'Quản lý', items: [{ to: '/students', label: 'Sinh viên' }, { to: '/cards', label: 'Thẻ thông minh' }] },
];
const STUDENT_NAV: NavGroup[] = [{ title: 'Sinh viên', items: [{ to: '/me', label: 'Trang chủ', end: true }] }];
const NAV: Record<Role, NavGroup[]> = { ADMIN: ADMIN_NAV, STUDENT: STUDENT_NAV };

export function Layout() {
  const { user, logout } = useApp();
  if (!user) return null;
  const admin = user.role === 'ADMIN';
  return (
    <div className={`shell ${admin ? '' : 'shell-student'}`}>
      <aside className="sidebar">
        <NavLink to={homeOf(user.role)} className="brand" aria-label="Smart Library — trang chủ">
          <span className="brand-mark" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 32 32"><rect x="4" y="8" width="24" height="16" rx="3" fill="none" stroke="#f2d06b" strokeWidth="2.4" /><rect x="8" y="13" width="6" height="5" rx="1.2" fill="#f2d06b" /></svg>
          </span>
          <span><span className="brand-name">Smart Library</span><br /><span className="brand-sub">{admin ? 'Cổng thủ thư' : 'Cổng sinh viên'}</span></span>
        </NavLink>
        <nav className="nav" aria-label="Điều hướng chính">
          {NAV[user.role].map((g) => (
            <div key={g.title} style={{ display: 'contents' }}>
              <div className="nav-group">{g.title}</div>
              {g.items.map((i) => (
                <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => (isActive ? 'active' : '')}>
                  {i.label}
                  {i.badge ? <span className="badge" aria-label={`${i.badge} mục cần xử lý`}>{i.badge}</span> : null}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <div className="main">
        <div className="topbar">
          <span />
          <div className="topbar-right">
            <span className="user-chip">{user.username}<span className="muted"> · {admin ? 'Thủ thư' : 'Sinh viên'}</span></span>
            <Button onClick={logout}>Đăng xuất</Button>
          </div>
        </div>
        <main className="content" id="main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
