// HTTP client cho Backend Spring Boot (REST /api/v1, HTTP Basic, envelope {data,page,error}).
// - Credentials chỉ nằm trong RAM của tab (mất khi tải lại trang).
// - Không log body/headers. Không tự gửi lại bất kỳ request nào.
// - Mọi request đều có timeout; hết timeout trả mã CLIENT_TIMEOUT (kết quả phía Backend chưa biết).

import { ERR, fail, ok, type PageInfo, type Result } from '../domain/types';
import { messageFor } from './messages';

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

/** Mặc định cho mọi request, kể cả lệnh thẻ. */
export const TIMEOUT_DEFAULT = 30_000;
/** Phát hành và đối soát phát hành (Backend có thể mất tới 60 giây). */
export const TIMEOUT_ISSUE = 90_000;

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
  /** Header Authorization tường minh (đăng nhập, đóng phiên khi đăng xuất). */
  authorization?: string;
  /** 401 ở request này không làm mất phiên đăng nhập (login, DELETE session). */
  ignore401?: boolean;
  timeoutMs?: number;
  /** Cho phép request sống tiếp khi trang đang đóng. */
  keepalive?: boolean;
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

interface Raw { status: number; ok: boolean; headers: Headers; bytes: Uint8Array; auth: string | null }

function url(path: string, query?: ReqOptions['query']): string {
  const u = new URL(BASE + path, window.location.origin);
  if (query) {
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v));
    });
  }
  return BASE ? u.toString() : u.pathname + u.search;
}

/** Gửi đúng một request và đọc hết body trong cùng một hạn timeout. */
async function send(method: string, path: string, o: ReqOptions): Promise<Result<Raw>> {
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
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), o.timeoutMs ?? TIMEOUT_DEFAULT);
  try {
    const res = await fetch(url(path, o.query), {
      method, headers, body, credentials: 'omit', cache: 'no-store', signal: ctl.signal, keepalive: o.keepalive,
    });
    const bytes = new Uint8Array(await res.arrayBuffer());
    return ok({ status: res.status, ok: res.ok, headers: res.headers, bytes, auth });
  } catch {
    const code = ctl.signal.aborted ? ERR.CLIENT_TIMEOUT : ERR.NETWORK;
    return fail(code, messageFor(code));
  } finally {
    clearTimeout(timer);
  }
}

function parseEnvelope<T>(res: Raw, o: ReqOptions): Result<T> {
  let env: Envelope<T> | null = null;
  if (res.bytes.length) {
    try { env = JSON.parse(new TextDecoder().decode(res.bytes)) as Envelope<T>; } catch { env = null; }
  }
  // Chỉ kết thúc phiên đăng nhập nếu 401 thuộc về đúng tài khoản đang đăng nhập (không phải request cũ trả về muộn).
  if (res.status === 401 && !o.ignore401 && !o.authorization && res.auth === authHeader) onSessionRejected?.();
  if (res.ok) {
    if (res.status === 204) return ok(undefined as T);
    if (!env || env.data === undefined) return fail(ERR.BAD_RESPONSE, messageFor(ERR.BAD_RESPONSE), { httpStatus: res.status });
    return ok(env.data, env.page);
  }
  const e = env?.error;
  const code = e?.code ?? `HTTP_${res.status}`;
  const fieldErrors: Record<string, string> = {};
  e?.fieldErrors?.forEach((f) => { fieldErrors[f.field] = translateFieldMessage(f.message); });
  return fail(code, messageFor(code, res.status, e?.requestId, e?.details), {
    httpStatus: res.status,
    fieldErrors: Object.keys(fieldErrors).length ? fieldErrors : undefined,
    details: e?.details,
    triesLeft: numberDetail(e?.details, 'pinTriesLeft'),
  });
}

export async function request<T>(method: string, path: string, o: ReqOptions = {}): Promise<Result<T>> {
  const res = await send(method, path, o);
  return res.ok ? parseEnvelope<T>(res.data, o) : res;
}

/** Đọc nhị phân (ảnh JPEG). Lỗi vẫn là envelope JSON. */
export async function requestBytes(
  method: string, path: string, o: ReqOptions = {},
): Promise<Result<{ bytes: Uint8Array; contentType: string; sha256?: string }>> {
  const res = await send(method, path, { ...o, accept: o.accept ?? 'image/jpeg, application/json' });
  if (!res.ok) return res;
  if (!res.data.ok) return parseEnvelope(res.data, o);
  return ok({
    bytes: res.data.bytes,
    contentType: res.data.headers.get('content-type') ?? '',
    sha256: res.data.headers.get('x-photo-sha256') ?? undefined,
  });
}

export const numberDetail = (d: Record<string, unknown> | undefined, k: string): number | undefined => {
  const v = d?.[k];
  return typeof v === 'number' ? v : undefined;
};

function translateFieldMessage(m: string): string {
  const s = m || '';
  const size = /size must be between (\d+) and (\d+)/i.exec(s);
  const bytes = /at most (\d+) UTF-8 bytes/i.exec(s);
  if (/must not be blank|must not be null|must not be empty/i.test(s)) return 'Không được để trống.';
  if (size) return `Độ dài phải từ ${size[1]} đến ${size[2]} ký tự.`;
  if (bytes) return `Quá dài: tối đa ${bytes[1]} byte (chữ có dấu chiếm 2–3 byte).`;
  if (/past/i.test(s)) return 'Ngày phải ở quá khứ.';
  // Backend mới trả sẵn tiếng Việt; câu tiếng Anh còn lại thì thay bằng thông điệp chung.
  return /[À-ỹ]/.test(s) ? s : 'Giá trị không hợp lệ.';
}
