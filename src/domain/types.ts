// Mô hình dữ liệu theo REST_API_CONTRACT_V2 (và CURRENT/M2/M3 cho phần không đổi).
// Thời điểm là chuỗi ISO-8601 UTC, ngày là yyyy-MM-dd, tiền là số nguyên VND.

export type Role = 'ADMIN' | 'STUDENT';

export interface Account {
  id: number;
  username: string;
  role: Role;
  status: string;
  studentId?: number | null;
}
export interface UserRow extends Account {
  studentCode?: string | null;
  studentName?: string | null;
  lastLoginAt?: string | null;
  createdAt?: string;
}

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

// ---------------- Thẻ ----------------
export type CardAuth = 'BLANK' | 'VERIFIED' | 'FAILED' | 'NOT_ENROLLED';
export type RevokeReason = 'LOST' | 'STOLEN' | 'DAMAGED' | 'PIN_PUK_LOCKED' | 'EXPIRED' | 'OTHER';
export const REVOKE_REASON_LABEL: Record<RevokeReason, string> = {
  LOST: 'Mất thẻ', STOLEN: 'Bị lấy cắp', DAMAGED: 'Hỏng thẻ', PIN_PUK_LOCKED: 'Khóa hẳn, không mở được PIN',
  EXPIRED: 'Hết hạn', OTHER: 'Lý do khác',
};

export interface CardInfo {
  id: number;
  cardUid: string;
  studentId: number;
  studentCode?: string | null;
  studentName?: string | null;
  /** PENDING | ISSUED | FAILED | UNKNOWN */
  issuanceStatus: string;
  /** ACTIVE | REVOKED | REPLACED */
  managementStatus: string;
  current?: boolean;
  expiresOn?: string | null;
  issuedAt?: string | null;
  synced?: {
    appletState?: string | number | null; pinTriesLeft?: number | null; pukTriesLeft?: number | null;
    counter?: number | null; balanceVnd?: number | null; debtVnd?: number | null; at?: string | null;
  } | null;
  revocation?: { reason: RevokeReason; note?: string | null; revokedAt: string } | null;
  settlement?: { required: boolean; settledAt?: string | null } | null;
  createdAt?: string;
}
export interface CardOperation {
  id: number;
  cardId: number;
  operationType: string;
  /** PREPARED | IN_FLIGHT | SUCCEEDED | FAILED | UNKNOWN | RECONCILED */
  status: string;
  swHex?: string | null;
  bookCopyCode?: string | null;
  amountVnd?: number | null;
  failureReason?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt?: string;
}
export const OP_LABEL: Record<string, string> = {
  ISSUE_CARD: 'Phát hành thẻ', CHANGE_PIN: 'Đổi PIN', UNBLOCK: 'Mở khóa PIN', SET_INFO: 'Ghi hồ sơ lên thẻ', SET_PHOTO: 'Ghi ảnh lên thẻ',
  BORROW: 'Mượn sách', RETURN: 'Trả sách', TOPUP: 'Nạp tiền', PAY_FINE: 'Nộp phạt', RENEW_CARD: 'Gia hạn thẻ', RENEW: 'Gia hạn thẻ',
  COUNTER_GAP: 'Thiếu giao dịch trong sổ', COUNTER_REPLAY: 'Bộ đếm thẻ bị lặp', BALANCE_MISMATCH: 'Lệch số dư', DEBT_MISMATCH: 'Lệch số nợ',
  BORROWED_MISMATCH: 'Lệch sách đang mượn', HISTORY_MISMATCH: 'Lệch lịch sử thẻ',
};
export const opLabel = (t: string): string => OP_LABEL[t] ?? t;

export interface VirtualReader {
  name: string;
  cardPresent: boolean;
  configured: boolean;
}
export interface ChipStatus {
  cardUid: string;
  /** BLANK | ACTIVE | PIN_BLOCKED | DESTROYED */
  appletState: string;
  pinTriesLeft: number;
  pukTriesLeft: number;
  readAt?: string;
  cardId?: number | null;
  studentId?: number | null;
  cardAuth?: CardAuth;
  reconcileRequired?: boolean;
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
export interface ChipWallet {
  cardId: number;
  cardUid: string;
  balanceVnd: number;
  debtVnd: number;
  borrowed: { copyCode: string; bookTitle?: string | null; borrowedAt?: string | null; dueAt: string; overdue: boolean }[];
  history: { type: string; copyCode?: string | null; bookTitle?: string | null; at?: string | null; amountVnd: number }[];
  readAt: string;
}
export interface ApduLogEntry {
  at: string;
  command: string;
  ins: string;
  sentLength: number;
  receivedLength: number;
  sw?: string | null;
  durationMs: number;
}
export interface IssuedCard {
  operationId: number;
  operationStatus: string;
  cardId: number;
  cardUid: string;
  studentId: number;
  issuanceStatus: string;
  managementStatus?: string;
  expiresOn?: string | null;
  issuedAt?: string | null;
  replayed?: boolean;
  cardAuth?: CardAuth;
}

// ---------------- Sách, mượn trả ----------------
export type CopyStatus = 'AVAILABLE' | 'RESERVED' | 'BORROWED' | 'LOST' | 'DAMAGED';
export const COPY_STATUS_LABEL: Record<CopyStatus, string> = {
  AVAILABLE: 'Sẵn sàng', RESERVED: 'Đang giữ', BORROWED: 'Đang mượn', LOST: 'Thất lạc', DAMAGED: 'Hư hỏng',
};
export interface Book {
  id: number;
  isbn?: string | null;
  title: string;
  author?: string | null;
  category?: string | null;
  publisher?: string | null;
  totalCopies: number;
  availableCopies: number;
}
export interface BookCopy {
  id: number;
  bookId: number;
  bookTitle: string;
  copyCode: string;
  status: CopyStatus;
}
export type LoanStatus = 'BORROWED' | 'OVERDUE' | 'RETURNED';
export interface Loan {
  id: number;
  studentId: number;
  studentCode: string;
  studentName: string;
  cardId: number;
  cardRevoked: boolean;
  bookId: number;
  bookTitle: string;
  copyId: number;
  copyCode: string;
  borrowedAt: string;
  dueAt: string;
  returnedAt?: string | null;
  status: LoanStatus;
  lateDays: number;
  estimatedFineVnd: number;
  fineVnd?: number | null;
  returnedWithoutCard: boolean;
  returnNote?: string | null;
}
export interface Precheck {
  allowed: boolean;
  checks: { code: string; passed: boolean; message: string }[];
  student: { id: number; studentCode: string; fullName: string };
  copy: BookCopy;
  openLoans: number;
  dueAtIfBorrowedNow: string;
}

// ---------------- Giao dịch, đối soát ----------------
export type TxType = 'BORROW' | 'RETURN' | 'TOPUP' | 'PAY_FINE' | 'RENEW_CARD';
export const TX_TYPES: TxType[] = ['BORROW', 'RETURN', 'TOPUP', 'PAY_FINE', 'RENEW_CARD'];
export interface Transaction {
  id: number;
  operationId: number;
  cardId: number;
  cardUid: string;
  studentId: number;
  studentCode: string;
  studentName: string;
  type: TxType;
  counter: number;
  transactedAt: string;
  amountVnd: number;
  balanceAfterVnd: number;
  debtAfterVnd: number;
  copyCode?: string | null;
  bookTitle?: string | null;
  actorUsername?: string | null;
  rebuilt: boolean;
  reconciliationStatus: 'MATCHED' | 'GAP' | 'MISMATCHED';
}
export interface LoanTx { loan: Loan; transaction: Transaction }

export interface DashboardData {
  students: number;
  activeCards: number;
  books: number;
  copies: Record<CopyStatus, number>;
  openLoans: number;
  overdueLoans: number;
  unknownOperations: number;
  openIssues: number;
  today: { borrowed: number; returned: number; topupVnd: number; finePaidVnd: number };
  generatedAt: string;
}
export interface ReconItem {
  kind: 'OPERATION' | 'ISSUE';
  id: number;
  cardId: number;
  cardUid: string;
  cardRevoked: boolean;
  studentId: number;
  studentCode: string;
  studentName: string;
  type: string;
  status: string;
  message?: string | null;
  copyCode?: string | null;
  amountVnd?: number | null;
  operationId?: number | null;
  createdAt: string;
  action: 'RECONCILE' | 'CLOSE' | 'RESOLVE';
}
export interface ReconcileResult {
  operationId: number;
  operationType: string;
  operationStatus: string;
  applied: boolean;
  transaction?: Transaction | null;
}
export interface CardCheck {
  cardId: number;
  matched: boolean;
  differences: { type: string; chip?: string | null; database?: string | null; issueId?: number | null }[];
  checkedAt: string;
}

// ---------------- Cổng sinh viên ----------------
export interface Overview {
  student: { id: number; studentCode: string; fullName: string; classDepartment?: string | null };
  card: { id: number; cardUid: string; issuanceStatus: string; appletState?: string | null; expiresOn?: string | null } | null;
  borrowedCount: number;
  nearestDueAt?: string | null;
  balanceVnd: number;
  debtVnd: number;
  warnings: string[];
  lastSyncedAt?: string | null;
}
export interface MyWallet { cardId: number | null; balanceVnd: number; debtVnd: number; lastSyncedAt?: string | null }
export interface Synced<T> { lastSyncedAt?: string | null; items: T[] }
export interface CardRead {
  profile: CardProfile;
  photo?: { contentType: string; base64: string; sizeBytes: number } | null;
}

// ---------------- Kết quả lời gọi ----------------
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
}
export type Result<T> = Ok<T> | Fail;

export const ok = <T>(data: T, page?: PageInfo): Ok<T> => ({ ok: true, data, page });
export const fail = (code: string, message: string, extra: Partial<Fail> = {}): Fail => ({ ok: false, code, message, ...extra });

/** Mã lỗi phát sinh ở phía web (không phải từ Backend). */
export const ERR = { NETWORK: 'NETWORK', CLIENT_TIMEOUT: 'CLIENT_TIMEOUT', BAD_RESPONSE: 'BAD_RESPONSE' } as const;
