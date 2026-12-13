import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { demoStore } from '../demo/store';
import type { Fail, Result } from '../domain/types';

/** Đăng ký theo dõi thay đổi của kho demo; trả về số phiên bản để tính lại dữ liệu. */
export function useDemoVersion(): number {
  const s = demoStore();
  return useSyncExternalStore(s.subscribe, s.getVersion);
}

/** Đọc dữ liệu demo (đồng bộ) và tự tính lại khi kho thay đổi. */
export function useDemo<T>(fn: () => Result<T>, deps: unknown[] = []): Result<T> {
  const v = useDemoVersion();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(fn, [v, ...deps]);
}

export interface AsyncState<T> {
  data?: T;
  error?: Fail;
  loading: boolean;
  reload: () => void;
  page?: { number: number; size: number; totalElements: number; totalPages: number };
}

/** Gọi API bất đồng bộ; bỏ qua kết quả cũ khi deps đổi. */
export function useAsync<T>(fn: () => Promise<Result<T>>, deps: unknown[]): AsyncState<T> {
  const [state, setState] = useState<{ data?: T; error?: Fail; loading: boolean; page?: AsyncState<T>['page'] }>({ loading: true });
  const [tick, setTick] = useState(0);
  const seq = useRef(0);
  useEffect(() => {
    const my = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: undefined }));
    fn().then((r) => {
      if (my !== seq.current) return;
      setState(r.ok ? { data: r.data, loading: false, page: r.page } : { error: r, loading: false });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}

/** Giá trị trễ cho ô tìm kiếm. */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Tạo UUID kể cả khi trang không chạy trong secure context (http://LAN). */
export function uuid(): string {
  const c: Crypto = globalThis.crypto;
  if (typeof c.randomUUID === 'function') return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0'));
  return `${h.slice(0, 4).join('')}-${h.slice(4, 6).join('')}-${h.slice(6, 8).join('')}-${h.slice(8, 10).join('')}-${h.slice(10).join('')}`;
}

/** PUK 8 chữ số bằng bộ sinh ngẫu nhiên an toàn. */
export function generatePuk(): string {
  let out = '';
  const buf = new Uint8Array(16);
  while (out.length < 8) {
    crypto.getRandomValues(buf);
    for (const b of buf) {
      if (b < 250 && out.length < 8) out += String(b % 10); // loại bỏ lệch modulo
    }
  }
  return out;
}
