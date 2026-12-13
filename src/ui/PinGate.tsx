import { useCallback, useRef, useState, type ReactNode } from 'react';
import { demoBackend } from '../demo/backend';
import { Button, Modal, Note, SecretField } from './kit';

/**
 * Xác thực PIN (Chế độ Demo) → mã phiên PIN dùng một lần cho đúng một giao dịch ghi.
 * PIN chỉ nằm trong state của hộp thoại, bị xóa ngay sau khi gửi.
 */
export function usePinGate(): { ask: (cardId: string, title?: string) => Promise<string | null>; dialog: ReactNode } {
  const [req, setReq] = useState<{ cardId: string; title: string } | null>(null);
  const resolver = useRef<((t: string | null) => void) | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [shake, setShake] = useState(false);

  const ask = useCallback((cardId: string, title = 'Xác thực PIN của thẻ') =>
    new Promise<string | null>((resolve) => {
      resolver.current = resolve;
      setPin(''); setError(null); setBlocked(false);
      setReq({ cardId, title });
    }), []);

  const finish = (t: string | null) => {
    resolver.current?.(t);
    resolver.current = null;
    setPin('');
    setReq(null);
  };

  const submit = () => {
    if (!req) return;
    const r = demoBackend.verifyPin(req.cardId, pin);
    setPin('');
    if (r.ok) return finish(r.data);
    setError(r.message);
    setShake(true);
    setTimeout(() => setShake(false), 450);
    if (r.code === 'PIN_BLOCKED' || r.code === 'CARD_STATE') setBlocked(true);
  };

  const dialog = req ? (
    <Modal title={req.title} onClose={() => finish(null)} width={400}
      footer={
        blocked
          ? <Button variant="primary" onClick={() => finish(null)}>Đóng</Button>
          : <><Button onClick={() => finish(null)}>Hủy</Button><Button variant="primary" disabled={pin.length < 4} onClick={submit}>Xác thực</Button></>
      }>
      <form onSubmit={(e) => { e.preventDefault(); if (!blocked && pin.length >= 4) submit(); }}>
        {blocked ? null : (
          <div className={shake ? 'shake' : ''}>
            <SecretField label="PIN (4–6 chữ số)" value={pin} onChange={setPin} max={6} autoFocus hint="Chủ thẻ đọc PIN cho thủ thư hoặc tự nhập. PIN không được lưu." />
          </div>
        )}
        {error && <Note tone="red">{error}</Note>}
        <button type="submit" hidden />
      </form>
    </Modal>
  ) : null;

  return { ask, dialog };
}
