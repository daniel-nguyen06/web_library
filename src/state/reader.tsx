import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { currentAuthHeader, numberDetail } from '../api/http';
import { messageFor } from '../api/messages';
import { isUnknown, unknownText } from '../api/outcome';
import * as api from '../api/real';
import type { UnknownOp } from '../domain/cardLock';
import {
  fail, ok,
  type ApduLogEntry, type CardCheck, type CardInfo, type CardProfile, type ChipStatus, type ChipWallet, type Fail, type IssuedCard, type LoanTx,
  type ReconcileResult, type Result, type Student, type Transaction, type VirtualReader,
} from '../domain/types';
import { useApp } from './app';
import { uuid } from './hooks';

export type ReaderPhase = 'idle' | 'connecting' | 'connected' | 'removing';
export interface ReaderSession { sessionId: string; readerName: string }

/** Một lần bấm "Phát hành". Sống qua việc chuyển trang; không bao giờ chứa PIN. */
export interface IssueAttempt {
  studentId: number;
  idempotencyKey: string;
  operationId: number | null;
  expiresOn: string;
  /** Các thẻ sinh viên đã có trước khi gửi, để nhận ra thẻ của lần này. */
  knownCardIds: number[];
  sentAt: number;
  state: 'sending' | 'done' | 'unknown' | 'failed';
  result: IssuedCard | null;
  error: Fail | null;
}

interface ReaderCtx {
  readers: VirtualReader[] | null;
  readersError: Fail | null;
  selected: string | null;
  phase: ReaderPhase;
  session: ReaderSession | null;
  chip: ChipStatus | null;
  /** Hồ sơ thẻ trên Backend của thẻ đang trong đầu đọc. */
  card: CardInfo | null;
  pinVerified: boolean;
  profile: CardProfile | null;
  wallet: ChipWallet | null;
  /** Vì sao chưa có phiên: lỗi khi cắm thẻ hoặc phiên vừa bị đóng. */
  sessionNote: Fail | null;
  busy: boolean;
  apduLog: ApduLogEntry[];
  /** Tăng sau mỗi thao tác, dùng để tải lại log và số việc cần đối soát. */
  opSeq: number;
  unknowns: UnknownOp[];
  issues: Record<number, IssueAttempt>;

  loadReaders(): Promise<void>;
  select(name: string): void;
  insert(): Promise<Result<ReaderSession>>;
  refresh(): Promise<Result<ChipStatus>>;
  reloadCard(): Promise<void>;
  eject(): Promise<void>;
  loadApduLog(): Promise<void>;
  touch(): void;

  verifyPin(pin: string): Promise<Result<api.VerifyPinResult>>;
  loadProfile(): Promise<Result<CardProfile>>;
  loadWallet(): Promise<Result<ChipWallet>>;
  readPhoto(): Promise<Result<Uint8Array>>;
  changePin(oldPin: string, newPin: string): Promise<Result<api.ChangePinResult>>;
  unblock(newPin: string): Promise<Result<api.UnblockResult>>;
  renew(expiresOn: string): Promise<Result<api.RenewResult>>;
  updateProfile(p: api.CardProfilePatch): Promise<Result<api.ProfileWriteResult>>;
  writePhoto(jpeg: Uint8Array): Promise<Result<api.PhotoWriteResult>>;
  borrow(copyCode: string, pin: string): Promise<Result<LoanTx>>;
  returnLoan(loanId: number, pin: string): Promise<Result<LoanTx>>;
  topUp(amountVnd: number, pin: string): Promise<Result<Transaction>>;
  payFine(amountVnd: number, pin: string): Promise<Result<Transaction>>;
  /** Cổng sinh viên: Backend tự mở và đóng phiên thẻ. */
  myChangePin(oldPin: string, newPin: string): Promise<Result<{ changed: boolean; changedAt: string }>>;

  issue(student: Student, pin: string, expiresOn: string): Promise<Result<IssuedCard>>;
  /** Hỏi Backend xem lần phát hành chưa xác định đã có kết quả chưa (chỉ đọc). */
  lookupIssue(studentId: number): Promise<Result<IssueAttempt>>;
  clearIssue(studentId: number): void;
  reconcileIssue(operationId: number): Promise<Result<IssuedCard>>;
  reconcile(operationId: number, type: string, pin: string): Promise<Result<ReconcileResult>>;
  checkCard(pin: string): Promise<Result<CardCheck>>;
  resolveWithChip(issueId: number, note: string, pin: string): Promise<Result<api.ResolveResult>>;
  addUnknown(kind: string, f: Fail, cardId: number | null, cardText: string): void;
  clearUnknown(match: (u: UnknownOp) => boolean): void;
}

const Ctx = createContext<ReaderCtx | null>(null);

/** Lỗi khiến Backend đã đóng phiên: bỏ phiên cục bộ, phải cắm lại thẻ. */
const SESSION_FATAL = new Set([
  'CARD_SESSION_NOT_FOUND', 'CARD_MISMATCH', 'CARD_TIMEOUT', 'CARD_COMMUNICATION_FAILED', 'CARD_NOT_PRESENT', 'CARD_READER_UNAVAILABLE',
]);
/** Backend xử lý phát hành tối đa 60 giây; quá mốc này mà không có ghi nhận nào thì yêu cầu đã không tới nơi. */
const ISSUE_SETTLE_MS = 90_000;

interface ExecOptions<T> {
  /** Có `write` = lệnh ghi thẻ: kết quả không rõ sẽ được ghi vào danh sách chờ đối soát. */
  write?: string;
  /** Lệnh có kiểm PIN bên trong và kết thúc phiên PIN trên thẻ. */
  endsPin?: boolean;
  onOk?: (data: T, sid: string) => void | Promise<void>;
}

/**
 * Nơi duy nhất giữ phiên thẻ: một phiên, một request tại một thời điểm, không polling, không tự gửi lại.
 * `epoch` tăng khi đăng xuất/hết phiên để kết quả trả về muộn không ghi vào phiên đăng nhập mới.
 */
export function ReaderProvider({ children }: { children: ReactNode }) {
  const { user, onReset } = useApp();
  const [readers, setReaders] = useState<VirtualReader[] | null>(null);
  const [readersError, setReadersError] = useState<Fail | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [phase, setPhase] = useState<ReaderPhase>('idle');
  const [session, setSession] = useState<ReaderSession | null>(null);
  const [chip, setChip] = useState<ChipStatus | null>(null);
  const [card, setCard] = useState<CardInfo | null>(null);
  const [pinVerified, setPinVerified] = useState(false);
  const [profile, setProfile] = useState<CardProfile | null>(null);
  const [wallet, setWallet] = useState<ChipWallet | null>(null);
  const [sessionNote, setSessionNote] = useState<Fail | null>(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<ApduLogEntry[]>([]);
  const [opSeq, setOpSeq] = useState(0);
  const [unknowns, setUnknowns] = useState<UnknownOp[]>([]);
  const [issues, setIssues] = useState<Record<number, IssueAttempt>>({});

  const sessionRef = useRef<ReaderSession | null>(null);
  const chipRef = useRef<ChipStatus | null>(null);
  const cardRef = useRef<CardInfo | null>(null);
  const issuesRef = useRef<Record<number, IssueAttempt>>({});
  const running = useRef<symbol | null>(null);
  const writing = useRef(false);
  const loadingReaders = useRef(false);
  const epoch = useRef(0);
  chipRef.current = chip;
  cardRef.current = card;

  const touch = useCallback(() => setOpSeq((n) => n + 1), []);
  const putIssues = useCallback((next: Record<number, IssueAttempt>) => { issuesRef.current = next; setIssues(next); }, []);
  const patchIssue = useCallback((studentId: number, p: Partial<IssueAttempt>) => {
    const cur = issuesRef.current[studentId];
    if (cur) putIssues({ ...issuesRef.current, [studentId]: { ...cur, ...p } });
  }, [putIssues]);

  /** Xóa cờ PIN và dữ liệu đã đọc từ thẻ. */
  const endPin = useCallback(() => { setPinVerified(false); setProfile(null); setWallet(null); }, []);

  const dropSession = useCallback((note: Fail | null) => {
    sessionRef.current = null;
    setSession(null); setChip(null); setCard(null); endPin();
    setPhase('idle');
    setSessionNote(note);
  }, [endPin]);

  /** Chạy đúng một thao tác; từ chối khi đang có thao tác khác. */
  const guarded = useCallback(async <T,>(fn: () => Promise<Result<T>>, silent = false): Promise<Result<T>> => {
    if (running.current) return fail('BUSY', messageFor('BUSY'));
    const me = Symbol();
    running.current = me;
    setBusy(true);
    try {
      return await fn();
    } finally {
      if (running.current === me) {
        running.current = null;
        setBusy(false);
        if (!silent) touch();
      }
    }
  }, [touch]);

  // Đăng xuất hoặc 401: xóa ngay mọi dữ liệu; gửi đóng phiên nhưng không chờ.
  useEffect(() => onReset((auth) => {
    const s = sessionRef.current;
    const wasWriting = writing.current;
    epoch.current++;
    running.current = null;
    writing.current = false;
    setBusy(false);
    dropSession(null);
    setReaders(null); setReadersError(null); setSelected(null); setLog([]); setUnknowns([]); putIssues({});
    if (s && auth) void api.closeCardSession(s.sessionId, auth);
    return wasWriting ? 'Một thao tác ghi thẻ đang chạy khi phiên kết thúc nên chưa rõ kết quả: kiểm tra trước khi làm lại.' : undefined;
  }), [onReset, dropSession, putIssues]);

  // Đóng tab: cố gắng đóng phiên (không đảm bảo; Backend tự đóng sau 2 phút).
  useEffect(() => {
    const h = () => {
      const s = sessionRef.current;
      if (s && !running.current) void api.closeCardSession(s.sessionId);
    };
    window.addEventListener('pagehide', h);
    return () => window.removeEventListener('pagehide', h);
  }, []);

  const loadReaders = useCallback(async () => {
    if (user?.role !== 'ADMIN' || loadingReaders.current) return;
    const e = epoch.current;
    loadingReaders.current = true;
    setReadersError(null);
    const r = await api.virtualReaders();
    loadingReaders.current = false;
    if (e !== epoch.current) return;
    if (r.ok) {
      setReaders(r.data);
      setSelected((cur) => (cur && r.data.some((x) => x.name === cur) ? cur : r.data.find((x) => x.configured)?.name ?? null));
    } else setReadersError(r);
  }, [user]);

  const fetchCard = useCallback(async (cardId: number | null | undefined) => {
    if (!cardId) { setCard(null); return; }
    const e = epoch.current;
    const r = await api.getCard(cardId);
    if (e === epoch.current && chipRef.current?.cardId === cardId) setCard(r.ok ? r.data : null);
  }, []);
  const reloadCard = useCallback(() => fetchCard(chipRef.current?.cardId), [fetchCard]);

  const insert = useCallback((): Promise<Result<ReaderSession>> => {
    if (sessionRef.current) return Promise.resolve(fail('SESSION_OPEN', 'Đã có một phiên thẻ đang mở. Rút thẻ trước.'));
    return guarded(async () => {
      const e = epoch.current;
      const auth = currentAuthHeader();
      setPhase('connecting'); setSessionNote(null);
      const r = await api.openCardSession(selected ?? undefined);
      if (e !== epoch.current) {
        if (r.ok && auth) void api.closeCardSession(r.data.sessionId, auth);
        return fail('SESSION_ENDED', 'Phiên đăng nhập đã kết thúc.');
      }
      if (!r.ok) { setPhase('idle'); setSessionNote(r); return r; }
      const s: ReaderSession = { sessionId: r.data.sessionId, readerName: r.data.readerName };
      sessionRef.current = s;
      chipRef.current = r.data.status;
      setSession(s); setChip(r.data.status); setCard(null); endPin(); setLog([]);
      await fetchCard(r.data.status.cardId);
      if (e === epoch.current) setPhase('connected');
      return ok(s);
    });
  }, [guarded, selected, fetchCard, endPin]);

  const addUnknown = useCallback((kind: string, f: Fail, cardId: number | null, cardText: string) => {
    setUnknowns((u) => [...u, {
      key: uuid(), kind, cardId, cardText, operationId: numberDetail(f.details, 'operationId') ?? null, at: Date.now(), message: unknownText(f),
    }]);
  }, []);
  const clearUnknown = useCallback((match: (u: UnknownOp) => boolean) => setUnknowns((u) => u.filter((x) => !match(x))), []);

  /** Cập nhật trạng thái cục bộ theo lỗi chắc chắn của Backend. */
  const absorb = useCallback((f: Fail) => {
    const upd = (p: Partial<ChipStatus>) => setChip((c) => (c ? { ...c, ...p } : c));
    if (SESSION_FATAL.has(f.code)) {
      const s = sessionRef.current;
      dropSession(f);
      if (s && f.code !== 'CARD_SESSION_NOT_FOUND') void api.closeCardSession(s.sessionId);
      return;
    }
    switch (f.code) {
      case 'CARD_PIN_INCORRECT': endPin(); if (f.triesLeft !== undefined) upd({ pinTriesLeft: f.triesLeft }); break;
      case 'CARD_PIN_BLOCKED': endPin(); upd({ appletState: 'PIN_BLOCKED', pinTriesLeft: 0 }); break;
      case 'CARD_DESTROYED': endPin(); upd({ appletState: 'DESTROYED' }); break;
      case 'CARD_PIN_NOT_VERIFIED': endPin(); break;
      case 'CARD_RECONCILE_REQUIRED': upd({ reconcileRequired: true }); break;
      case 'CARD_NOT_AUTHENTIC': endPin(); upd({ cardAuth: 'FAILED' }); break;
      case 'CARD_NOT_ENROLLED': endPin(); upd({ cardAuth: 'NOT_ENROLLED' }); break;
    }
  }, [dropSession, endPin]);

  /** Mọi lệnh qua phiên thẻ đi qua đây. */
  const exec = useCallback(<T,>(fn: (sid: string) => Promise<Result<T>>, o: ExecOptions<T> = {}): Promise<Result<T>> => {
    const s = sessionRef.current;
    if (!s) return Promise.resolve(fail('NO_SESSION', messageFor('NO_SESSION')));
    return guarded(async () => {
      const e = epoch.current;
      const cardId = chipRef.current?.cardId ?? null;
      const cardText = cardRef.current?.studentName ?? chipRef.current?.cardUid ?? '';
      if (o.write) writing.current = true;
      const r = await fn(s.sessionId);
      if (e !== epoch.current) return r;
      writing.current = false;
      if (o.endsPin) endPin();
      if (r.ok) await o.onOk?.(r.data, s.sessionId);
      else if (o.write && isUnknown(r)) {
        addUnknown(o.write, r, cardId, cardText);
        dropSession(fail('SESSION_CLOSED', 'Phiên thẻ đã đóng vì thao tác vừa rồi chưa rõ kết quả.'));
        void api.closeCardSession(s.sessionId);
      } else absorb(r);
      return r;
    });
  }, [guarded, endPin, addUnknown, dropSession, absorb]);

  const mergeChip = (p: { appletState?: string | null; pinTriesLeft?: number | null; pukTriesLeft?: number | null }) =>
    setChip((c) => (c ? {
      ...c, appletState: p.appletState ?? c.appletState, pinTriesLeft: p.pinTriesLeft ?? c.pinTriesLeft, pukTriesLeft: p.pukTriesLeft ?? c.pukTriesLeft,
    } : c));
  const syncCard = useCallback(() => fetchCard(chipRef.current?.cardId), [fetchCard]);
  const syncStatus = useCallback(async (_: unknown, sid: string) => {
    const st = await api.cardSessionStatus(sid);
    if (st.ok) { chipRef.current = st.data; setChip(st.data); }
    await syncCard();
  }, [syncCard]);

  const refresh = useCallback(() => exec((sid) => api.cardSessionStatus(sid), { onOk: (d) => { setChip(d); } }), [exec]);

  const eject = useCallback(async () => {
    if (!sessionRef.current) return;
    await guarded(async () => {
      const s = sessionRef.current!;
      const e = epoch.current;
      setPhase('removing');
      const r = await api.closeCardSession(s.sessionId);
      if (e !== epoch.current) return r;
      const closed = r.ok || r.code === 'CARD_SESSION_NOT_FOUND';
      dropSession(closed ? null : fail(r.code, 'Chưa xác nhận được Backend đã đóng phiên. Nếu đầu đọc báo bận, đợi tối đa 2 phút để phiên tự đóng.'));
      return r;
    });
  }, [guarded, dropSession]);

  const fetchLog = useCallback(async (sid: string) => {
    const e = epoch.current;
    const r = await api.apduLog(sid);
    if (r.ok && e === epoch.current) setLog(r.data);
    return r;
  }, []);
  const loadApduLog = useCallback(async () => {
    const s = sessionRef.current;
    if (s) await guarded(() => fetchLog(s.sessionId), true);
  }, [guarded, fetchLog]);

  const verifyPin = useCallback((pin: string) => exec((sid) => api.verifyCardPin(sid, pin), {
    onOk: async (d, sid) => {
      mergeChip(d);
      setPinVerified(d.verified);
      const p = await api.cardProfile(sid);
      if (p.ok) setProfile(p.data); else absorb(p);
    },
  }), [exec, absorb]);
  const loadProfile = useCallback(() => exec((sid) => api.cardProfile(sid), { onOk: (d) => { setProfile(d); } }), [exec]);
  const loadWallet = useCallback(() => exec((sid) => api.cardWallet(sid), { onOk: (d) => { setWallet(d); } }), [exec]);
  const readPhoto = useCallback(() => exec((sid) => api.readCardPhoto(sid)), [exec]);

  const changePin = useCallback((o: string, n: string) => exec((sid) => api.changeCardPin(sid, o, n), {
    write: 'CHANGE_PIN', onOk: (d) => { mergeChip(d); setPinVerified(d.pinVerified); },
  }), [exec]);
  const unblock = useCallback((n: string) => exec((sid) => api.unblockCard(sid, n), {
    write: 'UNBLOCK', endsPin: true, onOk: (d) => { mergeChip(d); },
  }), [exec]);
  const renew = useCallback((expiresOn: string) => exec((sid) => api.renewCard(sid, expiresOn), {
    write: 'RENEW_CARD', endsPin: true, onOk: syncCard,
  }), [exec, syncCard]);
  const updateProfile = useCallback((p: api.CardProfilePatch) => exec((sid) => api.updateCardProfile(sid, p), {
    write: 'SET_INFO', onOk: (d) => { if (d.profile) setProfile(d.profile); },
  }), [exec]);
  const writePhoto = useCallback((jpeg: Uint8Array) => exec((sid) => api.writeCardPhoto(sid, jpeg), { write: 'SET_PHOTO' }), [exec]);

  const borrow = useCallback((code: string, pin: string) => exec((sid) => api.borrow(sid, code, pin), {
    write: 'BORROW', endsPin: true, onOk: syncCard,
  }), [exec, syncCard]);
  const returnLoan = useCallback((id: number, pin: string) => exec((sid) => api.returnLoan(id, sid, pin), {
    write: 'RETURN', endsPin: true, onOk: syncCard,
  }), [exec, syncCard]);
  const topUp = useCallback((amount: number, pin: string) => exec((sid) => api.topUp(sid, amount, pin), {
    write: 'TOPUP', endsPin: true, onOk: syncCard,
  }), [exec, syncCard]);
  const payFine = useCallback((amount: number, pin: string) => exec((sid) => api.payFine(sid, amount, pin), {
    write: 'PAY_FINE', endsPin: true, onOk: syncCard,
  }), [exec, syncCard]);

  const myChangePin = useCallback((o: string, n: string) => guarded(async () => {
    const e = epoch.current;
    writing.current = true;
    const r = await api.myChangePin(o, n);
    if (e !== epoch.current) return r;
    writing.current = false;
    if (!r.ok && isUnknown(r)) addUnknown('CHANGE_PIN', r, null, 'thẻ của tôi');
    return r;
  }), [guarded, addUnknown]);

  // ---------------- Phát hành ----------------

  /** Sau phát hành, cardAuth của phiên cũ không còn đúng: lưu log rồi đóng phiên. */
  const finishIssueSession = useCallback(async (sid: string) => {
    await fetchLog(sid);
    dropSession(fail('SESSION_CLOSED', 'Phiên phát hành đã đóng. Cắm lại thẻ để dùng tiếp.'));
    void api.closeCardSession(sid);
  }, [fetchLog, dropSession]);

  const settleIssue = useCallback((studentId: number, r: Result<IssuedCard>) => {
    if (r.ok) {
      const st = r.data.operationStatus;
      const state = st === 'SUCCEEDED' || st === 'RECONCILED' ? 'done' : st === 'FAILED' ? 'failed' : 'unknown';
      patchIssue(studentId, { state, result: r.data, operationId: r.data.operationId, error: null });
    } else {
      const op = numberDetail(r.details, 'operationId') ?? issuesRef.current[studentId]?.operationId ?? null;
      patchIssue(studentId, { state: isUnknown(r) ? 'unknown' : 'failed', error: r, operationId: op });
    }
  }, [patchIssue]);

  const issue = useCallback((student: Student, pin: string, expiresOn: string): Promise<Result<IssuedCard>> => {
    const s = sessionRef.current;
    if (!s) return Promise.resolve(fail('NO_SESSION', messageFor('NO_SESSION')));
    const prev = issuesRef.current[student.id];
    if (prev && (prev.state === 'sending' || prev.state === 'unknown')) {
      return Promise.resolve(fail('ISSUE_PENDING', 'Lần phát hành trước chưa rõ kết quả. Đối soát trước, không phát hành lại.'));
    }
    return guarded(async () => {
      const e = epoch.current;
      const before = await api.listCards({ studentId: student.id, size: 100 });
      if (e !== epoch.current || !before.ok) return before.ok ? fail('SESSION_ENDED', 'Phiên đăng nhập đã kết thúc.') : before;
      const key = uuid();
      putIssues({
        ...issuesRef.current,
        [student.id]: {
          studentId: student.id, idempotencyKey: key, operationId: null, expiresOn, knownCardIds: before.data.map((c) => c.id),
          sentAt: Date.now(), state: 'sending', result: null, error: null,
        },
      });
      writing.current = true;
      const r = await api.issueCard({ idempotencyKey: key, sessionId: s.sessionId, studentId: student.id, pin, expiresOn });
      if (e !== epoch.current) return r;
      writing.current = false;
      settleIssue(student.id, r);
      if (r.ok) await finishIssueSession(s.sessionId);
      else if (isUnknown(r)) {
        dropSession(fail('SESSION_CLOSED', 'Phiên thẻ đã đóng vì lần phát hành chưa rõ kết quả.'));
        void api.closeCardSession(s.sessionId);
      } else absorb(r);
      return r;
    });
  }, [guarded, putIssues, settleIssue, finishIssueSession, dropSession, absorb]);

  const clearIssue = useCallback((studentId: number) => {
    const next = { ...issuesRef.current };
    delete next[studentId];
    putIssues(next);
  }, [putIssues]);

  const lookupIssue = useCallback(async (studentId: number): Promise<Result<IssueAttempt>> => {
    const a = issuesRef.current[studentId];
    if (!a || a.state !== 'unknown') return a ? ok(a) : fail('NO_ISSUE', 'Không có lần phát hành nào cần kiểm tra.');
    const e = epoch.current;
    const cards = await api.listCards({ studentId, size: 100 });
    if (!cards.ok) return cards;
    const mine = cards.data.find((c) => !a.knownCardIds.includes(c.id));
    const ops = mine ? await api.cardOperations(mine.id, { size: 100 }) : null;
    if (ops && !ops.ok) return ops;
    if (e !== epoch.current) return fail('SESSION_ENDED', 'Phiên đăng nhập đã kết thúc.');
    const op = ops?.data.find((o) => o.operationType === 'ISSUE_CARD');
    if (!mine) {
      if (Date.now() - a.sentAt > ISSUE_SETTLE_MS) {
        patchIssue(studentId, { state: 'failed', error: fail('ISSUE_NOT_RECORDED', 'Backend không ghi nhận lần phát hành này nên thẻ chắc chắn chưa được ghi. Có thể phát hành lại từ đầu.') });
      }
    } else if (op) {
      if (op.status === 'FAILED') patchIssue(studentId, { state: 'failed', operationId: op.id, error: fail('CARD_OPERATION_FAILED', messageFor('CARD_OPERATION_FAILED')) });
      else if (op.status === 'SUCCEEDED' || op.status === 'RECONCILED') {
        patchIssue(studentId, {
          state: 'done', operationId: op.id, error: null,
          result: {
            operationId: op.id, operationStatus: op.status, cardId: mine.id, cardUid: mine.cardUid, studentId,
            issuanceStatus: mine.issuanceStatus, expiresOn: mine.expiresOn, issuedAt: mine.issuedAt,
          },
        });
      } else patchIssue(studentId, { operationId: op.id });
    }
    return ok(issuesRef.current[studentId]);
  }, [patchIssue]);

  // ---------------- Đối soát (chỉ đọc thẻ, không gửi lại lệnh ghi) ----------------

  const reconcileIssue = useCallback((opId: number) => exec((sid) => api.reconcileIssue(opId, sid), {
    onOk: async (_, sid) => finishIssueSession(sid),
  }).then((r) => {
    const a = Object.values(issuesRef.current).find((x) => x.operationId === opId);
    if (a && r.ok) settleIssue(a.studentId, r);
    else if (a && !r.ok && r.code === 'CARD_OPERATION_FAILED') patchIssue(a.studentId, { state: 'failed', error: r });
    return r;
  }), [exec, finishIssueSession, settleIssue, patchIssue]);

  const reconcile = useCallback((opId: number, type: string, pin: string) => exec((sid) => api.reconcileOperation(opId, sid, pin), {
    endsPin: true,
    onOk: async (d, sid) => {
      const cardId = chipRef.current?.cardId;
      clearUnknown((u) => u.operationId === opId || (u.operationId === null && u.cardId === cardId && u.kind === type));
      await syncStatus(d, sid);
    },
  }), [exec, clearUnknown, syncStatus]);
  const checkCard = useCallback((pin: string) => {
    const cardId = chipRef.current?.cardId;
    if (!cardId) return Promise.resolve(fail('CARD_NOT_REGISTERED', messageFor('CARD_NOT_REGISTERED')));
    return exec((sid) => api.checkCard(cardId, sid, pin), { endsPin: true, onOk: syncStatus });
  }, [exec, syncStatus]);
  const resolveWithChip = useCallback((id: number, note: string, pin: string) =>
    exec((sid) => api.resolveIssue(id, note, { sessionId: sid, pin }), { endsPin: true, onOk: syncStatus }), [exec, syncStatus]);

  const value = useMemo<ReaderCtx>(() => ({
    readers, readersError, selected, phase, session, chip, card, pinVerified, profile, wallet, sessionNote, busy, apduLog: log, opSeq, unknowns, issues,
    loadReaders, select: setSelected, insert, refresh, reloadCard, eject, loadApduLog, touch,
    verifyPin, loadProfile, loadWallet, readPhoto, changePin, unblock, renew, updateProfile, writePhoto, borrow, returnLoan, topUp, payFine, myChangePin,
    issue, lookupIssue, clearIssue, reconcileIssue, reconcile, checkCard, resolveWithChip, addUnknown, clearUnknown,
  }), [readers, readersError, selected, phase, session, chip, card, pinVerified, profile, wallet, sessionNote, busy, log, opSeq, unknowns, issues,
    loadReaders, insert, refresh, reloadCard, eject, loadApduLog, touch,
    verifyPin, loadProfile, loadWallet, readPhoto, changePin, unblock, renew, updateProfile, writePhoto, borrow, returnLoan, topUp, payFine, myChangePin,
    issue, lookupIssue, clearIssue, reconcileIssue, reconcile, checkCard, resolveWithChip, addUnknown, clearUnknown]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useReader(): ReaderCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('ReaderProvider missing');
  return v;
}
