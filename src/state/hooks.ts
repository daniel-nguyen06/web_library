import { useCallback, useEffect, useRef, useState } from 'react';
import type { Fail, Result } from '../domain/types';

export interface AsyncState<T> {
  data?: T;
  error?: Fail;
  loading: boolean;
  reload: () => void;
  page?: { number: number; size: number; totalElements: number; totalPages: number };
}

/** Gọi API bất đồng bộ; bỏ qua kết quả cũ khi deps đổi. Chỉ giữ dữ liệu cũ trên màn hình khi tải lại hoặc khi `keep` (danh sách có lọc/phân trang). */
export function useAsync<T>(fn: () => Promise<Result<T>>, deps: unknown[], keep = false): AsyncState<T> {
  const [state, setState] = useState<{ data?: T; error?: Fail; loading: boolean; page?: AsyncState<T>['page'] }>({ loading: true });
  const [tick, setTick] = useState(0);
  const seq = useRef(0);
  const lastTick = useRef(0);
  useEffect(() => {
    const my = ++seq.current;
    const isReload = lastTick.current !== tick;
    lastTick.current = tick;
    setState((s) => (keep || isReload ? { ...s, loading: true, error: undefined } : { loading: true }));
    fn().then((r) => {
      if (my !== seq.current) return;
      setState(r.ok ? { data: r.data, loading: false, page: r.page } : { error: r, loading: false });
    });
    return () => { seq.current++; };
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
