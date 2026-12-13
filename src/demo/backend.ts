// Mô phỏng Backend + CardGateway cho Chế độ Demo — chuyển từ demo/MockBackend.java.
// Web không tạo/parse APDU; mọi thao tác thẻ được "thực hiện" ở đây. Hàm đọc trả về bản sao.

import { DAY, bytes, counter as fmtCounter, date, dateTime, fold, time as fmtTime } from '../domain/fmt';
import {
  LOAN_DAYS, MAX_BALANCE, MAX_CARD_HISTORY, MAX_CARD_PHOTO_BYTES, MAX_PIN_TRIES, MAX_PUK_TRIES,
  checkBorrow, fineForDays, isLoanActive, isLoanOverdue, isValidPin, isValidPuk, overdueDays, settleFine,
  validateFinePayment, validateTopUp,
} from '../domain/rules';
import {
  COPY_STATUS_LABEL, CARD_STATUS_LABEL, ERR, TX_TYPES, fail, ok,
  type Book, type BookCopy, type CardProtectedData, type CardStatus, type CopyStatus, type DashboardStats,
  type DemoReader, type DemoReaderView, type Eligibility, type LibraryTransaction, type Loan, type Notice,
  type ReconIssue, type Result, type ReturnQuote, type SmartCard, type TxType,
} from '../domain/types';
import { DemoStore, ADMIN_LOGIN, ADMIN_NAME, DEMO_PASSWORD, demoStore, description, hash } from './store';

const TOKEN_TTL = 2 * 60 * 1000;
const clone = <T,>(v: T): T => structuredClone(v);

function match(q: string | undefined, ...fields: (string | undefined)[]): boolean {
  if (!q || !q.trim()) return true;
  const needle = fold(q);
  return fields.some((f) => f && fold(f).includes(needle));
}

export class DemoBackend {
  /** cardId → [token, hạn dùng]. Mỗi token dùng cho đúng một giao dịch ghi. */
  private pinSessions = new Map<string, [string, number]>();
  operator = ADMIN_NAME;

  constructor(private db: DemoStore = demoStore()) {}

  private now = () => Date.now();

  // ============================== Auth ==============================
  login(loginId: string, password: string): Result<{ displayName: string; loginId: string }> {
    if (loginId.trim() !== ADMIN_LOGIN || password !== DEMO_PASSWORD) {
      return fail(ERR.LOGIN, 'Mã đăng nhập hoặc mật khẩu không đúng.');
    }
    return ok({ displayName: ADMIN_NAME, loginId: ADMIN_LOGIN });
  }

  // ============================== Reads ==============================
  private refreshExpiry(c: SmartCard) {
    if (c.status === 'ACTIVE' && c.expiresAt > 0 && c.expiresAt < this.now()) c.status = 'EXPIRED';
  }
  private fillCard(c: SmartCard): SmartCard {
    this.refreshExpiry(c);
    const o = clone(c);
    return o;
  }

  listCards(query?: string, filter?: string): Result<SmartCard[]> {
    const out: SmartCard[] = [];
    this.db.cards.forEach((c) => {
      this.refreshExpiry(c);
      const f = !filter || filter === 'all' || c.status === filter || (filter === 'REVOKED' && c.status === 'CANCELLED');
      if (f && match(query, c.cardNo, c.holderName, c.studentCode)) out.push(clone(c));
    });
    return ok(out);
  }
  getCard(id: string): Result<SmartCard> {
    const c = this.db.cards.get(id);
    return c ? ok(this.fillCard(c)) : fail(ERR.NOT_FOUND, 'Không tìm thấy thẻ.');
  }
  cardOfReader(readerId: string): Result<SmartCard> {
    const r = this.db.readers.get(readerId);
    if (!r || !r.cardId) return fail(ERR.NOT_FOUND, 'Bạn đọc chưa có thẻ.');
    return this.getCard(r.cardId);
  }
  /** Backend yêu cầu CardGateway đọc hồ sơ thẻ đang cắm trong đầu đọc ảo (GET_STATUS). */
  readInsertedCard(id: string): Result<SmartCard> {
    const c = this.db.cards.get(id);
    if (!c) return fail(ERR.NOT_FOUND, 'Không tìm thấy thẻ.');
    if (c.simulateNoResponse) {
      return fail(ERR.NO_RESPONSE, `Thẻ ${c.cardNo} không phản hồi qua CardGateway. Kiểm tra lại thẻ và thử kết nối lại.`);
    }
    c.lastSyncAt = this.now();
    return ok(this.fillCard(c));
  }
  /** Đọc dữ liệu bảo vệ trên chip: cần mã phiên PIN, mã bị tiêu thụ ngay. */
  readProtectedData(cardId: string, token: string): Result<CardProtectedData> {
    const c = this.db.cards.get(cardId);
    if (!c) return fail(ERR.NOT_FOUND, 'Không tìm thấy thẻ.');
    if (c.simulateNoResponse) return fail(ERR.NO_RESPONSE, `Thẻ ${c.cardNo} không phản hồi qua CardGateway.`);
    if (!this.consumeToken(c.id, token)) return fail(ERR.AUTH_REQUIRED, 'Phiên xác thực PIN đã hết hạn. Vui lòng nhập lại PIN.');
    const books: BookCopy[] = [];
    c.borrowedCopies.forEach((id) => {
      const cp = this.db.copies.get(id);
      if (cp) books.push(this.fillCopy(cp));
    });
    const readAt = this.now();
    c.lastSyncAt = readAt;
    return ok({ card: this.fillCard(c), books, readAt });
  }

  private fillReader(r: DemoReader): DemoReaderView {
    const o: DemoReaderView = { ...r, activeLoans: this.activeLoansOfReader(r.id).length, debt: 0 };
    if (r.cardId) {
      const c = this.db.cards.get(r.cardId)!;
      this.refreshExpiry(c);
      o.cardStatus = c.status;
      o.debt = c.debt;
    }
    return o;
  }
  listReaders(query?: string, filter?: string): Result<DemoReaderView[]> {
    const out: DemoReaderView[] = [];
    this.db.readers.forEach((r) => {
      const f = !filter || filter === 'all' || (filter === 'card' && !!r.cardId) || (filter === 'nocard' && !r.cardId);
      const cardNo = r.cardId ? this.db.cards.get(r.cardId)?.cardNo : undefined;
      if (f && match(query, r.fullName, r.studentCode, cardNo)) out.push(this.fillReader(r));
    });
    return ok(out);
  }
  getReader(id: string): Result<DemoReaderView> {
    const r = this.db.readers.get(id);
    return r ? ok(this.fillReader(r)) : fail(ERR.NOT_FOUND, 'Không tìm thấy bạn đọc.');
  }
  saveReader(input: Partial<DemoReader> & { fullName: string; studentCode: string }): Result<DemoReaderView> {
    if (!input.fullName || input.fullName.trim().length < 2) return fail(ERR.INVALID, 'Họ tên không hợp lệ.');
    if (!/^\d{8}$/.test(input.studentCode ?? '')) return fail(ERR.INVALID, 'MSSV gồm 8 chữ số.');
    for (const r of this.db.readers.values()) {
      if (r.studentCode === input.studentCode && r.id !== input.id) return fail(ERR.INVALID, 'MSSV đã tồn tại.');
    }
    let target = input.id ? this.db.readers.get(input.id) : undefined;
    if (!target) {
      target = { id: this.db.nextId('p'), studentCode: '', fullName: '', email: '', phone: '', faculty: '', cohort: '' };
      // 'p1'..'p9' đã có sẵn: tìm id chưa dùng.
      while (this.db.readers.has(target.id)) target.id = this.db.nextId('p');
      this.db.readers.set(target.id, target);
    }
    target.fullName = input.fullName.trim();
    target.studentCode = input.studentCode;
    target.email = input.email ?? '';
    target.phone = input.phone ?? '';
    target.faculty = input.faculty ?? '';
    target.cohort = input.cohort ?? '';
    this.db.notifyChanged();
    return ok(this.fillReader(target));
  }

  private fillBook(b: Book): Book {
    const o = { ...b };
    let total = 0, avail = 0;
    this.db.copies.forEach((c) => {
      if (c.bookId !== b.id) return;
      total++;
      if (c.status === 'AVAILABLE') avail++;
    });
    o.totalCopies = total;
    o.availableCopies = avail;
    return o;
  }
  listBooks(query?: string, category?: string): Result<Book[]> {
    const out: Book[] = [];
    this.db.books.forEach((b) => {
      const cat = !category || category === 'Tất cả' || b.category === category;
      if (cat && match(query, b.title, b.author, b.isbn)) out.push(this.fillBook(b));
    });
    return ok(out);
  }
  getBook(id: string): Result<Book> {
    const b = this.db.books.get(id);
    return b ? ok(this.fillBook(b)) : fail(ERR.NOT_FOUND, 'Không tìm thấy sách.');
  }
  saveBook(input: Partial<Book> & { title: string; author: string; category: string }, initialCopies: number): Result<Book> {
    if (!input.title || !input.title.trim()) return fail(ERR.INVALID, 'Nhập tên sách.');
    if (!input.author || !input.author.trim()) return fail(ERR.INVALID, 'Nhập tác giả.');
    if (!input.category) return fail(ERR.INVALID, 'Chọn thể loại.');
    let target = input.id ? this.db.books.get(input.id) : undefined;
    const created = !target;
    if (!target) {
      let id = 'b' + (this.db.books.size + 1);
      while (this.db.books.has(id)) id += 'x';
      target = {
        id, title: '', author: '', category: '', coverBg: input.coverBg ?? '#1F4E5F', coverFg: input.coverFg ?? '#F2D06B',
        rating: 4, pages: 0, year: 0, isbn: '', publisher: '', description: '', isNew: true, totalCopies: 0, availableCopies: 0,
      };
      this.db.books.set(id, target);
    }
    target.title = input.title.trim();
    target.author = input.author.trim();
    target.category = input.category;
    target.isbn = input.isbn ?? '';
    target.publisher = input.publisher ?? '';
    target.year = input.year ?? 0;
    target.pages = input.pages ?? 0;
    target.description = input.description ? input.description : description(input.category);
    if (created) for (let i = 0; i < initialCopies; i++) this.newCopy(target.id, 'Kệ mới · Tầng 1');
    this.db.notifyChanged();
    return ok(this.fillBook(target));
  }

  private fillCopy(c: BookCopy): BookCopy {
    const o = { ...c };
    const b = this.db.books.get(c.bookId)!;
    o.bookTitle = b.title; o.bookAuthor = b.author; o.coverBg = b.coverBg; o.coverFg = b.coverFg;
    return o;
  }
  listCopies(bookId: string): Result<BookCopy[]> {
    const out: BookCopy[] = [];
    this.db.copies.forEach((c) => { if (c.bookId === bookId) out.push(this.fillCopy(c)); });
    return ok(out);
  }
  listBorrowableCopies(query?: string): Result<BookCopy[]> {
    const all: BookCopy[] = [];
    this.db.copies.forEach((c) => {
      const b = this.db.books.get(c.bookId)!;
      if (match(query, c.id, b.title, b.author)) all.push(this.fillCopy(c));
    });
    return ok([...all.filter((c) => c.status === 'AVAILABLE'), ...all.filter((c) => c.status !== 'AVAILABLE')]);
  }
  private copyIdFor(bookId: string): string {
    const num = bookId.replace(/\D/g, '');
    const bookNo = num ? parseInt(num, 10) : 99;
    let n = 1;
    let id: string;
    do {
      id = `BC-${String(bookNo).padStart(4, '0')}-${String(n++).padStart(2, '0')}`;
    } while (this.db.copies.has(id));
    return id;
  }
  private newCopy(bookId: string, shelf: string): BookCopy {
    const id = this.copyIdFor(bookId);
    const c: BookCopy = { id, bookId, shelf, status: 'AVAILABLE' };
    this.db.copies.set(id, c);
    return c;
  }
  previewNextCopyId(bookId: string): string {
    return this.copyIdFor(bookId);
  }
  saveCopy(bookId: string, copyId: string | null, shelf: string, status: CopyStatus): Result<BookCopy> {
    if (!shelf || shelf.trim().length < 3) return fail(ERR.INVALID, 'Nhập vị trí kệ.');
    let c = copyId ? this.db.copies.get(copyId) : undefined;
    if (!c) c = this.newCopy(bookId, shelf.trim());
    if (c.status === 'BORROWED' && status !== 'BORROWED') {
      return fail(ERR.INVALID, 'Bản sao đang được mượn — chỉ thay đổi tình trạng sau khi trả.');
    }
    if (status === 'BORROWED' && c.status !== 'BORROWED') {
      return fail(ERR.INVALID, 'Không thể đặt trạng thái "Đang mượn" thủ công.');
    }
    c.shelf = shelf.trim();
    c.status = status;
    this.db.notifyChanged();
    return ok(this.fillCopy(c));
  }

  private activeLoansOfReader(readerId: string): Loan[] {
    return [...this.db.loans.values()].filter((l) => isLoanActive(l) && l.readerId === readerId);
  }
  private activeLoansOfCard(cardId: string): Loan[] {
    return [...this.db.loans.values()].filter((l) => isLoanActive(l) && l.cardId === cardId);
  }
  /** filter: all | overdue | soon */
  listActiveLoans(filter?: string): Result<Loan[]> {
    const now = this.now();
    const out = [...this.db.loans.values()].filter((l) => {
      if (!isLoanActive(l)) return false;
      return !filter || filter === 'all'
        || (filter === 'overdue' && isLoanOverdue(l, now))
        || (filter === 'soon' && !isLoanOverdue(l, now) && l.dueAt - now <= 3 * DAY);
    });
    out.sort((a, b) => a.dueAt - b.dueAt);
    return ok(out.map(clone));
  }
  loansOfReader(readerId: string, active: boolean): Result<Loan[]> {
    const out = [...this.db.loans.values()].filter((l) => l.readerId === readerId && isLoanActive(l) === active);
    if (active) out.sort((a, b) => a.dueAt - b.dueAt);
    else out.sort((a, b) => b.returnedAt - a.returnedAt);
    return ok(out.map(clone));
  }
  loansOfCard(cardId: string): Result<Loan[]> {
    return ok(this.activeLoansOfCard(cardId).map(clone));
  }
  getLoan(id: string): Result<Loan> {
    const l = this.db.loans.get(id);
    return l ? ok(clone(l)) : fail(ERR.NOT_FOUND, 'Không tìm thấy lượt mượn.');
  }

  /** typeGroup: all | loan | money | card | pending; cardId === undefined → toàn bộ. */
  journal(typeGroup?: string, cardId?: string, query?: string): Result<LibraryTransaction[]> {
    const loanT: TxType[] = ['BORROW', 'RETURN'];
    const moneyT: TxType[] = ['TOP_UP', 'PAY_FINE'];
    const out = this.db.journal.filter((t) => {
      if (cardId && t.cardId !== cardId) return false;
      if (!match(query, t.id, t.cardNo, t.readerName, t.detail, t.bookTitle)) return false;
      switch (typeGroup ?? 'all') {
        case 'loan': return loanT.includes(t.type);
        case 'money': return moneyT.includes(t.type);
        case 'card': return !loanT.includes(t.type) && !moneyT.includes(t.type);
        case 'pending': return t.status === 'PENDING';
        default: return true;
      }
    });
    return ok(out.map(clone));
  }
  getTx(id: string): Result<LibraryTransaction> {
    const t = this.db.journal.find((x) => x.id === id);
    return t ? ok(clone(t)) : fail(ERR.NOT_FOUND, 'Không tìm thấy giao dịch.');
  }
  listIssues(): Result<ReconIssue[]> {
    return ok([...this.db.issues.values()].map(clone));
  }
  getIssue(id: string): Result<ReconIssue> {
    const r = this.db.issues.get(id);
    return r ? ok(clone(r)) : fail(ERR.NOT_FOUND, 'Không tìm thấy bản ghi đối soát.');
  }
  notices(): Result<Notice[]> {
    return ok(this.db.notices.map(clone).sort((a, b) => b.time - a.time));
  }
  markNoticesRead(): Result<boolean> {
    this.db.notices.forEach((n) => { n.read = true; });
    this.db.notifyChanged();
    return ok(true);
  }
  stats(): Result<DashboardStats> {
    const now = this.now();
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    const dayStart = d.getTime();
    const s: DashboardStats = {
      borrowsToday: 0, activeLoans: 0, overdueLoans: 0, reconOpen: 0, readers: 0, activeCards: 0, titles: 0,
      totalBalance: 0, totalDebt: 0, topUpToday: 0, finesToday: 0, blockedCards: 0,
    };
    this.db.loans.forEach((l) => {
      if (isLoanActive(l)) { s.activeLoans++; if (isLoanOverdue(l, now)) s.overdueLoans++; }
      if (l.borrowedAt >= dayStart) s.borrowsToday++;
    });
    this.db.issues.forEach((r) => { if (r.status === 'OPEN' || r.status === 'STILL_MISMATCH') s.reconOpen++; });
    this.db.cards.forEach((c) => {
      this.refreshExpiry(c);
      if (c.status === 'ACTIVE') s.activeCards++;
      if (c.status === 'PIN_BLOCKED') s.blockedCards++;
      s.totalBalance += c.balance;
      s.totalDebt += c.debt;
    });
    this.db.journal.forEach((t) => {
      if (t.time < dayStart || t.status !== 'SUCCESS') return;
      if (t.type === 'TOP_UP') s.topUpToday += t.amount;
      if (t.type === 'PAY_FINE') s.finesToday += t.amount;
    });
    s.readers = this.db.readers.size;
    s.titles = this.db.books.size;
    return ok(s);
  }
  checkEligibility(cardId: string): Result<Eligibility> {
    const c = this.db.cards.get(cardId);
    if (!c) return fail(ERR.NOT_FOUND, 'Không tìm thấy thẻ.');
    this.refreshExpiry(c);
    return ok(checkBorrow(c, this.activeLoansOfCard(cardId), this.now()));
  }
  quoteReturn(loanId: string): Result<ReturnQuote> {
    const l = this.db.loans.get(loanId);
    if (!l || !isLoanActive(l)) return fail(ERR.NOT_FOUND, 'Lượt mượn không còn hoạt động.');
    return ok(this.quote(l, this.db.cards.get(l.cardId)!, this.now()));
  }
  private quote(l: Loan, c: SmartCard, at: number): ReturnQuote {
    const od = overdueDays(l.dueAt, at);
    const fine = fineForDays(od);
    const [fromBalance, toDebt] = settleFine(fine, c.balance);
    return {
      loan: clone(l), returnAt: at, overdueMillis: Math.max(0, at - l.dueAt), overdueDays: od, fine,
      fromBalance, toDebt, balanceBefore: c.balance, balanceAfter: c.balance - fromBalance,
      debtBefore: c.debt, debtAfter: c.debt + toDebt,
    };
  }

  // ============================== PIN ==============================
  private cardUsable(c: SmartCard): Result<null> {
    switch (c.status) {
      case 'UNISSUED': return fail(ERR.CARD_STATE, 'Thẻ chưa được phát hành.');
      case 'REVOKED': return fail(ERR.CARD_STATE, 'Thẻ đã bị thu hồi. Không thể thực hiện giao dịch.');
      case 'CANCELLED': return fail(ERR.CARD_STATE, 'Thẻ đã bị hủy do nhập sai PUK 5 lần.');
      case 'PIN_BLOCKED': return fail(ERR.PIN_BLOCKED, 'PIN đã bị khóa. Mở khóa bằng PUK trước khi thực hiện thao tác ghi.');
      default: return ok(null);
    }
  }
  /** Kiểm tra PIN, quản lý số lần thử. Trả về null nếu đúng. */
  private checkPin(c: SmartCard, pin: string): Result<never> | null {
    const u = this.cardUsable(c);
    if (!u.ok) return u;
    if (!isValidPin(pin)) return fail(ERR.INVALID, 'PIN gồm 4–6 chữ số.');
    if (hash(c.id, pin) !== c.pinHash) {
      c.pinTriesLeft = Math.max(0, c.pinTriesLeft - 1);
      if (c.pinTriesLeft === 0) {
        c.status = 'PIN_BLOCKED';
        this.db.notifyChanged();
        return fail(ERR.PIN_BLOCKED, 'Nhập sai PIN 3 lần. Thẻ đã bị khóa PIN.', { triesLeft: 0 });
      }
      this.db.notifyChanged();
      return fail(ERR.WRONG_PIN, `PIN không đúng. Còn ${c.pinTriesLeft} lần thử.`, { triesLeft: c.pinTriesLeft });
    }
    c.pinTriesLeft = MAX_PIN_TRIES;
    return null;
  }
  /** Xác thực PIN → cấp mã phiên dùng một lần cho giao dịch ghi kế tiếp. */
  verifyPin(cardId: string, pin: string): Result<string> {
    const c = this.db.cards.get(cardId);
    if (!c) return fail(ERR.NOT_FOUND, 'Không tìm thấy thẻ.');
    const bad = this.checkPin(c, pin);
    if (bad) return bad;
    const token = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now();
    this.pinSessions.set(cardId, [token, this.now() + TOKEN_TTL]);
    this.db.notifyChanged();
    return ok(token);
  }
  private consumeToken(cardId: string, token: string): boolean {
    const s = this.pinSessions.get(cardId);
    this.pinSessions.delete(cardId);
    return !!s && s[0] === token && s[1] >= this.now();
  }
  private checkPuk(c: SmartCard, puk: string): Result<never> | null {
    if (!isValidPuk(puk)) return fail(ERR.INVALID, 'PUK gồm đúng 8 chữ số.');
    if (hash(c.id, puk) !== c.pukHash) {
      c.pukTriesLeft = Math.max(0, c.pukTriesLeft - 1);
      if (c.pukTriesLeft === 0) {
        c.status = 'CANCELLED';
        const t = this.newTx('UNBLOCK', c);
        t.status = 'FAILED';
        t.detail = 'Nhập sai PUK 5 lần — thẻ bị hủy';
        t.balanceAfter = c.balance; t.debtAfter = c.debt; t.counterAfter = c.counter;
        this.db.journal.unshift(t);
        this.db.notifyChanged();
        return fail(ERR.CARD_CANCELLED, `Nhập sai PUK 5 lần. Thẻ ${c.cardNo} bị vô hiệu hóa vĩnh viễn.`, { triesLeft: 0 });
      }
      this.db.notifyChanged();
      return fail(ERR.WRONG_PUK, `PUK không đúng. Còn ${c.pukTriesLeft} lần thử.`, { triesLeft: c.pukTriesLeft });
    }
    return null;
  }

  // ============================== Writes ==============================
  private newTx(type: TxType, c: SmartCard): LibraryTransaction {
    return {
      id: this.db.nextTxId(), type, status: 'SUCCESS', cardId: c.id, cardNo: c.cardNo, readerId: c.readerId,
      readerName: c.holderName, time: this.now(), amount: 0,
      balanceBefore: c.balance, balanceAfter: c.balance, debtBefore: c.debt, debtAfter: c.debt,
      counterBefore: c.counter, counterAfter: c.counter, fine: 0, finePaidFromBalance: 0, fineToDebt: 0,
      operator: this.operator,
    };
  }
  /**
   * Ghi giao dịch lên chip + nhật ký. Khi bật "mô phỏng mất phản hồi", chip vẫn ghi
   * nhưng Backend không nhận được kết quả → giao dịch chuyển sang chờ đối soát.
   */
  private commit(t: LibraryTransaction, c: SmartCard): Result<LibraryTransaction> {
    const writes = TX_TYPES[t.type].writesCard;
    const unknown = this.db.simulateUnknownNext && writes;
    if (writes) {
      c.counter++;
      c.history.unshift({ counter: c.counter, type: t.type, amount: t.amount, time: t.time, txId: t.id });
      while (c.history.length > MAX_CARD_HISTORY) c.history.pop();
    }
    t.balanceAfter = c.balance; t.debtAfter = c.debt; t.counterAfter = c.counter;
    c.lastSyncAt = this.now();
    this.db.journal.unshift(t);
    if (unknown) {
      this.db.simulateUnknownNext = false;
      t.status = 'PENDING';
      t.note = 'Không nhận được phản hồi từ CardGateway. Kết quả chưa xác định.';
      const r: ReconIssue = {
        id: this.db.nextId('r'), kind: 'UNKNOWN_RESULT', status: 'OPEN', cardId: c.id, cardNo: c.cardNo,
        readerName: c.holderName, txId: t.id, txType: t.type, journalCounter: c.journalCounter + 1, cardCounter: -1,
        journalBalance: t.balanceAfter, cardBalance: -1, detectedAt: this.now(), lastCheckedAt: 0, checks: 0,
        timeline: [`Gửi lệnh ${TX_TYPES[t.type].label.toLowerCase()} tới CardGateway`, 'Hết thời gian chờ phản hồi — đánh dấu chờ đối soát'],
      };
      // id 'r1', 'r2' đã có sẵn
      while (this.db.issues.has(r.id)) r.id = this.db.nextId('r');
      this.db.issues.set(r.id, r);
      this.db.notifyChanged();
      return fail(ERR.UNKNOWN_RESULT, `Không nhận được phản hồi từ thẻ. Giao dịch ${t.id} đã được đánh dấu chờ đối soát.`, { data: clone(t) });
    }
    if (writes) c.journalCounter++;
    t.status = 'SUCCESS';
    this.db.notifyChanged();
    return ok(clone(t));
  }
  private requireToken(c: SmartCard, token: string): Result<never> | null {
    const u = this.cardUsable(c);
    if (!u.ok) return u;
    if (!this.consumeToken(c.id, token)) return fail(ERR.AUTH_REQUIRED, 'Phiên xác thực PIN đã hết hạn. Vui lòng nhập lại PIN.');
    return null;
  }

  issueCard(cardId: string, readerId: string, pin: string, puk: string, years: number): Result<LibraryTransaction> {
    const c = this.db.cards.get(cardId);
    const r = this.db.readers.get(readerId);
    if (!c || !r) return fail(ERR.NOT_FOUND, 'Thiếu thẻ hoặc bạn đọc.');
    if (c.status !== 'UNISSUED') return fail(ERR.CARD_STATE, `Thẻ ${c.cardNo} đã được phát hành, không thể phát hành lại.`);
    if (r.cardId) return fail(ERR.CARD_STATE, `${r.fullName} đã có thẻ thư viện.`);
    if (!isValidPin(pin)) return fail(ERR.INVALID, 'PIN gồm 4–6 chữ số.');
    if (!isValidPuk(puk)) return fail(ERR.INVALID, 'PUK gồm đúng 8 chữ số.');
    const exp = new Date();
    exp.setFullYear(exp.getFullYear() + years);
    c.readerId = r.id; c.holderName = r.fullName; c.studentCode = r.studentCode; c.faculty = r.faculty; c.cohort = r.cohort;
    c.status = 'ACTIVE'; c.issuedAt = this.now(); c.expiresAt = exp.getTime();
    c.balance = 0; c.debt = 0; c.counter = 0; c.journalCounter = 0; c.history = []; c.borrowedCopies = [];
    c.pinHash = hash(c.id, pin); c.pukHash = hash(c.id, puk);
    c.pinTriesLeft = MAX_PIN_TRIES; c.pukTriesLeft = MAX_PUK_TRIES; c.pukUsed = false;
    r.cardId = c.id;
    const t = this.newTx('ISSUE', c);
    t.detail = `Phát hành cho ${r.fullName} · hạn ${date(c.expiresAt)}`;
    return this.commit(t, c);
  }
  changePin(cardId: string, oldPin: string, newPin: string): Result<LibraryTransaction> {
    const c = this.db.cards.get(cardId);
    if (!c) return fail(ERR.NOT_FOUND, 'Không tìm thấy thẻ.');
    if (!isValidPin(newPin)) return fail(ERR.INVALID, 'PIN mới gồm 4–6 chữ số.');
    const bad = this.checkPin(c, oldPin);
    if (bad) return bad;
    if (oldPin === newPin) return fail(ERR.INVALID, 'PIN mới phải khác PIN hiện tại.');
    c.pinHash = hash(c.id, newPin);
    const t = this.newTx('CHANGE_PIN', c);
    t.detail = 'Đổi PIN tại quầy';
    return this.commit(t, c);
  }
  unblockPin(cardId: string, puk: string, newPin: string): Result<LibraryTransaction> {
    const c = this.db.cards.get(cardId);
    if (!c) return fail(ERR.NOT_FOUND, 'Không tìm thấy thẻ.');
    if (c.status !== 'PIN_BLOCKED') return fail(ERR.CARD_STATE, 'Thẻ không ở trạng thái khóa PIN.');
    if (!isValidPin(newPin)) return fail(ERR.INVALID, 'PIN mới gồm 4–6 chữ số.');
    const bad = this.checkPuk(c, puk);
    if (bad) return bad;
    c.pinHash = hash(c.id, newPin);
    c.pinTriesLeft = MAX_PIN_TRIES; c.pukTriesLeft = MAX_PUK_TRIES; c.pukUsed = true;
    c.status = c.expiresAt < this.now() ? 'EXPIRED' : 'ACTIVE';
    const t = this.newTx('UNBLOCK', c);
    t.detail = 'Mở khóa bằng PUK · đặt PIN mới';
    return this.commit(t, c);
  }
  /** Gia hạn thẻ: thủ thư nhập PUK (không cần PIN của chủ thẻ). */
  renewCard(cardId: string, puk: string, newExpiry: number): Result<LibraryTransaction> {
    const c = this.db.cards.get(cardId);
    if (!c) return fail(ERR.NOT_FOUND, 'Không tìm thấy thẻ.');
    if (c.status !== 'ACTIVE' && c.status !== 'EXPIRED') {
      return fail(ERR.CARD_STATE, `Thẻ ở trạng thái "${CARD_STATUS_LABEL[c.status]}" không thể gia hạn.`);
    }
    if (newExpiry <= c.expiresAt) return fail(ERR.INVALID, `Hạn mới phải sau hạn hiện tại (${date(c.expiresAt)}).`);
    const bad = this.checkPuk(c, puk);
    if (bad) return bad;
    const old = c.expiresAt;
    c.expiresAt = newExpiry;
    c.pukTriesLeft = MAX_PUK_TRIES;
    if (c.status === 'EXPIRED' && newExpiry > this.now()) c.status = 'ACTIVE';
    const t = this.newTx('RENEW', c);
    t.detail = `Gia hạn ${date(old)} → ${date(c.expiresAt)} · xác thực PUK`;
    t.dueAt = c.expiresAt;
    return this.commit(t, c);
  }
  revokeCard(cardId: string, reason: string): Result<LibraryTransaction> {
    const c = this.db.cards.get(cardId);
    if (!c) return fail(ERR.NOT_FOUND, 'Không tìm thấy thẻ.');
    if (!reason || !reason.trim()) return fail(ERR.INVALID, 'Chọn lý do thu hồi.');
    if (c.status === 'UNISSUED' || c.status === 'REVOKED' || c.status === 'CANCELLED') {
      return fail(ERR.CARD_STATE, `Thẻ ở trạng thái "${CARD_STATUS_LABEL[c.status]}" không thể thu hồi.`);
    }
    c.status = 'REVOKED';
    c.revokeReason = reason;
    const t = this.newTx('REVOKE', c);
    t.detail = `Thu hồi · lý do: ${reason}`;
    return this.commit(t, c);
  }
  updateProfile(cardId: string, token: string, name: string, faculty: string, cohort: string): Result<LibraryTransaction> {
    const c = this.db.cards.get(cardId);
    if (!c) return fail(ERR.NOT_FOUND, 'Không tìm thấy thẻ.');
    if (!name || name.trim().length < 2) return fail(ERR.INVALID, 'Họ tên không hợp lệ.');
    const bad = this.requireToken(c, token);
    if (bad) return bad;
    c.holderName = name.trim(); c.faculty = faculty; c.cohort = cohort;
    const r = c.readerId ? this.db.readers.get(c.readerId) : undefined;
    if (r) { r.fullName = c.holderName; r.faculty = faculty; r.cohort = cohort; }
    const t = this.newTx('PROFILE', c);
    t.detail = 'Ghi hồ sơ mới lên thẻ';
    return this.commit(t, c);
  }
  updatePhoto(cardId: string, token: string, jpegBytes: number): Result<LibraryTransaction> {
    const c = this.db.cards.get(cardId);
    if (!c) return fail(ERR.NOT_FOUND, 'Không tìm thấy thẻ.');
    if (jpegBytes <= 0 || jpegBytes > MAX_CARD_PHOTO_BYTES) {
      return fail(ERR.INVALID, `Ảnh phải ≤ ${bytes(MAX_CARD_PHOTO_BYTES)} sau khi nén.`);
    }
    const bad = this.requireToken(c, token);
    if (bad) return bad;
    const t = this.newTx('PHOTO', c);
    t.detail = `Ảnh JPEG ${bytes(jpegBytes)} (mô phỏng ghi lên chip)`;
    return this.commit(t, c);
  }
  borrow(cardId: string, copyId: string, token: string): Result<LibraryTransaction> {
    const c = this.db.cards.get(cardId);
    const cp = this.db.copies.get(copyId);
    if (!c || !cp) return fail(ERR.NOT_FOUND, 'Thiếu thẻ hoặc bản sao.');
    this.refreshExpiry(c);
    if (cp.status !== 'AVAILABLE') return fail(ERR.NOT_ELIGIBLE, `Bản sao ${copyId} không sẵn sàng (${COPY_STATUS_LABEL[cp.status]}).`);
    const e = checkBorrow(c, this.activeLoansOfCard(cardId), this.now());
    if (!e.eligible) return fail(ERR.NOT_ELIGIBLE, `Không đủ điều kiện mượn — ${e.firstFailure}`);
    const bad = this.requireToken(c, token);
    if (bad) return bad;
    const b = this.db.books.get(cp.bookId)!;
    const borrowedAt = this.now();
    const l: Loan = {
      id: this.db.nextId('L'), copyId: cp.id, bookId: b.id, readerId: c.readerId, cardId: c.id, readerName: c.holderName,
      bookTitle: b.title, bookAuthor: b.author, coverBg: b.coverBg, coverFg: b.coverFg,
      borrowedAt, dueAt: borrowedAt + LOAN_DAYS * DAY, returnedAt: 0, fine: 0, finePaidFromBalance: 0, fineToDebt: 0,
    };
    while (this.db.loans.has(l.id)) l.id = this.db.nextId('L');
    this.db.loans.set(l.id, l);
    cp.status = 'BORROWED'; cp.loanId = l.id;
    c.borrowedCopies.push(cp.id);
    const t = this.newTx('BORROW', c);
    t.bookTitle = b.title; t.copyId = cp.id; t.loanId = l.id; t.dueAt = l.dueAt;
    t.detail = `${cp.id} · ${b.title}`;
    l.borrowTxId = t.id;
    return this.commit(t, c);
  }
  returnBook(cardId: string, loanId: string, token: string): Result<LibraryTransaction> {
    const c = this.db.cards.get(cardId);
    const l = this.db.loans.get(loanId);
    if (!c || !l) return fail(ERR.NOT_FOUND, 'Thiếu thẻ hoặc lượt mượn.');
    if (!isLoanActive(l) || l.cardId !== cardId) return fail(ERR.INVALID, 'Lượt mượn không thuộc thẻ này hoặc đã trả.');
    const bad = this.requireToken(c, token);
    if (bad) return bad;
    const q = this.quote(l, c, this.now());
    const t = this.newTx('RETURN', c); // lưu đúng số dư/nợ trước giao dịch
    l.returnedAt = q.returnAt; l.fine = q.fine; l.finePaidFromBalance = q.fromBalance; l.fineToDebt = q.toDebt;
    c.balance -= q.fromBalance;
    c.debt += q.toDebt;
    const cp = this.db.copies.get(l.copyId);
    if (cp) { cp.status = 'AVAILABLE'; cp.loanId = undefined; }
    c.borrowedCopies = c.borrowedCopies.filter((x) => x !== l.copyId);
    t.bookTitle = l.bookTitle; t.copyId = l.copyId; t.loanId = l.id; t.dueAt = l.dueAt;
    t.fine = q.fine; t.finePaidFromBalance = q.fromBalance; t.fineToDebt = q.toDebt; t.amount = q.fine;
    t.detail = `${l.copyId} · ${l.bookTitle}${q.overdueDays > 0 ? ` · trễ ${q.overdueDays} ngày` : ' · đúng hạn'}`;
    l.returnTxId = t.id;
    return this.commit(t, c);
  }
  topUp(cardId: string, amount: number, token: string): Result<LibraryTransaction> {
    const c = this.db.cards.get(cardId);
    if (!c) return fail(ERR.NOT_FOUND, 'Không tìm thấy thẻ.');
    const err = validateTopUp(c.balance, amount);
    if (err) return fail(ERR.INVALID, err);
    const bad = this.requireToken(c, token);
    if (bad) return bad;
    c.balance += amount; // Nạp tiền KHÔNG tự trừ nợ
    const t = this.newTx('TOP_UP', c);
    t.balanceBefore = c.balance - amount;
    t.amount = amount;
    t.detail = 'Nạp tại quầy';
    return this.commit(t, c);
  }
  payFine(cardId: string, amount: number, token: string): Result<LibraryTransaction> {
    const c = this.db.cards.get(cardId);
    if (!c) return fail(ERR.NOT_FOUND, 'Không tìm thấy thẻ.');
    const err = validateFinePayment(c.balance, c.debt, amount);
    if (err) return fail(ERR.INVALID, err);
    const bad = this.requireToken(c, token);
    if (bad) return bad;
    const t = this.newTx('PAY_FINE', c);
    c.balance -= amount;
    c.debt -= amount;
    t.amount = amount;
    t.detail = 'Thanh toán nợ phạt từ số dư';
    return this.commit(t, c);
  }

  // ============================== Reconciliation ==============================
  /**
   * "Kiểm tra lại": Backend đọc lại thẻ và so sánh. KHÔNG bao giờ tự sửa bộ đếm/số dư cho khớp;
   * chỉ xác nhận kết quả khi có bằng chứng trong lịch sử trên chip.
   */
  recheck(issueId: string): Result<ReconIssue> {
    const r = this.db.issues.get(issueId);
    if (!r) return fail(ERR.NOT_FOUND, 'Không tìm thấy bản ghi đối soát.');
    const c = this.db.cards.get(r.cardId)!;
    r.checks++;
    r.lastCheckedAt = this.now();
    r.cardCounter = c.counter;
    if (r.kind === 'COUNTER_MISMATCH') {
      r.journalCounter = c.journalCounter;
      if (c.counter === c.journalCounter) {
        r.status = 'CONFIRMED';
        r.resolution = 'Bộ đếm trên thẻ và nhật ký đã khớp.';
      } else {
        r.status = 'STILL_MISMATCH';
        r.resolution = `Vẫn chênh lệch: thẻ ${fmtCounter(c.counter)} · nhật ký ${fmtCounter(c.journalCounter)}. Hệ thống không tự điều chỉnh — cần thủ thư xác minh.`;
      }
      r.timeline.push(`${fmtTime(this.now())} · Kiểm tra lại lần ${r.checks}: ${r.status}`);
    } else {
      const tx = this.db.journal.find((t) => t.id === r.txId);
      const onCard = c.history.some((e) => e.txId === r.txId);
      r.status = 'CONFIRMED';
      if (onCard) {
        r.resolution = `Lịch sử trên thẻ có bản ghi ${r.txId} → giao dịch đã được ghi lên thẻ. Xác nhận THÀNH CÔNG.`;
        if (tx) { tx.status = 'SUCCESS'; tx.note = 'Đã xác minh qua đối soát.'; }
        c.journalCounter++;
      } else {
        r.resolution = `Không tìm thấy ${r.txId} trong lịch sử trên thẻ → giao dịch chưa được ghi. Đánh dấu THẤT BẠI, không trừ tiền.`;
        if (tx) { tx.status = 'FAILED'; tx.note = 'Đối soát: thẻ không ghi nhận giao dịch.'; }
      }
      r.cardBalance = c.balance;
      r.timeline.push(`${fmtTime(this.now())} · Đọc lại thẻ: ${onCard ? 'có bản ghi' : 'không có bản ghi'}`);
    }
    this.db.notifyChanged();
    return ok(clone(r));
  }
  escalate(issueId: string): Result<ReconIssue> {
    const r = this.db.issues.get(issueId);
    if (!r) return fail(ERR.NOT_FOUND, 'Không tìm thấy bản ghi đối soát.');
    r.status = 'INVESTIGATING';
    r.resolution = 'Đã chuyển bộ phận điều tra. Thẻ cần được xác minh trước khi tiếp tục giao dịch ghi.';
    r.timeline.push(`${fmtTime(this.now())} · Chuyển điều tra`);
    this.db.notifyChanged();
    return ok(clone(r));
  }

  // ============================== Công cụ demo ==============================
  setCardNoResponse(cardId: string, v: boolean) {
    const c = this.db.cards.get(cardId);
    if (c) { c.simulateNoResponse = v; this.db.notifyChanged(); }
  }
  setSimulateUnknownNext(v: boolean) {
    this.db.simulateUnknownNext = v;
    this.db.notifyChanged();
  }
  get simulateUnknownNext() {
    return this.db.simulateUnknownNext;
  }
  reset() {
    this.pinSessions.clear();
    this.db.reset();
  }
  /** Thẻ trắng chưa phát hành. */
  blankCards(): SmartCard[] {
    return [...this.db.cards.values()].filter((c) => c.status === 'UNISSUED').map(clone);
  }
  readersWithoutCard(): DemoReaderView[] {
    return [...this.db.readers.values()].filter((r) => !r.cardId).map((r) => this.fillReader(r));
  }
  fmtDateTime = dateTime;
}

export const demoBackend = new DemoBackend();
export { MAX_BALANCE };
export type { CardStatus };
