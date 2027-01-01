import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as api from '../api/real';
import * as F from '../domain/fmt';
import type { Fail, UserRow } from '../domain/types';
import { useApp } from '../state/app';
import { useAsync, useDebounced } from '../state/hooks';
import { Button, DataTable, FailNote, PageHeader, Pill, SearchBox, useConfirm, useToast } from '../ui/kit';
import { ListView } from './common';

const STATUS: Record<string, { label: string; tone: 'green' | 'red' | 'gray' }> = {
  ACTIVE: { label: 'Hoạt động', tone: 'green' }, LOCKED: { label: 'Đã khóa', tone: 'red' }, DISABLED: { label: 'Vô hiệu hóa', tone: 'gray' },
};

export function AccountList() {
  const { user } = useApp();
  const toast = useToast();
  const conf = useConfirm();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState<Fail | null>(null);
  const dq = useDebounced(q);
  useEffect(() => setPage(0), [dq]);
  const r = useAsync(() => api.listUsers({ q: dq, page }), [dq, page], true);
  const toggle = async (u: UserRow) => {
    const lock = u.status === 'ACTIVE';
    if (lock && !(await conf.ask('Khóa tài khoản', `${u.username} sẽ không đăng nhập được cho tới khi được mở lại.`, 'Khóa', true))) return;
    setBusy(u.id); setErr(null);
    const x = await api.setUserStatus(u.id, lock ? 'LOCKED' : 'ACTIVE');
    setBusy(null);
    if (x.ok) toast(lock ? 'Đã khóa tài khoản.' : 'Đã mở tài khoản.'); else setErr(x);
    r.reload();
  };
  return (
    <>
      <PageHeader title="Tài khoản" subtitle="Cấp tài khoản mới từ hồ sơ sinh viên." />
      <div className="toolbar"><div className="grow"><SearchBox value={q} onChange={setQ} placeholder="Tên đăng nhập, MSSV hoặc tên sinh viên…" /></div></div>
      <FailNote error={err} />
      <ListView q={r} rows={r.data} page={page} onPage={setPage} empty="Không có tài khoản phù hợp">{(rows) => (
        <DataTable caption="Tài khoản" rows={rows} rowKey={(u) => String(u.id)} columns={[
          { key: 'u', header: 'Tên đăng nhập', render: (u) => <strong>{u.username}</strong> },
          { key: 'r', header: 'Vai trò', render: (u) => (u.role === 'ADMIN' ? 'Thủ thư' : 'Sinh viên') },
          { key: 's', header: 'Sinh viên', render: (u) => (u.studentId ? <Link to={`/students/${u.studentId}`}>{u.studentName ?? `#${u.studentId}`} {u.studentCode && `(${u.studentCode})`}</Link> : '—') },
          { key: 't', header: 'Trạng thái', render: (u) => { const s = STATUS[u.status] ?? { label: u.status, tone: 'gray' as const }; return <Pill tone={s.tone}>{s.label}</Pill>; } },
          { key: 'l', header: 'Đăng nhập gần nhất', render: (u) => F.isoDateTime(u.lastLoginAt) },
          { key: 'x', header: '', align: 'right', render: (u) => (u.id === user?.id ? <small className="muted">Đang dùng</small> : <Button busy={busy === u.id} disabled={busy !== null} onClick={() => void toggle(u)}>{u.status === 'ACTIVE' ? 'Khóa' : 'Mở lại'}</Button>) },
        ]} />
      )}</ListView>
      {conf.dialog}
    </>
  );
}
