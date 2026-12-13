import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { demoBackend } from '../demo/backend';
import * as F from '../domain/fmt';
import { useDemo } from '../state/hooks';
import { Empty, Note, PageHeader, Panel } from '../ui/kit';
import { Res } from './common';

export function Notifications() {
  const r = useDemo(() => demoBackend.notices(), []);
  useEffect(() => () => { demoBackend.markNoticesRead(); }, []);
  return (
    <>
      <PageHeader title="Thông báo" subtitle="Cảnh báo vận hành (dữ liệu mô phỏng)" />
      <Res r={r}>{(ns) => ns.length === 0 ? <Empty title="Không có thông báo" /> : (
        <div className="stack">{ns.map((n) => (
          <Panel key={n.id}>
            <Note tone={n.level === 'error' ? 'red' : n.level === 'warning' ? 'amber' : 'blue'} title={n.title}>
              {n.body} <small>· {F.dateTime(n.time)}</small>
              {n.targetCardId && <> · <Link to={'/cards/' + n.targetCardId}>Xem thẻ</Link></>}
              {n.targetIssueId && <> · <Link to={'/reconciliation/' + n.targetIssueId}>Xem đối soát</Link></>}
            </Note>
          </Panel>
        ))}</div>
      )}</Res>
    </>
  );
}
