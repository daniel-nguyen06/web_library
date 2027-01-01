import type { UnknownOp } from './cardLock';
import type { ReconItem } from './types';

/**
 * Gộp việc cần đối soát từ Backend với thao tác web chưa nhận được kết quả, mỗi việc chỉ tính một lần.
 * `undecided`: số thao tác ghi thẻ chưa xác định (không gồm cảnh báo lệch dữ liệu).
 */
export function pendingWork<A extends { state: string; operationId: number | null }>(items: ReconItem[] | undefined, unknowns: UnknownOp[], issues: Record<number, A>) {
  const issuing = Object.values(issues).filter((a) => a.state === 'unknown');
  const rows = items?.filter((i) => !(i.kind === 'OPERATION' && issuing.some((a) => a.operationId === i.id)));
  const local = unknowns.filter((u) => !rows?.some((i) => i.kind === 'OPERATION' && (u.operationId ? i.id === u.operationId : i.cardId === u.cardId && i.type === u.kind)));
  const undecided = issuing.length + local.length + (rows?.filter((i) => i.kind === 'OPERATION').length ?? 0);
  return { issuing, rows, local, undecided, total: issuing.length + local.length + (rows?.length ?? 0) };
}
