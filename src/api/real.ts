// Các lời gọi REST tới Backend thật — chỉ những endpoint đã được Android đối chiếu với Backend.
// Nguồn: ApiService.java + docs/ANDROID_API_INVENTORY.md. Mỗi lệnh ghi chỉ gửi MỘT request.

import { ERR, fail, ok, type Account, type CardProfile, type CardSessionInfo, type ChipStatus, type IssuedCard,
  type Result, type Student, type VirtualReader } from '../domain/types';
import { basicHeader, request, requestBytes } from './http';

const E = '/api/v1';

// ---------------- Auth ----------------
export async function me(username: string, password: string): Promise<Result<Account>> {
  const r = await request<Account>('GET', `${E}/auth/me`, { authorization: basicHeader(username, password) });
  if (!r.ok) return r;
  const a = r.data;
  if (a.role !== 'ADMIN') {
    return fail('ACCESS_DENIED', 'Cổng quản trị chỉ dành cho tài khoản Thủ thư (ADMIN).');
  }
  if (a.status && a.status !== 'ACTIVE') return fail('ACCOUNT_LOCKED', 'Tài khoản không ở trạng thái hoạt động.');
  return r;
}

// ---------------- Students (ADMIN) ----------------
export interface StudentQuery {
  keyword?: string;
  classDepartment?: string;
  hasAccount?: boolean | null;
  page?: number;
  size?: number;
  /** field,asc|desc — field ∈ studentCode|fullName|classDepartment|createdAt */
  sort?: string;
}
export const SORTABLE = ['studentCode', 'fullName', 'classDepartment', 'createdAt'];

export function searchStudents(q: StudentQuery): Promise<Result<Student[]>> {
  return request<Student[]>('GET', `${E}/students`, {
    query: {
      keyword: q.keyword?.trim(), classDepartment: q.classDepartment?.trim(),
      hasAccount: q.hasAccount ?? undefined, page: q.page ?? 0, size: q.size ?? 20, sort: q.sort,
    },
  });
}
export const getStudent = (id: number) => request<Student>('GET', `${E}/students/${id}`);
export interface StudentInput {
  studentCode?: string;
  fullName: string;
  dateOfBirth?: string | null;
  classDepartment?: string | null;
  avatarUrl?: string | null;
}
export const createStudent = (b: StudentInput & { studentCode: string }) =>
  request<Student>('POST', `${E}/students`, { json: b });
/** PATCH: null/thiếu = giữ nguyên (Backend không cho xóa trường qua PATCH — CC-22). */
export const updateStudent = (id: number, b: Omit<StudentInput, 'studentCode'>) =>
  request<Student>('PATCH', `${E}/students/${id}`, { json: b });

// ---------------- Users ----------------
export interface UserResponse {
  id: number; username: string; role: string; status: string; studentId?: number | null;
  lastLoginAt?: string; createdAt?: string;
}
/** Chỉ cấp tài khoản STUDENT; web không tạo tài khoản ADMIN. */
export const createStudentAccount = (username: string, password: string, studentId: number) =>
  request<UserResponse>('POST', `${E}/users`, { json: { username, password, role: 'STUDENT', studentId } });

// ---------------- Virtual readers & Card sessions ----------------
export const virtualReaders = () => request<VirtualReader[]>('GET', `${E}/virtual-readers`);
export const openCardSession = (readerName?: string) =>
  request<CardSessionInfo>('POST', `${E}/card-sessions`, { json: readerName ? { readerName } : {} });
export const cardSessionStatus = (sessionId: string) =>
  request<ChipStatus>('GET', `${E}/card-sessions/${encodeURIComponent(sessionId)}/status`);
/** `authorization` truyền tường minh để vẫn đóng được phiên khi đăng xuất ngay sau đó. */
export const closeCardSession = (sessionId: string, authorization?: string) =>
  request<void>('DELETE', `${E}/card-sessions/${encodeURIComponent(sessionId)}`, { authorization, ignore401: true });

export interface VerifyPinResult { verified: boolean; cardUid: string; appletState: string; pinTriesLeft?: number; verifiedAt?: string }
export const verifyCardPin = (sessionId: string, pin: string) =>
  request<VerifyPinResult>('POST', `${E}/card-sessions/${encodeURIComponent(sessionId)}/verify-pin`, { json: { pin } });
export const cardProfile = (sessionId: string) =>
  request<CardProfile>('GET', `${E}/card-sessions/${encodeURIComponent(sessionId)}/profile`);

export interface ChangePinResult { changed: boolean; cardUid: string; cardId?: number; appletState?: string | null; pinTriesLeft?: number | null; pinVerified: boolean; changedAt?: string }
export const changeCardPin = (sessionId: string, oldPin: string, newPin: string) =>
  request<ChangePinResult>('POST', `${E}/card-sessions/${encodeURIComponent(sessionId)}/change-pin`, { json: { oldPin, newPin } });

export interface CardWriteResult {
  operationId?: number; cardUid?: string; cardId?: number; appletState?: string; pinTriesLeft?: number;
  pukTriesLeft?: number; pinVerified?: boolean; unblockedAt?: string; verified?: boolean; mysqlSynced?: boolean;
  profile?: CardProfile; sizeBytes?: number; blocks?: number; sha256?: string; storedAt?: string;
}
/** Backend tự dẫn xuất PUK; chỉ gửi `puk` cho thẻ cũ (Backend trả CARD_PUK_REQUIRED). */
export const unblockCard = (sessionId: string, newPin: string, puk?: string) =>
  request<CardWriteResult>('POST', `${E}/card-sessions/${encodeURIComponent(sessionId)}/unblock`, { json: puk ? { puk, newPin } : { newPin } });
export const updateCardProfile = (sessionId: string, p: { fullName: string; dateOfBirth: string | null; classDepartment: string | null }) =>
  request<CardWriteResult>('PATCH', `${E}/card-sessions/${encodeURIComponent(sessionId)}/profile`, { json: p });
export const writeCardPhoto = (sessionId: string, jpeg: Uint8Array) =>
  request<CardWriteResult>('PUT', `${E}/card-sessions/${encodeURIComponent(sessionId)}/photo`, {
    body: jpeg as unknown as BodyInit, contentType: 'image/jpeg',
  });

/** 200 = ảnh JPEG thô (hoặc JSON base64 dự phòng). Chỉ nhận JPEG hợp lệ ≤ 3.072 B, khớp SHA-256 nếu có. */
export async function readCardPhoto(sessionId: string): Promise<Result<Uint8Array>> {
  const r = await requestBytes('GET', `${E}/card-sessions/${encodeURIComponent(sessionId)}/photo`);
  if (!r.ok) return r;
  let jpeg = r.data.bytes;
  if (r.data.contentType.toLowerCase().includes('json')) {
    try {
      const root = JSON.parse(new TextDecoder().decode(jpeg));
      const d = root?.data ?? {};
      const b64 = d.imageBase64 ?? d.jpegBase64 ?? d.photoBase64 ?? d.base64;
      if (typeof b64 !== 'string') return fail(ERR.BAD_RESPONSE, 'Phản hồi ảnh không đúng định dạng.');
      jpeg = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    } catch {
      return fail(ERR.BAD_RESPONSE, 'Phản hồi ảnh không đúng định dạng.');
    }
  }
  if (!isChipJpeg(jpeg)) return fail(ERR.BAD_RESPONSE, 'Ảnh trên chip không hợp lệ.');
  if (r.data.sha256 && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', jpeg as unknown as BufferSource);
    const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (hex.toLowerCase() !== r.data.sha256.trim().toLowerCase()) return fail(ERR.BAD_RESPONSE, 'Ảnh trên chip không khớp mã SHA-256.');
  }
  return ok(jpeg);
}

/** JPEG hợp lệ ≤ 3.072 byte (FF D8 FF … FF D9). */
export function isChipJpeg(b: Uint8Array): boolean {
  return b.length >= 4 && b.length <= 3072 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
    && b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9;
}

// ---------------- Phát hành thẻ (M2 v1.0) ----------------
export const issueCard = (b: { idempotencyKey: string; sessionId: string; studentId: number; pin: string; expiresOn: string }) =>
  request<IssuedCard>('POST', `${E}/cards/issue`, { json: b });
export const reconcileIssue = (operationId: number, sessionId: string) =>
  request<IssuedCard>('POST', `${E}/cards/operations/${operationId}/reconcile`, { json: { sessionId } });
