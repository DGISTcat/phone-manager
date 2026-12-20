import { useEffect, useState, type ReactNode } from 'react';
import { useStore } from './lib/store';
import { isConfigured, loadConfig } from './lib/api';
import HomePage from './pages/HomePage';
import SpendingPage from './pages/SpendingPage';
import UsagePage from './pages/UsagePage';
import SettingsPage from './pages/SettingsPage';

export type Tab = 'home' | 'spending' | 'usage' | 'settings';

const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: 'home', label: '홈', icon: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /> },
  { id: 'spending', label: '소비', icon: <><rect x="2.5" y="5" width="19" height="14" rx="2.5" /><path d="M2.5 10h19M6.5 15h4" /></> },
  { id: 'usage', label: '사용량', icon: <><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M10 6h4M9.5 17v-3M12 17v-5M14.5 17v-6.5" /></> },
  { id: 'settings', label: '설정', icon: <><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></> },
];

function readHash(): Tab {
  const h = location.hash.replace('#', '') as Tab;
  return TABS.some((t) => t.id === h) ? h : 'home';
}

export default function App() {
  const { cfg, toast } = useStore();
  const [tab, setTab] = useState<Tab>(() => {
    const c = loadConfig();
    return isConfigured(c) || c.demo ? readHash() : 'settings';
  });

  useEffect(() => {
    const onHash = () => setTab(readHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const go = (t: Tab) => {
    history.replaceState(null, '', `#${t}`);
    setTab(t);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="shell">
      <nav className="nav" aria-label="메뉴">
        <div className="brand">폰매니저</div>
        {TABS.map((t) => (
          <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {t.icon}
            </svg>
            {t.label}
          </button>
        ))}
      </nav>
      <main>
        {cfg.demo && (
          <div className="notice warn" style={{ marginBottom: 12 }}>
            둘러보기 모드예요. 보이는 숫자는 모두 <b>가짜 데이터</b>이고, 아무것도 저장되지 않아요.
          </div>
        )}
        {tab === 'home' && <HomePage go={go} />}
        {tab === 'spending' && <SpendingPage />}
        {tab === 'usage' && <UsagePage />}
        {tab === 'settings' && <SettingsPage go={go} />}
      </main>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

