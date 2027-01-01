import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { isUnknown } from '../api/outcome';
import { cardLock, type CardAction, type CardLock } from '../domain/cardLock';
import * as F from '../domain/fmt';
import { isValidPin } from '../domain/rules';
import { opLabel, type CardCheck, type CardInfo, type Fail } from '../domain/types';
import { useReader } from '../state/reader';
import { AdminFail, AppletPill, LockNote, SyncedAt } from './domain';
import { Button, DataTable, Empty, ErrorBox, FailNote, KV, Loading, Modal, Note, Panel, Pill, SecretField, TextField, useToast } from './kit';
import { PinModal } from './PinGate';

/** Lý do khóa thao tác với thẻ đang trong đầu đọc; null khi được phép hoặc khi chưa có thẻ. */
export function useCardLock(action: CardAction): CardLock | null {
  const r = useReader();
  return r.session && r.chip ? cardLock(action, r.chip, r.card, r.unknowns) : null;
}

/** Chọn đầu đọc, cắm và rút thẻ. Lỗi tải danh sách thì dừng lại, chờ người dùng bấm Thử lại. */
export function ReaderPicker({ locked = false }: { locked?: boolean }) {
  const r = useReader();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!r.readers) void r.loadReaders(); }, []);
  if (r.readersError) return <ErrorBox error={r.readersError} onRetry={() => void r.loadReaders()} />;
  if (!r.readers) return <Loading label="Đang tải danh sách đầu đọc…" />;
  return (
    <>
      {r.readers.length === 0 && <Empty title="Backend chưa có đầu đọc nào" hint="Bật PC/SC trên Backend rồi tải lại." action={<Button onClick={() => void r.loadReaders()}>Tải lại</Button>} />}
      {!r.session && r.readers.length > 0 && (
        <div className="stack" role="radiogroup" aria-label="Chọn đầu đọc" style={{ gap: 0 }}>
          {r.readers.map((d) => (
            <label key={d.name} className="check" style={{ opacity: d.configured ? 1 : 0.6 }}>
              <input type="radio" name="reader" checked={r.selected === d.name} disabled={!d.configured || r.busy} onChange={() => r.select(d.name)} />
              <span><strong>{d.name}</strong> {!d.configured && <Pill>Không dùng</Pill>}</span>
            </label>
          ))}
        </div>
      )}
      {r.sessionNote && <FailOrNote note={r.sessionNote} />}
      <div className="row" style={{ marginTop: 10 }}>
        {!r.session
          ? <Button variant="primary" busy={r.phase === 'connecting'} disabled={!r.selected || r.busy} onClick={() => void r.insert()}>Cắm thẻ</Button>
          : <>
            <Button onClick={() => void r.refresh()} disabled={r.busy || locked}>Đọc lại trạng thái</Button>
            <Button variant="danger" onClick={() => void r.eject()} disabled={r.busy || locked}>Rút thẻ</Button>
          </>}
      </div>
    </>
  );
}
const FailOrNote = ({ note }: { note: Fail }) => (note.code === 'SESSION_CLOSED' ? <Note tone="amber">{note.message}</Note> : <FailNote error={note} />);

/** Thẻ đang trong đầu đọc: nguồn duy nhất cho mọi giao dịch tại quầy. */
export function CardSlot({ action, expect, locked }: { action: CardAction | 'none'; expect?: { cardId: number; label: string }; locked?: boolean }) {
  const r = useReader();
  const lock = useCardLock(action === 'none' ? 'read' : action);
  const led = r.phase === 'connected' ? 'led-on' : r.phase === 'idle' ? '' : 'led-busy';
  const wrong = expect && r.chip && r.chip.cardId !== expect.cardId;
  return (
    <Panel title={<><span className={`led ${led}`} aria-hidden="true" />Thẻ trong đầu đọc</>} actions={r.chip && <AppletPill state={r.chip.appletState} />}>
      {r.session && r.chip && r.phase !== 'connecting' && (
        <>
          <KV rows={[
            ['Sinh viên', r.card?.studentName ? <Link to={`/students/${r.card.studentId}`}>{r.card.studentName} ({r.card.studentCode})</Link> : r.chip.studentId ? <Link to={`/students/${r.chip.studentId}`}>Hồ sơ #{r.chip.studentId}</Link> : '—'],
            ['Mã trên thẻ', <span className="mono">{r.chip.cardUid}</span>],
            ...(r.card ? [
              ['Số dư / nợ (đồng bộ)', `${F.money(r.card.synced?.balanceVnd ?? 0)} / ${F.money(r.card.synced?.debtVnd ?? 0)}`],
              ['Hạn thẻ', F.isoDate(r.card.expiresOn)],
            ] as [string, ReactNode][] : []),
          ]} />
          {r.card && <SyncedAt at={r.card.synced?.at} />}
          {wrong ? <Note tone="red" title="Không đúng thẻ">Cần cắm {expect.label}. Rút thẻ này ra và cắm đúng thẻ.</Note>
            : action !== 'none' && <LockNote lock={lock} />}
          {r.chip.cardId && !r.card && <Button onClick={() => void r.reloadCard()}>Tải lại hồ sơ thẻ</Button>}
        </>
      )}
      <ReaderPicker locked={locked} />
    </Panel>
  );
}

// ======================================================================
// Hộp thoại dùng ở nhiều trang
// ======================================================================

/** Mở khóa: thủ thư kiểm tra giấy tờ, sinh viên nhập PIN mới hai lần. */
export function UnblockModal({ onClose, onUnknown }: { onClose: () => void; onUnknown: (f: Fail) => void }) {
  const r = useReader();
  const toast = useToast();
  const [checked, setChecked] = useState(false);
  const [n, setN] = useState(''); const [n2, setN2] = useState('');
  const [err, setErr] = useState<Fail | null>(null); const [busy, setBusy] = useState(false);
  const bad = !checked || !isValidPin(n) || n !== n2;
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (bad || busy) return;
    const once = n;
    setN(''); setN2(''); setBusy(true); setErr(null);
    const res = await r.unblock(once);
    setBusy(false);
    if (res.ok) { toast('Đã mở khóa. Sinh viên dùng PIN mới.'); onClose(); }
    else if (isUnknown(res)) { onUnknown(res); onClose(); }
    else setErr(res);
  };
  return (
    <Modal title="Mở khóa PIN" onClose={onClose} width={440} dismissible={!busy} footer={<><Button onClick={onClose} disabled={busy}>Hủy</Button><Button variant="primary" busy={busy} disabled={bad} onClick={() => void submit()}>Mở khóa</Button></>}>
      <form onSubmit={submit}>
        <p>Chủ thẻ: <strong>{r.card?.studentName ?? '—'}</strong> {r.card?.studentCode && `(${r.card.studentCode})`}</p>
        <label className="check"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} /> <span>Tôi đã kiểm tra giấy tờ và đúng là chủ thẻ</span></label>
        <SecretField label="PIN mới (sinh viên nhập)" value={n} onChange={setN} max={6} error={n && !isValidPin(n) ? 'PIN gồm 4–6 chữ số.' : undefined} />
        <SecretField label="Nhập lại PIN mới" value={n2} onChange={setN2} max={6} error={n2 && n !== n2 ? 'Hai PIN không khớp.' : undefined} />
        <AdminFail error={err} /><button type="submit" hidden />
      </form>
    </Modal>
  );
}

/** Gia hạn: cần thẻ trong đầu đọc, không cần PIN. */
export function RenewModal({ card, onClose, onUnknown, onDone }: { card: CardInfo; onClose: () => void; onUnknown: (f: Fail) => void; onDone: () => void }) {
  const r = useReader();
  const toast = useToast();
  const today = F.todayIso();
  const base = card.expiresOn && card.expiresOn > today ? card.expiresOn : today;
  const [date, setDate] = useState(() => `${Number(base.slice(0, 4)) + 1}${base.slice(4)}`.replace(/-02-29$/, '-02-28'));
  const [err, setErr] = useState<Fail | null>(null); const [busy, setBusy] = useState(false);
  const problem = !/^\d{4}-\d{2}-\d{2}$/.test(date) || date <= base ? `Hạn mới phải sau ${F.isoDate(base)}.` : date > F.todayIso(10) ? 'Hạn mới tối đa 10 năm kể từ hôm nay.' : undefined;
  const submit = async () => {
    if (problem || busy) return;
    setBusy(true); setErr(null);
    const res = await r.renew(date);
    setBusy(false);
    if (res.ok) { toast(`Đã gia hạn đến ${F.isoDate(res.data.expiresOn)}.`); onDone(); onClose(); }
    else if (isUnknown(res)) { onUnknown(res); onClose(); }
    else setErr(res);
  };
  return (
    <Modal title="Gia hạn thẻ" onClose={onClose} width={440} dismissible={!busy} footer={<><Button onClick={onClose} disabled={busy}>Hủy</Button><Button variant="primary" busy={busy} disabled={!!problem} onClick={() => void submit()}>Gia hạn</Button></>}>
      <p>Hạn hiện tại: <strong>{F.isoDate(card.expiresOn)}</strong></p>
      <TextField label="Hạn mới" type="date" value={date} max={F.todayIso(10)} onChange={(e) => setDate(e.target.value)} error={problem} />
      <p className="field-hint">Không cần PIN. Giữ thẻ trong đầu đọc cho tới khi xong.</p>
      <AdminFail error={err} />
    </Modal>
  );
}

/** "Đối soát thẻ này": so chip với cơ sở dữ liệu, chỉ tạo cảnh báo. */
export function CheckCardButton({ onChecked }: { onChecked?: () => void }) {
  const r = useReader();
  const lock = useCardLock('reconcile');
  const [open, setOpen] = useState(false);
  const [res, setRes] = useState<CardCheck | null>(null);
  const [err, setErr] = useState<Fail | null>(null);
  return (
    <>
      <Button disabled={!r.session || !!lock || r.busy} onClick={() => { setRes(null); setErr(null); setOpen(true); }}>Đối soát thẻ này</Button>
      {open && (
        <PinModal title="Đối soát thẻ với hệ thống" confirm="Đối soát" onClose={() => setOpen(false)} onSubmit={async (pin) => {
          const x = await r.checkCard(pin);
          if (x.ok) { setRes(x.data); onChecked?.(); } else if (x.code !== 'CARD_PIN_INCORRECT') setErr(x);
          return x;
        }}><p>So số dư, nợ, sách đang mượn và lịch sử trên thẻ với hệ thống. Không sửa dữ liệu.</p></PinModal>
      )}
      {(res || err) && (
        <Modal title="Kết quả đối soát thẻ" onClose={() => { setRes(null); setErr(null); }} footer={<Button variant="primary" onClick={() => { setRes(null); setErr(null); }}>Đóng</Button>}>
          <AdminFail error={err} />
          {res?.matched && <Note tone="green" title="Khớp">Dữ liệu trên thẻ trùng với hệ thống.</Note>}
          {res && !res.matched && (
            <>
              <Note tone="amber" title={`Có ${res.differences.length} điểm lệch`}>Hệ thống đã tạo cảnh báo. <Link to="/reconciliation">Xử lý ở trang Đối soát</Link>.</Note>
              <DataTable caption="Điểm lệch" rows={res.differences} rowKey={(d) => d.type} columns={[
                { key: 't', header: 'Loại', render: (d) => opLabel(d.type) }, { key: 'c', header: 'Trên thẻ', render: (d) => d.chip ?? '—' }, { key: 'd', header: 'Hệ thống', render: (d) => d.database ?? '—' },
              ]} />
            </>
          )}
        </Modal>
      )}
    </>
  );
}
