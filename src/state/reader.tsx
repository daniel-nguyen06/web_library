import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as api from '../api/real';
import { fail, ok, type CardProfile, type ChipStatus, type Fail, type Result, type VirtualReader } from '../domain/types';
import { useApp } from './app';

export type ReaderPhase = 'idle' | 'connecting' | 'connected' | 'removing' | 'error';

export interface ReaderSession {
  sessionId: string;
  readerName: string;
  idleExpiresAt?: string;
}

interface ReaderCtx {
  readers: VirtualReader[] | null;
  readersError: Fail | null;
  selected: string | null;
  phase: ReaderPhase;
  session: ReaderSession | null;
  chip: ChipStatus | null;
  pinVerified: boolean;
  profile: CardProfile | null;
  error: Fail | null;
  busy: boolean;
  loadReaders(): Promise<void>;
  select(name: string): void;
  insert(): Promise<Result<ReaderSession>>;
  refresh(): Promise<Result<ChipStatus>>;
  eject(): Promise<void>;
  verifyPin(pin: string): Promise<Result<api.VerifyPinResult>>;
  loadProfile(): Promise<Result<CardProfile>>;
  changePin(oldPin: string, newPin: string): Promise<Result<api.ChangePinResult>>;
  unblock(puk: string, newPin: string): Promise<Result<api.CardWriteResult>>;
  updateProfile(p: { fullName: string; dateOfBirth: string | null; classDepartment: string | null }): Promise<Result<api.CardWriteResult>>;
  writePhoto(jpeg: Uint8Array): Promise<Result<api.CardWriteResult>>;
  readPhoto(): Promise<Result<Uint8Array>>;
  dismissError(): void;
}

const Ctx = createContext<ReaderCtx | null>(null);

/** Lỗi khiến Backend đã/sẽ đóng phiên: bỏ phiên cục bộ, thủ thư phải cắm lại thẻ. */
const SESSION_FATAL = new Set([
  'CARD_SESSION_NOT_FOUND', 'CARD_MISMATCH', 'CARD_TIMEOUT', 'CARD_COMMUNICATION_FAILED',
  'CARD_PIN_CHANGE_UNKNOWN', 'CARD_UNBLOCK_UNKNOWN', 'CARD_PROFILE_UPDATE_UNKNOWN', 'CARD_WRITE_UNKNOWN',
  'CARD_WRITE_VERIFY_FAILED', 'CARD_PHOTO_WRITE_UNKNOWN', 'CARD_PHOTO_INCOMPLETE',
]);

/**
 * Một phiên thẻ (Card Session) cho cả ứng dụng, như ReaderDeviceViewModel trên Android:
 * một phiên, một request tại một thời điểm, không polling, không tự thử lại; DELETE khi rút thẻ/đăng xuất.
 */
export function ReaderProvider({ children }: { children: ReactNode }) {
  const { user, onReset } = useApp();
  const [readers, setReaders] = useState<VirtualReader[] | null>(null);
  const [readersError, setReadersError] = useState<Fail | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [phase, setPhase] = useState<ReaderPhase>('idle');
  const [session, setSession] = useState<ReaderSession | null>(null);
  const [chip, setChip] = useState<ChipStatus | null>(null);
  const [pinVerified, setPinVerified] = useState(false);
  const [profile, setProfile] = useState<CardProfile | null>(null);
  const [error, setError] = useState<Fail | null>(null);
  const [busy, setBusy] = useState(false);

  const sessionRef = useRef<ReaderSession | null>(null);
  const busyRef = useRef(false);
  const loadingRef = useRef(false);
  sessionRef.current = session;

  const dropSession = useCallback((f: Fail | null, nextPhase: ReaderPhase = 'error') => {
    setSession(null); setChip(null); setPinVerified(false); setProfile(null);
    setPhase(nextPhase);
    setError(f);
  }, []);

  /** Chạy đúng một request; từ chối khi đang có request khác. */
  const guarded = useCallback(async <T,>(fn: () => Promise<Result<T>>): Promise<Result<T>> => {
    if (busyRef.current) return fail('BUSY', 'Đang xử lý thao tác trước đó. Đợi giây lát.');
    busyRef.current = true;
    setBusy(true);
    try {
      return await fn();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  // Đăng xuất hoặc 401: xóa ngay mọi dữ liệu thẻ; gửi đóng phiên nhưng không chờ.
  useEffect(() => onReset((auth) => {
    const s = sessionRef.current;
    if (s && auth) void api.closeCardSession(s.sessionId, auth);
    sessionRef.current = null;
    dropSession(null, 'idle');
    setReaders(null); setReadersError(null); setSelected(null);
  }), [onReset, dropSession]);

  // Đóng tab: cố gắng đóng phiên (không đảm bảo; Backend tự đóng sau 2 phút).
  useEffect(() => {
    const h = () => {
      const s = sessionRef.current;
      if (s && !busyRef.current) void api.closeCardSession(s.sessionId);
    };
    window.addEventListener('pagehide', h);
    return () => window.removeEventListener('pagehide', h);
  }, []);

  const handleFail = useCallback(<T,>(r: Result<T>): Result<T> => {
    if (r.ok) return r;
    if (SESSION_FATAL.has(r.code)) dropSession(r);
    else if (r.code === 'CARD_PIN_NOT_VERIFIED') setPinVerified(false);
    return r;
  }, [dropSession]);

  const loadReaders = useCallback(async () => {
    if (!user || loadingRef.current) return;
    loadingRef.current = true;
    setReadersError(null);
    const r = await api.virtualReaders();
    loadingRef.current = false;
    if (r.ok) {
      setReaders(r.data);
      setReadersError(null);
      setSelected((cur) => cur ?? r.data.find((x) => x.configured)?.name ?? r.data[0]?.name ?? null);
    } else setReadersError(r);
  }, [user]);

  const insert = useCallback(async (): Promise<Result<ReaderSession>> => {
    if (sessionRef.current) return fail('SESSION_OPEN', 'Đã có một phiên thẻ đang mở. Rút thẻ trước.');
    return guarded(async () => {
      setPhase('connecting'); setError(null);
      const r = await api.openCardSession(selected ?? undefined);
      if (!r.ok) { setPhase('error'); setError(r); return r; }
      const s: ReaderSession = { sessionId: r.data.sessionId, readerName: r.data.readerName, idleExpiresAt: r.data.idleExpiresAt };
      setSession(s); setChip(r.data.status); setPhase('connected'); setPinVerified(false); setProfile(null);
      return ok(s);
    });
  }, [guarded, selected]);

  const refresh = useCallback(async (): Promise<Result<ChipStatus>> => {
    const s = sessionRef.current;
    if (!s) return fail('NO_SESSION', 'Chưa có phiên thẻ.');
    return guarded(async () => {
      const r = await api.cardSessionStatus(s.sessionId);
      if (r.ok) { setChip(r.data); return r; }
      return handleFail(r);
    });
  }, [guarded, handleFail]);

  const eject = useCallback(async () => {
    const s = sessionRef.current;
    if (!s) { setPhase('idle'); return; }
    setPhase('removing');
    await guarded(async () => {
      const r = await api.closeCardSession(s.sessionId);
      // 204 / 404 / mạng: dù sao cũng bỏ phiên cục bộ
      setSession(null); setChip(null); setPinVerified(false); setProfile(null); setError(null); setPhase('idle');
      if (!r.ok && r.code !== 'CARD_SESSION_NOT_FOUND') {
        setError(fail(r.code, 'Đã rút thẻ cục bộ nhưng chưa xác nhận được Backend đã đóng phiên (sẽ tự hết hạn).'));
      }
      return r;
    });
  }, [guarded]);

  const withSession = useCallback(<T,>(fn: (sid: string) => Promise<Result<T>>): Promise<Result<T>> => {
    const s = sessionRef.current;
    if (!s) return Promise.resolve(fail('NO_SESSION', 'Chưa có phiên thẻ. Cắm thẻ vào đầu đọc trước.'));
    return guarded(async () => handleFail(await fn(s.sessionId)));
  }, [guarded, handleFail]);

  const verifyPin = useCallback((pin: string) => withSession(async (sid) => {
    const r = await api.verifyCardPin(sid, pin);
    if (r.ok) {
      setPinVerified(r.data.verified);
      setChip((c) => c ? { ...c, appletState: r.data.appletState ?? c.appletState, pinTriesLeft: r.data.pinTriesLeft ?? c.pinTriesLeft } : c);
    } else if (r.code === 'CARD_PIN_INCORRECT' || r.code === 'CARD_PIN_BLOCKED') {
      // trạng thái bộ đếm đã đổi: đọc lại ở lần "Đọc lại trạng thái"
      setPinVerified(false);
      if (r.triesLeft !== undefined) setChip((c) => c ? { ...c, pinTriesLeft: r.triesLeft! } : c);
      if (r.code === 'CARD_PIN_BLOCKED') setChip((c) => c ? { ...c, appletState: 'PIN_BLOCKED', pinTriesLeft: 0 } : c);
    }
    return r;
  }), [withSession]);

  const loadProfile = useCallback(() => withSession(async (sid) => {
    const r = await api.cardProfile(sid);
    if (r.ok) setProfile(r.data);
    return r;
  }), [withSession]);

  const changePin = useCallback((o: string, n: string) => withSession(async (sid) => {
    const r = await api.changeCardPin(sid, o, n);
    if (r.ok) {
      setPinVerified(r.data.pinVerified);
      setChip((c) => c ? { ...c, appletState: r.data.appletState ?? c.appletState, pinTriesLeft: r.data.pinTriesLeft ?? c.pinTriesLeft } : c);
    }
    return r;
  }), [withSession]);

  const unblock = useCallback((puk: string, np: string) => withSession(async (sid) => {
    const r = await api.unblockCard(sid, puk, np);
    if (r.ok) {
      setPinVerified(false);
      setChip((c) => c ? {
        ...c, appletState: r.data.appletState ?? c.appletState,
        pinTriesLeft: r.data.pinTriesLeft ?? c.pinTriesLeft, pukTriesLeft: r.data.pukTriesLeft ?? c.pukTriesLeft,
      } : c);
    } else if (r.code === 'CARD_PUK_INCORRECT' && r.triesLeft !== undefined) {
      setChip((c) => c ? { ...c, pukTriesLeft: r.triesLeft! } : c);
    }
    return r;
  }), [withSession]);

  const updateProfile = useCallback((p: { fullName: string; dateOfBirth: string | null; classDepartment: string | null }) => withSession(async (sid) => {
    const r = await api.updateCardProfile(sid, p);
    if (r.ok && r.data.profile) setProfile(r.data.profile);
    return r;
  }), [withSession]);

  const writePhoto = useCallback((jpeg: Uint8Array) => withSession((sid) => api.writeCardPhoto(sid, jpeg)), [withSession]);
  const readPhoto = useCallback(() => withSession((sid) => api.readCardPhoto(sid)), [withSession]);

  const value = useMemo<ReaderCtx>(() => ({
    readers, readersError, selected, phase, session, chip, pinVerified, profile, error, busy,
    loadReaders, select: setSelected, insert, refresh, eject, verifyPin, loadProfile, changePin, unblock,
    updateProfile, writePhoto, readPhoto, dismissError: () => setError(null),
  }), [readers, readersError, selected, phase, session, chip, pinVerified, profile, error, busy,
    loadReaders, insert, refresh, eject, verifyPin, loadProfile, changePin, unblock, updateProfile, writePhoto, readPhoto]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useReader(): ReaderCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('ReaderProvider missing');
  return v;
}

