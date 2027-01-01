import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { isUnknown } from '../api/outcome';
import * as F from '../domain/fmt';
import { MAX_AMOUNT, validateAmount } from '../domain/rules';
import type { Fail, Result, Transaction } from '../domain/types';
import { useReader } from '../state/reader';
import { CardSlot, useCardLock } from '../ui/CardSlot';
import { AdminFail, TxReceipt, UnknownPanel } from '../ui/domain';
import { Button, Chips, Note, PageHeader, Panel, TextField } from '../ui/kit';
import { PinModal } from '../ui/PinGate';

const QUICK = [50_000, 100_000, 200_000, 500_000];

export function FinancePage() {
  const nav = useNavigate();
  const rd = useReader();
  const lock = useCardLock('write');
  const [kind, setKind] = useState<'TOPUP' | 'PAY_FINE'>('TOPUP');
  const [digits, setDigits] = useState('');
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState<Fail | null>(null);
  const [tx, setTx] = useState<Transaction | null>(null);
  const [unknown, setUnknown] = useState<Fail | null>(null);
  const amount = Number(digits || 0);
  const problem = digits ? validateAmount(amount) : null;
  const usable = !!rd.session && !!rd.chip?.cardId && !lock;
  const topup = kind === 'TOPUP';
  const debt = rd.card?.synced?.debtVnd ?? 0;

  // Đổi thẻ thì số tiền đã nhập cho thẻ trước không được giữ lại.
  const sid = rd.session?.sessionId;
  useEffect(() => { setDigits(''); if (sid) { setErr(null); setUnknown(null); } }, [sid]);

  const submit = async (pin: string): Promise<Result<unknown>> => {
    const r = topup ? await rd.topUp(amount, pin) : await rd.payFine(amount, pin);
    if (r.ok) { setTx(r.data); setDigits(''); }
    else if (isUnknown(r)) setUnknown(r);
    else if (r.code !== 'CARD_PIN_INCORRECT') setErr(r);
    return r;
  };

  return (
    <>
      <PageHeader title="Nạp tiền, nộp phạt" />
      {tx ? (
        <Panel title="Giao dịch thành công">
          <TxReceipt tx={tx} />
          <div className="row" style={{ marginTop: 14 }}><Button variant="primary" onClick={() => setTx(null)}>Giao dịch tiếp</Button><Button onClick={() => nav(`/transactions/${tx.id}`)}>Mở trong nhật ký</Button></div>
        </Panel>
      ) : unknown ? <UnknownPanel what={topup ? 'nạp tiền' : 'nộp phạt'} error={unknown} /> : (
        <div className="grid grid-2">
          <CardSlot action="write" />
          <Panel title="Giao dịch">
            <div style={{ marginBottom: 14 }}><Chips label="Loại giao dịch" value={kind} onChange={(k) => { setKind(k); setDigits(''); setErr(null); }} options={[{ value: 'TOPUP', label: 'Nạp tiền' }, { value: 'PAY_FINE', label: 'Nộp phạt' }]} /></div>
            {!usable && <Note tone="gray">{rd.session ? 'Xử lý cảnh báo của thẻ trước khi giao dịch.' : 'Cắm thẻ của sinh viên trước.'}</Note>}
            <TextField label="Số tiền (đồng)" inputMode="numeric" value={digits ? amount.toLocaleString('vi-VN') : ''} onChange={(e) => setDigits(e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 9))} disabled={!usable}
              hint={topup ? `Số dư sau khi nạp không quá ${F.money(MAX_AMOUNT)}. Nạp tiền không tự trừ nợ.` : 'Trừ từ số dư trên thẻ. Không vượt số dư và không vượt số nợ.'} error={problem ?? undefined} />
            <div className="row" style={{ marginBottom: 14 }}>
              {topup ? QUICK.map((v) => <Button key={v} disabled={!usable} onClick={() => setDigits(String(v))}>{F.money(v)}</Button>)
                : debt > 0 && <Button disabled={!usable} onClick={() => setDigits(String(debt))}>Nộp hết {F.money(debt)}</Button>}
            </div>
            <AdminFail error={err} />
            <Button variant="primary" disabled={!usable || !digits || !!problem || rd.busy} onClick={() => { setErr(null); setAsking(true); }}>{topup ? 'Nhập PIN và nạp tiền' : 'Nhập PIN và nộp phạt'}</Button>
          </Panel>
        </div>
      )}
      {asking && <PinModal title={topup ? 'Xác nhận nạp tiền' : 'Xác nhận nộp phạt'} confirm={topup ? 'Nạp tiền' : 'Nộp phạt'} onSubmit={submit} onClose={() => setAsking(false)}>{amount > 0 && <p>Số tiền: <strong>{F.money(amount)}</strong></p>}</PinModal>}
    </>
  );
}
