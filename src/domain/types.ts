// Mô hình dữ liệu — chuyển từ model/*.java của app Android.
// Thời gian demo là epoch milliseconds (0 = chưa có). Dữ liệu từ Backend thật dùng chuỗi ISO.

export type CardStatus = 'UNISSUED' | 'ACTIVE' | 'PIN_BLOCKED' | 'EXPIRED' | 'REVOKED' | 'CANCELLED';
export const CARD_STATUS_LABEL: Record<CardStatus, string> = {
  UNISSUED: 'Thẻ trắng',
  ACTIVE: 'Hoạt động',
  PIN_BLOCKED: 'Khóa PIN',
  EXPIRED: 'Hết hạn',
  REVOKED: 'Đã thu hồi',
  CANCELLED: 'Đã hủy',
};

export type CopyStatus = 'AVAILABLE' | 'BORROWED' | 'DAMAGED' | 'LOST';
export const COPY_STATUS_LABEL: Record<CopyStatus, string> = {
  AVAILABLE: 'Sẵn sàng',
  BORROWED: 'Đang mượn',
  DAMAGED: 'Hư hỏng',
  LOST: 'Thất lạc',
};

export type TxType =
  | 'BORROW' | 'RETURN' | 'TOP_UP' | 'PAY_FINE' | 'ISSUE' | 'CHANGE_PIN'
  | 'UNBLOCK' | 'RENEW' | 'REVOKE' | 'PROFILE' | 'PHOTO';
/** writesCard = giao dịch ghi lên chip và tăng bộ đếm. */
export const TX_TYPES: Record<TxType, { label: string; writesCard: boolean }> = {
  BORROW: { label: 'Mượn sách', writesCard: true },
  RETURN: { label: 'Trả sách', writesCard: true },
  TOP_UP: { label: 'Nạp tiền', writesCard: true },
  PAY_FINE: { label: 'Thanh toán phạt', writesCard: true },
  ISSUE: { label: 'Phát hành thẻ', writesCard: false },
  CHANGE_PIN: { label: 'Đổi PIN', writesCard: true },
  UNBLOCK: { label: 'Mở khóa PIN', writesCard: true },
  RENEW: { label: 'Gia hạn thẻ', writesCard: true },
  REVOKE: { label: 'Thu hồi thẻ', writesCard: false },
  PROFILE: { label: 'Cập nhật hồ sơ thẻ', writesCard: true },
  PHOTO: { label: 'Cập nhật ảnh thẻ', writesCard: true },
};

export type TxStatus = 'SUCCESS' | 'FAILED' | 'PENDING';
export const TX_STATUS_LABEL: Record<TxStatus, string> = {
  SUCCESS: 'Thành công',
  FAILED: 'Thất bại',
  PENDING: 'Chờ đối soát',
};

export interface Book {
  id: string;
  title: string;
  author: string;
  category: string;
  coverBg: string;
  coverFg: string;
  rating: number;
  pages: number;
  year: number;
  isbn: string;
  publisher: string;
  description: string;
  isNew: boolean;
  totalCopies: number;
  availableCopies: number;
}

export interface BookCopy {
  id: string;
  bookId: string;
  shelf: string;
  status: CopyStatus;
  loanId?: string;
  bookTitle?: string;
  bookAuthor?: string;
  coverBg?: string;
  coverFg?: string;
}

export interface CardLogEntry {
  counter: number;
  type: TxType;
  amount: number;
  time: number;
  txId: string;
}

export interface SmartCard {
  id: string;
  cardNo: string;
  readerId?: string;
  status: CardStatus;
  holderName?: string;
  studentCode?: string;
  faculty?: string;
  cohort?: string;
  issuedAt: number;
  expiresAt: number;
  balance: number;
  debt: number;
  /** Bộ đếm giao dịch trên chip. */
  counter: number;
  /** Bộ đếm Backend đang kỳ vọng theo nhật ký. */
  journalCounter: number;
  pinTriesLeft: number;
  pukTriesLeft: number;
  pukUsed: boolean;
  revokeReason?: string;
  lastSyncAt: number;
  /** Demo: mô phỏng thẻ không phản hồi khi cắm vào đầu đọc ảo. */
  simulateNoResponse: boolean;
  history: CardLogEntry[];
  borrowedCopies: string[];
  /** Chỉ trong kho demo — không bao giờ ra UI. */
  pinHash: string;
  pukHash: string;
}

export interface Loan {
  id: string;
  copyId: string;
  bookId: string;
  readerId?: string;
  cardId: string;
  bookTitle: string;
  bookAuthor: string;
  readerName?: string;
  coverBg: string;
  coverFg: string;
  borrowedAt: number;
  dueAt: number;
  returnedAt: number;
  fine: number;
  finePaidFromBalance: number;
  fineToDebt: number;
  borrowTxId?: string;
  returnTxId?: string;
}

export interface LibraryTransaction {
  id: string;
  type: TxType;
  status: TxStatus;
  cardId: string;
  cardNo: string;
  readerId?: string;
  readerName?: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  debtBefore: number;
  debtAfter: number;
  counterBefore: number;
  counterAfter: number;
  time: number;
  detail?: string;
  bookTitle?: string;
  copyId?: string;
  loanId?: string;
  dueAt?: number;
  fine: number;
  finePaidFromBalance: number;
  fineToDebt: number;
  operator?: string;
  note?: string;
}

/** Bạn đọc (sinh viên) của Chế độ Demo — bản ghi MySQL mô phỏng. */
export interface DemoReader {
  id: string;
  studentCode: string;
  fullName: string;
  email: string;
  phone: string;
  faculty: string;
  cohort: string;
  cardId?: string;
}
export interface DemoReaderView extends DemoReader {
  cardStatus?: CardStatus;
  activeLoans: number;
  debt: number;
}

/** Hồ sơ sinh viên — khớp StudentResponse của Backend thật. */
export interface Student {
  id: number;
  studentCode: string;
  fullName: string;
  dateOfBirth?: string | null;
  classDepartment?: string | null;
  avatarUrl?: string | null;
  userId?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export type ReconKind = 'COUNTER_MISMATCH' | 'UNKNOWN_RESULT';
export type ReconStatus = 'OPEN' | 'STILL_MISMATCH' | 'CONFIRMED' | 'INVESTIGATING';
export const RECON_STATUS_LABEL: Record<ReconStatus, string> = {
  OPEN: 'Cần đối soát',
  STILL_MISMATCH: 'Vẫn chênh lệch',
  CONFIRMED: 'Đã xác minh',
  INVESTIGATING: 'Cần điều tra',
};
export interface ReconIssue {
  id: string;
  kind: ReconKind;
  status: ReconStatus;
  cardId: string;
  cardNo: string;
  readerName?: string;
  txId: string;
  txType: TxType;
  journalCounter: number;
  /** -1 = chưa đọc được từ thẻ. */
  cardCounter: number;
  journalBalance: number;
  cardBalance: number;
  detectedAt: number;
  lastCheckedAt: number;
  checks: number;
  resolution?: string;
  timeline: string[];
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  time: number;
  read: boolean;
  level: 'warning' | 'error' | 'info';
  targetCardId?: string;
  targetIssueId?: string;
}

export interface DashboardStats {
  borrowsToday: number;
  activeLoans: number;
  overdueLoans: number;
  reconOpen: number;
  readers: number;
  activeCards: number;
  titles: number;
  totalBalance: number;
  totalDebt: number;
  topUpToday: number;
  finesToday: number;
  blockedCards: number;
}

export interface EligibilityCheck {
  label: string;
  value: string;
  passed: boolean;
}
export interface Eligibility {
  checks: EligibilityCheck[];
  eligible: boolean;
  firstFailure?: string;
}

export interface ReturnQuote {
  loan: Loan;
  returnAt: number;
  overdueMillis: number;
  overdueDays: number;
  fine: number;
  fromBalance: number;
  toDebt: number;
  balanceBefore: number;
  balanceAfter: number;
  debtBefore: number;
  debtAfter: number;
}

export interface CardProtectedData {
  card: SmartCard;
  books: BookCopy[];
  readAt: number;
}

// ---- Backend thật: Đầu đọc ảo / phiên thẻ ----
export interface VirtualReader {
  name: string;
  cardPresent: boolean;
  configured: boolean;
}
export interface ChipStatus {
  cardUid: string;
  /** BLANK | ACTIVE | PIN_BLOCKED | DESTROYED (giữ nguyên chuỗi Backend). */
  appletState: string;
  pinTriesLeft: number;
  pukTriesLeft: number;
  readAt?: string;
  cardId?: number | null;
  studentId?: number | null;
}
export interface CardSessionInfo {
  sessionId: string;
  readerName: string;
  connectionStatus: string;
  idleExpiresAt?: string;
  status: ChipStatus;
}
export interface CardProfile {
  cardUid: string;
  studentCode: string;
  fullName: string;
  birthDate?: string | null;
  classDepartment?: string | null;
  expiryDate?: string | null;
  source?: string;
  readAt?: string;
}
export interface IssuedCard {
  operationId: number;
  operationStatus: string;
  cardId: number;
  cardUid: string;
  studentId: number;
  issuanceStatus: string;
  managementStatus?: string;
  expiresOn?: string;
  issuedAt?: string;
  replayed: boolean;
  chip?: { appletState?: string; pinTriesLeft?: number; pukTriesLeft?: number; readAt?: string } | null;
}
export interface Account {
  id: number;
  username: string;
  role: 'ADMIN' | 'STUDENT';
  status: string;
  studentId?: number | null;
}

// ---- Kết quả thao tác ----
export interface PageInfo {
  number: number;
  size: number;
  totalElements: number;
  totalPages: number;
}
export interface Ok<T> {
  ok: true;
  data: T;
  page?: PageInfo;
}
export interface Fail {
  ok: false;
  code: string;
  message: string;
  httpStatus?: number;
  fieldErrors?: Record<string, string>;
  triesLeft?: number;
  details?: Record<string, unknown>;
  /** Dữ liệu đi kèm khi lỗi (vd: giao dịch chờ đối soát). */
  data?: unknown;
}
export type Result<T> = Ok<T> | Fail;

export const ok = <T>(data: T, page?: PageInfo): Ok<T> => ({ ok: true, data, page });
export const fail = (code: string, message: string, extra: Partial<Fail> = {}): Fail => ({
  ok: false,
  code,
  message,
  ...extra,
});

/** Mã lỗi nội bộ của Chế độ Demo (khớp model/Result.java). */
export const ERR = {
  INVALID: 'INVALID',
  NOT_FOUND: 'NOT_FOUND',
  NOT_ELIGIBLE: 'NOT_ELIGIBLE',
  CARD_STATE: 'CARD_STATE',
  WRONG_PIN: 'WRONG_PIN',
  WRONG_PUK: 'WRONG_PUK',
  PIN_BLOCKED: 'PIN_BLOCKED',
  CARD_CANCELLED: 'CARD_CANCELLED',
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  NO_RESPONSE: 'NO_RESPONSE',
  UNKNOWN_RESULT: 'UNKNOWN_RESULT',
  LOGIN: 'LOGIN',
  NETWORK: 'NETWORK',
  BAD_RESPONSE: 'BAD_RESPONSE',
} as const;
