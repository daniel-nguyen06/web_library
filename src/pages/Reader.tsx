import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import * as F from '../domain/fmt';
import { preparePhoto, type PreparedPhoto } from '../domain/photo';
import { isValidPin, isValidPuk } from '../domain/rules';
import type { Fail } from '../domain/types';
import { useReader } from '../state/reader';
import {
  Button, Empty, ErrorBox, FailNote, KV, Modal, Note, PageHeader, Panel, Pill, SecretField, TextField, useToast,
} from '../ui/kit';

const APPLET: Record<string, { label: string; tone: 'green' | 'amber' | 'red' | 'gray' }> = {
  BLANK: { label: 'Thẻ trắng (BLANK)', tone: 'gray' },
  ACTIVE: { label: 'Hoạt động (ACTIVE)', tone: 'green' },
  PIN_BLOCKED: { label: 'Khóa PIN (PIN_BLOCKED)', tone: 'amber' },
  DESTROYED: { label: 'Đã hủy (DESTROYED)', tone: 'red' },
};

// ======================================================================
// Backend thật: Virtual Reader + Card Session
// ======================================================================
export function ReaderPage() {
  const r = useReader();
  const toast = useToast();
  const [modal, setModal] = useState<null | 'pin' | 'change' | 'unblock' | 'profile' | 'photo'>(null);

  // Tải một lần khi mở trang; lỗi thì dừng, người dùng bấm Thử lại.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!r.readers) void r.loadReaders(); }, []);

  const connected = r.phase === 'connected' && r.session && r.chip;
  const chip = r.chip;
  const applet = chip ? APPLET[chip.appletState] ?? { label: chip.appletState, tone: 'gray' as const } : null;
  const led = r.phase === 'connected' ? 'led-on' : r.phase === 'connecting' || r.phase === 'removing' ? 'led-busy' : r.phase === 'error' ? 'led-err' : '';

  return (
    <>
      <PageHeader title="Đầu đọc thẻ" subtitle="Đầu đọc ảo của Backend — mỗi lần chỉ một phiên thẻ, không tự thử lại." />
      <div className="grid grid-main">
        <div>
          <Panel title={<><span className={`led ${led}`} aria-hidden="true" />Đầu đọc</>}
            actions={<Button onClick={() => void r.loadReaders()} disabled={r.busy}>Tải lại danh sách</Button>}>
            {r.readersError && <ErrorBox error={r.readersError} onRetry={() => void r.loadReaders()} />}
            {r.readers && r.readers.length === 0 && <Empty title="Backend chưa cấu hình đầu đọc ảo" />}
            {r.readers && r.readers.length > 0 && (
              <div className="stack" role="radiogroup" aria-label="Chọn đầu đọc">
                {r.readers.map((d) => (
                  <label key={d.name} className="check" style={{ opacity: d.configured ? 1 : 0.6 }}>
                    <input type="radio" name="reader" checked={r.selected === d.name} disabled={!!r.session || r.busy}
                      onChange={() => r.select(d.name)} />
                    <span><strong>{d.name}</strong>{' '}
                      {d.cardPresent ? <Pill tone="green">Có thẻ</Pill> : <Pill>Chưa có thẻ</Pill>}{' '}
                      {d.configured && <Pill tone="blue">Đầu đọc Backend</Pill>}</span>
                  </label>
                ))}
              </div>
            )}
            <div className="row" style={{ marginTop: 12 }}>
              {!r.session ? (
                <Button variant="primary" busy={r.phase === 'connecting'} disabled={!r.selected || r.busy} onClick={async () => { const x = await r.insert(); if (!x.ok) toast(x.message, 'error'); }}>Cắm thẻ / mở phiên</Button>
              ) : (
                <>
                  <Button onClick={async () => { const x = await r.refresh(); if (!x.ok) toast(x.message, 'error'); }} disabled={r.busy}>Đọc lại trạng thái</Button>
                  <Button variant="danger" onClick={() => void r.eject()} disabled={r.busy}>Rút thẻ</Button>
                </>
              )}
            </div>
          </Panel>

          {r.error && r.phase === 'error' && <FailNote error={r.error} />}
          {r.error && r.phase === 'idle' && <Note tone="amber">{r.error.message}</Note>}

          {connected && chip && applet && (
            <>
              <Panel title="JAVA CARD · GET_STATUS" tone={chip.appletState === 'PIN_BLOCKED' ? 'warn' : undefined}>
                <KV rows={[
                  ['Card UID', <span className="mono">{chip.cardUid}</span>],
                  ['Trạng thái applet', <Pill tone={applet.tone}>{applet.label}</Pill>],
                  ['PIN còn lại', `${chip.pinTriesLeft}/3`],
                  ['PUK còn lại', `${chip.pukTriesLeft}/5`],
                  ['Đọc lúc', F.isoDateTime(chip.readAt)],
                  ['Hết hạn phiên (idle)', F.isoDateTime(r.session!.idleExpiresAt)],
                ]} />
                {chip.appletState === 'BLANK' && <Note tone="blue" title="Thẻ trắng">Phát hành thẻ từ trang hồ sơ sinh viên (nút "Phát hành thẻ") để dùng đúng đầu đọc này.</Note>}
                {chip.appletState === 'DESTROYED' && <Note tone="red" title="Thẻ đã bị hủy">Cần phát hành thẻ mới.</Note>}
              </Panel>
              <Panel title="BACKEND · MYSQL">
                <KV rows={[
                  ['Mã thẻ (cards.id)', chip.cardId ? String(chip.cardId) : 'Chưa đăng ký'],
                  ['Sinh viên', chip.studentId ? <Link to={`/students/${chip.studentId}`}>Hồ sơ #{chip.studentId}</Link> : '—'],
                  ['Phiên', <span className="mono">{r.session!.sessionId.slice(0, 8)}…</span>],
                  ['Đầu đọc', r.session!.readerName],
                ]} />
              </Panel>

              <Panel title="TRÊN THẺ · ĐỌC SAU XÁC THỰC PIN" actions={
                chip.appletState === 'PIN_BLOCKED'
                  ? <Button variant="primary" onClick={() => setModal('unblock')}>Mở khóa bằng PUK</Button>
                  : chip.appletState === 'ACTIVE' && !r.pinVerified
                    ? <Button variant="primary" onClick={() => setModal('pin')} disabled={r.busy}>Xác thực PIN</Button> : undefined
              }>
                {chip.appletState === 'ACTIVE' && !r.pinVerified && <Note tone="gray" title="Đang khóa">Hồ sơ trên chip chỉ đọc được sau khi xác thực PIN của chủ thẻ.</Note>}
                {r.pinVerified && (
                  <>
                    <div className="row" style={{ marginBottom: 10 }}>
                      <Pill tone="green">PIN đã xác thực</Pill>
                      <Button onClick={async () => { const x = await r.loadProfile(); if (!x.ok) { toast(x.message, 'error'); if (x.code === 'CARD_PIN_NOT_VERIFIED') setModal('pin'); } }} disabled={r.busy}>Đọc hồ sơ trên thẻ</Button>
                      <Button onClick={() => setModal('profile')} disabled={r.busy}>Sửa hồ sơ trên thẻ</Button>
                      <Button onClick={() => setModal('photo')} disabled={r.busy}>Ảnh thẻ</Button>
                      <Button onClick={() => setModal('change')} disabled={r.busy}>Đổi PIN</Button>
                    </div>
                    {r.profile && (
                      <KV rows={[
                        ['Họ tên', r.profile.fullName], ['MSSV', <span className="mono">{r.profile.studentCode}</span>],
                        ['Ngày sinh', F.isoDate(r.profile.birthDate)], ['Lớp / khoa', r.profile.classDepartment],
                        ['Hạn thẻ', F.isoDate(r.profile.expiryDate)], ['Nguồn', r.profile.source],
                      ]} />
                    )}
                  </>
                )}
              </Panel>
            </>
          )}
        </div>
        <div>
          <Panel title="Lưu ý an toàn">
            <ul className="timeline">
              <li>Web không gửi lệnh APDU; Backend điều phối thẻ.</li>
              <li>PIN/PUK chỉ nằm trong ô nhập, xóa ngay sau khi gửi, không lưu.</li>
              <li>Lệnh ghi mất phản hồi: <strong>không tự gửi lại</strong>; cắm lại thẻ, xác thực PIN và đọc thẻ để đối chiếu.</li>
              <li>Rút thẻ hoặc đăng xuất sẽ đóng phiên trên Backend.</li>
            </ul>
          </Panel>
        </div>
      </div>

      {modal === 'pin' && <VerifyPinModal onClose={() => setModal(null)} />}
      {modal === 'change' && <ChangePinModal onClose={() => setModal(null)} />}
      {modal === 'unblock' && <UnblockModal onClose={() => setModal(null)} />}
      {modal === 'profile' && <ProfileModal onClose={() => setModal(null)} />}
      {modal === 'photo' && <PhotoModal onClose={() => setModal(null)} />}
    </>
  );
}

function VerifyPinModal({ onClose }: { onClose: () => void }) {
  const r = useReader();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState<Fail | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isValidPin(pin) || busy) return;
    setBusy(true); setErr(null);
    const res = await r.verifyPin(pin); // một request; PIN xóa ngay
    setPin(''); setBusy(false);
    if (res.ok) { void r.loadProfile(); onClose(); } else setErr(res);
  };
  const blocked = err?.code === 'CARD_PIN_BLOCKED';
  return (
    <Modal title="Xác thực PIN của thẻ" onClose={onClose} width={400} footer={<>
      <Button onClick={onClose}>{blocked ? 'Đóng' : 'Hủy'}</Button>
      {!blocked && <Button variant="primary" busy={busy} disabled={!isValidPin(pin)} onClick={submit}>Xác thực</Button>}
    </>}>
      <form onSubmit={submit}>
        {!blocked && <SecretField label="PIN (4–6 chữ số)" value={pin} onChange={setPin} max={6} autoFocus />}
        {err && <Note tone="red">{err.message}{err.triesLeft !== undefined && err.code === 'CARD_PIN_INCORRECT' ? ` Còn ${err.triesLeft} lần thử.` : ''}</Note>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function ChangePinModal({ onClose }: { onClose: () => void }) {
  const r = useReader();
  const toast = useToast();
  const [o, setO] = useState(''); const [n, setN] = useState(''); const [n2, setN2] = useState('');
  const [err, setErr] = useState<Fail | null>(null); const [busy, setBusy] = useState(false);
  const bad = !isValidPin(o) || !isValidPin(n) || n !== n2 || o === n;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (bad || busy) return;
    setBusy(true); setErr(null);
    const res = await r.changePin(o, n);
    setO(''); setN(''); setN2(''); setBusy(false);
    if (res.ok) { toast('Đã đổi PIN.'); onClose(); } else setErr(res);
  };
  return (
    <Modal title="Đổi PIN của thẻ" onClose={onClose} width={420} dismissible={!busy} footer={<><Button onClick={onClose} disabled={busy}>Hủy</Button><Button variant="primary" busy={busy} disabled={bad} onClick={submit}>Đổi PIN</Button></>}>
      <form onSubmit={submit}>
        <SecretField label="PIN hiện tại" value={o} onChange={setO} max={6} autoFocus />
        <SecretField label="PIN mới" value={n} onChange={setN} max={6} error={n && o === n ? 'PIN mới phải khác PIN hiện tại.' : undefined} />
        <SecretField label="Nhập lại PIN mới" value={n2} onChange={setN2} max={6} error={n2 && n !== n2 ? 'Hai PIN không khớp.' : undefined} />
        <FailNote error={err} /><button type="submit" hidden />
      </form>
    </Modal>
  );
}

function UnblockModal({ onClose }: { onClose: () => void }) {
  const r = useReader();
  const toast = useToast();
  const [puk, setPuk] = useState(''); const [n, setN] = useState(''); const [n2, setN2] = useState('');
  const [err, setErr] = useState<Fail | null>(null); const [busy, setBusy] = useState(false);
  const bad = !isValidPuk(puk) || !isValidPin(n) || n !== n2;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (bad || busy) return;
    setBusy(true); setErr(null);
    const res = await r.unblock(puk, n);
    setPuk(''); setN(''); setN2(''); setBusy(false);
    if (res.ok) { toast('Đã mở khóa PIN.'); onClose(); } else setErr(res);
  };
  return (
    <Modal title="Mở khóa PIN bằng PUK" onClose={onClose} width={420} dismissible={!busy} footer={<><Button onClick={onClose} disabled={busy}>Hủy</Button><Button variant="primary" busy={busy} disabled={bad} onClick={submit}>Mở khóa</Button></>}>
      <form onSubmit={submit}>
        <Note tone="amber">Nhập sai PUK 5 lần thẻ sẽ bị hủy vĩnh viễn. PUK còn lại: {r.chip?.pukTriesLeft ?? '?'}/5.</Note>
        <SecretField label="PUK (8 chữ số)" value={puk} onChange={setPuk} max={8} autoFocus />
        <SecretField label="PIN mới" value={n} onChange={setN} max={6} />
        <SecretField label="Nhập lại PIN mới" value={n2} onChange={setN2} max={6} error={n2 && n !== n2 ? 'Hai PIN không khớp.' : undefined} />
        <FailNote error={err} /><button type="submit" hidden />
      </form>
    </Modal>
  );
}

function ProfileModal({ onClose }: { onClose: () => void }) {
  const r = useReader();
  const toast = useToast();
  const p = r.profile;
  const [name, setName] = useState(p?.fullName ?? '');
  const [dob, setDob] = useState(p?.birthDate ? F.isoDate(p.birthDate) : '');
  const [dept, setDept] = useState(p?.classDepartment ?? '');
  const [err, setErr] = useState<Fail | null>(null); const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const nb = new TextEncoder().encode(name.trim()).length;
    if (name.trim().length < 2) return setLocal('Nhập họ tên.');
    if (nb > 48) return setLocal('Họ tên tối đa 48 byte UTF-8 trên chip.');
    if (new TextEncoder().encode(dept.trim()).length > 32) return setLocal('Lớp/khoa tối đa 32 byte trên chip.');
    let iso: string | null = null;
    if (dob.trim()) { iso = F.parseVnDate(dob); if (!iso) return setLocal('Ngày sinh dạng dd/MM/yyyy.'); }
    setLocal(null); setBusy(true); setErr(null);
    const res = await r.updateProfile({ fullName: name.trim(), dateOfBirth: iso, classDepartment: dept.trim() || null });
    setBusy(false);
    if (res.ok) { toast('Đã ghi hồ sơ lên thẻ.'); onClose(); } else setErr(res);
  };
  return (
    <Modal title="Sửa hồ sơ trên thẻ" onClose={onClose} dismissible={!busy} footer={<><Button onClick={onClose} disabled={busy}>Hủy</Button><Button variant="primary" busy={busy} onClick={submit}>Ghi lên thẻ</Button></>}>
      <form onSubmit={submit}>
        <TextField label="Họ tên (≤ 48 byte)" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <TextField label="Ngày sinh" value={dob} onChange={(e) => setDob(e.target.value)} placeholder="dd/MM/yyyy" />
        <TextField label="Lớp / khoa (≤ 32 byte)" value={dept} onChange={(e) => setDept(e.target.value)} />
        {local && <Note tone="red">{local}</Note>}
        <FailNote error={err} /><button type="submit" hidden />
      </form>
    </Modal>
  );
}

function PhotoModal({ onClose }: { onClose: () => void }) {
  const r = useReader();
  const toast = useToast();
  const [prepared, setPrepared] = useState<PreparedPhoto | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<Fail | null>(null);
  const [busy, setBusy] = useState(false);

  const readCurrent = async () => {
    setErr(null); setMsg(null);
    const res = await r.readPhoto();
    if (res.ok) setCurrent(URL.createObjectURL(new Blob([res.data as unknown as BlobPart], { type: 'image/jpeg' })));
    else if (res.code === 'CARD_PHOTO_NOT_FOUND') setMsg('Chip chưa có ảnh.');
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
    const res = await r.writePhoto(prepared.bytes); // một request
    setBusy(false);
    if (res.ok) { toast(`Đã ghi ảnh ${F.bytes(prepared.bytes.length)} lên thẻ.`); onClose(); } else setErr(res);
  };
  return (
    <Modal title="Ảnh thẻ" onClose={onClose} width={560} dismissible={!busy} footer={<><Button onClick={onClose} disabled={busy}>Đóng</Button><Button variant="primary" busy={busy} disabled={!prepared} onClick={write}>Ghi ảnh lên thẻ</Button></>}>
      <div className="row" style={{ alignItems: 'flex-start', gap: 20 }}>
        <div><div className="photo-box" style={current ? { backgroundImage: `url(${current})` } : undefined}>{!current && 'Ảnh trên chip'}</div>
          <Button onClick={readCurrent} style={{ marginTop: 8 }}>Đọc ảnh từ thẻ</Button></div>
        <div><div className="photo-box" style={prepared ? { backgroundImage: `url(${prepared.previewUrl})` } : undefined}>{!prepared && 'Ảnh mới'}</div>
          <label className="btn" style={{ marginTop: 8 }}>Chọn ảnh…<input type="file" accept="image/jpeg,image/png" hidden onChange={(e) => void choose(e.target.files?.[0])} /></label></div>
      </div>
      <p className="field-hint" style={{ marginTop: 10 }}>JPG/PNG ≤ 2 MB. Ảnh được cắt 3×4 và nén cho tới khi ≤ 3.072 byte (giới hạn trên chip).{prepared && ` Kết quả: ${prepared.width}×${prepared.height}, ${F.bytes(prepared.bytes.length)}, q=${prepared.quality}.`}</p>
      {msg && <Note tone="amber">{msg}</Note>}
      <FailNote error={err} />
    </Modal>
  );
}
