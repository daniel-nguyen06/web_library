import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { isUnknown } from '../api/outcome';
import { commandLabel, swMeaning } from '../domain/apdu';
import * as F from '../domain/fmt';
import { preparePhoto, type PreparedPhoto } from '../domain/photo';
import { isValidPin } from '../domain/rules';
import { opLabel, type Fail } from '../domain/types';
import { useReader } from '../state/reader';
import { CardSlot, CheckCardButton, RenewModal, UnblockModal, useCardLock } from '../ui/CardSlot';
import { AdminFail, LockNote, UnknownPanel } from '../ui/domain';
import { Button, DataTable, Empty, FailNote, KV, Modal, Note, PageHeader, Panel, Pill, SecretField, TextField, useToast } from '../ui/kit';
import { PinModal } from '../ui/PinGate';

type ModalName = 'pin' | 'change' | 'unblock' | 'renew' | 'profile' | 'photo';
type Auth = { label: string; tone: 'green' | 'red' | 'amber' | 'gray' };
const AUTH: Record<string, Auth> = {
  VERIFIED: { label: 'Thẻ thật (đã kiểm chữ ký RSA)', tone: 'green' }, FAILED: { label: 'Không xác nhận được thẻ thật', tone: 'red' },
  NOT_ENROLLED: { label: 'Chưa ghi danh khóa', tone: 'amber' }, BLANK: { label: 'Thẻ trắng, chưa có khóa', tone: 'gray' },
};

export function ReaderPage() {
  const r = useReader();
  const [modal, setModal] = useState<ModalName | null>(null);
  const [unknown, setUnknown] = useState<{ what: string; error: Fail } | null>(null);
  const [err, setErr] = useState<Fail | null>(null);
  const readLock = useCardLock('read');
  const writeLock = useCardLock('write');
  const unblockLock = useCardLock('unblock');
  const renewLock = useCardLock('renew');

  const chip = r.phase === 'connected' ? r.chip : null;
  useEffect(() => { if (r.session) { setErr(null); setUnknown(null); } }, [r.session]);
  const close = () => setModal(null);
  const open = (m: ModalName) => { setErr(null); setModal(m); };
  const read = async (fn: () => Promise<{ ok: true } | Fail>) => { setErr(null); const x = await fn(); if (!x.ok) setErr(x); };
  // Thẻ bị hủy trả cardAuth = FAILED theo thiết kế; không được hiển thị như thẻ giả.
  const auth: Auth | null = !chip ? null : chip.appletState === 'DESTROYED' ? { label: 'Không kiểm tra (thẻ đã bị hủy)', tone: 'gray' } : AUTH[chip.cardAuth ?? ''] ?? { label: 'Chưa rõ', tone: 'amber' };

  return (
    <>
      <PageHeader title="Đầu đọc thẻ" subtitle="Cắm thẻ, xem trạng thái và theo dõi từng lệnh Backend gửi xuống thẻ." />
      {unknown && <UnknownPanel what={unknown.what} error={unknown.error} />}
      <div className="grid grid-2">
        <CardSlot action="none" />
        <Panel title="Trạng thái trên chip">
          {!chip ? <Empty title="Chưa có thẻ" hint="Cắm thẻ để đọc trạng thái." /> : (
            <>
              <KV rows={[
                ['Xác thực thẻ', auth && <Pill tone={auth.tone}>{auth.label}</Pill>],
                ['Đối soát', chip.reconcileRequired ? <Pill tone="amber">Cần đối soát</Pill> : <Pill tone="green">Không vướng</Pill>],
                ['Số lần thử PIN còn lại', `${chip.pinTriesLeft}/3`], ['Số lượt PUK còn lại', `${chip.pukTriesLeft}/5`],
                ['Đọc lúc', F.isoDateTime(chip.readAt)],
              ]} />
              <LockNote lock={readLock ?? writeLock} />
            </>
          )}
        </Panel>
      </div>

      {chip && chip.appletState !== 'BLANK' && (
        <Panel title="Thao tác với thẻ" actions={r.pinVerified ? <Pill tone="green">PIN đã xác thực</Pill> : undefined}>
          <div className="row">
            {!r.pinVerified && <Button variant="primary" disabled={!!readLock || r.busy} onClick={() => open('pin')}>Nhập PIN để đọc thẻ</Button>}
            {r.pinVerified && <>
              <Button disabled={r.busy} onClick={() => void read(r.loadProfile)}>Đọc hồ sơ</Button>
              <Button disabled={r.busy} onClick={() => void read(r.loadWallet)}>Đọc ví và lịch sử</Button>
              <Button disabled={r.busy} onClick={() => open('photo')}>Ảnh thẻ</Button>
              <Button disabled={r.busy || !!writeLock || !r.profile} onClick={() => open('profile')}>Sửa hồ sơ trên thẻ</Button>
            </>}
            <Button disabled={r.busy || !!writeLock} onClick={() => open('change')}>Đổi PIN</Button>
            <Button variant={chip.appletState === 'PIN_BLOCKED' ? 'primary' : 'default'} disabled={r.busy || !!unblockLock} onClick={() => open('unblock')}>Mở khóa PIN</Button>
            <Button disabled={r.busy || !!renewLock} onClick={() => open('renew')}>Gia hạn thẻ</Button>
            <CheckCardButton />
          </div>
          <AdminFail error={err} />
          {r.profile && (
            <><hr className="sep" />
              <h3 style={{ marginBottom: 10 }}>Hồ sơ đọc từ chip lúc {F.isoDateTime(r.profile.readAt)}</h3>
              <KV rows={[
                ['Họ tên', r.profile.fullName], ['MSSV', <span className="mono">{r.profile.studentCode}</span>],
                ['Ngày sinh', F.isoDate(r.profile.birthDate)], ['Lớp / khoa', r.profile.classDepartment || '—'], ['Hạn thẻ', F.isoDate(r.profile.expiryDate)],
              ]} /></>
          )}
          {r.wallet && <ChipWalletView />}
        </Panel>
      )}

      <ApduPanel />

      {modal === 'pin' && (
        <PinModal title="Nhập PIN để đọc thẻ" confirm="Xác thực" onClose={close} onSubmit={async (pin) => {
          const x = await r.verifyPin(pin);
          if (!x.ok && x.code !== 'CARD_PIN_INCORRECT') setErr(x);
          return x;
        }} />
      )}
      {modal === 'change' && <ChangePinModal onClose={close} onUnknown={(error) => setUnknown({ what: 'đổi PIN', error })} />}
      {modal === 'unblock' && <UnblockModal onClose={close} onUnknown={(error) => setUnknown({ what: 'mở khóa', error })} />}
      {modal === 'renew' && r.card && <RenewModal card={r.card} onClose={close} onDone={() => undefined} onUnknown={(error) => setUnknown({ what: 'gia hạn', error })} />}
      {modal === 'profile' && <ProfileModal onClose={close} onUnknown={(error) => setUnknown({ what: 'ghi hồ sơ', error })} />}
      {modal === 'photo' && <PhotoModal canWrite={!writeLock} onClose={close} onUnknown={(error) => setUnknown({ what: 'ghi ảnh', error })} />}
    </>
  );
}

function ChipWalletView() {
  const w = useReader().wallet!;
  return (
    <>
      <hr className="sep" />
      <h3 style={{ marginBottom: 10 }}>Ví đọc từ chip lúc {F.isoDateTime(w.readAt)}</h3>
      <KV rows={[['Số dư', F.money(w.balanceVnd)], ['Nợ phạt', F.money(w.debtVnd)]]} />
      <h3 style={{ margin: '16px 0 8px' }}>Sách đang mượn ({w.borrowed.length})</h3>
      {w.borrowed.length === 0 ? <p className="muted">Không có.</p> : (
        <DataTable caption="Sách đang mượn trên thẻ" rows={w.borrowed} rowKey={(b) => b.copyCode} columns={[
          { key: 'b', header: 'Sách', render: (b) => b.bookTitle ?? '—' }, { key: 'c', header: 'Mã bản', render: (b) => <span className="mono">{b.copyCode}</span> },
          { key: 'd', header: 'Hạn trả', render: (b) => <>{F.isoDate(b.dueAt)} {b.overdue && <Pill tone="red">Quá hạn</Pill>}</> },
        ]} />
      )}
      <h3 style={{ margin: '16px 0 8px' }}>Lịch sử trên thẻ ({w.history.length})</h3>
      {w.history.length === 0 ? <p className="muted">Chưa có giao dịch.</p> : (
        <DataTable caption="Lịch sử trên thẻ" rows={w.history.map((h, i) => ({ ...h, i }))} rowKey={(h) => String(h.i)} columns={[
          { key: 't', header: 'Loại', render: (h) => opLabel(h.type) }, { key: 'a', header: 'Thời gian', render: (h) => F.isoDateTime(h.at) },
          { key: 'b', header: 'Sách', render: (h) => h.bookTitle ?? h.copyCode ?? '—' }, { key: 'm', header: 'Số tiền', align: 'right', render: (h) => (h.amountVnd ? F.money(h.amountVnd) : '—') },
        ]} />
      )}
    </>
  );
}

/** Log APDU của phiên: phần trình diễn cách Backend nói chuyện với Java Card. */
function ApduPanel() {
  const r = useReader();
  const { session, busy, opSeq, loadApduLog } = r;
  // Tải lại sau mỗi thao tác; không polling.
  useEffect(() => { if (session && !busy) void loadApduLog(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [session, opSeq]);
  return (
    <Panel title="Log APDU của phiên" actions={<Button onClick={() => void loadApduLog()} disabled={!session || busy}>Tải lại log</Button>}>
      <p className="field-hint" style={{ marginBottom: 10 }}>
        50 lệnh gần nhất, mới nhất ở trên. Không hiển thị nội dung lệnh nên không lộ PIN.{!session && r.apduLog.length > 0 && ' Phiên đã đóng, đây là log của phiên vừa rồi.'}
      </p>
      {r.apduLog.length === 0 ? <Empty title="Chưa có lệnh nào" hint="Cắm thẻ để bắt đầu một phiên." /> : (
        <DataTable caption="Log APDU" rows={r.apduLog.map((e, i) => ({ ...e, i }))} rowKey={(e) => `${e.at}-${e.i}`} columns={[
          { key: 'at', header: 'Giờ', render: (e) => <span className="mono">{F.clock(e.at)}</span> },
          { key: 'cmd', header: 'Lệnh', render: (e) => { const l = commandLabel(e.command); return <><strong>{l ?? e.command}</strong>{l && <><br /><small className="mono muted">{e.command}</small></>}</>; } },
          { key: 'ins', header: 'INS', render: (e) => <span className="apdu-hex">{e.ins}</span> },
          { key: 'len', header: 'Gửi / nhận', align: 'right', render: (e) => `${e.sentLength} / ${e.receivedLength} byte` },
          { key: 'sw', header: 'SW', render: (e) => <span className="apdu-hex">{e.sw ?? '—'}</span> },
          { key: 'mean', header: 'Ý nghĩa', render: (e): ReactNode => { const m = swMeaning(e); return <Pill tone={m.tone}>{m.text}</Pill>; } },
          { key: 'ms', header: 'Thời gian chạy', align: 'right', render: (e) => `${e.durationMs} ms` },
        ]} />
      )}
    </Panel>
  );
}

interface MP { onClose: () => void; onUnknown: (f: Fail) => void }

function ChangePinModal({ onClose, onUnknown }: MP) {
  const r = useReader();
  const toast = useToast();
  const [o, setO] = useState(''); const [n, setN] = useState(''); const [n2, setN2] = useState('');
  const [err, setErr] = useState<Fail | null>(null); const [busy, setBusy] = useState(false);
  const bad = !isValidPin(o) || !isValidPin(n) || n !== n2 || o === n;
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (bad || busy) return;
    const [oldPin, newPin] = [o, n];
    setO(''); setN(''); setN2(''); setBusy(true); setErr(null);
    const res = await r.changePin(oldPin, newPin);
    setBusy(false);
    if (res.ok) { toast('Đã đổi PIN.'); onClose(); }
    else if (isUnknown(res)) { onUnknown(res); onClose(); }
    else setErr(res);
  };
  return (
    <Modal title="Đổi PIN của thẻ" onClose={onClose} width={420} dismissible={!busy} footer={<><Button onClick={onClose} disabled={busy}>Hủy</Button><Button variant="primary" busy={busy} disabled={bad} onClick={() => void submit()}>Đổi PIN</Button></>}>
      <form onSubmit={submit}>
        <SecretField label="PIN hiện tại" value={o} onChange={setO} max={6} autoFocus />
        <SecretField label="PIN mới" value={n} onChange={setN} max={6} error={n && o === n ? 'PIN mới phải khác PIN hiện tại.' : undefined} />
        <SecretField label="Nhập lại PIN mới" value={n2} onChange={setN2} max={6} error={n2 && n !== n2 ? 'Hai PIN không khớp.' : undefined} />
        <AdminFail error={err} /><button type="submit" hidden />
      </form>
    </Modal>
  );
}

const utf8 = (s: string) => new TextEncoder().encode(s.normalize('NFC')).length;

function ProfileModal({ onClose, onUnknown }: MP) {
  const r = useReader();
  const toast = useToast();
  // Chốt giá trị lúc mở hộp thoại: chỉ gửi trường đã đổi so với thẻ.
  const [was] = useState(() => ({ name: r.profile?.fullName ?? '', dob: r.profile?.birthDate ?? null, dept: r.profile?.classDepartment ?? '' }));
  const [name, setName] = useState(was.name);
  const [dob, setDob] = useState(was.dob ? F.isoDate(was.dob) : '');
  const [dept, setDept] = useState(was.dept);
  const [err, setErr] = useState<Fail | null>(null); const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<string | null>(null);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    const nm = name.trim(), dp = dept.trim();
    const iso = dob.trim() ? F.parseVnDate(dob) : null;
    if (!nm) return setLocal('Họ tên không được để trống.');
    if (utf8(nm) > 48) return setLocal('Họ tên tối đa 48 byte trên thẻ (chữ có dấu chiếm 2–3 byte).');
    if (utf8(dp) > 32) return setLocal('Lớp / khoa tối đa 32 byte trên thẻ (chữ có dấu chiếm 2–3 byte).');
    if (dob.trim() && !iso) return setLocal('Ngày sinh dạng dd/MM/yyyy.');
    if (!iso && was.dob) return setLocal('Ngày sinh trên thẻ không xóa được. Nhập ngày đúng hoặc giữ nguyên.');
    // null = giữ nguyên, "" = xóa.
    const patch = { fullName: nm === was.name ? null : nm, dateOfBirth: iso === was.dob ? null : iso, classDepartment: dp === was.dept ? null : dp };
    if (patch.fullName === null && patch.dateOfBirth === null && patch.classDepartment === null) return setLocal('Chưa có thay đổi nào để ghi.');
    setLocal(null); setBusy(true); setErr(null);
    const res = await r.updateProfile(patch);
    setBusy(false);
    if (res.ok) {
      if (res.data.mysqlSynced === false) toast('Đã ghi lên thẻ nhưng hồ sơ trên hệ thống chưa cập nhật. Sửa thêm ở hồ sơ sinh viên.', 'error');
      else if (res.data.verified === false) toast('Đã ghi lên thẻ nhưng chưa đọc lại được. Bấm "Đọc hồ sơ" để kiểm tra.', 'info');
      else toast('Đã ghi hồ sơ lên thẻ.');
      onClose();
    } else if (isUnknown(res)) { onUnknown(res); onClose(); }
    else setErr(res);
  };
  return (
    <Modal title="Sửa hồ sơ trên thẻ" onClose={onClose} dismissible={!busy} footer={<><Button onClick={onClose} disabled={busy}>Hủy</Button><Button variant="primary" busy={busy} onClick={() => void submit()}>Ghi lên thẻ</Button></>}>
      <form onSubmit={submit}>
        <TextField label="Họ tên" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <TextField label="Ngày sinh" value={dob} onChange={(e) => setDob(e.target.value)} placeholder="dd/MM/yyyy" />
        <TextField label="Lớp / khoa" value={dept} onChange={(e) => setDept(e.target.value)} hint="Để trống để xóa khỏi thẻ." />
        {local && <Note tone="red">{local}</Note>}
        <AdminFail error={err} /><button type="submit" hidden />
      </form>
    </Modal>
  );
}

function PhotoModal({ onClose, onUnknown, canWrite }: MP & { canWrite: boolean }) {
  const r = useReader();
  const toast = useToast();
  const [prepared, setPrepared] = useState<PreparedPhoto | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<Fail | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => { if (current) URL.revokeObjectURL(current); }, [current]);
  useEffect(() => () => { if (prepared) URL.revokeObjectURL(prepared.previewUrl); }, [prepared]);

  const readCurrent = async () => {
    setErr(null); setMsg(null);
    const res = await r.readPhoto();
    if (res.ok) setCurrent(URL.createObjectURL(new Blob([res.data as unknown as BlobPart], { type: 'image/jpeg' })));
    else if (res.code === 'CARD_PHOTO_NOT_FOUND') setMsg('Thẻ chưa có ảnh.');
    else setErr(res);
  };
  const choose = async (f: File | undefined) => {
    if (!f) return;
    setMsg(null); setErr(null);
    const p = await preparePhoto(f);
    if (p.ok) setPrepared(p); else { setPrepared(null); setMsg(p.message); }
  };
  const write = async () => {
    if (!prepared) return;
    setBusy(true); setErr(null);
    const res = await r.writePhoto(prepared.bytes);
    setBusy(false);
    if (res.ok) { toast(res.data.verified === false ? 'Đã ghi ảnh nhưng chưa đọc lại được. Bấm "Đọc ảnh từ thẻ" để kiểm tra.' : 'Đã ghi ảnh lên thẻ.', res.data.verified === false ? 'info' : 'ok'); onClose(); }
    else if (isUnknown(res)) { onUnknown(res); onClose(); }
    else setErr(res);
  };
  return (
    <Modal title="Ảnh thẻ" onClose={onClose} width={560} dismissible={!busy} footer={<><Button onClick={onClose} disabled={busy}>Đóng</Button><Button variant="primary" busy={busy} disabled={!prepared || !canWrite || r.busy} onClick={write}>Ghi ảnh lên thẻ</Button></>}>
      <div className="row" style={{ alignItems: 'flex-start', gap: 20 }}>
        <div><div className="photo-box" style={current ? { backgroundImage: `url(${current})` } : undefined}>{!current && 'Ảnh trên thẻ'}</div>
          <Button onClick={readCurrent} disabled={r.busy} style={{ marginTop: 8 }}>Đọc ảnh từ thẻ</Button></div>
        <div><div className="photo-box" style={prepared ? { backgroundImage: `url(${prepared.previewUrl})` } : undefined}>{!prepared && 'Ảnh mới'}</div>
          <label className="btn" style={{ marginTop: 8 }}>Chọn ảnh…<input type="file" accept="image/jpeg,image/png" hidden onChange={(e) => void choose(e.target.files?.[0])} /></label></div>
      </div>
      <p className="field-hint" style={{ marginTop: 10 }}>JPG hoặc PNG tối đa 2 MB. Ảnh được cắt 3×4 và nén xuống tối đa 3.072 byte để vừa thẻ.{prepared && ` Kết quả: ${F.bytes(prepared.bytes.length)}.`}</p>
      {!canWrite && <Note tone="amber">Thẻ đang bị khóa ghi nên chỉ đọc được ảnh.</Note>}
      {msg && <Note tone="amber">{msg}</Note>}
      <FailNote error={err} />
    </Modal>
  );
}
