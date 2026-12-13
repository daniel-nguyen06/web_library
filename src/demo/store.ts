// Kho dữ liệu Chế độ Demo trong RAM (DemoDataStore + DemoSeeder của Android).
// Chỉ để trình diễn/đào tạo. KHÔNG phải cơ chế bảo mật thật.

import { DAY } from '../domain/fmt';
import { LOAN_DAYS, fineForDays, overdueDays } from '../domain/rules';
import type {
  Book, BookCopy, CardStatus, DemoReader, LibraryTransaction, Loan, Notice, ReconIssue, SmartCard,
  TxStatus, TxType,
} from '../domain/types';

export const DEMO_PASSWORD = 'matkhau123';
export const DEMO_PIN = '1234';
export const DEMO_PUK = '12345678';
export const ADMIN_LOGIN = 'TT-0042';
export const ADMIN_NAME = 'Trần Thu Hương';

/** Băm đồng bộ (cyrb53) — chỉ để không giữ PIN/PUK dạng rõ trong kho demo. */
export function hash(salt: string, secret: string): string {
  const s = `${salt}:${secret}`;
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

export class DemoStore {
  books = new Map<string, Book>();
  copies = new Map<string, BookCopy>();
  readers = new Map<string, DemoReader>();
  cards = new Map<string, SmartCard>();
  loans = new Map<string, Loan>();
  issues = new Map<string, ReconIssue>();
  /** Mới nhất lên đầu. */
  journal: LibraryTransaction[] = [];
  notices: Notice[] = [];
  /** Demo: giao dịch ghi kế tiếp sẽ mất phản hồi → chờ đối soát. */
  simulateUnknownNext = false;

  private seq = new Map<string, number>();
  private txSeq = 121;
  private version = 0;
  private listeners = new Set<() => void>();

  constructor() {
    seed(this);
  }

  nextId(prefix: string): string {
    const n = (this.seq.get(prefix) ?? 0) + 1;
    this.seq.set(prefix, n);
    return prefix + n;
  }
  nextTxId(): string {
    this.txSeq += 1;
    return '#' + String(this.txSeq).padStart(4, '0');
  }
  setTxSeq(n: number) {
    this.txSeq = n;
  }

  // useSyncExternalStore
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };
  getVersion = () => this.version;
  notifyChanged() {
    this.version++;
    this.listeners.forEach((l) => l());
  }

  reset() {
    this.books.clear(); this.copies.clear(); this.readers.clear(); this.cards.clear();
    this.loans.clear(); this.issues.clear(); this.journal = []; this.notices = [];
    this.seq.clear(); this.simulateUnknownNext = false;
    seed(this);
    this.notifyChanged();
  }
}

let instance: DemoStore | null = null;
export function demoStore(): DemoStore {
  if (!instance) instance = new DemoStore();
  return instance;
}

// ============================== Seeder ==============================

function seed(db: DemoStore) {
  const now = Date.now();
  books(db);
  readers(db);
  cards(db, now);
  loansAndJournal(db, now);
  recon(db, now);
  notices(db, now);
}

export function description(c: string): string {
  switch (c) {
    case 'Công nghệ':
      return 'Giáo trình nền tảng cho sinh viên ngành Công nghệ thông tin, trình bày các khái niệm cốt lõi kèm ví dụ minh họa và bài tập cuối chương.';
    case 'Văn học':
      return 'Tác phẩm kinh điển của văn học Việt Nam, nằm trong danh mục đọc mở rộng do thư viện giới thiệu cho sinh viên.';
    case 'Kinh tế':
      return 'Giáo trình cơ sở khối ngành Kinh tế, gồm lý thuyết, mô hình và bài tập tình huống.';
    default:
      return 'Giáo trình đại cương dành cho sinh viên năm nhất các ngành kỹ thuật.';
  }
}

export const CATEGORIES = ['Công nghệ', 'Văn học', 'Kinh tế', 'Khoa học'];

function book(
  db: DemoStore, n: number, title: string, author: string, category: string, bg: string, fg: string,
  rating: number, copies: number, pages: number, year: number, isNew: boolean,
) {
  const id = 'b' + n;
  db.books.set(id, {
    id, title, author, category, coverBg: bg, coverFg: fg, rating, pages, year, isNew,
    isbn: `978-604-${String(n).padStart(2, '0')}-${String(1000 + n * 37).padStart(4, '0')}-${n % 10}`,
    publisher: category === 'Văn học' ? 'NXB Văn học' : category === 'Kinh tế' ? 'NXB Kinh tế Quốc dân' : 'NXB Giáo dục Việt Nam',
    description: description(category),
    totalCopies: 0, availableCopies: 0,
  });
  const shelves = ['Kệ A1 · Tầng 2', 'Kệ B3 · Tầng 2', 'Kệ C2 · Tầng 3', 'Kệ C4 · Tầng 3', 'Kệ D1 · Tầng 4'];
  for (let i = 1; i <= copies; i++) {
    const cid = `BC-${String(n).padStart(4, '0')}-${String(i).padStart(2, '0')}`;
    db.copies.set(cid, { id: cid, bookId: id, shelf: shelves[(n + i) % shelves.length], status: 'AVAILABLE' });
  }
}

function books(db: DemoStore) {
  book(db, 1, 'Cấu trúc dữ liệu và Giải thuật', 'Đỗ Xuân Lôi', 'Công nghệ', '#1F4E5F', '#F2D06B', 5, 6, 384, 2019, false);
  book(db, 2, 'Mạng máy tính', 'Nguyễn Thúc Hải', 'Công nghệ', '#E4572E', '#FFF4E8', 4, 5, 412, 2020, true);
  book(db, 3, 'Số đỏ', 'Vũ Trọng Phụng', 'Văn học', '#B83A3A', '#FCE9D6', 5, 4, 236, 2016, false);
  book(db, 4, 'Dế Mèn phiêu lưu ký', 'Tô Hoài', 'Văn học', '#7FB069', '#1E3A1E', 5, 6, 180, 2018, true);
  book(db, 5, 'Nhập môn Trí tuệ nhân tạo', 'Từ Minh Phương', 'Công nghệ', '#2D2A4A', '#8FE3CF', 4, 3, 298, 2022, false);
  book(db, 6, 'Kinh tế học vi mô', 'Lê Bảo Lâm', 'Kinh tế', '#F2E8CF', '#8C2F39', 3, 4, 320, 2017, true);
  book(db, 7, 'Tắt đèn', 'Ngô Tất Tố', 'Văn học', '#3B3B3B', '#F5C16C', 4, 3, 164, 2015, false);
  book(db, 8, 'Lập trình Java căn bản', 'Phạm Văn Ất', 'Công nghệ', '#F6AE2D', '#2B2B2B', 4, 8, 450, 2021, true);
  book(db, 9, 'Truyện Kiều', 'Nguyễn Du', 'Văn học', '#8E5572', '#F7E1D7', 5, 2, 256, 2014, false);
  book(db, 10, 'Vật lý đại cương', 'Lương Duyên Bình', 'Khoa học', '#33658A', '#FFFFFF', 3, 7, 360, 2019, true);
  book(db, 11, 'Hệ điều hành', 'Hà Quang Thụy', 'Công nghệ', '#0B3954', '#BFD7EA', 4, 4, 340, 2020, false);
  book(db, 12, 'Giải tích 1', 'Nguyễn Đình Trí', 'Khoa học', '#5E548E', '#F0E6EF', 4, 6, 410, 2018, false);
  book(db, 13, 'Nguyên lý kế toán', 'Võ Văn Nhị', 'Kinh tế', '#2A9D8F', '#FFFFFF', 3, 3, 280, 2021, false);
  book(db, 14, 'Lão Hạc', 'Nam Cao', 'Văn học', '#6D4C3D', '#F4E1C1', 5, 3, 120, 2017, false);
  book(db, 15, 'Hóa học đại cương', 'Nguyễn Đức Chung', 'Khoa học', '#E76F51', '#FFF8F0', 3, 4, 300, 2016, false);
}

function reader(db: DemoStore, id: string, fullName: string, studentCode: string, faculty: string, cohort: string, phone: string) {
  db.readers.set(id, { id, fullName, studentCode, faculty, cohort, phone, email: `${studentCode}@sv.smartlib.edu.vn` });
}

function readers(db: DemoStore) {
  reader(db, 'p1', 'Nguyễn Minh Anh', '20215123', 'Công nghệ thông tin', 'K66 · 2021–2026', '0912345678');
  reader(db, 'p2', 'Trần Quốc Bảo', '20214077', 'Điện tử viễn thông', 'K66 · 2021–2026', '0987654321');
  reader(db, 'p3', 'Lê Thu Hà', '20226310', 'Kinh tế', 'K67 · 2022–2027', '0903112233');
  reader(db, 'p4', 'Phạm Đức Long', '20219402', 'Cơ khí', 'K66 · 2021–2026', '0934556677');
  reader(db, 'p5', 'Hoàng Gia Huy', '20213388', 'Công nghệ thông tin', 'K66 · 2021–2026', '0978123456');
  reader(db, 'p6', 'Vũ Thị Mai', '20205561', 'Ngoại ngữ', 'K65 · 2020–2025', '0961234567');
  reader(db, 'p7', 'Đặng Văn Nam', '20217720', 'Toán tin', 'K66 · 2021–2026', '0945678912');
  reader(db, 'p8', 'Ngô Thanh Tùng', '20231145', 'Công nghệ thông tin', 'K68 · 2023–2028', '0923456789');
  reader(db, 'p9', 'Bùi Khánh Linh', '20230982', 'Kinh tế', 'K68 · 2023–2028', '0916789012');
}

const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12, 0, 0).getTime();

function card(db: DemoStore, id: string, cardNo: string, readerId: string | null, status: CardStatus, balance: number, debt: number, counter: number): SmartCard {
  const c: SmartCard = {
    id, cardNo, status, balance, debt, counter, journalCounter: counter,
    issuedAt: 0, expiresAt: 0, pinTriesLeft: 3, pukTriesLeft: 5, pukUsed: false, lastSyncAt: 0,
    simulateNoResponse: false, history: [], borrowedCopies: [],
    pinHash: hash(id, DEMO_PIN), pukHash: hash(id, DEMO_PUK),
  };
  if (readerId) {
    const r = db.readers.get(readerId)!;
    c.readerId = readerId; c.holderName = r.fullName; c.studentCode = r.studentCode; c.faculty = r.faculty; c.cohort = r.cohort;
    r.cardId = id;
  }
  db.cards.set(id, c);
  return c;
}

function cards(db: DemoStore, now: number) {
  const c1 = card(db, 'c1', 'SLC-0821-4471', 'p1', 'ACTIVE', 186_000, 4_000, 127);
  c1.issuedAt = at(2025, 9, 5); c1.expiresAt = at(2027, 8, 31);
  const c2 = card(db, 'c2', 'SLC-0733-1029', 'p2', 'ACTIVE', 40_000, 62_000, 931);
  c2.issuedAt = at(2024, 9, 10); c2.expiresAt = at(2027, 6, 30); c2.pinTriesLeft = 2;
  c2.counter = 932; // lệch bộ đếm so với nhật ký
  const c3 = card(db, 'c3', 'SLC-0912-5530', 'p3', 'PIN_BLOCKED', 95_000, 0, 58);
  c3.issuedAt = at(2025, 9, 12); c3.expiresAt = at(2028, 8, 31); c3.pinTriesLeft = 0;
  const c4 = card(db, 'c4', 'SLC-0650-2284', 'p4', 'ACTIVE', 0, 0, 12);
  c4.issuedAt = at(2024, 9, 3); c4.expiresAt = at(2027, 8, 31); c4.simulateNoResponse = true;
  const c5 = card(db, 'c5', 'SLC-0544-7812', 'p5', 'ACTIVE', 120_000, 0, 204);
  c5.issuedAt = at(2024, 9, 8); c5.expiresAt = at(2027, 8, 31);
  const c6 = card(db, 'c6', 'SLC-0402-3317', 'p6', 'EXPIRED', 40_000, 0, 311);
  c6.issuedAt = at(2022, 9, 6); c6.expiresAt = now - 20 * DAY;
  const c7 = card(db, 'c7', 'SLC-0388-9046', 'p7', 'REVOKED', 0, 0, 77);
  c7.issuedAt = at(2023, 9, 6); c7.expiresAt = at(2027, 8, 31); c7.revokeReason = 'Mất thẻ';
  card(db, 'c8', 'SLC-1125-0193', null, 'UNISSUED', 0, 0, 0);
  card(db, 'c9', 'SLC-1125-0194', null, 'UNISSUED', 0, 0, 0);
  db.cards.forEach((c) => { c.lastSyncAt = now - 2 * 60 * 60 * 1000; });
}

function loan(db: DemoStore, cardId: string, copyId: string, borrowedAt: number, returnedAt: number): Loan {
  const c = db.cards.get(cardId)!;
  const cp = db.copies.get(copyId)!;
  const b = db.books.get(cp.bookId)!;
  const l: Loan = {
    id: db.nextId('L'), copyId, bookId: b.id, readerId: c.readerId, cardId, readerName: c.holderName,
    bookTitle: b.title, bookAuthor: b.author, coverBg: b.coverBg, coverFg: b.coverFg,
    borrowedAt, dueAt: borrowedAt + LOAN_DAYS * DAY, returnedAt, fine: 0, finePaidFromBalance: 0, fineToDebt: 0,
  };
  if (returnedAt === 0) {
    cp.status = 'BORROWED'; cp.loanId = l.id;
    c.borrowedCopies.push(copyId);
  } else {
    l.fine = fineForDays(overdueDays(l.dueAt, returnedAt));
    l.fineToDebt = l.fine;
  }
  db.loans.set(l.id, l);
  return l;
}

function tx(db: DemoStore, cardId: string, type: TxType, amount: number, time: number, detail: string, l: Loan | null, status: TxStatus): LibraryTransaction {
  const c = db.cards.get(cardId)!;
  const t: LibraryTransaction = {
    id: db.nextTxId(), type, status, cardId, cardNo: c.cardNo, readerId: c.readerId, readerName: c.holderName,
    amount, time, detail, operator: 'Trần Thu Hương',
    balanceBefore: c.balance, balanceAfter: c.balance, debtBefore: c.debt, debtAfter: c.debt,
    counterBefore: 0, counterAfter: 0, fine: 0, finePaidFromBalance: 0, fineToDebt: 0,
  };
  if (l) {
    t.bookTitle = l.bookTitle; t.copyId = l.copyId; t.loanId = l.id; t.dueAt = l.dueAt;
    t.fine = l.fine; t.fineToDebt = l.fineToDebt;
    if (type === 'BORROW') l.borrowTxId = t.id; else l.returnTxId = t.id;
  }
  db.journal.unshift(t);
  return t;
}

/** Ghi bản ghi lịch sử trên chip tương ứng nhật ký. */
function log(c: SmartCard, t: LibraryTransaction, counter: number) {
  t.counterAfter = counter; t.counterBefore = counter - 1;
  c.history.unshift({ counter, type: t.type, amount: t.amount, time: t.time, txId: t.id });
  while (c.history.length > 30) c.history.pop();
}

function loansAndJournal(db: DemoStore, now: number) {
  db.setTxSeq(121);
  const c1 = db.cards.get('c1')!;
  loan(db, 'c1', 'BC-0009-01', now - 84 * DAY, now - 74 * DAY);
  loan(db, 'c1', 'BC-0002-02', now - 70 * DAY, now - 57 * DAY);
  loan(db, 'c1', 'BC-0004-03', now - 55 * DAY, now - 42 * DAY);
  const h4 = loan(db, 'c1', 'BC-0007-01', now - 38 * DAY, now - 22 * DAY - 3 * 3600_000);
  log(c1, tx(db, 'c1', 'TOP_UP', 150_000, now - 24 * DAY, 'Nạp tại quầy', null, 'SUCCESS'), 123);
  log(c1, tx(db, 'c1', 'RETURN', 0, h4.returnedAt, `Tắt đèn · trễ ${overdueDays(h4.dueAt, h4.returnedAt)} ngày`, h4, 'SUCCESS'), 124);
  const l1 = loan(db, 'c1', 'BC-0003-02', now - 12 * DAY, 0);
  log(c1, tx(db, 'c1', 'BORROW', 0, l1.borrowedAt, `${l1.copyId} · ${l1.bookTitle}`, l1, 'SUCCESS'), 125);
  // Thanh toán phạt không nhận được phản hồi từ thẻ → chờ đối soát
  const t125 = tx(db, 'c1', 'PAY_FINE', 2_000, now - 10 * DAY, 'Phạt quá hạn · Tắt đèn', null, 'PENDING');
  t125.counterBefore = 125; t125.counterAfter = 126;
  t125.note = 'Hết thời gian chờ phản hồi từ CardGateway. Kết quả chưa xác định.';
  const l2 = loan(db, 'c1', 'BC-0001-03', now - 7 * DAY, 0);
  log(c1, tx(db, 'c1', 'BORROW', 0, l2.borrowedAt, `${l2.copyId} · ${l2.bookTitle}`, l2, 'SUCCESS'), 126);
  const l3 = loan(db, 'c1', 'BC-0005-01', now - 4 * DAY, 0);
  log(c1, tx(db, 'c1', 'BORROW', 0, l3.borrowedAt, `${l3.copyId} · ${l3.bookTitle}`, l3, 'SUCCESS'), 127);

  // Trần Quốc Bảo: 1 sách quá hạn 6 ngày 10 giờ, nợ 62.000đ
  const c2 = db.cards.get('c2')!;
  const b1 = loan(db, 'c2', 'BC-0007-02', now - 20 * DAY - 10 * 3600_000, 0);
  log(c2, tx(db, 'c2', 'BORROW', 0, b1.borrowedAt, `${b1.copyId} · ${b1.bookTitle}`, b1, 'SUCCESS'), 930);
  const b2 = loan(db, 'c2', 'BC-0010-01', now - 5 * DAY, 0);
  log(c2, tx(db, 'c2', 'BORROW', 0, b2.borrowedAt, `${b2.copyId} · ${b2.bookTitle}`, b2, 'SUCCESS'), 931);

  const c3 = db.cards.get('c3')!;
  const hl = loan(db, 'c3', 'BC-0004-01', now - 3 * DAY, 0);
  log(c3, tx(db, 'c3', 'BORROW', 0, hl.borrowedAt, `${hl.copyId} · ${hl.bookTitle}`, hl, 'SUCCESS'), 58);

  // Hoàng Gia Huy: đủ 5 cuốn
  const c5 = db.cards.get('c5')!;
  const five = ['BC-0008-01', 'BC-0011-01', 'BC-0012-01', 'BC-0013-01', 'BC-0002-03'];
  let counter = 199;
  five.forEach((cp, i) => {
    const l = loan(db, 'c5', cp, now - (9 - i) * DAY, 0);
    log(c5, tx(db, 'c5', 'BORROW', 0, l.borrowedAt, `${l.copyId} · ${l.bookTitle}`, l, 'SUCCESS'), ++counter);
  });
  log(c5, tx(db, 'c5', 'TOP_UP', 100_000, now - 2 * DAY, 'Nạp tại quầy', null, 'SUCCESS'), 204);

  log(db.cards.get('c6')!, tx(db, 'c6', 'TOP_UP', 40_000, now - 60 * DAY, 'Nạp tại quầy', null, 'SUCCESS'), 311);
  const rv = tx(db, 'c7', 'REVOKE', 0, now - 15 * DAY, 'Thu hồi · lý do: Mất thẻ', null, 'SUCCESS');
  rv.counterBefore = rv.counterAfter = 77;
}

function recon(db: DemoStore, now: number) {
  const c2 = db.cards.get('c2')!;
  db.issues.set('r1', {
    id: 'r1', kind: 'COUNTER_MISMATCH', status: 'OPEN', cardId: 'c2', cardNo: c2.cardNo, readerName: c2.holderName,
    txId: '#0931', txType: 'TOP_UP', journalCounter: c2.journalCounter, cardCounter: c2.counter,
    journalBalance: 40_000, cardBalance: 60_000, detectedAt: now - 26 * 3600_000, lastCheckedAt: 0, checks: 0,
    timeline: ['Phát hiện khi đọc thẻ: bộ đếm trên thẻ 0932, nhật ký 0931'],
  });
  const c1 = db.cards.get('c1')!;
  db.issues.set('r2', {
    id: 'r2', kind: 'UNKNOWN_RESULT', status: 'OPEN', cardId: 'c1', cardNo: c1.cardNo, readerName: c1.holderName,
    txId: '#0125', txType: 'PAY_FINE', journalCounter: 126, cardCounter: -1, journalBalance: 184_000, cardBalance: -1,
    detectedAt: now - 10 * DAY, lastCheckedAt: 0, checks: 0,
    timeline: ['Gửi lệnh thanh toán phạt 2.000đ tới CardGateway', 'Hết thời gian chờ phản hồi — đánh dấu chờ đối soát'],
  });
}

function notice(db: DemoStore, title: string, body: string, time: number, level: Notice['level'], targetCardId?: string, targetIssueId?: string) {
  db.notices.push({ id: db.nextId('N'), title, body, time, read: false, level, targetCardId, targetIssueId });
}

function notices(db: DemoStore, now: number) {
  notice(db, 'Giao dịch #0931 lệch bộ đếm', 'Bộ đếm trên thẻ 0932, nhật ký 0931 · thẻ SLC-0733-1029', now - 26 * 3600_000, 'error', undefined, 'r1');
  notice(db, 'Sách quá hạn', 'Trần Quốc Bảo · Tắt đèn quá hạn hơn 6 ngày', now - 3 * 3600_000, 'warning', 'c2');
  notice(db, 'Thẻ SLC-0912-5530 bị khóa PIN', 'Lê Thu Hà · cần mở khóa bằng PUK', now - 5 * 3600_000, 'error', 'c3');
  notice(db, 'Thẻ SLC-0402-3317 đã hết hạn', 'Vũ Thị Mai · cần gia hạn để tiếp tục mượn', now - 2 * DAY, 'info', 'c6');
}
