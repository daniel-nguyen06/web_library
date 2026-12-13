import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import * as api from '../api/real';
import { demoBackend } from '../demo/backend';
import * as F from '../domain/fmt';
import { ERR, ok, type DemoReader, type DemoReaderView, type Fail, type Student } from '../domain/types';
import { useApp } from '../state/app';
import { useAsync, useDebounced, useDemo } from '../state/hooks';
import { CardPill, SmartCardView, TxStatusPill, TxTypeLabel } from '../ui/domain';
import {
  Avatar, Button, Chips, DataTable, Empty, ErrorBox, FailNote, KV, Loading, Note, PageHeader, Pager, Panel,
  Pill, SearchBox, TextField, useToast,
} from '../ui/kit';

// ======================================================================
// Danh sách
// ======================================================================
export function StudentList() {
  const { mode } = useApp();
  return mode === 'real' ? <RealStudentList /> : <DemoStudentList />;
}

function RealStudentList() {
  const nav = useNavigate();
  const [kw, setKw] = useState('');
  const [dept, setDept] = useState('');
  const [acc, setAcc] = useState<'all' | 'yes' | 'no'>('all');
  const [sort, setSort] = useState('createdAt,desc');
  const [page, setPage] = useState(0);
  const dkw = useDebounced(kw);
  const ddept = useDebounced(dept);
  useEffect(() => setPage(0), [dkw, ddept, acc, sort]);

  const q = useAsync(
    () => api.searchStudents({ keyword: dkw, classDepartment: ddept, hasAccount: acc === 'all' ? null : acc === 'yes', page, size: 20, sort }),
    [dkw, ddept, acc, sort, page],
  );

  return (
    <>
      <PageHeader title="Sinh viên" subtitle="Hồ sơ sinh viên trên Backend (MySQL)." actions={<Button variant="primary" onClick={() => nav('/students/new')}>+ Thêm sinh viên</Button>} />
      <div className="toolbar">
        <div className="grow"><SearchBox value={kw} onChange={setKw} placeholder="Tìm theo MSSV hoặc họ tên…" /></div>
        <div className="search"><input value={dept} onChange={(e) => setDept(e.target.value)} placeholder="Lớp / khoa" aria-label="Lọc theo lớp hoặc khoa" /></div>
        <Chips label="Tài khoản" value={acc} onChange={setAcc} options={[{ value: 'all', label: 'Tất cả' }, { value: 'yes', label: 'Có tài khoản' }, { value: 'no', label: 'Chưa có' }]} />
        <select aria-label="Sắp xếp" value={sort} onChange={(e) => setSort(e.target.value)} className="btn">
          <option value="createdAt,desc">Mới nhất</option>
          <option value="studentCode,asc">MSSV ↑</option>
          <option value="fullName,asc">Họ tên A→Z</option>
          <option value="classDepartment,asc">Lớp/khoa</option>
        </select>
      </div>
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorBox error={q.error} onRetry={q.reload} /> : q.data && q.data.length === 0 ? (
        <Empty title="Không có sinh viên phù hợp" hint="Thử đổi từ khóa hoặc bộ lọc." />
      ) : q.data && (
        <>
          <DataTable
            caption="Danh sách sinh viên" rows={q.data} rowKey={(s) => String(s.id)} onRowClick={(s) => nav(`/students/${s.id}`)}
            columns={[
              { key: 'n', header: 'Sinh viên', render: (s) => <div className="cell-main"><Avatar text={F.initials(s.fullName)} /><div><strong>{s.fullName}</strong><small>{s.studentCode}</small></div></div> },
              { key: 'c', header: 'Lớp / khoa', render: (s) => s.classDepartment ?? '—' },
              { key: 'd', header: 'Ngày sinh', render: (s) => F.isoDate(s.dateOfBirth) },
              { key: 'a', header: 'Tài khoản', render: (s) => (s.userId ? <Pill tone="green">Đã cấp</Pill> : <Pill>Chưa cấp</Pill>) },
            ]}
          />
          <Pager page={q.page?.number ?? page} totalPages={q.page?.totalPages ?? 1} total={q.page?.totalElements ?? q.data.length} onPage={setPage} />
        </>
      )}
    </>
  );
}

function DemoStudentList() {
  const nav = useNavigate();
  const [kw, setKw] = useState('');
  const [f, setF] = useState<'all' | 'card' | 'nocard'>('all');
  const r = useDemo(() => demoBackend.listReaders(kw, f), [kw, f]);
  return (
    <>
      <PageHeader title="Sinh viên" subtitle="Dữ liệu mô phỏng." actions={<Button variant="primary" onClick={() => nav('/students/new')}>+ Thêm sinh viên</Button>} />
      <div className="toolbar">
        <div className="grow"><SearchBox value={kw} onChange={setKw} placeholder="Tìm theo MSSV, họ tên, số thẻ…" /></div>
        <Chips label="Thẻ" value={f} onChange={setF} options={[{ value: 'all', label: 'Tất cả' }, { value: 'card', label: 'Có thẻ' }, { value: 'nocard', label: 'Chưa có thẻ' }]} />
      </div>
      {r.ok && r.data.length ? (
        <DataTable
          caption="Danh sách sinh viên" rows={r.data} rowKey={(s) => s.id} onRowClick={(s) => nav(`/students/${s.id}`)}
          columns={[
            { key: 'n', header: 'Sinh viên', render: (s) => <div className="cell-main"><Avatar text={F.initials(s.fullName)} /><div><strong>{s.fullName}</strong><small>{s.studentCode}</small></div></div> },
            { key: 'f', header: 'Khoa', render: (s) => s.faculty },
            { key: 'l', header: 'Đang mượn', render: (s) => s.activeLoans },
            { key: 'd', header: 'Nợ phạt', align: 'right', render: (s) => (s.debt ? <span className="tone-red">{F.money(s.debt)}</span> : '—') },
            { key: 'c', header: 'Thẻ', render: (s) => (s.cardStatus ? <CardPill status={s.cardStatus} /> : <Pill>Chưa có thẻ</Pill>) },
          ]}
        />
      ) : <Empty title="Không có sinh viên phù hợp" />}
    </>
  );
}

// ======================================================================
// Chi tiết
// ======================================================================
export function StudentDetail() {
  const { mode } = useApp();
  return mode === 'real' ? <RealStudentDetail /> : <DemoStudentDetail />;
}

function RealStudentDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const sid = Number(id);
  const q = useAsync(() => api.getStudent(sid), [sid]);
  if (q.loading && !q.data) return <Loading />;
  if (q.error) return <><PageHeader title="Sinh viên" back={{ to: '/students', label: 'Danh sách' }} /><ErrorBox error={q.error} onRetry={q.reload} /></>;
  const s = q.data!;
  return (
    <>
      <PageHeader
        title={s.fullName} subtitle={<>MSSV <span className="mono">{s.studentCode}</span></>} back={{ to: '/students', label: 'Danh sách sinh viên' }}
        actions={<>
          <Button onClick={() => nav(`/students/${s.id}/edit`)}>Sửa hồ sơ</Button>
          {!s.userId && <Button onClick={() => nav(`/students/${s.id}/account`)}>Cấp tài khoản</Button>}
          <Button variant="primary" onClick={() => nav(`/students/${s.id}/issue`)}>Phát hành thẻ</Button>
        </>}
      />
      <div className="grid grid-2">
        <Panel title="Hồ sơ">
          <KV rows={[
            ['Họ tên', s.fullName], ['MSSV', <span className="mono">{s.studentCode}</span>],
            ['Ngày sinh', F.isoDate(s.dateOfBirth)], ['Lớp / khoa', s.classDepartment],
            ['Ảnh đại diện (URL)', s.avatarUrl], ['Cập nhật', F.isoDateTime(s.updatedAt)],
          ]} />
        </Panel>
        <Panel title="Tài khoản đăng nhập">
          {s.userId ? <Pill tone="green">Đã liên kết tài khoản #{s.userId}</Pill> : <Note tone="amber" title="Chưa có tài khoản">Sinh viên chưa thể đăng nhập ứng dụng. Bấm "Cấp tài khoản" để tạo.</Note>}
        </Panel>
      </div>
      <Note tone="blue" title="Thẻ, mượn trả, ví">Các dữ liệu này của sinh viên chưa có API đọc trên Backend nên chưa hiển thị ở đây. Dùng "Đầu đọc thẻ" để xem trạng thái thẻ đang cắm.</Note>
    </>
  );
}

function DemoStudentDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const r = useDemo(() => demoBackend.getReader(id), [id]);
  const card = useDemo(() => demoBackend.cardOfReader(id), [id]);
  const active = useDemo(() => demoBackend.loansOfReader(id, true), [id]);
  const hist = useDemo(() => demoBackend.loansOfReader(id, false), [id]);
  const tx = useDemo(() => (card.ok ? demoBackend.journal('all', card.data.id) : demoBackend.journal('none', '__none__')), [card.ok && card.data.id]);
  if (!r.ok) return <ErrorBox error={r} />;
  const s = r.data;
  return (
    <>
      <PageHeader title={s.fullName} subtitle={<>MSSV <span className="mono">{s.studentCode}</span> · {s.faculty} · {s.cohort}</>} back={{ to: '/students', label: 'Danh sách sinh viên' }}
        actions={<><Button onClick={() => nav(`/students/${s.id}/edit`)}>Sửa hồ sơ</Button>{!s.cardId && <Button variant="primary" onClick={() => nav(`/cards/issue?reader=${s.id}`)}>Phát hành thẻ</Button>}</>} />
      <div className="grid grid-2">
        <Panel title="Hồ sơ"><KV rows={[['Email', s.email], ['Điện thoại', s.phone], ['Khoa', s.faculty], ['Khóa', s.cohort]]} /></Panel>
        <Panel title="Thẻ thư viện" actions={card.ok ? <Link to={`/cards/${card.data.id}`}>Chi tiết thẻ</Link> : undefined}>
          {card.ok ? <div className="stack"><SmartCardView card={card.data} /><div className="row"><CardPill status={card.data.status} /><span>Số dư {F.money(card.data.balance)}</span><span className={card.data.debt ? 'tone-red' : ''}>Nợ {F.money(card.data.debt)}</span></div></div> : <Empty title="Chưa có thẻ" />}
        </Panel>
      </div>
      <Panel title={`Đang mượn (${active.ok ? active.data.length : 0})`}>
        {active.ok && active.data.length ? <DataTable caption="Đang mượn" rows={active.data} rowKey={(l) => l.id} onRowClick={(l) => nav(`/loans/${l.id}`)} columns={[
          { key: 'b', header: 'Sách', render: (l) => l.bookTitle }, { key: 'd', header: 'Hạn trả', render: (l) => F.date(l.dueAt) },
          { key: 's', header: 'Tình trạng', render: (l) => <Pill tone={l.dueAt < Date.now() ? 'red' : 'green'}>{F.dueText(l.dueAt)}</Pill> },
        ]} /> : <Empty title="Không có sách đang mượn" />}
      </Panel>
      <Panel title={`Đã trả (${hist.ok ? hist.data.length : 0})`}>
        {hist.ok && hist.data.length ? <DataTable caption="Đã trả" rows={hist.data} rowKey={(l) => l.id} onRowClick={(l) => nav(`/loans/${l.id}`)} columns={[
          { key: 'b', header: 'Sách', render: (l) => l.bookTitle }, { key: 'd', header: 'Ngày trả', render: (l) => F.date(l.returnedAt) },
          { key: 'f', header: 'Phạt', align: 'right', render: (l) => (l.fine ? F.money(l.fine) : '—') },
        ]} /> : <Empty title="Chưa trả sách nào" />}
      </Panel>
      <Panel title="Giao dịch của thẻ">
        {tx.ok && tx.data.length ? <DataTable caption="Giao dịch" rows={tx.data.slice(0, 8)} rowKey={(t) => t.id} onRowClick={(t) => nav(`/transactions/${encodeURIComponent(t.id)}`)} columns={[
          { key: 'i', header: 'Mã', render: (t) => <span className="mono">{t.id}</span> }, { key: 't', header: 'Loại', render: (t) => <TxTypeLabel type={t.type} /> },
          { key: 'w', header: 'Thời gian', render: (t) => F.dateTime(t.time) }, { key: 's', header: 'Trạng thái', render: (t) => <TxStatusPill status={t.status} /> },
        ]} /> : <Empty title="Chưa có giao dịch" />}
      </Panel>
    </>
  );
}

// ======================================================================
// Form thêm / sửa
// ======================================================================
export function StudentForm() {
  const { mode } = useApp();
  return mode === 'real' ? <RealStudentForm /> : <DemoStudentForm />;
}

function RealStudentForm() {
  const { id } = useParams();
  const editing = !!id;
  const nav = useNavigate();
  const toast = useToast();
  const existing = useAsync(() => (editing ? api.getStudent(Number(id)) : Promise.resolve({ ok: true as const, data: null as Student | null })), [id]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [dept, setDept] = useState('');
  const [avatar, setAvatar] = useState('');
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<Fail | null>(null);

  useEffect(() => {
    const s = existing.data;
    if (s) {
      setCode(s.studentCode); setName(s.fullName);
      setDob(s.dateOfBirth ? F.isoDate(s.dateOfBirth) : ''); setDept(s.classDepartment ?? ''); setAvatar(s.avatarUrl ?? '');
    }
  }, [existing.data]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!editing && !/^[A-Za-z0-9]{4,12}$/.test(code.trim())) er.studentCode = 'MSSV gồm 4–12 chữ hoặc số.';
    if (name.trim().length < 2) er.fullName = 'Nhập họ tên.';
    let isoDob: string | null = null;
    if (dob.trim()) {
      isoDob = F.parseVnDate(dob);
      if (!isoDob) er.dateOfBirth = 'Nhập ngày sinh dạng dd/MM/yyyy.';
      else if (new Date(isoDob) > new Date()) er.dateOfBirth = 'Ngày sinh phải ở quá khứ.';
    }
    if (editing && existing.data) {
      // PATCH không xóa được trường (CC-22): chặn xóa trắng để không gây hiểu nhầm.
      if (existing.data.dateOfBirth && !dob.trim()) er.dateOfBirth = 'Backend chưa hỗ trợ xóa ngày sinh qua cập nhật.';
      if (existing.data.classDepartment && !dept.trim()) er.classDepartment = 'Backend chưa hỗ trợ xóa lớp/khoa qua cập nhật.';
      if (existing.data.avatarUrl && !avatar.trim()) er.avatarUrl = 'Backend chưa hỗ trợ xóa ảnh đại diện qua cập nhật.';
    }
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true); setFail(null);
    const body = { fullName: name.trim(), dateOfBirth: isoDob, classDepartment: dept.trim() || null, avatarUrl: avatar.trim() || null };
    const r = editing ? await api.updateStudent(Number(id), body) : await api.createStudent({ ...body, studentCode: code.trim() });
    setBusy(false);
    if (r.ok) { toast(editing ? 'Đã lưu hồ sơ.' : 'Đã thêm sinh viên.'); nav(`/students/${r.data.id}`); return; }
    setFail(r);
    if (r.fieldErrors) setErrs(r.fieldErrors);
    if (r.code === 'STUDENT_CODE_ALREADY_EXISTS') setErrs({ studentCode: r.message });
  };

  if (editing && existing.loading && !existing.data) return <Loading />;
  if (editing && existing.error) return <ErrorBox error={existing.error} onRetry={existing.reload} />;

  return (
    <>
      <PageHeader title={editing ? 'Sửa hồ sơ sinh viên' : 'Thêm sinh viên'} back={{ to: editing ? `/students/${id}` : '/students', label: 'Quay lại' }} />
      <form className="panel" onSubmit={submit} noValidate style={{ maxWidth: 760 }}>
        <div className="form-grid">
          <TextField label="MSSV" value={code} onChange={(e) => setCode(e.target.value)} disabled={editing} error={errs.studentCode} hint="4–12 chữ hoặc số; Backend tự viết hoa." />
          <TextField label="Họ tên" value={name} onChange={(e) => setName(e.target.value)} error={errs.fullName} />
          <TextField label="Ngày sinh" value={dob} onChange={(e) => setDob(e.target.value)} placeholder="dd/MM/yyyy" error={errs.dateOfBirth} />
          <TextField label="Lớp / khoa" value={dept} onChange={(e) => setDept(e.target.value)} error={errs.classDepartment} />
          <div className="full"><TextField label="Ảnh đại diện (URL)" value={avatar} onChange={(e) => setAvatar(e.target.value)} error={errs.avatarUrl} /></div>
        </div>
        <FailNote error={fail && !fail.fieldErrors && fail.code !== 'STUDENT_CODE_ALREADY_EXISTS' ? fail : null} />
        <div className="row"><Button variant="primary" type="submit" busy={busy}>Lưu</Button><Button onClick={() => nav(-1)}>Hủy</Button></div>
      </form>
    </>
  );
}

function DemoStudentForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const existing = useDemo<DemoReaderView | null>(() => (id ? demoBackend.getReader(id) : ok(null)), [id]);
  const init: Partial<DemoReader> = existing.ok && existing.data ? existing.data : {};
  const [v, setV] = useState({ studentCode: init.studentCode ?? '', fullName: init.fullName ?? '', email: init.email ?? '', phone: init.phone ?? '', faculty: init.faculty ?? '', cohort: init.cohort ?? '' });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const r = demoBackend.saveReader({ ...v, id });
    if (r.ok) { toast('Đã lưu.'); nav(`/students/${r.data.id}`); } else setErr(r.message);
  };
  return (
    <>
      <PageHeader title={id ? 'Sửa sinh viên' : 'Thêm sinh viên'} back={{ to: '/students', label: 'Quay lại' }} />
      <form className="panel" onSubmit={submit} style={{ maxWidth: 760 }}>
        <div className="form-grid">
          <TextField label="MSSV (8 chữ số)" value={v.studentCode} onChange={set('studentCode')} />
          <TextField label="Họ tên" value={v.fullName} onChange={set('fullName')} />
          <TextField label="Email" value={v.email} onChange={set('email')} />
          <TextField label="Điện thoại" value={v.phone} onChange={set('phone')} />
          <TextField label="Khoa" value={v.faculty} onChange={set('faculty')} />
          <TextField label="Khóa" value={v.cohort} onChange={set('cohort')} />
        </div>
        {err && <Note tone="red">{err}</Note>}
        <div className="row"><Button variant="primary" type="submit">Lưu</Button><Button onClick={() => nav(-1)}>Hủy</Button></div>
      </form>
    </>
  );
}

// ======================================================================
// Cấp tài khoản STUDENT (Backend thật)
// ======================================================================
export function StudentAccount() {
  const { id } = useParams();
  const nav = useNavigate();
  const sid = Number(id);
  const q = useAsync(() => api.getStudent(sid), [sid]);
  const [username, setUsername] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<Fail | null>(null);
  const [done, setDone] = useState<api.UserResponse | null>(null);
  const [unsure, setUnsure] = useState(false);

  useEffect(() => { if (q.data && !username) setUsername(q.data.studentCode.toLowerCase()); }, [q.data, username]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const er: Record<string, string> = {};
    if (!/^[A-Za-z0-9._-]{3,80}$/.test(username)) er.username = 'Tên đăng nhập 3–80 ký tự: chữ, số, . _ -';
    if (pw.length < 8) er.password = 'Mật khẩu tối thiểu 8 ký tự.';
    else if (new TextEncoder().encode(pw).length > 72) er.password = 'Mật khẩu tối đa 72 byte.';
    if (pw !== pw2) er.password2 = 'Hai mật khẩu không khớp.';
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true); setFail(null); setUnsure(false);
    const r = await api.createStudentAccount(username, pw, sid); // đúng MỘT request, không tự gửi lại
    setPw(''); setPw2('');
    setBusy(false);
    if (r.ok) { setDone(r.data); return; }
    if (r.code === ERR.NETWORK || r.code === ERR.BAD_RESPONSE || (r.httpStatus ?? 0) >= 500) { setUnsure(true); return; }
    setFail(r);
    if (r.fieldErrors) setErrs(r.fieldErrors);
  };

  if (q.loading && !q.data) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  const s = q.data!;

  if (done) {
    return (
      <>
        <PageHeader title="Đã cấp tài khoản" back={{ to: `/students/${sid}`, label: s.fullName }} />
        <Panel><Note tone="green" title="Tài khoản STUDENT đã được tạo">
          <KV rows={[['Tên đăng nhập', done.username], ['Vai trò', done.role], ['Trạng thái', done.status], ['Mã tài khoản', String(done.id)]]} />
        </Note><div className="row"><Button variant="primary" onClick={() => nav(`/students/${sid}`)}>Xong</Button></div></Panel>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Cấp tài khoản đăng nhập" subtitle={<>{s.fullName} · <span className="mono">{s.studentCode}</span></>} back={{ to: `/students/${sid}`, label: s.fullName }} />
      <form className="panel" onSubmit={submit} noValidate style={{ maxWidth: 560 }}>
        <Note tone="gray">Vai trò cố định là <strong>STUDENT</strong>. Cổng web không tạo tài khoản ADMIN.</Note>
        <TextField label="Tên đăng nhập" value={username} onChange={(e) => setUsername(e.target.value)} error={errs.username} autoComplete="off" />
        <TextField label="Mật khẩu ban đầu" type="password" value={pw} onChange={(e) => setPw(e.target.value)} error={errs.password} autoComplete="new-password" />
        <TextField label="Nhập lại mật khẩu" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} error={errs.password2} autoComplete="new-password" />
        <FailNote error={fail && !fail.fieldErrors ? fail : null} />
        {unsure && (
          <Note tone="amber" title="Chưa biết tài khoản đã được tạo hay chưa">
            Không nhận được phản hồi rõ ràng. Hệ thống không tự gửi lại. <Button onClick={() => nav(`/students/${sid}`)}>Kiểm tra lại hồ sơ</Button>
          </Note>
        )}
        <div className="row"><Button variant="primary" type="submit" busy={busy}>Cấp tài khoản</Button><Button onClick={() => nav(-1)}>Hủy</Button></div>
      </form>
    </>
  );
}
