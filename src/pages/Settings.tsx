import { useState } from 'react';
import { demoBackend } from '../demo/backend';
import { useApp } from '../state/app';
import { useDemo } from '../state/hooks';
import { Button, DataTable, KV, Note, PageHeader, Panel, useConfirm, useToast } from '../ui/kit';
import { Res } from './common';

export function SettingsPage() {
  const { mode, user } = useApp();
  const toast = useToast();
  const conf = useConfirm();
  const cards = useDemo(() => demoBackend.listCards('', 'ALL'), []);
  const [, force] = useState(0);
  return (
    <>
      <PageHeader title="Cài đặt" />
      <Panel title="Tài khoản"><KV rows={[['Người dùng', user?.name ?? '—'], ['Tên đăng nhập', user?.username ?? '—'], ['Chế độ dữ liệu', mode === 'real' ? 'Backend thật (một số mục mô phỏng)' : 'Demo (toàn bộ mô phỏng)'],
        ['Backend', import.meta.env.VITE_BACKEND_URL ? String(import.meta.env.VITE_BACKEND_URL) : 'Qua proxy /api']]} />
        <Note tone="gray">Mật khẩu chỉ nằm trong bộ nhớ trang; tải lại trang là phải đăng nhập lại.</Note></Panel>
      <Panel title="Công cụ Demo (chỉ ảnh hưởng dữ liệu mô phỏng)">
        <div className="row">
          <Button onClick={() => { demoBackend.setSimulateUnknownNext(!demoBackend.simulateUnknownNext); force((x) => x + 1); }}>
            {demoBackend.simulateUnknownNext ? '☑' : '☐'} Giao dịch ghi kế tiếp mất phản hồi (UNKNOWN)
          </Button>
          <Button variant="danger" onClick={async () => { if (await conf.ask('Đặt lại dữ liệu demo', 'Toàn bộ thay đổi trên dữ liệu mô phỏng sẽ mất.', 'Đặt lại', true)) { demoBackend.reset(); toast('Đã đặt lại dữ liệu demo.'); } }}>Đặt lại dữ liệu demo</Button>
        </div>
        <h3 style={{ margin: '16px 0 8px' }}>Mô phỏng thẻ không phản hồi</h3>
        <Res r={cards}>{(cs) => (
          <DataTable caption="Thẻ demo" rows={cs.filter((c) => c.status !== 'UNISSUED')} rowKey={(c) => c.id} columns={[
            { key: 'n', header: 'Chủ thẻ', render: (c) => c.holderName ?? '—' }, { key: 'c', header: 'Số thẻ', render: (c) => <span className="mono">{c.cardNo}</span> },
            { key: 'x', header: 'Không phản hồi', render: (c) => <input type="checkbox" aria-label={`Thẻ ${c.cardNo} không phản hồi`} checked={c.simulateNoResponse} onChange={(e) => demoBackend.setCardNoResponse(c.id, e.target.checked)} /> },
          ]} />
        )}</Res>
      </Panel>
      {conf.dialog}
    </>
  );
}
