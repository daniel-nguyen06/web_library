import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { isUnknown, unknownText } from '../api/outcome';
import * as api from '../api/real';
import { COPY_STATUS_LABEL, type Book, type BookCopy, type CopyStatus, type Fail } from '../domain/types';
import { useAsync, useDebounced } from '../state/hooks';
import { BookCover, CopyPill } from '../ui/domain';
import { Button, DataTable, ErrorBox, FailNote, KV, Loading, Modal, Note, PageHeader, Panel, Pill, SearchBox, SelectField, TextField, useConfirm, useToast } from '../ui/kit';
import { ListView } from './common';

/** Dùng chung cho hai cổng; sinh viên chỉ xem. */
export function BookList({ admin = false }: { admin?: boolean }) {
  const nav = useNavigate();
  const base = admin ? '/books' : '/me/books';
  const [q, setQ] = useState(''); const [cat, setCat] = useState('');
  const [page, setPage] = useState(0);
  const dq = useDebounced(q), dcat = useDebounced(cat);
  useEffect(() => setPage(0), [dq, dcat]);
  const r = useAsync(() => api.listBooks({ q: dq, category: dcat, page, sort: 'title,asc' }), [dq, dcat, page], true);
  return (
    <>
      <PageHeader title={admin ? 'Đầu sách' : 'Tra cứu sách'} actions={admin && <Button variant="primary" onClick={() => nav('/books/new')}>Thêm đầu sách</Button>} />
      <div className="toolbar">
        <div className="grow"><SearchBox value={q} onChange={setQ} placeholder="Tên sách, tác giả hoặc ISBN…" /></div>
        <div className="search"><input value={cat} onChange={(e) => setCat(e.target.value)} placeholder="Thể loại" aria-label="Lọc theo thể loại" /></div>
      </div>
      <ListView q={r} rows={r.data} page={page} onPage={setPage} empty="Không có sách phù hợp" hint="Thử từ khóa ngắn hơn hoặc bỏ lọc thể loại.">{(rows) => (admin ? (
        <DataTable caption="Đầu sách" rows={rows} rowKey={(b) => String(b.id)} onRowClick={(b) => nav(`${base}/${b.id}`)} columns={[
          { key: 't', header: 'Sách', render: (b) => <div className="cell-main"><BookCover title={b.title} /><div><strong>{b.title}</strong><small>{b.author ?? '—'}</small></div></div> },
          { key: 'g', header: 'Thể loại', render: (b) => b.category ?? '—' }, { key: 'i', header: 'ISBN', render: (b) => <span className="mono">{b.isbn ?? '—'}</span> },
          { key: 'n', header: 'Còn / tổng', align: 'right', render: (b) => `${b.availableCopies}/${b.totalCopies}` },
        ]} />
      ) : (
        <ul className="item-list">
          {rows.map((b) => (
            <li key={b.id}><button type="button" className="item item-link" onClick={() => nav(`${base}/${b.id}`)}>
              <BookCover title={b.title} />
              <span className="item-body"><strong>{b.title}</strong><small className="muted">{b.author ?? '—'}</small></span>
              <AvailPill b={b} />
            </button></li>
          ))}
        </ul>
      ))}</ListView>
    </>
  );
}
const DbFail = ({ error, next }: { error: Fail | null; next: string }) => (error && isUnknown(error)
  ? <Note tone="amber" title="Chưa rõ đã lưu hay chưa">{unknownText(error)} {next}</Note> : <FailNote error={error} />);
const AvailPill = ({ b }: { b: Book }) => <Pill tone={b.availableCopies ? 'green' : 'gray'}>{b.availableCopies ? `Còn ${b.availableCopies} bản` : 'Hết sách'}</Pill>;

export function BookDetail({ admin = false }: { admin?: boolean }) {
  const id = Number(useParams().id);
  const nav = useNavigate();
  const toast = useToast();
  const conf = useConfirm();
  const r = useAsync(() => api.getBook(id), [id]);
  const [err, setErr] = useState<Fail | null>(null);
  const back = { to: admin ? '/books' : '/me/books', label: admin ? 'Đầu sách' : 'Tra cứu sách' };
  if (r.error) return <><PageHeader title="Sách" back={back} /><ErrorBox error={r.error} onRetry={r.reload} /></>;
  if (!r.data) return <Loading />;
  const b = r.data;
  const remove = async () => {
    if (!(await conf.ask('Xóa đầu sách', `Xóa "${b.title}"? Không khôi phục lại được.`, 'Xóa', true))) return;
    const x = await api.deleteBook(b.id);
    if (x.ok) { toast('Đã xóa đầu sách.'); nav('/books'); } else setErr(x);
  };
  return (
    <>
      <PageHeader title={b.title} subtitle={b.author} back={back} actions={admin && <>
        <Button onClick={() => nav(`/books/${b.id}/edit`)}>Sửa</Button>
        <Button disabled={b.totalCopies > 0} title={b.totalCopies > 0 ? 'Chỉ xóa được đầu sách chưa có bản nào' : undefined} onClick={() => void remove()}>Xóa</Button>
      </>} />
      <FailNote error={err} />
      <div className="book-head">
        <BookCover title={b.title} large />
        <Panel title="Thông tin" className="grow">
          <KV rows={[['Tác giả', b.author ?? '—'], ['Thể loại', b.category ?? '—'], ['Nhà xuất bản', b.publisher ?? '—'], ['ISBN', b.isbn ?? '—'], ['Số bản còn', <AvailPill b={b} />], ['Tổng số bản', String(b.totalCopies)]]} />
        </Panel>
      </div>
      {admin && <Copies book={b} onChanged={r.reload} />}
      {conf.dialog}
    </>
  );
}

function Copies({ book, onChanged }: { book: Book; onChanged: () => void }) {
  const toast = useToast();
  const [page, setPage] = useState(0);
  const q = useAsync(() => api.listCopies({ bookId: book.id, page, size: 20 }), [book.id, page], true);
  const [edit, setEdit] = useState<{ copy: BookCopy; status: CopyStatus } | null>(null);
  const [qty, setQty] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<Fail | null>(null);
  const n = Number(qty);
  const qtyOk = Number.isInteger(n) && n >= 1 && n <= 50;
  const changed = () => { q.reload(); onChanged(); };
  const close = () => { setEdit(null); setQty(null); setErr(null); };
  const run = async (fn: () => Promise<{ ok: true } | Fail>, msg: string) => {
    setBusy(true); setErr(null);
    const r = await fn();
    setBusy(false);
    if (r.ok) { toast(msg); close(); changed(); } else { setErr(r); if (isUnknown(r)) changed(); }
  };
  return (
    <Panel title="Các bản sách" actions={<Button onClick={() => setQty('1')}>Thêm bản</Button>}>
      <ListView q={q} rows={q.data} page={page} onPage={setPage} empty="Chưa có bản nào" hint={'Bấm "Thêm bản" để tạo mã bản sách.'}>{(rows) => (
        <DataTable caption="Bản sách" rows={rows} rowKey={(c) => String(c.id)} columns={[
          { key: 'c', header: 'Mã bản sách', render: (c) => <span className="mono">{c.copyCode}</span> }, { key: 's', header: 'Trạng thái', render: (c) => <CopyPill status={c.status} /> },
          { key: 'x', header: '', align: 'right', render: (c) => (c.status === 'BORROWED' || c.status === 'RESERVED' ? <small className="muted">Trả sách để đổi</small> : <Button onClick={() => setEdit({ copy: c, status: c.status })}>Đổi trạng thái</Button>) },
        ]} />
      )}</ListView>
      {qty !== null && (
        <Modal title="Thêm bản sách" onClose={close} width={400} dismissible={!busy} footer={<>
          <Button onClick={close} disabled={busy}>Hủy</Button>
          <Button variant="primary" busy={busy} disabled={!qtyOk || (!!err && isUnknown(err))} onClick={() => void run(() => api.addCopies(book.id, n), `Đã thêm ${n} bản.`)}>Thêm</Button>
        </>}>
          <TextField label="Số bản" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} error={!qtyOk ? 'Nhập từ 1 đến 50.' : undefined} hint="Hệ thống tự tạo mã cho từng bản." />
          <DbFail error={err} next="Đóng hộp thoại và kiểm tra danh sách bản sách trước khi thêm lần nữa." />
        </Modal>
      )}
      {edit && (
        <Modal title="Đổi trạng thái bản sách" onClose={close} width={400} dismissible={!busy} footer={<>
          <Button onClick={close} disabled={busy}>Hủy</Button>
          <Button variant="primary" busy={busy} disabled={edit.status === edit.copy.status} onClick={() => void run(() => api.setCopyStatus(edit.copy.id, edit.status), 'Đã đổi trạng thái.')}>Lưu</Button>
        </>}>
          <p className="mono" style={{ marginBottom: 12 }}>{edit.copy.copyCode}</p>
          <SelectField label="Trạng thái" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as CopyStatus })}>
            {(['AVAILABLE', 'LOST', 'DAMAGED'] as const).map((s) => <option key={s} value={s}>{COPY_STATUS_LABEL[s]}</option>)}
          </SelectField>
          <FailNote error={err} />
        </Modal>
      )}
    </Panel>
  );
}

export function BookForm() {
  const id = useParams().id;
  const r = useAsync(() => (id ? api.getBook(Number(id)) : Promise.resolve({ ok: true as const, data: null })), [id]);
  if (r.error) return <ErrorBox error={r.error} onRetry={r.reload} />;
  if (r.loading) return <Loading />;
  return <BookFields key={id ?? 'new'} book={r.data ?? null} />;
}

function BookFields({ book }: { book: Book | null }) {
  const nav = useNavigate();
  const toast = useToast();
  const [was] = useState<api.BookInput>(() => ({ isbn: book?.isbn ?? '', title: book?.title ?? '', author: book?.author ?? '', category: book?.category ?? '', publisher: book?.publisher ?? '' }));
  const [v, setV] = useState(was);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<Fail | null>(null); const [noTitle, setNoTitle] = useState(false);
  const set = (k: keyof api.BookInput) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const keys = Object.keys(v) as (keyof api.BookInput)[];
    const clean = Object.fromEntries(keys.map((k) => [k, v[k].trim()])) as unknown as api.BookInput;
    setNoTitle(!clean.title);
    if (!clean.title) return;
    const pick = (ok: (k: keyof api.BookInput) => boolean): Partial<api.BookInput> => Object.fromEntries(keys.filter(ok).map((k) => [k, clean[k]]));
    // Sửa: chỉ gửi trường đã đổi, "" = xóa. Thêm mới: bỏ qua trường trống.
    const changes = pick((k) => clean[k] !== was[k]);
    if (book && Object.keys(changes).length === 0) { nav(`/books/${book.id}`); return; }
    setBusy(true); setErr(null);
    const r = book ? await api.updateBook(book.id, changes) : await api.createBook({ ...pick((k) => !!clean[k]), title: clean.title });
    setBusy(false);
    if (r.ok) { toast('Đã lưu đầu sách.'); nav(`/books/${r.data.id}`); } else setErr(r);
  };
  const fe = err?.fieldErrors ?? {};
  return (
    <>
      <PageHeader title={book ? 'Sửa đầu sách' : 'Thêm đầu sách'} back={{ to: book ? `/books/${book.id}` : '/books', label: 'Quay lại' }} />
      <form className="panel" onSubmit={submit} noValidate style={{ maxWidth: 760 }}>
        <div className="form-grid">
          <div className="full"><TextField label="Tên sách" value={v.title} onChange={set('title')} error={noTitle ? 'Nhập tên sách.' : fe.title} /></div>
          <TextField label="Tác giả" value={v.author} onChange={set('author')} error={fe.author} />
          <TextField label="Thể loại" value={v.category} onChange={set('category')} error={fe.category} />
          <TextField label="Nhà xuất bản" value={v.publisher} onChange={set('publisher')} error={fe.publisher} />
          <TextField label="ISBN" value={v.isbn} onChange={set('isbn')} error={fe.isbn} />
        </div>
        <DbFail error={err} next={book ? 'Lưu lại được: gửi lần nữa cho cùng kết quả.' : 'Tìm tên sách trong danh sách trước khi thêm lại.'} />
        <div className="row"><Button variant="primary" type="submit" busy={busy}>Lưu</Button><Button onClick={() => nav(-1)}>Hủy</Button></div>
      </form>
    </>
  );
}
