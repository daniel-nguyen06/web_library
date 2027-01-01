import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import * as api from '../api/real';
import { isUnknown, unknownText } from '../api/outcome';
import * as F from '../domain/fmt';
import { REVOKE_REASON_LABEL, opLabel, type CardInfo, type Fail, type RevokeReason } from '../domain/types';
import { useAsync, useDebounced } from '../state/hooks';
import { useReader } from '../state/reader';
import { CardSlot, CheckCardButton, RenewModal, useCardLock } from '../ui/CardSlot';
import { CardPill, LoanTable, OpPill, Receipt, SmartCardView, SyncedAt, TxTable, UnknownPanel } from '../ui/domain';
import { Button, Chips, DataTable, Empty, ErrorBox, FailNote, KV, Loading, Modal, Note, PageHeader, Pager, Panel, SearchBox, SelectField, TextArea, type Column } from '../ui/kit';
import { EnrollButton } from './IssueCard';

const FILTERS = [
  { value: 'all', label: 'Tất cả' }, { value: 'active', label: 'Đang dùng' }, { value: 'revoked', label: 'Đã thu hồi' }, { value: 'unknown', label: 'Chưa xác định' },
] as const;
type Filter = (typeof FILTERS)[number]['value'];
const QUERY: Record<Filter, api.CardQuery> = {
  all: {}, active: { managementStatus: 'ACTIVE', issuanceStatus: 'ISSUED' }, revoked: { managementStatus: 'REVOKED' }, unknown: { issuanceStatus: 'UNKNOWN' },
};
const reasonLabel = (r: string) => REVOKE_REASON_LABEL[r as RevokeReason] ?? r;
const needSettle = (c: CardInfo) => !!c.settlement?.required && !c.settlement.settledAt;

export function CardList() {
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const raw = sp.get('filter');
  const filter: Filter = FILTERS.some((f) => f.value === raw) ? (raw as Filter) : 'all';
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const dq = useDebounced(q);
  useEffect(() => setPage(0), [dq, filter]);
  const r = useAsync(() => api.listCards({ ...QUERY[filter], q: dq, page, sort: 'createdAt,desc' }), [dq, filter, page], true);
  const revoked = filter === 'revoked';
  const columns: Column<CardInfo>[] = [
    { key: 'h', header: 'Sinh viên', render: (c) => <><strong>{c.studentName ?? '—'}</strong><br /><small className="muted">{c.studentCode ?? ''}</small></> },
    { key: 'no', header: 'Mã trên thẻ', render: (c) => <span className="mono">{c.cardUid}</span> },
    { key: 's', header: 'Trạng thái', render: (c) => <CardPill card={c} /> },
    ...(revoked ? [
      { key: 'r', header: 'Lý do thu hồi', render: (c: CardInfo) => (c.revocation ? <>{reasonLabel(c.revocation.reason)}{c.revocation.note && <><br /><small className="muted">{c.revocation.note}</small></>}</> : '—') },
      { key: 'rt', header: 'Thu hồi lúc', render: (c: CardInfo) => F.isoDateTime(c.revocation?.revokedAt) },
      { key: 'st', header: 'Tất toán', render: (c: CardInfo) => (needSettle(c) ? 'Cần tất toán' : c.settlement?.settledAt ? F.isoDateTime(c.settlement.settledAt) : 'Không cần') },
    ] : [
      { key: 'e', header: 'Hết hạn', render: (c: CardInfo) => F.isoDate(c.expiresOn) },
      { key: 'b', header: 'Số dư / nợ', align: 'right' as const, render: (c: CardInfo) => `${F.money(c.synced?.balanceVnd ?? 0)} / ${F.money(c.synced?.debtVnd ?? 0)}` },
      { key: 'u', header: 'Cập nhật lúc', render: (c: CardInfo) => F.isoDateTime(c.synced?.at) },
    ]),
  ];
  return (
    <>
      <PageHeader title="Thẻ thông minh" subtitle="Phát hành thẻ mới từ hồ sơ sinh viên." actions={<Button variant="primary" onClick={() => nav('/students')}>Chọn sinh viên để phát hành</Button>} />
      <div className="toolbar">
        <div className="grow"><SearchBox value={q} onChange={setQ} placeholder="Mã trên thẻ, MSSV hoặc tên sinh viên…" /></div>
        <Chips label="Lọc theo trạng thái" value={filter} onChange={(v) => setSp(v === 'all' ? {} : { filter: v })} options={[...FILTERS]} />
      </div>
      {r.error ? <ErrorBox error={r.error} onRetry={r.reload} /> : !r.data ? <Loading /> : r.data.length === 0 ? <Empty title="Không có thẻ phù hợp" /> : (
        <>
          <DataTable caption="Danh sách thẻ" rows={r.data} rowKey={(c) => String(c.id)} onRowClick={(c) => nav(`/cards/${c.id}`)} columns={columns} />
          <Pager page={page} totalPages={r.page?.totalPages ?? 1} total={r.page?.totalElements ?? r.data.length} onPage={setPage} />
        </>
      )}
    </>
  );
}

export function CardDetail() {
  const id = Number(useParams().id);
  const nav = useNavigate();
  const rd = useReader();
  const q = useAsync(() => api.getCard(id), [id, rd.opSeq], true);
  const ops = useAsync(() => api.cardOperations(id, { size: 10 }), [id, rd.opSeq], true);
  const loans = useAsync(() => (q.data ? api.listLoans({ studentId: q.data.studentId, status: 'BORROWED', size: 100 }) : Promise.resolve({ ok: true as const, data: [] })), [q.data?.studentId, rd.opSeq], true);
  const txs = useAsync(() => api.listTransactions({ cardId: id, size: 10, sort: 'transactedAt,desc' }), [id, rd.opSeq], true);
  const [modal, setModal] = useState<'renew' | 'revoke' | 'settle' | null>(null);
  const [unknown, setUnknown] = useState<Fail | null>(null);
  const [revoked, setRevoked] = useState<api.RevokeResult | null>(null);
  const [settled, setSettled] = useState<api.SettleResult | null>(null);
  const renewLock = useCardLock('renew');

  const back = { to: '/cards', label: 'Danh sách thẻ' };
  if (q.error) return <><PageHeader title="Thẻ" back={back} /><ErrorBox error={q.error} onRetry={q.reload} /></>;
  if (!q.data || q.data.id !== id) return <Loading />;
  const c = q.data;
  const isRevoked = c.managementStatus !== 'ACTIVE';
  const inReader = !!rd.session && rd.chip?.cardId === id;
  const mine = loans.data?.filter((l) => l.cardId === id) ?? [];
  const unresolved = ops.data?.filter((o) => ['UNKNOWN', 'IN_FLIGHT', 'PREPARED'].includes(o.status)) ?? [];
  const issueOp = ops.data?.find((o) => o.operationType === 'ISSUE_CARD');
  const notEnrolled = inReader && rd.chip?.cardAuth === 'NOT_ENROLLED' && rd.chip.appletState !== 'DESTROYED';
  const reload = () => { q.reload(); ops.reload(); rd.touch(); if (inReader) void rd.reloadCard(); };

  return (
    <>
      <PageHeader title={`Thẻ của ${c.studentName ?? `sinh viên #${c.studentId}`}`} subtitle={<span className="mono">{c.cardUid}</span>} back={back} actions={<CardPill card={c} />} />
      {unknown && <UnknownPanel what="gia hạn" error={unknown} />}
      <div className="grid grid-main">
        <div>
          <Panel title="Thông tin thẻ">
            <KV rows={[
              ['Sinh viên', <Link to={`/students/${c.studentId}`}>{c.studentName ?? `Hồ sơ #${c.studentId}`} {c.studentCode && `(${c.studentCode})`}</Link>],
              ['Hết hạn', F.isoDate(c.expiresOn)], ['Phát hành lúc', F.isoDateTime(c.issuedAt)],
              ['Số dư', F.money(c.synced?.balanceVnd ?? 0)], ['Nợ phạt', F.money(c.synced?.debtVnd ?? 0)],
              ['Lần thử PIN / lượt PUK còn lại', `${c.synced?.pinTriesLeft ?? '—'} / ${c.synced?.pukTriesLeft ?? '—'}`],
              ...(c.revocation ? [
                ['Lý do thu hồi', reasonLabel(c.revocation.reason)], ['Ghi chú thu hồi', c.revocation.note || '—'], ['Thu hồi lúc', F.isoDateTime(c.revocation.revokedAt)],
              ] as [string, string][] : []),
            ]} />
            <SyncedAt at={c.synced?.at} />
          </Panel>
          <Panel title="Sách đang mượn bằng thẻ này">
            {loans.error ? <ErrorBox error={loans.error} onRetry={loans.reload} /> : mine.length ? <LoanTable rows={mine} showStudent={false} /> : <Empty title="Không có sách đang mượn" />}
          </Panel>
          <Panel title="Giao dịch gần đây" actions={<Link to={`/transactions?cardId=${id}`}>Xem tất cả</Link>}>
            {txs.error ? <ErrorBox error={txs.error} onRetry={txs.reload} /> : txs.data?.length ? <TxTable rows={txs.data} showStudent={false} /> : <Empty title="Chưa có giao dịch" />}
          </Panel>
          <Panel title="Thao tác trên thẻ">
            {ops.error ? <ErrorBox error={ops.error} onRetry={ops.reload} /> : ops.data?.length ? (
              <DataTable caption="Thao tác trên thẻ" rows={ops.data} rowKey={(o) => String(o.id)} columns={[
                { key: 'i', header: 'Mã', render: (o) => <span className="mono">#{o.id}</span> }, { key: 't', header: 'Thao tác', render: (o) => opLabel(o.operationType) },
                { key: 'a', header: 'Thời gian', render: (o) => F.isoDateTime(o.createdAt) }, { key: 's', header: 'Kết quả', render: (o) => <OpPill status={o.status} /> },
              ]} />
            ) : <Empty title="Chưa có thao tác" />}
          </Panel>
        </div>
        <div>
          <SmartCardView uid={c.cardUid} holder={c.studentName} code={c.studentCode} expiresOn={c.expiresOn} off={isRevoked} />
          <div style={{ height: 18 }} />
          {unresolved.length > 0 && <Note tone="amber" title="Còn thao tác chưa xác định"><Link to="/reconciliation">Xử lý ở trang Đối soát</Link> trước khi giao dịch hoặc tất toán.</Note>}

          {isRevoked ? (
            <Panel title="Cấp lại thẻ">
              <ol className="timeline">
                <li>Thu hồi thẻ cũ: <strong>xong</strong></li>
                <li>Tất toán số dư và nợ: <strong>{needSettle(c) ? 'chưa làm' : c.settlement?.settledAt ? 'xong' : 'không cần'}</strong></li>
                <li>Phát hành thẻ mới trên thẻ trắng</li>
              </ol>
              {mine.length > 0 && <Note tone="amber">Còn {mine.length} sách mượn bằng thẻ này. Mở từng khoản mượn và chọn "Trả sách không có thẻ".</Note>}
              <div className="row" style={{ marginTop: 12 }}>
                {needSettle(c)
                  ? <Button variant="primary" disabled={unresolved.length > 0} onClick={() => setModal('settle')}>Tất toán</Button>
                  : <Button variant="primary" onClick={() => nav(`/students/${c.studentId}/issue`)}>Phát hành thẻ mới</Button>}
              </div>
            </Panel>
          ) : c.issuanceStatus !== 'FAILED' && (
            <>
              <Panel title="Thu hồi và cấp lại">
                <p className="muted" style={{ marginBottom: 12 }}>Dùng khi thẻ mất, hỏng hoặc bị hủy. Không cần thẻ cũ trong đầu đọc. Cấp lại gồm: thu hồi, tất toán, phát hành thẻ mới.</p>
                <Button variant="danger" onClick={() => setModal('revoke')}>Thu hồi để cấp lại</Button>
              </Panel>
              <CardSlot action="renew" expect={{ cardId: id, label: `thẻ của ${c.studentName ?? 'sinh viên này'}` }} />
              <Panel title="Thao tác cần thẻ trong đầu đọc">
                <div className="row">
                  <Button disabled={!inReader || !!renewLock || rd.busy} onClick={() => { setUnknown(null); setModal('renew'); }}>Gia hạn</Button>
                  {inReader && <CheckCardButton onChecked={reload} />}
                  <Link className="btn" to="/reader">Hồ sơ, ảnh, PIN</Link>
                </div>
                {notEnrolled && issueOp && <div style={{ marginTop: 12 }}><EnrollButton operationId={issueOp.id} onDone={reload} /></div>}
                {notEnrolled && ops.data && !issueOp && <Note tone="red">Không tìm thấy thao tác phát hành của thẻ để ghi danh lại. Thu hồi và cấp lại thẻ.</Note>}
              </Panel>
            </>
          )}
        </div>
      </div>

      {modal === 'renew' && <RenewModal card={c} onClose={() => setModal(null)} onDone={reload} onUnknown={setUnknown} />}
      {modal === 'revoke' && <RevokeModal card={c} onClose={() => setModal(null)} onDone={(r) => { setRevoked(r); reload(); }} onCheck={reload} />}
      {modal === 'settle' && <SettleModal card={c} onClose={() => setModal(null)} onDone={(r) => { setSettled(r); reload(); }} onCheck={reload} />}
      {revoked && (
        <Modal title="Đã thu hồi thẻ" onClose={() => setRevoked(null)} footer={<Button variant="primary" onClick={() => setRevoked(null)}>Đóng</Button>}>
          <KV rows={[['Số dư còn lại', F.money(revoked.balanceVnd)], ['Nợ phạt', F.money(revoked.debtVnd)], ['Sách chưa trả', String(revoked.openLoans)], ['Tất toán', revoked.settlementRequired ? 'Cần làm trước khi cấp lại' : 'Không cần']]} />
          {revoked.unresolvedOperationIds.length > 0 && <Note tone="amber">Còn {revoked.unresolvedOperationIds.length} thao tác chưa xác định. <Link to="/reconciliation">Kết luận ở trang Đối soát</Link> trước khi tất toán.</Note>}
        </Modal>
      )}
      {settled && (
        <Modal title="Đã tất toán" onClose={() => setSettled(null)} footer={<Button variant="primary" onClick={() => setSettled(null)}>Đóng</Button>}>
          <Receipt title="Biên nhận tất toán" rows={[
            ['Thẻ', c.cardUid], ['Sinh viên', c.studentName ?? '—'], ['Hoàn cho sinh viên', F.money(settled.refundedVnd)], ['Thu nợ phạt', F.money(settled.collectedVnd)],
            ['Ghi chú', settled.note], ['Thời gian', F.isoDateTime(settled.settledAt)],
          ]} />
        </Modal>
      )}
    </>
  );
}

/** Lệnh chỉ ghi cơ sở dữ liệu mà mất phản hồi: tải lại để xem kết quả thật, không gửi lại mù. */
function DbFail({ error, onCheck }: { error: Fail | null; onCheck: () => void }) {
  if (!error) return null;
  if (!isUnknown(error) || error.code === 'CARD_OPERATION_IN_PROGRESS') return <FailNote error={error} />;
  return <Note tone="amber" title="Chưa rõ đã lưu hay chưa">{unknownText(error)} <Button onClick={onCheck}>Đóng và xem trạng thái thật</Button></Note>;
}

interface DP<T> { card: CardInfo; onClose: () => void; onDone: (r: T) => void; onCheck: () => void }

function RevokeModal({ card, onClose, onDone, onCheck }: DP<api.RevokeResult>) {
  const [reason, setReason] = useState<RevokeReason | ''>('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<Fail | null>(null);
  const noteErr = note.length > 400 ? 'Ghi chú tối đa 400 ký tự.' : reason === 'OTHER' && !note.trim() ? 'Nhập lý do cụ thể.' : undefined;
  const unsure = !!err && isUnknown(err);
  const submit = async () => {
    if (!reason || noteErr || busy) return;
    setBusy(true); setErr(null);
    const r = await api.revokeCard(card.id, reason, note.trim());
    setBusy(false);
    if (r.ok) { onClose(); onDone(r.data); } else setErr(r);
  };
  return (
    <Modal title="Thu hồi thẻ" onClose={onClose} dismissible={!busy} footer={<><Button onClick={onClose} disabled={busy}>Hủy</Button><Button variant="danger" busy={busy} disabled={!reason || !!noteErr || unsure} onClick={() => void submit()}>Thu hồi</Button></>}>
      <Note tone="amber">Thẻ của <strong>{card.studentName}</strong> sẽ không dùng được nữa và không khôi phục lại được. Không cần có thẻ trong đầu đọc.</Note>
      <SelectField label="Lý do" value={reason} onChange={(e) => setReason(e.target.value as RevokeReason)}>
        <option value="">Chọn lý do</option>
        {Object.entries(REVOKE_REASON_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </SelectField>
      <TextArea label={reason === 'OTHER' ? 'Ghi chú (bắt buộc)' : 'Ghi chú'} value={note} onChange={(e) => setNote(e.target.value)} error={noteErr} />
      <DbFail error={err} onCheck={() => { onCheck(); onClose(); }} />
    </Modal>
  );
}

function SettleModal({ card, onClose, onDone, onCheck }: DP<api.SettleResult>) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<Fail | null>(null);
  const unsure = !!err && isUnknown(err);
  const submit = async () => {
    if (!note.trim() || busy) return;
    setBusy(true); setErr(null);
    const r = await api.settleCard(card.id, note.trim());
    setBusy(false);
    if (r.ok) { onClose(); onDone(r.data); } else setErr(r);
  };
  return (
    <Modal title="Tất toán thẻ" onClose={onClose} dismissible={!busy} footer={<><Button onClick={onClose} disabled={busy}>Hủy</Button><Button variant="primary" busy={busy} disabled={!note.trim() || unsure} onClick={() => void submit()}>Tất toán</Button></>}>
      <KV rows={[['Số dư trên hệ thống', F.money(card.synced?.balanceVnd ?? 0)], ['Nợ phạt trên hệ thống', F.money(card.synced?.debtVnd ?? 0)]]} />
      <p className="field-hint" style={{ margin: '8px 0 14px' }}>Backend tính số tiền cuối cùng cần hoàn hoặc thu và hiện trên biên nhận.</p>
      <TextArea label="Ghi chú (bắt buộc)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ví dụ: Hoàn tiền mặt tại quầy" />
      <DbFail error={err} onCheck={() => { onCheck(); onClose(); }} />
    </Modal>
  );
}
