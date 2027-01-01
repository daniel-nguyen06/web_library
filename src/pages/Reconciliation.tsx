import { useState } from 'react';
import { Link } from 'react-router-dom';
import { isUnknown, unknownText } from '../api/outcome';
import * as api from '../api/real';
import type { UnknownOp } from '../domain/cardLock';
import { pendingWork } from '../domain/pending';
import * as F from '../domain/fmt';
import { opLabel, type Fail, type ReconItem, type Result, type Transaction } from '../domain/types';
import { useAsync } from '../state/hooks';
import { useReader } from '../state/reader';
import { CardSlot, CheckCardButton, useCardLock } from '../ui/CardSlot';
import { AdminFail, OpPill, TxReceipt } from '../ui/domain';
import { Button, DataTable, Empty, ErrorBox, KV, Loading, Note, PageHeader, Panel, Pill, TextArea } from '../ui/kit';
import { PinModal } from '../ui/PinGate';
import { IssueUnknown } from './IssueCard';

interface Outcome { title: string; body: string; good: boolean; tx?: Transaction | null }
const ACTION = { RECONCILE: 'Đối soát bằng thẻ', CLOSE: 'Kết luận thủ công', RESOLVE: 'Xử lý cảnh báo' } as const;
const keyOf = (i: ReconItem) => `${i.kind}-${i.id}`;
const MONEY_ISSUES = new Set(['BALANCE_MISMATCH', 'DEBT_MISMATCH']);

export function ReconciliationPage() {
  const rd = useReader();
  const q = useAsync(() => api.reconIssues(), [rd.opSeq], true);
  const [sel, setSel] = useState<string | null>(null);
  const [out, setOut] = useState<Outcome | null>(null);
  // Mỗi việc chỉ hiện một lần: lần phát hành đang giữ ở web có khung riêng; việc Backend đã liệt kê thì xử lý trong bảng.
  const { issuing, rows, local } = pendingWork(q.data, rd.unknowns, rd.issues);
  const item = rows?.find((i) => keyOf(i) === sel);
  const finish = (o: Outcome) => { setOut(o); setSel(null); rd.touch(); };

  return (
    <>
      <PageHeader title="Đối soát" subtitle="Xử lý thao tác chưa rõ kết quả và cảnh báo lệch dữ liệu. Đối soát không gửi lại lệnh ghi." actions={<Button onClick={q.reload}>Tải lại</Button>} />
      {out && (
        <Panel title={out.title} tone={out.good ? undefined : 'warn'} actions={<Button onClick={() => setOut(null)}>Đóng</Button>}>
          <p style={{ marginBottom: 12 }}>{out.body}</p>
          {out.tx && <TxReceipt tx={out.tx} />}
        </Panel>
      )}
      {issuing.map((a) => <IssueUnknown key={a.studentId} a={a} />)}
      {local.map((u) => <LocalUnknown key={u.key} u={u} />)}

      {q.error ? <ErrorBox error={q.error} onRetry={q.reload} /> : !rows ? <Loading /> : rows.length === 0 ? (
        local.length + issuing.length === 0 && <Empty title="Không có việc cần đối soát" />
      ) : (
        <DataTable caption="Việc cần đối soát" rows={rows} rowKey={keyOf} columns={[
          { key: 'k', header: 'Việc', render: (i) => <><strong>{opLabel(i.type)}</strong><br /><Pill tone={i.kind === 'OPERATION' ? 'red' : 'amber'}>{i.kind === 'OPERATION' ? 'Chưa xác định' : 'Cảnh báo'}</Pill></> },
          { key: 's', header: 'Sinh viên', render: (i) => <><Link to={`/cards/${i.cardId}`}>{i.studentName}</Link><br /><small className="muted">{i.studentCode}{i.cardRevoked && ' · thẻ đã thu hồi'}</small></> },
          { key: 'd', header: 'Chi tiết', render: (i) => <>{i.amountVnd ? F.money(i.amountVnd) : ''} {i.copyCode && <span className="mono">{i.copyCode}</span>}{i.kind === 'ISSUE' && i.message}</> },
          { key: 't', header: 'Phát sinh', render: (i) => F.isoDateTime(i.createdAt) },
          { key: 'a', header: '', align: 'right', render: (i) => <Button variant={sel === keyOf(i) ? 'primary' : 'default'} disabled={rd.busy} onClick={() => { setOut(null); setSel(keyOf(i)); }}>{ACTION[i.action] ?? 'Xử lý'}</Button> },
        ]} />
      )}
      <div style={{ height: 18 }} />
      {item && (item.action === 'RECONCILE' ? <ReconcileForm key={keyOf(item)} item={item} onDone={finish} />
        : item.action === 'CLOSE' ? <CloseForm key={keyOf(item)} item={item} onDone={finish} /> : <ResolveForm key={keyOf(item)} item={item} onDone={finish} />)}

      {!item && issuing.length === 0 && (
        <div className="grid grid-2">
          <CardSlot action="reconcile" />
          <Panel title="Kiểm tra một thẻ bất kỳ">
            <p className="muted" style={{ marginBottom: 12 }}>So số dư, nợ, sách đang mượn và lịch sử trên thẻ với hệ thống. Nếu lệch, hệ thống thêm cảnh báo vào danh sách trên.</p>
            <CheckCardButton />
          </Panel>
        </div>
      )}
    </>
  );
}

/** Mất phản hồi của chính lời gọi đối soát: an toàn để tải lại rồi làm lại, vì đối soát không ghi lên thẻ. */
function ReconFail({ error }: { error: Fail | null }) {
  const rd = useReader();
  if (!error) return null;
  if (!isUnknown(error)) return <AdminFail error={error} />;
  return <Note tone="amber" title="Chưa nhận được kết quả đối soát">{unknownText(error)} Nếu việc này vẫn còn trong danh sách sau khi tải lại thì đối soát lại. <Button onClick={rd.touch}>Tải lại danh sách</Button></Note>;
}

interface FP { item: ReconItem; onDone: (o: Outcome) => void }
const describe = (i: ReconItem): [string, string][] => [
  ['Thao tác', opLabel(i.type)], ['Sinh viên', `${i.studentName} (${i.studentCode})`], ['Mã trên thẻ', i.cardUid],
  ...(i.amountVnd ? [['Số tiền', F.money(i.amountVnd)] as [string, string]] : []), ...(i.copyCode ? [['Mã bản sách', i.copyCode] as [string, string]] : []),
  ...(i.message ? [['Ghi nhận của hệ thống', i.message] as [string, string]] : []),
];

function ReconcileForm({ item, onDone }: FP) {
  const rd = useReader();
  const lock = useCardLock('reconcile');
  const issue = item.type === 'ISSUE_CARD';
  const opId = item.operationId ?? item.id;
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState<Fail | null>(null);
  const right = !!rd.session && (issue || rd.chip?.cardId === item.cardId);

  const runIssue = async () => {
    setErr(null);
    const r = await rd.reconcileIssue(opId);
    if (r.ok) onDone({ title: 'Thẻ đã phát hành', good: true, body: r.data.cardAuth === 'NOT_ENROLLED' ? 'Thẻ đã được ghi nhưng chưa ghi danh khóa. Mở chi tiết thẻ và bấm "Ghi danh lại khóa".' : 'Chip xác nhận thẻ đã được ghi. Cắm lại thẻ để dùng.' });
    else if (r.code === 'CARD_OPERATION_FAILED') onDone({ title: 'Thẻ chưa được phát hành', good: false, body: 'Chắc chắn chưa ghi lên thẻ. Có thể phát hành lại từ hồ sơ sinh viên.' });
    else setErr(r);
  };
  const run = async (pin: string): Promise<Result<unknown>> => {
    const r = await rd.reconcile(opId, item.type, pin);
    if (r.ok) {
      if (r.data.applied) onDone({ title: `${opLabel(item.type)}: đã thành công`, good: true, body: 'Chip xác nhận giao dịch đã được ghi. Hệ thống đã cập nhật theo thẻ, không cần làm lại.', tx: r.data.transaction });
      else onDone({ title: `${opLabel(item.type)}: chưa được thực hiện`, good: false, body: 'Chip xác nhận giao dịch chưa được ghi. Có thể làm lại từ đầu.' });
    } else if (r.code !== 'CARD_PIN_INCORRECT') setErr(r);
    return r;
  };
  return (
    <div className="grid grid-2">
      <CardSlot action={issue ? 'none' : 'reconcile'} expect={issue ? undefined : { cardId: item.cardId, label: `thẻ của ${item.studentName}` }} />
      <Panel title="Đối soát bằng thẻ">
        <KV rows={describe(item)} />
        <p style={{ margin: '12px 0' }}>{issue ? 'Cắm đúng thẻ đã dùng trong lần phát hành này. Không cần PIN.' : 'Cắm đúng thẻ, chủ thẻ nhập PIN. Hệ thống đọc thẻ để biết giao dịch đã ghi hay chưa.'}</p>
        <ReconFail error={err} />
        <Button variant="primary" disabled={!right || rd.busy || (!issue && !!lock)} onClick={() => { setErr(null); if (issue) void runIssue(); else setAsking(true); }}>Đối soát</Button>
      </Panel>
      {asking && <PinModal title="Đối soát giao dịch" confirm="Đối soát" onSubmit={run} onClose={() => setAsking(false)}><p>{opLabel(item.type)} của {item.studentName}</p></PinModal>}
    </div>
  );
}

const HOW: Record<string, string> = {
  CHANGE_PIN: 'Nhờ chủ thẻ thử PIN mới ở trang Đầu đọc thẻ. PIN mới đúng là đã ghi; chỉ PIN cũ đúng là chưa ghi.',
  UNBLOCK: 'Cắm thẻ ở trang Đầu đọc thẻ. Thẻ hoạt động và PIN mới đúng là đã ghi; thẻ vẫn khóa PIN là chưa ghi.',
  SET_INFO: 'Đọc hồ sơ trên thẻ ở trang Đầu đọc thẻ và so với thông tin muốn ghi.',
  SET_PHOTO: 'Đọc ảnh trên thẻ ở trang Đầu đọc thẻ và so với ảnh muốn ghi.',
};

function CloseForm({ item, onDone }: FP) {
  const rd = useReader();
  const opId = item.operationId ?? item.id;
  const [applied, setApplied] = useState<boolean | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<Fail | null>(null);
  const submit = async () => {
    if (applied === null || !note.trim() || busy) return;
    setBusy(true); setErr(null);
    const r = await api.closeOperation(opId, applied, note.trim());
    setBusy(false);
    if (!r.ok) { setErr(r); return; }
    rd.clearUnknown((u) => u.operationId === opId || (u.operationId === null && u.cardId === item.cardId && u.kind === item.type));
    if (rd.session && rd.chip?.cardId === item.cardId) { void rd.refresh(); void rd.reloadCard(); }
    onDone({ title: 'Đã lưu kết luận', good: applied, body: applied ? `${opLabel(item.type)}: ghi nhận là đã thực hiện.` : `${opLabel(item.type)}: ghi nhận là chưa thực hiện, có thể làm lại.` });
  };
  return (
    <Panel title="Kết luận thủ công">
      <KV rows={describe(item)} />
      <Note tone="blue" title="Kiểm tra trước khi kết luận">
        {item.cardRevoked ? 'Thẻ đã thu hồi. Kết luận theo tình trạng thực tế, ví dụ tiền đã thu hay sách đã giao.' : HOW[item.type] ?? 'Kiểm tra trên thẻ rồi chọn kết quả đúng.'}
        {!item.cardRevoked && <div style={{ marginTop: 6 }}><Link to="/reader">Mở Đầu đọc thẻ</Link></div>}
      </Note>
      <div role="radiogroup" aria-label="Kết quả thật">
        <label className="check"><input type="radio" name="applied" checked={applied === true} onChange={() => setApplied(true)} /> <span>Đã thực hiện trên thẻ</span></label>
        <label className="check"><input type="radio" name="applied" checked={applied === false} onChange={() => setApplied(false)} /> <span>Chưa thực hiện trên thẻ</span></label>
      </div>
      <TextArea label="Căn cứ (bắt buộc)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ví dụ: Đã thử PIN mới, xác thực được" />
      <ReconFail error={err} />
      <Button variant="primary" busy={busy} disabled={applied === null || !note.trim()} onClick={() => void submit()}>Lưu kết luận</Button>
    </Panel>
  );
}

function ResolveForm({ item, onDone }: FP) {
  const rd = useReader();
  const lock = useCardLock('reconcile');
  const money = MONEY_ISSUES.has(item.type) && !item.cardRevoked;
  const [useChip, setUseChip] = useState(money);
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<Fail | null>(null);
  const right = !!rd.session && rd.chip?.cardId === item.cardId && !lock;
  const done = (d: api.ResolveResult) => onDone({
    title: 'Đã xử lý cảnh báo', good: true,
    body: d.chipValuesAccepted ? `Hệ thống đã lấy theo thẻ: số dư ${F.money(d.balanceVnd ?? 0)}, nợ ${F.money(d.debtVnd ?? 0)}.` : 'Cảnh báo đã đóng. Dữ liệu trên hệ thống giữ nguyên.',
  });
  const plain = async () => {
    setBusy(true); setErr(null);
    const r = await api.resolveIssue(item.id, note.trim());
    setBusy(false);
    if (!r.ok) { setErr(r); return; }
    if (rd.session && rd.chip?.cardId === item.cardId) void rd.refresh();
    done(r.data);
  };
  const withChip = async (pin: string): Promise<Result<unknown>> => {
    const r = await rd.resolveWithChip(item.id, note.trim(), pin);
    if (r.ok) done(r.data); else if (r.code !== 'CARD_PIN_INCORRECT') setErr(r);
    return r;
  };
  return (
    <div className="grid grid-2">
      <Panel title="Xử lý cảnh báo">
        <KV rows={describe(item)} />
        {money && <label className="check"><input type="checkbox" checked={useChip} onChange={(e) => setUseChip(e.target.checked)} /> <span>Lấy số dư và nợ trên thẻ làm đúng. Cần cắm thẻ và nhập PIN.</span></label>}
        {!useChip && <Note tone="amber">Chỉ đóng cảnh báo, không sửa số liệu. Ghi rõ lý do để tra cứu sau.</Note>}
        <TextArea label="Ghi chú (bắt buộc)" value={note} onChange={(e) => setNote(e.target.value)} />
        <ReconFail error={err} />
        <Button variant="primary" busy={busy} disabled={!note.trim() || (useChip && (!right || rd.busy))} onClick={() => { setErr(null); if (useChip) setAsking(true); else void plain(); }}>{useChip ? 'Nhập PIN và lấy theo thẻ' : 'Đóng cảnh báo'}</Button>
      </Panel>
      {useChip && <CardSlot action="reconcile" expect={{ cardId: item.cardId, label: `thẻ của ${item.studentName}` }} />}
      {asking && <PinModal title="Lấy số liệu theo thẻ" confirm="Xác nhận" onSubmit={withChip} onClose={() => setAsking(false)} />}
    </div>
  );
}

/**
 * Web chưa nhận được kết quả nhưng Backend không liệt kê là UNKNOWN (ví dụ mất mạng sau khi Backend đã ghi xong).
 * Kết quả thật nằm ở nhật ký thao tác của thẻ.
 */
function LocalUnknown({ u }: { u: UnknownOp }) {
  const rd = useReader();
  const q = useAsync(() => (u.cardId ? api.cardOperations(u.cardId, { size: 5 }) : Promise.resolve({ ok: true as const, data: [] })), [u.key, rd.opSeq], true);
  const op = u.operationId ? q.data?.find((o) => o.id === u.operationId) : undefined;
  const rows = op ? [op] : q.data ?? [];
  const pending = rows.some((o) => ['UNKNOWN', 'IN_FLIGHT', 'PREPARED'].includes(o.status));
  return (
    <Panel title={`${opLabel(u.kind)} của ${u.cardText}: chưa nhận được kết quả`} tone="danger">
      <p style={{ marginBottom: 12 }}>Gửi lúc {F.dateTime(u.at)}. Nhật ký của Backend cho biết kết quả thật. Không làm lại khi chưa đối chiếu.</p>
      {q.error ? <ErrorBox error={q.error} onRetry={q.reload} /> : !q.data ? <Loading /> : rows.length === 0 ? <Note tone="amber">Backend chưa ghi nhận thao tác nào trên thẻ này.</Note> : (
        <DataTable caption="Thao tác gần nhất của thẻ" rows={rows} rowKey={(o) => String(o.id)} columns={[
          { key: 't', header: 'Thao tác', render: (o) => opLabel(o.operationType) }, { key: 'a', header: 'Thời gian', render: (o) => F.isoDateTime(o.createdAt) },
          { key: 'd', header: 'Chi tiết', render: (o) => (o.amountVnd ? F.money(o.amountVnd) : o.bookCopyCode ?? '—') }, { key: 's', header: 'Kết quả', render: (o) => <OpPill status={o.status} /> },
        ]} />
      )}
      <Note tone="blue">Thấy đúng thao tác này với kết quả "Thành công" thì đã xong, không làm lại. Không thấy, hoặc thấy "Thất bại, chưa ghi", thì được làm lại.</Note>
      <div className="row">
        <Button onClick={q.reload} disabled={q.loading}>Kiểm tra lại</Button>
        <Button variant="primary" disabled={!q.data || q.loading || pending} onClick={() => rd.clearUnknown((x) => x.key === u.key)}>Đã đối chiếu xong</Button>
      </div>
      {pending && <p className="field-hint">Còn thao tác đang xử lý hoặc chưa xác định. Đợi rồi kiểm tra lại.</p>}
    </Panel>
  );
}
