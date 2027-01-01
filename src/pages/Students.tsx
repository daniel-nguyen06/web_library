import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { isUnknown } from '../api/outcome';
import * as api from '../api/real';
import * as F from '../domain/fmt';
import type { Fail, Student, UserRow } from '../domain/types';
import { useAsync, useDebounced } from '../state/hooks';
import { useReader } from '../state/reader';
import { CardPill, LoanTable, TxTable } from '../ui/domain';
import {
  Avatar, Button, Chips, DataTable, Empty, ErrorBox, FailNote, KV, Loading, Note, PageHeader, Pager, Panel,
  Pill, SearchBox, TextField, useToast,
} from '../ui/kit';

// ======================================================================
// Danh sách
// ======================================================================
export function StudentList() {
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
    [dkw, ddept, acc, sort, page], true,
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

// ======================================================================
// Chi tiết
// ======================================================================
export function StudentDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const sid = Number(id);
  const rd = useReader();
  const q = useAsync(() => api.getStudent(sid), [sid]);
  const cards = useAsync(() => api.listCards({ studentId: sid, size: 100, sort: 'createdAt,desc' }), [sid, rd.opSeq], true);
  const loans = useAsync(() => api.listLoans({ studentId: sid, status: 'BORROWED', size: 10, sort: 'dueAt,asc' }), [sid, rd.opSeq], true);
  const txs = useAsync(() => api.listTransactions({ studentId: sid, size: 5, sort: 'transactedAt,desc' }), [sid, rd.opSeq], true);
  const current = cards.data?.find((c) => c.managementStatus === 'ACTIVE' && c.issuanceStatus !== 'FAILED');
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
          {current ? <Button variant="primary" onClick={() => nav(`/cards/${current.id}`)}>Mở thẻ hiện hành</Button>
            : <Button variant="primary" disabled={!cards.data} onClick={() => nav(`/students/${s.id}/issue`)}>Phát hành thẻ</Button>}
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
      <Panel title="Thẻ">
        {cards.error ? <ErrorBox error={cards.error} onRetry={cards.reload} /> : !cards.data ? <Loading /> : cards.data.length === 0 ? <Empty title="Chưa có thẻ" hint='Bấm "Phát hành thẻ" để cấp thẻ đầu tiên.' /> : (
          <DataTable caption="Thẻ của sinh viên" rows={cards.data} rowKey={(c) => String(c.id)} onRowClick={(c) => nav(`/cards/${c.id}`)} columns={[
            { key: 'u', header: 'Mã trên thẻ', render: (c) => <span className="mono">{c.cardUid}</span> }, { key: 's', header: 'Trạng thái', render: (c) => <CardPill card={c} /> },
            { key: 'e', header: 'Hết hạn', render: (c) => F.isoDate(c.expiresOn) },
            { key: 'b', header: 'Số dư / nợ', align: 'right', render: (c) => `${F.money(c.synced?.balanceVnd ?? 0)} / ${F.money(c.synced?.debtVnd ?? 0)}` },
            { key: 'a', header: 'Cập nhật lúc', render: (c) => F.isoDateTime(c.synced?.at) },
          ]} />
        )}
      </Panel>
      <Panel title="Sách đang mượn" actions={<Link to={`/loans?studentId=${sid}&status=ALL`}>Xem tất cả</Link>}>
        {loans.error ? <ErrorBox error={loans.error} onRetry={loans.reload} /> : !loans.data ? <Loading /> : loans.data.length ? <LoanTable rows={loans.data} showStudent={false} /> : <Empty title="Không có sách đang mượn" />}
      </Panel>
      <Panel title="Giao dịch gần đây" actions={<Link to={`/transactions?studentId=${sid}`}>Xem tất cả</Link>}>
        {txs.error ? <ErrorBox error={txs.error} onRetry={txs.reload} /> : !txs.data ? <Loading /> : txs.data.length ? <TxTable rows={txs.data} showStudent={false} /> : <Empty title="Chưa có giao dịch" />}
      </Panel>
    </>
  );
}

// ======================================================================
// Form thêm / sửa
// ======================================================================
export function StudentForm() {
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

// ======================================================================
// Cấp tài khoản STUDENT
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
  const [done, setDone] = useState<UserRow | null>(null);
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
    if (isUnknown(r)) { setUnsure(true); return; }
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
