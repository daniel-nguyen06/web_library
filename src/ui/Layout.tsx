import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import * as api from '../api/real';
import { pendingWork } from '../domain/pending';
import type { ReconItem, Role } from '../domain/types';
import { homeOf, useApp } from '../state/app';
import { useAsync } from '../state/hooks';
import { useReader } from '../state/reader';
import { Button, Note } from './kit';

interface NavItem { to: string; label: string; end?: boolean }
interface NavGroup { title: string; items: NavItem[] }

const ADMIN_NAV: NavGroup[] = [
  { title: 'Vận hành quầy', items: [
    { to: '/', label: 'Tổng quan', end: true }, { to: '/reader', label: 'Đầu đọc thẻ' }, { to: '/borrow', label: 'Mượn sách' },
    { to: '/return', label: 'Trả sách' }, { to: '/finance', label: 'Nạp tiền, nộp phạt' }, { to: '/reconciliation', label: 'Đối soát' },
  ] },
  { title: 'Quản lý', items: [
    { to: '/students', label: 'Sinh viên' }, { to: '/cards', label: 'Thẻ thông minh' }, { to: '/books', label: 'Đầu sách' },
    { to: '/loans', label: 'Khoản mượn' }, { to: '/transactions', label: 'Nhật ký giao dịch' }, { to: '/accounts', label: 'Tài khoản' },
  ] },
];
const STUDENT_NAV: NavGroup[] = [{ title: 'Sinh viên', items: [
  { to: '/me', label: 'Trang chủ', end: true }, { to: '/me/card', label: 'Thẻ của tôi' }, { to: '/me/books', label: 'Tìm sách' },
  { to: '/me/loans', label: 'Sách mượn' }, { to: '/me/wallet', label: 'Số dư' },
] }];
const NAV: Record<Role, NavGroup[]> = { ADMIN: ADMIN_NAV, STUDENT: STUDENT_NAV };

export function Layout() {
  const { user, logout } = useApp();
  const rd = useReader();
  const { pathname } = useLocation();
  const admin = user?.role === 'ADMIN';
  const recon = useAsync<ReconItem[]>(() => (admin ? api.reconIssues() : Promise.resolve({ ok: true as const, data: [] })), [admin, rd.opSeq], true);
  if (!user) return null;
  const work = pendingWork(recon.data, rd.unknowns, rd.issues);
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
                  {i.to === '/reconciliation' && work.total > 0 && <span className="badge" aria-label={`${work.total} việc cần xử lý`}>{work.total}</span>}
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
          {admin && work.undecided > 0 && pathname !== '/reconciliation' && (
            <Note tone="amber" title={`Có ${work.undecided} thao tác thẻ chưa xác định kết quả`}>Không làm lại các thao tác này. <Link to="/reconciliation">Mở Đối soát</Link></Note>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
