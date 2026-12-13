import { beforeEach, describe, expect, it } from 'vitest';
import { DemoBackend } from './backend';
import { DemoStore, DEMO_PIN, DEMO_PUK } from './store';

let be: DemoBackend;
beforeEach(() => {
  be = new DemoBackend(new DemoStore());
});

function token(cardId: string, pin = DEMO_PIN): string {
  const r = be.verifyPin(cardId, pin);
  if (!r.ok) throw new Error(r.message);
  return r.data;
}

describe('DemoBackend — đăng nhập & PIN', () => {
  it('đăng nhập đúng/sai', () => {
    expect(be.login('TT-0042', 'matkhau123').ok).toBe(true);
    expect(be.login('TT-0042', 'sai').ok).toBe(false);
  });

  it('sai PIN 3 lần → khóa PIN', () => {
    const a = be.verifyPin('c1', '0000');
    expect(!a.ok && a.triesLeft).toBe(2);
    be.verifyPin('c1', '0000');
    const c = be.verifyPin('c1', '0000');
    expect(!c.ok && c.code).toBe('PIN_BLOCKED');
    expect(be.getCard('c1').ok && (be.getCard('c1') as any).data.status).toBe('PIN_BLOCKED');
  });

  it('token PIN chỉ dùng một lần', () => {
    const t = token('c1');
    expect(be.topUp('c1', 10_000, t).ok).toBe(true);
    const again = be.topUp('c1', 10_000, t);
    expect(!again.ok && again.code).toBe('AUTH_REQUIRED');
  });
});

describe('DemoBackend — mượn/trả/tài chính', () => {
  it('trả sách quá hạn thẻ Bảo: phạt 14.000đ trừ vào số dư trước', () => {
    const loans = be.loansOfCard('c2');
    expect(loans.ok).toBe(true);
    const overdue = (loans as any).data.find((l: any) => l.bookTitle === 'Tắt đèn');
    const q = be.quoteReturn(overdue.id);
    expect(q.ok && q.data.overdueDays).toBe(7);
    expect(q.ok && q.data.fine).toBe(14_000);
    expect(q.ok && q.data.fromBalance).toBe(14_000);
    const r = be.returnBook('c2', overdue.id, token('c2'));
    expect(r.ok).toBe(true);
    const card = be.getCard('c2');
    expect(card.ok && card.data.balance).toBe(26_000);
    expect(card.ok && card.data.debt).toBe(62_000);
  });

  it('thẻ nợ > 50.000đ bị chặn mượn', () => {
    const e = be.checkEligibility('c2');
    expect(e.ok && e.data.eligible).toBe(false);
  });

  it('mượn sách: tăng bộ đếm, 5 cuốn là tối đa', () => {
    const before = be.getCard('c1');
    const t = token('c1');
    const r = be.borrow('c1', 'BC-0014-01', t);
    expect(r.ok).toBe(true);
    const after = be.getCard('c1');
    expect(after.ok && before.ok && after.data.counter).toBe((before as any).data.counter + 1);
    // c5 đã đủ 5 cuốn
    const full = be.borrow('c5', 'BC-0014-02', token('c5'));
    expect(!full.ok && full.code).toBe('NOT_ELIGIBLE');
  });

  it('nạp vượt 5.000.000đ bị từ chối', () => {
    const r = be.topUp('c1', 5_000_000, token('c1'));
    expect(!r.ok && r.code).toBe('INVALID');
  });

  it('mất phản hồi → chờ đối soát; đối soát xác nhận theo lịch sử trên thẻ', () => {
    be.setSimulateUnknownNext(true);
    const r = be.topUp('c1', 10_000, token('c1'));
    expect(!r.ok && r.code).toBe('UNKNOWN_RESULT');
    const issues = be.listIssues();
    const issue = (issues as any).data.find((i: any) => i.kind === 'UNKNOWN_RESULT' && i.status === 'OPEN' && i.id !== 'r2');
    expect(issue).toBeTruthy();
    const rc = be.recheck(issue.id);
    expect(rc.ok && rc.data.status).toBe('CONFIRMED');
    expect(rc.ok && rc.data.resolution).toMatch(/THÀNH CÔNG/);
  });

  it('lệch bộ đếm: kiểm tra lại KHÔNG tự sửa', () => {
    const rc = be.recheck('r1');
    expect(rc.ok && rc.data.status).toBe('STILL_MISMATCH');
    const card = be.getCard('c2');
    expect(card.ok && card.data.counter).toBe(932);
    expect(card.ok && card.data.journalCounter).toBe(931);
  });
});

describe('DemoBackend — PUK, gia hạn, thu hồi', () => {
  it('mở khóa bằng PUK; sai PUK 5 lần → thẻ bị hủy', () => {
    const ok1 = be.unblockPin('c3', DEMO_PUK, '4321');
    expect(ok1.ok).toBe(true);
    // c6 hết hạn: gia hạn bằng PUK sai 5 lần
    const newExp = Date.now() + 365 * 86400_000;
    for (let i = 0; i < 4; i++) {
      const r = be.renewCard('c6', '00000000', newExp);
      expect(!r.ok && r.code).toBe('WRONG_PUK');
    }
    const last = be.renewCard('c6', '00000000', newExp);
    expect(!last.ok && last.code).toBe('CARD_CANCELLED');
  });

  it('gia hạn thẻ hết hạn bằng PUK đúng → ACTIVE', () => {
    const r = be.renewCard('c6', DEMO_PUK, Date.now() + 365 * 86400_000);
    expect(r.ok).toBe(true);
    const c = be.getCard('c6');
    expect(c.ok && c.data.status).toBe('ACTIVE');
  });

  it('thu hồi cần lý do; thẻ trắng không thu hồi được', () => {
    expect(be.revokeCard('c1', '').ok).toBe(false);
    expect(be.revokeCard('c8', 'Mất thẻ').ok).toBe(false);
    expect(be.revokeCard('c1', 'Mất thẻ').ok).toBe(true);
  });

  it('phát hành thẻ trắng cho bạn đọc chưa có thẻ', () => {
    const r = be.issueCard('c8', 'p8', '1234', '87654321', 4);
    expect(r.ok).toBe(true);
    const dup = be.issueCard('c9', 'p8', '1234', '87654321', 4);
    expect(dup.ok).toBe(false);
  });
});
