import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { demoBackend } from '../demo/backend';
import { useApp } from '../state/app';
import { useDemo } from '../state/hooks';
import { Button, SimBanner } from './kit';

interface NavItem { to: string; label: string; badge?: number; end?: boolean }

/** Các trang chạy bằng dữ liệu thật khi nối Backend (còn lại là mô phỏng). */
const REAL_PREFIXES = ['/students', '/reader', '/settings', '/profile'];

export function Layout() {
  const { user, mode, logout } = useApp();
  const loc = useLocation();
  const stats = useDemo(() => demoBackend.stats());
  const notices = useDemo(() => demoBackend.notices());
  const unread = notices.ok ? notices.data.filter((n) => !n.read).length : 0;
  const recon = stats.ok ? stats.data.reconOpen : 0;

  const groups: { title: string; items: NavItem[] }[] = [
    { title: 'Tổng quan', items: [{ to: '/', label: 'Bảng điều khiển', end: true }, { to: '/notifications', label: 'Thông báo', badge: unread }] },
    { title: 'Vận hành quầy', items: [
      { to: '/reader', label: 'Đầu đọc thẻ' }, { to: '/borrow', label: 'Mượn sách' },
      { to: '/return', label: 'Trả sách' }, { to: '/finance', label: 'Nạp tiền & Phạt' },
    ] },
    { title: 'Quản lý', items: [
      { to: '/students', label: 'Sinh viên' }, { to: '/cards', label: 'Thẻ thông minh' },
      { to: '/books', label: 'Đầu sách' }, { to: '/loans', label: 'Sách đang mượn' },
    ] },
    { title: 'Tài chính & Kiểm soát', items: [
      { to: '/wallet', label: 'Tổng quan tài chính' }, { to: '/transactions', label: 'Nhật ký giao dịch' },
      { to: '/reconciliation', label: 'Đối soát', badge: recon },
    ] },
    { title: 'Hệ thống', items: [{ to: '/settings', label: 'Cài đặt' }] },
  ];

  const showSim = mode === 'real' && !REAL_PREFIXES.some((p) => loc.pathname.startsWith(p));

  return (
    <div className="shell">
      <aside className="sidebar">
        <NavLink to="/" className="brand" aria-label="Smart Library — trang chủ">
          <span className="brand-mark" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 32 32"><rect x="4" y="8" width="24" height="16" rx="3" fill="none" stroke="#f2d06b" strokeWidth="2.4" /><rect x="8" y="13" width="6" height="5" rx="1.2" fill="#f2d06b" /></svg>
          </span>
          <span><span className="brand-name">Smart Library</span><br /><span className="brand-sub">Cổng thủ thư</span></span>
        </NavLink>
        <nav className="nav" aria-label="Điều hướng chính">
          {groups.map((g) => (
            <div key={g.title} style={{ display: 'contents' }}>
              <div className="nav-group">{g.title}</div>
              {g.items.map((i) => (
                <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => (isActive ? 'active' : '')}>
                  {i.label}
                  {i.badge ? <span className="badge" aria-label={`${i.badge} mục mới`}>{i.badge}</span> : null}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <div className="main">
        <div className="topbar">
          <span className={`mode-badge ${mode === 'real' ? 'mode-real' : 'mode-demo'}`}>
            {mode === 'real' ? 'Backend thật' : 'Chế độ Demo'}
          </span>
          <div className="topbar-right">
            <span className="user-chip">{user?.name}<span className="muted"> · Thủ thư</span></span>
            <Button onClick={() => void logout()}>Đăng xuất</Button>
          </div>
        </div>
        {showSim && <SimBanner />}
        <main className="content" id="main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
