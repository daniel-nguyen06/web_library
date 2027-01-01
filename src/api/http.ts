// HTTP client cho Backend Spring Boot (REST /api/v1, HTTP Basic, envelope {data,page,error}).
// - Credentials chỉ nằm trong RAM của tab (mất khi tải lại trang) — giống CredentialStore trên Android.
// - Không log body/headers. Không tự retry lệnh ghi.

import { ERR, fail, ok, type PageInfo, type Result } from '../domain/types';

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

let authHeader: string | null = null;
let onSessionRejected: (() => void) | null = null;

export function basicHeader(username: string, password: string): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return 'Basic ' + btoa(bin);
}
export function setCredentials(header: string | null) {
  authHeader = header;
}
export function hasCredentials(): boolean {
  return authHeader !== null;
}
export function currentAuthHeader(): string | null {
  return authHeader;
}
export function setSessionRejectedHandler(fn: (() => void) | null) {
  onSessionRejected = fn;
}

export interface ReqOptions {
  query?: Record<string, string | number | boolean | null | undefined>;
  /** Object → JSON. */
  json?: unknown;
  /** Body thô (vd: ảnh JPEG). */
  body?: BodyInit;
  contentType?: string;
  accept?: string;
  /** Header Authorization tường minh (đăng nhập/đóng phiên khi đăng xuất). */
  authorization?: string;
  /** 401 ở request này không làm mất phiên đăng nhập (login, DELETE session). */
  ignore401?: boolean;
}

interface Envelope<T> {
  data?: T;
  page?: PageInfo;
  error?: {
    code?: string;
    message?: string;
    requestId?: string;
    fieldErrors?: { field: string; message: string }[];
    details?: Record<string, unknown>;
  };
}

function url(path: string, query?: ReqOptions['query']): string {
  const u = new URL(BASE + path, window.location.origin);
  if (query) {
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v));
    });
  }
  return BASE ? u.toString() : u.pathname + u.search;
}

async function send(method: string, path: string, o: ReqOptions): Promise<Response | Result<never>> {
  const headers: Record<string, string> = { Accept: o.accept ?? 'application/json' };
  const auth = o.authorization ?? authHeader;
  if (auth) headers.Authorization = auth;
  let body: BodyInit | undefined;
  if (o.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(o.json);
  } else if (o.body !== undefined) {
    headers['Content-Type'] = o.contentType ?? 'application/octet-stream';
    body = o.body;
  }
  try {
    return await fetch(url(path, o.query), { method, headers, body, credentials: 'omit', cache: 'no-store' });
  } catch {
    return fail(ERR.NETWORK, messageFor(ERR.NETWORK));
  }
}

function isFail(x: Response | Result<never>): x is Result<never> {
  return !(x instanceof Response);
}

async function parseEnvelope<T>(res: Response, o: ReqOptions): Promise<Result<T>> {
  let env: Envelope<T> | null = null;
  const text = await res.text().catch(() => '');
  if (text) {
    try { env = JSON.parse(text) as Envelope<T>; } catch { env = null; }
  }
  if (res.status === 401 && !o.ignore401 && !o.authorization) onSessionRejected?.();
  if (res.ok) {
    if (res.status === 204) return ok(undefined as T);
    if (!env || env.data === undefined) return fail(ERR.BAD_RESPONSE, 'Phản hồi từ máy chủ không đúng định dạng.', { httpStatus: res.status });
    return ok(env.data, env.page);
  }
  const code = env?.error?.code ?? `HTTP_${res.status}`;
  const fieldErrors: Record<string, string> = {};
  env?.error?.fieldErrors?.forEach((f) => { fieldErrors[f.field] = translateFieldMessage(f.message); });
  const triesLeft = numberDetail(env?.error?.details, 'pinTriesLeft') ?? numberDetail(env?.error?.details, 'pukTriesLeft');
  return fail(code, messageFor(code, env?.error?.message, res.status, env?.error?.requestId), {
    httpStatus: res.status,
    fieldErrors: Object.keys(fieldErrors).length ? fieldErrors : undefined,
    details: env?.error?.details,
    triesLeft,
  });
}

export async function request<T>(method: string, path: string, o: ReqOptions = {}): Promise<Result<T>> {
  const res = await send(method, path, o);
  if (isFail(res)) return res;
  return parseEnvelope<T>(res, o);
}

/** Đọc nhị phân (ảnh JPEG). Lỗi vẫn là envelope JSON. */
export async function requestBytes(
  method: string, path: string, o: ReqOptions = {},
): Promise<Result<{ bytes: Uint8Array; contentType: string; sha256?: string }>> {
  const res = await send(method, path, { ...o, accept: o.accept ?? 'image/jpeg, application/json' });
  if (isFail(res)) return res;
  if (!res.ok) return parseEnvelope(res, o);
  const contentType = res.headers.get('content-type') ?? '';
  const sha256 = res.headers.get('x-photo-sha256') ?? undefined;
  const buf = new Uint8Array(await res.arrayBuffer());
  return ok({ bytes: buf, contentType, sha256 });
}

export const numberDetail = (d: Record<string, unknown> | undefined, k: string): number | undefined => {
  const v = d?.[k];
  return typeof v === 'number' ? v : undefined;
};
export const stringDetail = (d: Record<string, unknown> | undefined, k: string): string | undefined => {
  const v = d?.[k];
  return typeof v === 'string' ? v : undefined;
};

function translateFieldMessage(m: string): string {
  const s = m || '';
  if (/must not be blank|must not be null|must not be empty/i.test(s)) return 'Không được để trống.';
  if (/size must be between (\d+) and (\d+)/i.test(s)) {
    const [, a, b] = /between (\d+) and (\d+)/i.exec(s)!;
    return `Độ dài phải từ ${a} đến ${b} ký tự.`;
  }
  if (/must match/i.test(s)) return 'Định dạng không hợp lệ.';
  if (/past/i.test(s)) return 'Ngày phải ở quá khứ.';
  return s;
}

/** Thông điệp tiếng Việt theo mã lỗi Backend (bám theo RemoteCalls.message của Android). */
export function messageFor(code: string, serverMessage?: string, httpStatus?: number, requestId?: string): string {
  switch (code) {
    case ERR.NETWORK: return 'Không kết nối được tới máy chủ. Kiểm tra mạng hoặc địa chỉ Backend rồi thử lại.';
    case ERR.BAD_RESPONSE: return 'Phản hồi từ máy chủ không đúng định dạng.';
    case 'INVALID_CREDENTIALS': return 'Tên đăng nhập hoặc mật khẩu không đúng.';
    case 'ACCOUNT_LOCKED': return 'Tài khoản đã bị khóa. Liên hệ quản trị viên.';
    case 'ACCOUNT_DISABLED': return 'Tài khoản đã bị vô hiệu hóa. Liên hệ quản trị viên.';
    case 'AUTHENTICATION_REQUIRED': return 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.';
    case 'ACCESS_DENIED': return 'Bạn không có quyền thực hiện chức năng này.';
    case 'VALIDATION_FAILED': return 'Dữ liệu không hợp lệ. Kiểm tra các trường được đánh dấu.';
    case 'MALFORMED_REQUEST': return 'Yêu cầu gửi lên không hợp lệ.';
    case 'INVALID_SORT': return 'Tham số sắp xếp không được Backend hỗ trợ.';
    case 'STUDENT_NOT_FOUND': return 'Không tìm thấy sinh viên.';
    case 'STUDENT_PROFILE_NOT_FOUND': return 'Tài khoản chưa được liên kết với hồ sơ sinh viên.';
    case 'STUDENT_CODE_ALREADY_EXISTS': return 'MSSV đã tồn tại.';
    case 'USERNAME_ALREADY_EXISTS': return 'Tên đăng nhập đã tồn tại.';
    case 'STUDENT_ALREADY_LINKED': return 'Sinh viên này đã có tài khoản đăng nhập.';
    case 'PASSWORD_TOO_LONG': return 'Mật khẩu quá dài (tối đa 72 byte).';
    case 'DATA_CONFLICT': return 'Dữ liệu xung đột với bản ghi hiện có. Tải lại rồi thử lại.';
    case 'RESOURCE_NOT_FOUND': return 'Không tìm thấy tài nguyên yêu cầu.';
    case 'CARD_READER_BUSY': return 'Đầu đọc đang bận (đang có phiên khác). Thử lại sau giây lát.';
    case 'CARD_NOT_PRESENT': return 'Không có thẻ trong đầu đọc. Đặt thẻ vào đầu đọc ảo rồi thử lại.';
    case 'CARD_SESSION_NOT_FOUND': return 'Phiên làm việc với thẻ đã hết hạn hoặc đã đóng. Cắm lại thẻ để mở phiên mới.';
    case 'CARD_READER_NOT_FOUND': return 'Không tìm thấy đầu đọc đã cấu hình trên Backend.';
    case 'CARD_READER_UNAVAILABLE': return 'Đầu đọc không khả dụng (CardGateway/PC-SC chưa sẵn sàng).';
    case 'CARD_MISMATCH': return 'Thẻ trong đầu đọc đã thay đổi. Phiên đã đóng — cắm lại thẻ.';
    case 'CARD_NOT_FOUND': return 'Không tìm thấy thẻ.';
    case 'CARD_TIMEOUT': return 'Thẻ không phản hồi kịp thời. Phiên đã bị huỷ — cắm lại thẻ.';
    case 'CARD_COMMUNICATION_FAILED': return 'Mất liên lạc với thẻ. Phiên đã bị huỷ — cắm lại thẻ.';
    case 'CARD_APPLET_NOT_FOUND': return 'Thẻ chưa cài applet Thư viện.';
    case 'CARD_COMMAND_REJECTED': return 'Thẻ từ chối lệnh' + (serverMessage ? ` (${serverMessage}).` : '.');
    case 'CARD_RESPONSE_INVALID': return 'Thẻ trả dữ liệu không đúng định dạng.';
    case 'CARD_NOT_ISSUED': return 'Thẻ chưa được phát hành (thẻ trắng) nên chưa có PIN.';
    case 'CARD_PIN_INCORRECT': return 'PIN không đúng.';
    case 'CARD_PIN_BLOCKED': return 'PIN đã bị khoá. Cần thủ thư mở khoá bằng PUK.';
    case 'CARD_DESTROYED': return 'Thẻ đã bị huỷ (nhập sai PUK quá số lần). Cần phát hành thẻ mới.';
    case 'CARD_PIN_NOT_VERIFIED': return 'Phiên PIN trên thẻ không còn. Nhập PIN lại.';
    case 'CARD_NOT_REGISTERED': return 'Thẻ trong đầu đọc chưa có trong hồ sơ thư viện (MySQL). Không đổi PIN được.';
    case 'CARD_NOT_ACTIVE': return 'Thẻ không ở trạng thái đã phát hành và đang hoạt động trong hồ sơ thư viện.';
    case 'CARD_PIN_CHANGE_UNKNOWN': return 'Chưa thể xác định PIN đã đổi hay chưa (mất phản hồi từ thẻ). Phiên đã đóng. Không thử lại PIN cũ hoặc mới — báo thủ thư phụ trách.';
    case 'CARD_PUK_INCORRECT': return 'PUK không đúng. PIN không đổi.';
    case 'CARD_PUK_REQUIRED': return 'Thẻ này phát hành trước khi có PUK dẫn xuất. Nhập PUK 8 số đã ghi lại lúc phát hành.';
    case 'CARD_PUK_MISMATCH': return 'Thẻ từ chối PUK do hệ thống tính. Hệ thống sẽ không thử lại để tránh hủy thẻ — báo quản trị viên kiểm tra thẻ này.';
    case 'PUK_KEY_UNAVAILABLE': return 'Backend chưa có đúng khóa chủ PUK nên chưa phát hành hoặc mở khóa thẻ được. Thẻ chưa bị thay đổi — báo quản trị viên.';
    case 'CARD_UNBLOCK_UNKNOWN': return 'Chưa thể xác định thẻ đã được mở khoá hay chưa (mất phản hồi từ thẻ). Phiên đã đóng. Không thử lại PUK — báo thủ thư phụ trách.';
    case 'CARD_PROFILE_UPDATE_UNKNOWN': return 'Chưa thể xác định hồ sơ trên chip đã được ghi hay chưa. Phiên đã đóng. Không gửi lại — cắm lại thẻ, xác thực PIN và đọc hồ sơ để đối chiếu.';
    case 'CARD_WRITE_UNKNOWN': return 'Đã gửi lệnh ghi nhưng không nhận được phản hồi từ thẻ — chưa thể xác định thẻ đã đổi hay chưa. Phiên đã đóng. Không gửi lại; cắm lại thẻ, xác thực PIN và đọc thẻ để đối chiếu.';
    case 'CARD_WRITE_VERIFY_FAILED': return 'Thẻ báo ghi xong nhưng dữ liệu đọc lại không khớp. Không gửi lại tự động; cắm lại thẻ, xác thực PIN và đọc thẻ để đối chiếu.';
    case 'UNSUPPORTED_MEDIA_TYPE': return 'Máy chủ không nhận định dạng dữ liệu đã gửi (cần image/jpeg).';
    case 'NOT_ACCEPTABLE': return 'Máy chủ không trả được định dạng yêu cầu.';
    case 'CARD_PHOTO_WRITE_UNKNOWN': return 'Chưa thể xác định ảnh trên chip đã ghi xong hay chưa. Phiên đã đóng. Cắm lại thẻ, xác thực PIN và đọc ảnh để kiểm tra.';
    case 'CARD_PHOTO_INCOMPLETE': return 'Ghi ảnh bị gián đoạn giữa chừng — ảnh trên chip chưa hoàn chỉnh. Cần ghi lại từ đầu.';
    case 'CARD_PHOTO_TOO_LARGE': return 'Ảnh vượt 3.072 byte cho phép trên chip.';
    case 'CARD_PHOTO_INVALID': return 'Ảnh không hợp lệ: phải là JPEG (FF D8 FF … FF D9), tối đa 3.072 byte.';
    case 'CARD_PHOTO_NOT_FOUND': return 'Chip chưa có ảnh.';
    case 'STUDENT_ALREADY_HAS_CARD': return 'Sinh viên đã có thẻ hiện hành (đang phát hành, đã phát hành hoặc chưa xác định). Không phát hành thêm.';
    case 'CARD_NOT_BLANK': return 'Thẻ trong đầu đọc không phải thẻ trắng (BLANK). Dùng thẻ trắng khác.';
    case 'CARD_PROFILE_NOT_ENCODABLE': return 'Hồ sơ sinh viên không ghi được lên thẻ. Sửa các trường được đánh dấu trong hồ sơ.';
    case 'IDEMPOTENCY_KEY_REUSED': return 'Mã giao dịch đã được dùng cho yêu cầu khác. Bắt đầu lần phát hành mới.';
    case 'CARD_OPERATION_NOT_FOUND': return 'Không tìm thấy giao dịch phát hành cần đối soát.';
    case 'CARD_OPERATION_IN_PROGRESS': return 'Giao dịch phát hành này đang được xử lý. Đợi rồi gửi lại đúng yêu cầu cũ.';
    case 'CARD_OPERATION_FAILED': return 'Giao dịch phát hành đã thất bại và chắc chắn chưa ghi lên thẻ.';
    case 'CARD_OPERATION_UNKNOWN': return 'Chưa xác định được thẻ đã được ghi hay chưa. Không phát hành lại — cần đối soát.';
    default:
      if (httpStatus && httpStatus >= 500) return 'Máy chủ gặp lỗi.' + (requestId ? ` Mã yêu cầu: ${requestId}.` : '');
      return serverMessage || `Lỗi không xác định (${code}).`;
  }
}
