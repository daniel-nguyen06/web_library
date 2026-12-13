import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { demoBackend } from '../demo/backend';
import * as F from '../domain/fmt';
import { MAX_BALANCE, MIN_TOP_UP, validateFinePayment, validateTopUp } from '../domain/rules';
import { ok, type Fail, type LibraryTransaction, type SmartCard } from '../domain/types';
import { useDemo } from '../state/hooks';
import { CardPicker, Receipt, SmartCardView } from '../ui/domain';
import { Button, Chips, DataTable, FailNote, KV, Note, PageHeader, Panel, Stat, TextField } from '../ui/kit';
import { usePinGate } from '../ui/PinGate';
import { Res, sleep } from './common';

const QUICK = [50_000, 100_000, 200_000, 500_000];

export function FinancePage() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const pin = usePinGate();
  const init = sp.get('card') ? demoBackend.getCard(sp.get('card')!) : null;
  const [card, setCard] = useState<SmartCard | null>(init?.ok ? init.data : null);
  const [kind, setKind] = useState<'TOP_UP' | 'PAY_FINE'>('TOP_UP');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<Fail | null>(null);
  const [tx, setTx] = useState<LibraryTransaction | null>(null);
  const live = useDemo<SmartCard | null>(() => (card ? demoBackend.getCard(card.id) : ok(null)), [card?.id, tx]);
  const c = live.ok ? live.data : null;
  const n = Number(amount.replace(/\D/g, '')) || 0;
  const problem = c ? (kind === 'TOP_UP' ? validateTopUp(c.balance, n) : validateFinePayment(c.balance, c.debt, n)) : null;

  const submit = async () => {
    if (!c) return;
    const t = await pin.ask(c.id, kind === 'TOP_UP' ? 'Xác thực PIN để nạp tiền' : 'Xác thực PIN để thanh toán phạt');
    if (!t) return;
    setBusy(true); setErr(null);
    await sleep(500);
    const r = kind === 'TOP_UP' ? demoBackend.topUp(c.id, n, t) : demoBackend.payFine(c.id, n, t);
    setBusy(false);
    if (r.ok) { setTx(r.data); setAmount(''); } else setErr(r);
  };

  return (
    <>
      <PageHeader title="Nạp tiền & thanh toán phạt" subtitle="Chế độ Demo" />
      {tx ? (
        <Panel title="Hoàn tất">
          <Note tone="green" title="Giao dịch thành công">Số dư: {F.money(tx.balanceBefore)} → {F.money(tx.balanceAfter)} · Nợ: {F.money(tx.debtBefore)} → {F.money(tx.debtAfter)}</Note>
          <Receipt title={kind === 'TOP_UP' ? 'Phiếu nạp tiền' : 'Phiếu thanh toán phạt'} rows={[['Mã giao dịch', tx.id], ['Thẻ', tx.cardNo], ['Số tiền', F.money(tx.amount)], ['Thời gian', F.dateTime(tx.time)]]} />
          <div className="row" style={{ marginTop: 12 }}><Button variant="primary" onClick={() => setTx(null)}>Giao dịch tiếp</Button><Button onClick={() => nav('/transactions/' + tx.id)}>Xem nhật ký</Button></div>
        </Panel>
      ) : (
        <div className="grid grid-2">
          <Panel title="Thẻ"><CardPicker value={card?.id} onPick={setCard} filter={(x) => x.status === 'ACTIVE'} />{c && <div style={{ marginTop: 12 }}><SmartCardView card={c} /></div>}</Panel>
          <Panel title="Giao dịch">
            <Chips label="Loại" value={kind} onChange={setKind} options={[{ value: 'TOP_UP', label: 'Nạp tiền' }, { value: 'PAY_FINE', label: 'Thanh toán phạt' }]} />
            {c && <KV rows={[['Số dư', F.money(c.balance)], ['Nợ phạt', F.money(c.debt)]]} />}
            <TextField label="Số tiền (đ)" inputMode="numeric" value={amount ? Number(amount.replace(/\D/g, '')).toLocaleString('vi-VN') : ''} onChange={(e) => setAmount(e.target.value)}
              hint={kind === 'TOP_UP' ? `Tối thiểu ${F.money(MIN_TOP_UP)}, bội của 1.000đ, số dư tối đa ${F.money(MAX_BALANCE)}. Nạp tiền không trừ nợ.` : 'Thanh toán nợ từ số dư thẻ.'}
              error={n > 0 && problem ? problem : undefined} />
            {kind === 'TOP_UP' && <div className="row">{QUICK.map((q) => <Button key={q} onClick={() => setAmount(String(q))}>{F.money(q)}</Button>)}</div>}
            <FailNote error={err} />
            <div style={{ marginTop: 12 }}><Button variant="primary" busy={busy} disabled={!c || n === 0 || !!problem} onClick={() => void submit()}>Xác thực PIN & thực hiện</Button></div>
          </Panel>
        </div>
      )}
      {pin.dialog}
    </>
  );
}

export function WalletPage() {
  const nav = useNavigate();
  const stats = useDemo(() => demoBackend.stats(), []);
  const cards = useDemo(() => demoBackend.listCards('', 'ALL'), []);
  return (
    <>
      <PageHeader title="Ví & công nợ" subtitle="Tổng quan số dư và nợ phạt (dữ liệu mô phỏng)" actions={<Button variant="primary" onClick={() => nav('/finance')}>Nạp tiền / thanh toán phạt</Button>} />
      <Res r={stats}>{(s) => (
        <div className="stats">
          <Stat label="Tổng số dư" value={F.money(s.totalBalance)} />
          <Stat label="Tổng nợ phạt" value={F.money(s.totalDebt)} tone={s.totalDebt ? 'red' : undefined} />
          <Stat label="Nạp hôm nay" value={F.money(s.topUpToday)} />
          <Stat label="Phạt thu hôm nay" value={F.money(s.finesToday)} />
        </div>
      )}</Res>
      <Panel title="Số dư theo thẻ"><Res r={cards}>{(cs) => (
        <DataTable caption="Số dư theo thẻ" rows={cs.filter((c) => c.status !== 'UNISSUED')} rowKey={(c) => c.id} onRowClick={(c) => nav('/finance?card=' + c.id)} columns={[
          { key: 'n', header: 'Chủ thẻ', render: (c) => c.holderName ?? '—' }, { key: 'c', header: 'Số thẻ', render: (c) => <span className="mono">{c.cardNo}</span> },
          { key: 'b', header: 'Số dư', align: 'right', render: (c) => F.money(c.balance) }, { key: 'd', header: 'Nợ', align: 'right', render: (c) => F.money(c.debt) },
        ]} />
      )}</Res></Panel>
    </>
  );
}
