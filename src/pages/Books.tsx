import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { demoBackend } from '../demo/backend';
import { CATEGORIES } from '../demo/store';
import { COPY_STATUS_LABEL, ok, type Book, type CopyStatus } from '../domain/types';
import { useDemo } from '../state/hooks';
import { BookCover, CopyPill } from '../ui/domain';
import { Button, Chips, DataTable, Empty, FailNote, KV, Modal, Note, PageHeader, Panel, SearchBox, SelectField, TextArea, TextField, useToast } from '../ui/kit';
import type { Fail } from '../domain/types';
import { Res } from './common';

export function BookList() {
  const nav = useNavigate();
  const [q, setQ] = useState(''); const [cat, setCat] = useState('Tất cả');
  const r = useDemo(() => demoBackend.listBooks(q, cat), [q, cat]);
  return (
    <>
      <PageHeader title="Kho sách" subtitle="Danh mục đầu sách (dữ liệu mô phỏng)" actions={<Button variant="primary" onClick={() => nav('/books/new')}>Thêm đầu sách</Button>} />
      <div className="toolbar"><SearchBox value={q} onChange={setQ} placeholder="Tên sách, tác giả, ISBN…" />
        <Chips label="Thể loại" value={cat} onChange={setCat} options={['Tất cả', ...CATEGORIES].map((c) => ({ value: c, label: c }))} /></div>
      <Res r={r}>{(bs) => bs.length === 0 ? <Empty title="Không có sách phù hợp" /> : (
        <DataTable caption="Đầu sách" rows={bs} rowKey={(b) => b.id} onRowClick={(b) => nav('/books/' + b.id)} columns={[
          { key: 'c', header: '', width: '56px', render: (b) => <BookCover title={b.title} bg={b.coverBg} fg={b.coverFg} /> },
          { key: 't', header: 'Tên sách', render: (b) => <strong>{b.title}</strong> }, { key: 'a', header: 'Tác giả', render: (b) => b.author },
          { key: 'g', header: 'Thể loại', render: (b) => b.category },
          { key: 'n', header: 'Còn / Tổng', align: 'right', render: (b) => `${b.availableCopies}/${b.totalCopies}` },
        ]} />
      )}</Res>
    </>
  );
}

export function BookDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const r = useDemo(() => demoBackend.getBook(id), [id]);
  const copies = useDemo(() => demoBackend.listCopies(id), [id]);
  const [edit, setEdit] = useState<{ id: string | null; shelf: string; status: CopyStatus } | null>(null);
  const [err, setErr] = useState<Fail | null>(null);
  const save = () => {
    if (!edit) return;
    const res = demoBackend.saveCopy(id, edit.id, edit.shelf.trim(), edit.status);
    if (res.ok) { toast('Đã lưu bản sách.'); setEdit(null); setErr(null); } else setErr(res);
  };
  return (
    <Res r={r}>{(b) => (
      <>
        <PageHeader title={b.title} subtitle={b.author} back={{ to: '/books', label: 'Kho sách' }} actions={<Button onClick={() => nav(`/books/${b.id}/edit`)}>Sửa</Button>} />
        <div className="grid grid-main">
          <div>
            <Panel title="Thông tin"><KV rows={[['Thể loại', b.category], ['NXB', b.publisher], ['Năm', String(b.year)], ['ISBN', b.isbn], ['Số trang', String(b.pages)], ['Còn / Tổng', `${b.availableCopies}/${b.totalCopies}`]]} />
              <p>{b.description}</p></Panel>
            <Panel title="Các bản sách" actions={<Button onClick={() => setEdit({ id: null, shelf: '', status: 'AVAILABLE' })}>Thêm bản</Button>}>
              <Res r={copies}>{(cs) => (
                <DataTable caption="Bản sách" rows={cs} rowKey={(c) => c.id} onRowClick={(c) => c.status !== 'BORROWED' && setEdit({ id: c.id, shelf: c.shelf, status: c.status })} columns={[
                  { key: 'i', header: 'Mã bản', render: (c) => <span className="mono">{c.id}</span> }, { key: 's', header: 'Kệ', render: (c) => c.shelf },
                  { key: 't', header: 'Trạng thái', render: (c) => <CopyPill status={c.status} /> },
                ]} />
              )}</Res>
              <p className="field-hint">Bản đang được mượn không sửa được; trả sách để đổi trạng thái.</p>
            </Panel>
          </div>
          <BookCover title={b.title} bg={b.coverBg} fg={b.coverFg} large />
        </div>
        {edit && (
          <Modal title={edit.id ? `Sửa bản ${edit.id}` : 'Thêm bản sách'} onClose={() => { setEdit(null); setErr(null); }} width={400}
            footer={<><Button onClick={() => setEdit(null)}>Hủy</Button><Button variant="primary" onClick={save}>Lưu</Button></>}>
            {!edit.id && <p>Mã bản mới: <span className="mono">{demoBackend.previewNextCopyId(b.id)}</span></p>}
            <TextField label="Kệ" value={edit.shelf} onChange={(e) => setEdit({ ...edit, shelf: e.target.value })} />
            <SelectField label="Trạng thái" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as CopyStatus })}>
              {(['AVAILABLE', 'DAMAGED', 'LOST'] as CopyStatus[]).map((s) => <option key={s} value={s}>{COPY_STATUS_LABEL[s]}</option>)}
            </SelectField>
            <FailNote error={err} />
          </Modal>
        )}
      </>
    )}</Res>
  );
}

export function BookForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const ex = useDemo<Book | null>(() => (id ? demoBackend.getBook(id) : ok(null)), [id]);
  const b = ex.ok ? ex.data : null;
  const [v, setV] = useState({ title: b?.title ?? '', author: b?.author ?? '', category: b?.category ?? CATEGORIES[0], publisher: b?.publisher ?? '', year: String(b?.year ?? new Date().getFullYear()), isbn: b?.isbn ?? '', pages: String(b?.pages ?? ''), description: b?.description ?? '' });
  const [copies, setCopies] = useState('1');
  const [err, setErr] = useState<Fail | null>(null);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  const submit = () => {
    const r = demoBackend.saveBook({ ...(id ? { id } : {}), title: v.title.trim(), author: v.author.trim(), category: v.category, publisher: v.publisher, year: Number(v.year) || 0, isbn: v.isbn, pages: Number(v.pages) || 0, description: v.description }, id ? 0 : Number(copies) || 0);
    if (r.ok) { toast('Đã lưu đầu sách.'); nav('/books/' + r.data.id); } else setErr(r);
  };
  return (
    <>
      <PageHeader title={id ? 'Sửa đầu sách' : 'Thêm đầu sách'} back={{ to: id ? '/books/' + id : '/books', label: 'Quay lại' }} />
      <Panel>
        <div className="form-grid">
          <TextField label="Tên sách" value={v.title} onChange={set('title')} />
          <TextField label="Tác giả" value={v.author} onChange={set('author')} />
          <SelectField label="Thể loại" value={v.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</SelectField>
          <TextField label="Nhà xuất bản" value={v.publisher} onChange={set('publisher')} />
          <TextField label="Năm" inputMode="numeric" value={v.year} onChange={set('year')} />
          <TextField label="ISBN" value={v.isbn} onChange={set('isbn')} />
          <TextField label="Số trang" inputMode="numeric" value={v.pages} onChange={set('pages')} />
          {!id && <TextField label="Số bản ban đầu" inputMode="numeric" value={copies} onChange={(e) => setCopies(e.target.value)} />}
        </div>
        <TextArea label="Mô tả" value={v.description} onChange={set('description')} />
        <FailNote error={err} />
        <div className="row"><Button onClick={() => nav(-1)}>Hủy</Button><Button variant="primary" onClick={submit}>Lưu</Button></div>
      </Panel>
      <Note tone="gray">Quản lý kho sách đang ở Chế độ Demo — Backend chưa có API sách.</Note>
    </>
  );
}
