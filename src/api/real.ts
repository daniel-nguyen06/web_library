// Các lời gọi REST tới Backend theo REST_API_CONTRACT_V2 (phần không đổi theo CURRENT/M2/M3).
// Mỗi lệnh ghi chỉ gửi MỘT request.

import {
  ERR, fail, ok,
  type Account, type ApduLogEntry, type Book, type BookCopy, type CardCheck, type CardInfo, type CardOperation, type CardProfile, type CardRead,
  type CardSessionInfo, type ChipStatus, type ChipWallet, type CopyStatus, type DashboardData, type IssuedCard, type Loan, type LoanTx,
  type MyWallet, type Overview, type Precheck, type ReconcileResult, type ReconItem, type Result, type RevokeReason, type Student, type Synced,
  type Transaction, type UserRow, type VirtualReader,
} from '../domain/types';
import { TIMEOUT_ISSUE, basicHeader, request, requestBytes } from './http';

const E = '/api/v1';
const session = (sid: string) => `${E}/card-sessions/${encodeURIComponent(sid)}`;
export interface PageQuery { page?: number; size?: number; sort?: string }
const paged = (q: PageQuery) => ({ page: q.page ?? 0, size: q.size ?? 20, sort: q.sort });

// ---------------- Đăng nhập ----------------
export async function me(username: string, password: string): Promise<Result<Account>> {
  const r = await request<Account>('GET', `${E}/auth/me`, { authorization: basicHeader(username, password) });
  if (!r.ok) return r;
  const a = r.data;
  if (a.role !== 'ADMIN' && a.role !== 'STUDENT') return fail('ACCESS_DENIED', 'Vai trò của tài khoản này chưa được hỗ trợ.');
  if (a.status && a.status !== 'ACTIVE') return fail('ACCOUNT_LOCKED', 'Tài khoản không ở trạng thái hoạt động. Liên hệ thủ thư.');
  return r;
}

// ---------------- Sinh viên, tài khoản ----------------
export interface StudentQuery extends PageQuery { keyword?: string; classDepartment?: string; hasAccount?: boolean | null }
export const searchStudents = (q: StudentQuery) =>
  request<Student[]>('GET', `${E}/students`, {
    query: { keyword: q.keyword?.trim(), classDepartment: q.classDepartment?.trim(), hasAccount: q.hasAccount, ...paged(q) },
  });
export const getStudent = (id: number) => request<Student>('GET', `${E}/students/${id}`);
export interface StudentInput { fullName: string; dateOfBirth?: string | null; classDepartment?: string | null; avatarUrl?: string | null }
export const createStudent = (b: StudentInput & { studentCode: string }) => request<Student>('POST', `${E}/students`, { json: b });
/** PATCH hồ sơ MySQL: null, thiếu hoặc "" đều là giữ nguyên (khác với PATCH hồ sơ trên thẻ). */
export const updateStudent = (id: number, b: StudentInput) => request<Student>('PATCH', `${E}/students/${id}`, { json: b });

/** Chỉ cấp tài khoản STUDENT; web không tạo tài khoản ADMIN. */
export const createStudentAccount = (username: string, password: string, studentId: number) =>
  request<UserRow>('POST', `${E}/users`, { json: { username, password, role: 'STUDENT', studentId } });
export const listUsers = (q: PageQuery & { q?: string }) => request<UserRow[]>('GET', `${E}/users`, { query: { q: q.q?.trim(), ...paged(q) } });
export const setUserStatus = (id: number, status: 'ACTIVE' | 'LOCKED') => request<UserRow>('PATCH', `${E}/users/${id}/status`, { json: { status } });

// ---------------- Đầu đọc và phiên thẻ ----------------
export const virtualReaders = () => request<VirtualReader[]>('GET', `${E}/virtual-readers`);
export const openCardSession = (readerName?: string) =>
  request<CardSessionInfo>('POST', `${E}/card-sessions`, { json: readerName ? { readerName } : {} });
export const cardSessionStatus = (sid: string) => request<ChipStatus>('GET', `${session(sid)}/status`);
/** `authorization` truyền tường minh để vẫn đóng được phiên khi đăng xuất ngay sau đó. */
export const closeCardSession = (sid: string, authorization?: string) =>
  request<void>('DELETE', session(sid), { authorization, ignore401: true, keepalive: true });
export const apduLog = (sid: string) => request<ApduLogEntry[]>('GET', `${session(sid)}/apdu-log`);

export interface VerifyPinResult { verified: boolean; cardUid: string; appletState?: string; pinTriesLeft?: number }
export const verifyCardPin = (sid: string, pin: string) => request<VerifyPinResult>('POST', `${session(sid)}/verify-pin`, { json: { pin } });
export const cardProfile = (sid: string) => request<CardProfile>('GET', `${session(sid)}/profile`);
export const cardWallet = (sid: string) => request<ChipWallet>('GET', `${session(sid)}/wallet`);

export interface ChangePinResult { changed: boolean; operationId?: number; appletState?: string | null; pinTriesLeft?: number | null; pinVerified: boolean }
export const changeCardPin = (sid: string, oldPin: string, newPin: string) =>
  request<ChangePinResult>('POST', `${session(sid)}/change-pin`, { json: { oldPin, newPin } });

export interface UnblockResult { unblocked: boolean; operationId: number; appletState?: string; pinTriesLeft?: number; pukTriesLeft?: number; pinVerified: boolean }
export const unblockCard = (sid: string, newPin: string) => request<UnblockResult>('POST', `${session(sid)}/unblock`, { json: { newPin } });

export interface RenewResult { renewed: boolean; cardId: number; cardUid: string; previousExpiresOn: string; expiresOn: string; transaction: Transaction }
export const renewCard = (sid: string, expiresOn: string) => request<RenewResult>('POST', `${session(sid)}/renew`, { json: { expiresOn } });

/** null = giữ nguyên trên thẻ; "" = xóa (chỉ áp dụng cho lớp/khoa). */
export interface CardProfilePatch { fullName: string | null; dateOfBirth: string | null; classDepartment: string | null }
export interface ProfileWriteResult { updated: boolean; operationId?: number; verified?: boolean; mysqlSynced?: boolean; profile?: CardProfile }
export const updateCardProfile = (sid: string, p: CardProfilePatch) => request<ProfileWriteResult>('PATCH', `${session(sid)}/profile`, { json: p });
export interface PhotoWriteResult { stored: boolean; operationId?: number; verified?: boolean; sizeBytes?: number }
export const writeCardPhoto = (sid: string, jpeg: Uint8Array) =>
  request<PhotoWriteResult>('PUT', `${session(sid)}/photo`, { body: jpeg as unknown as BodyInit, contentType: 'image/jpeg' });

/** Ảnh JPEG thô trên chip. Chỉ nhận JPEG hợp lệ ≤ 3.072 byte, khớp SHA-256 nếu có. */
export async function readCardPhoto(sid: string): Promise<Result<Uint8Array>> {
  const r = await requestBytes('GET', `${session(sid)}/photo`);
  if (!r.ok) return r;
  const jpeg = r.data.bytes;
  if (!isChipJpeg(jpeg)) return fail(ERR.BAD_RESPONSE, 'Ảnh trên thẻ không hợp lệ. Ghi lại ảnh khác.');
  if (r.data.sha256 && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', jpeg as unknown as BufferSource);
    const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (hex !== r.data.sha256.trim().toLowerCase()) return fail(ERR.BAD_RESPONSE, 'Ảnh nhận được không khớp mã kiểm tra. Đọc lại ảnh.');
  }
  return ok(jpeg);
}
function isChipJpeg(b: Uint8Array): boolean {
  return b.length >= 4 && b.length <= 3072 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
    && b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9;
}

// ---------------- Thẻ: phát hành, thu hồi, tất toán ----------------
export interface CardQuery extends PageQuery { q?: string; studentId?: number; issuanceStatus?: string; managementStatus?: string }
export const listCards = (q: CardQuery) =>
  request<CardInfo[]>('GET', `${E}/cards`, {
    query: { q: q.q?.trim(), studentId: q.studentId, issuanceStatus: q.issuanceStatus, managementStatus: q.managementStatus, ...paged(q) },
  });
export const getCard = (id: number) => request<CardInfo>('GET', `${E}/cards/${id}`);
export const cardOperations = (id: number, q: PageQuery = {}) =>
  request<CardOperation[]>('GET', `${E}/cards/${id}/operations`, { query: paged({ sort: 'createdAt,desc', ...q }) });
export const issueCard = (b: { idempotencyKey: string; sessionId: string; studentId: number; pin: string; expiresOn: string }) =>
  request<IssuedCard>('POST', `${E}/cards/issue`, { json: b, timeoutMs: TIMEOUT_ISSUE });

export interface RevokeResult {
  cardId: number; reason: RevokeReason; revokedAt: string; settlementRequired: boolean;
  balanceVnd: number; debtVnd: number; openLoans: number; unresolvedOperationIds: number[];
}
export const revokeCard = (id: number, reason: RevokeReason, note: string) =>
  request<RevokeResult>('POST', `${E}/cards/${id}/revoke`, { json: { reason, note: note || null } });
export interface SettleResult { cardId: number; refundedVnd: number; collectedVnd: number; note: string; settledAt: string }
export const settleCard = (id: number, note: string) => request<SettleResult>('POST', `${E}/cards/${id}/settle`, { json: { note } });

// ---------------- Sách ----------------
export const listBooks = (q: PageQuery & { q?: string; category?: string }) =>
  request<Book[]>('GET', `${E}/books`, { query: { q: q.q?.trim(), category: q.category?.trim(), ...paged(q) } });
export const getBook = (id: number) => request<Book>('GET', `${E}/books/${id}`);
export interface BookInput { isbn: string; title: string; author: string; category: string; publisher: string }
export const createBook = (b: Partial<BookInput> & { title: string }) => request<Book>('POST', `${E}/books`, { json: b });
/** Chuỗi rỗng = xóa giá trị (trừ tên sách). */
export const updateBook = (id: number, b: Partial<BookInput>) => request<Book>('PATCH', `${E}/books/${id}`, { json: b });
export const deleteBook = (id: number) => request<void>('DELETE', `${E}/books/${id}`);
export const addCopies = (id: number, quantity: number) => request<BookCopy[]>('POST', `${E}/books/${id}/copies`, { json: { quantity } });
export const listCopies = (q: PageQuery & { bookId?: number; status?: string; q?: string }) =>
  request<BookCopy[]>('GET', `${E}/book-copies`, { query: { bookId: q.bookId, status: q.status, q: q.q?.trim(), ...paged(q) } });
export const setCopyStatus = (id: number, status: CopyStatus) => request<BookCopy>('PATCH', `${E}/book-copies/${id}`, { json: { status } });

// ---------------- Mượn, trả, ví ----------------
export const precheckLoan = (cardId: number, copyCode: string) => request<Precheck>('POST', `${E}/loans/precheck`, { json: { cardId, copyCode } });
export const borrow = (sessionId: string, copyCode: string, pin: string) =>
  request<LoanTx>('POST', `${E}/loans/borrow`, { json: { sessionId, copyCode, pin } });
export const returnLoan = (loanId: number, sessionId: string, pin: string) =>
  request<LoanTx>('POST', `${E}/loans/${loanId}/return`, { json: { sessionId, pin } });
export const returnWithoutCard = (loanId: number, note: string) =>
  request<Loan>('POST', `${E}/loans/${loanId}/return-without-card`, { json: { note } });
export const listLoans = (q: PageQuery & { status?: string; studentId?: number; copyCode?: string }) =>
  request<Loan[]>('GET', `${E}/loans`, { query: { status: q.status, studentId: q.studentId, copyCode: q.copyCode, ...paged(q) } });
export const getLoan = (id: number) => request<Loan>('GET', `${E}/loans/${id}`);
export const topUp = (sessionId: string, amountVnd: number, pin: string) =>
  request<Transaction>('POST', `${E}/wallet/topups`, { json: { sessionId, amountVnd, pin } });
export const payFine = (sessionId: string, amountVnd: number, pin: string) =>
  request<Transaction>('POST', `${E}/wallet/fine-payments`, { json: { sessionId, amountVnd, pin } });

// ---------------- Giao dịch, tổng quan ----------------
export interface TxQuery extends PageQuery { cardId?: number; studentId?: number; type?: string; from?: string; to?: string }
const txQuery = (q: TxQuery) => ({ cardId: q.cardId, studentId: q.studentId, type: q.type, from: q.from, to: q.to, ...paged(q) });
export const listTransactions = (q: TxQuery) => request<Transaction[]>('GET', `${E}/transactions`, { query: txQuery(q) });
export const getTransaction = (id: number) => request<Transaction>('GET', `${E}/transactions/${id}`);
export const dashboard = () => request<DashboardData>('GET', `${E}/dashboard`);

// ---------------- Đối soát ----------------
export const reconIssues = () => request<ReconItem[]>('GET', `${E}/reconciliation/issues`);
export const reconcileOperation = (opId: number, sessionId: string, pin: string) =>
  request<ReconcileResult>('POST', `${E}/cards/operations/${opId}/reconcile`, { json: { sessionId, pin } });
/** Thao tác ISSUE_CARD: không cần PIN, trả về object của /cards/issue. Gọi lại được để ghi danh khóa. */
export const reconcileIssue = (opId: number, sessionId: string) =>
  request<IssuedCard>('POST', `${E}/cards/operations/${opId}/reconcile`, { json: { sessionId }, timeoutMs: TIMEOUT_ISSUE });
export const closeOperation = (opId: number, applied: boolean, note: string) =>
  request<ReconcileResult>('POST', `${E}/cards/operations/${opId}/close`, { json: { applied, note } });
export const checkCard = (cardId: number, sessionId: string, pin: string) =>
  request<CardCheck>('POST', `${E}/reconciliation/cards/${cardId}/check`, { json: { sessionId, pin } });
export interface ResolveResult { resolvedIssueIds: number[]; chipValuesAccepted: boolean; balanceVnd?: number | null; debtVnd?: number | null; resolvedAt: string }
export const resolveIssue = (id: number, note: string, chip?: { sessionId: string; pin: string }) =>
  request<ResolveResult>('POST', `${E}/reconciliation/issues/${id}/resolve`, { json: { note, ...chip } });

// ---------------- Cổng sinh viên ----------------
export const myProfile = () => request<Student>('GET', `${E}/students/me`);
export const myOverview = () => request<Overview>('GET', `${E}/students/me/overview`);
export const myLoans = (q: PageQuery & { status?: string }) =>
  request<Synced<Loan>>('GET', `${E}/students/me/loans`, { query: { status: q.status, ...paged(q) } });
export const myWallet = () => request<MyWallet>('GET', `${E}/students/me/wallet`);
export const myTransactions = (q: TxQuery) => request<Synced<Transaction>>('GET', `${E}/students/me/transactions`, { query: txQuery(q) });
export const myChangePin = (oldPin: string, newPin: string) =>
  request<{ changed: boolean; changedAt: string }>('POST', `${E}/students/me/card/change-pin`, { json: { oldPin, newPin } });
export const myReadCard = (pin: string) => request<CardRead>('POST', `${E}/students/me/card/read`, { json: { pin } });
