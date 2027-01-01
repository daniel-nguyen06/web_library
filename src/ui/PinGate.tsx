import { useState, type FormEvent, type ReactNode } from 'react';
import { isValidPin } from '../domain/rules';
import type { Fail, Result } from '../domain/types';
import { Button, FailNote, Modal, SecretField } from './kit';

/**
 * Hỏi PIN cho đúng một thao tác. PIN bị xóa khỏi state trước khi chờ phản hồi.
 * Chỉ ở lại hộp thoại khi PIN sai (thao tác chắc chắn chưa thực hiện); mọi kết quả khác do trang hiển thị.
 */
export function PinModal({ title, children, confirm = 'Xác nhận', onSubmit, onClose }: {
  title: string; children?: ReactNode; confirm?: string; onSubmit: (pin: string) => Promise<Result<unknown>>; onClose: () => void;
}) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Fail | null>(null);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (busy || !isValidPin(pin)) return;
    const once = pin;
    setPin(''); setErr(null); setBusy(true);
    const r = await onSubmit(once);
    setBusy(false);
    if (!r.ok && r.code === 'CARD_PIN_INCORRECT') setErr(r); else onClose();
  };
  return (
    <Modal title={title} onClose={onClose} width={420} dismissible={!busy} footer={<>
      <Button onClick={onClose} disabled={busy}>Hủy</Button>
      <Button variant="primary" busy={busy} disabled={!isValidPin(pin)} onClick={() => void submit()}>{confirm}</Button>
    </>}>
      <form onSubmit={submit}>
        {children}
        {busy ? <p role="status">Đang làm việc với thẻ. Không rút thẻ.</p>
          : <SecretField label="PIN của thẻ (4–6 chữ số)" value={pin} onChange={setPin} max={6} autoFocus hint="Chủ thẻ tự nhập. PIN không được lưu." />}
        <FailNote error={err} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
