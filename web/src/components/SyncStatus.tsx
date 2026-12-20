import { useStore } from '../lib/store';
import { isConfigured } from '../lib/api';

export default function SyncStatus() {
  const { status, pending, refresh, cfg } = useStore();
  if (cfg.demo) return <span className="status-dot loading">둘러보기 모드</span>;
  if (!isConfigured(cfg)) return <span className="status-dot error">아직 연결 안 됨 (설정에서 연결)</span>;
  const time = status.at ? new Date(status.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '';
  return (
    <span className="row" style={{ gap: 8 }}>
      <span className={`status-dot ${status.kind === 'idle' ? '' : status.kind}`}>
        {status.kind === 'loading' && '불러오는 중…'}
        {status.kind === 'ok' && `${time}에 동기화됨`}
        {status.kind === 'error' && `동기화 실패: ${status.message}`}
        {status.kind === 'idle' && '대기 중'}
        {pending > 0 && ` · 보낼 것 ${pending}건`}
      </span>
      <button className="btn small" onClick={() => void refresh()} disabled={status.kind === 'loading'}>새로고침</button>
    </span>
  );
}
