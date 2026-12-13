import type { ReactNode } from 'react';
import type { Result } from '../domain/types';
import { ErrorBox } from '../ui/kit';

/** Hiển thị Result đồng bộ của Demo: lỗi → ErrorBox, thành công → children(data). */
export function Res<T>({ r, children }: { r: Result<T>; children: (d: T) => ReactNode }) {
  if (!r.ok) return <ErrorBox error={r} />;
  return <>{children(r.data)}</>;
}

export const sleep = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));
