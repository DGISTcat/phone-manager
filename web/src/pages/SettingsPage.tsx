import { useState } from 'react';
import type { Tab } from '../App';
import { useStore } from '../lib/store';
import { call, isConfigured } from '../lib/api';
import { GROUPS, useUsageDerived } from '../lib/derived';
import type { AppGroup } from '../lib/types';
import { won } from '../lib/dates';

export default function SettingsPage({ go }: { go: (t: Tab) => void }) {
  const { cfg, setConfig, data, saveSettings, saveRules, showToast, refresh } = useStore();
  const u = useUsageDerived();
  const [url, setUrl] = useState(cfg.apiUrl);
  const [token, setToken] = useState(cfg.token);
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState('');
  const [budget, setBudget] = useState(String(data.settings.monthlyBudget || ''));
  const [newApp, setNewApp] = useState('');

  async function connect() {
    const next = { apiUrl: normalizeUrl(url), token: token.trim(), demo: false };
    if (/googleusercontent\.com/.test(next.apiUrl)) {
      setTestMsg('이건 구글이 잠깐 넘겨주는 주소(googleusercontent)예요. Apps Script → 배포 → 배포 관리에서 "웹 앱 URL"(…/exec)을 복사해 주세요');
      return;
    }
    if (!/^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec$/.test(next.apiUrl)) {
      setTestMsg('주소는 https://script.google.com/macros/s/…/exec 형태여야 해요. Apps Script → 배포 → 배포 관리의 "웹 앱 URL"을 그대로 복사해 주세요');
      return;
    }
    setUrl(next.apiUrl);
    setTesting(true);
    setTestMsg('');
    try {
      await call(next, 'ping');
      setConfig(next);
      setTestMsg('연결됐어요!');
      setTimeout(() => go('home'), 600);
    } catch (e) {
      setTestMsg(`연결 실패: ${(e as Error).message}`);
    } finally {
      setTesting(false);
    }
  }

  const safe = async (p: Promise<void>, ok: string) => {
    try {
      await p;
      showToast(ok);
    } catch (e) {
      showToast(`저장 실패: ${(e as Error).message}`);
    }
  };

  const apps = [...new Set([...u.apps, ...Object.keys(data.settings.goals), ...Object.keys(data.settings.appGroups)])].sort();

  const setGroup = (app: string, g: AppGroup) => safe(saveSettings({ appGroups: { ...data.settings.appGroups, [app]: g } }), `${app} → ${g}`);
  const setGoal = (app: string, v: string) => {
    const goals = { ...data.settings.goals };
    const n = Math.round(Number(v));
    if (!v || !n || n < 0) delete goals[app];
    else goals[app] = n;
    void safe(saveSettings({ goals }), n ? `${app} 하루 목표 ${n}분` : `${app} 목표를 지웠어요`);
  };

  return (
    <>
      <div className="page-head"><h1>설정</h1></div>

      <div className="grid two" style={{ marginBottom: 12 }}>
        <section className="card">
          <h2>구글 시트 연결</h2>
          <p className="card-sub">apps-script/README.md 순서대로 배포한 뒤, 주소와 토큰을 넣어 주세요. 이 기기에만 저장돼요.</p>
          <div style={{ display: 'grid', gap: 10 }}>
            <label className="field"><span>웹 앱 주소 (/exec로 끝남)</span>
              <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" autoComplete="off" />
            </label>
            <label className="field"><span>API 토큰</span>
              <input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" />
            </label>
            <div className="row">
              <button className="btn primary" disabled={testing || !url || !token} onClick={() => void connect()}>{testing ? '확인 중…' : '연결하고 확인'}</button>
              {isConfigured(cfg) && !cfg.demo && <span className="status-dot ok">연결됨</span>}
            </div>
            {testMsg && <div className={`notice${testMsg.startsWith('연결됐') ? '' : ' error'}`}>{testMsg}</div>}
            <hr style={{ border: 0, borderTop: '1px solid var(--grid)', width: '100%' }} />
            <div className="row">
              {cfg.demo ? (
                <button className="btn" onClick={() => { setConfig({ ...cfg, demo: false }); showToast('둘러보기를 껐어요'); }}>둘러보기 끄기</button>
              ) : (
                <button className="btn" onClick={() => { setConfig({ ...cfg, demo: true }); go('home'); }}>가짜 데이터로 둘러보기</button>
              )}
              <span className="sub">연결 전에 화면이 어떻게 생겼는지 볼 수 있어요</span>
            </div>
          </div>
        </section>

        <section className="card">
          <h2>한 달 예산</h2>
          <p className="card-sub">홈 화면의 "남은 예산"과 소비 차트의 점선에 쓰여요</p>
          <div className="row">
            <input type="number" inputMode="numeric" min={0} step={10000} value={budget} onChange={(e) => setBudget(e.target.value)} style={{ maxWidth: 200 }} aria-label="한 달 예산(원)" />
            <button className="btn" onClick={() => void safe(saveSettings({ monthlyBudget: Math.max(0, Number(budget) || 0) }), `예산을 ${won(Number(budget) || 0)}으로 바꿨어요`)}>저장</button>
          </div>
          <h2 style={{ marginTop: 20 }}>내 분류 규칙 {data.rules.length}개</h2>
          <p className="card-sub">거래 카테고리를 고칠 때 저장돼요. 기본 규칙보다 먼저 적용돼요.</p>
          {data.rules.length === 0 && <p className="sub">아직 없어요</p>}
          <div className="list" style={{ maxHeight: 220, overflowY: 'auto' }}>
            {data.rules.map((r) => (
              <div className="list-item" key={r.keyword}>
                <div className="main"><span className="title">"{r.keyword}" → {r.category}</span></div>
                <button className="btn small" onClick={() => void safe(saveRules([{ ...r, remove: true }]), '규칙을 지웠어요')}>지우기</button>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="card" style={{ marginBottom: 12 }}>
        <h2>추적하는 앱</h2>
        <p className="card-sub">그룹은 차트 색과 합계에 쓰여요. 하루 목표(분)를 넣으면 홈 화면에 목표 대비로 보이고, 2단계 알림에도 쓰여요.</p>
        {apps.length === 0 && <p className="sub">단축어에서 기록이 들어오면 앱이 여기 자동으로 생겨요. 미리 넣어 둘 수도 있어요.</p>}
        <div className="table-wrap">
          <table>
            <thead><tr><th>앱 (단축어에 쓴 이름 그대로)</th><th>그룹</th><th>하루 목표(분)</th></tr></thead>
            <tbody>
              {apps.map((app) => (
                <tr key={app}>
                  <td>{app}</td>
                  <td>
                    <select value={u.group(app)} onChange={(e) => void setGroup(app, e.target.value as AppGroup)} style={{ width: 'auto', minHeight: 34, padding: '4px 8px' }}>
                      {GROUPS.map((g) => <option key={g}>{g}</option>)}
                    </select>
                  </td>
                  <td>
                    <input type="number" inputMode="numeric" min={0} defaultValue={data.settings.goals[app] ?? ''} placeholder="없음"
                      onBlur={(e) => { if (e.target.value !== String(data.settings.goals[app] ?? '')) setGoal(app, e.target.value); }}
                      style={{ width: 90, minHeight: 34, padding: '4px 8px' }} aria-label={`${app} 하루 목표 분`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <input type="text" value={newApp} onChange={(e) => setNewApp(e.target.value)} placeholder="앱 이름 추가 (예: Instagram)" style={{ maxWidth: 260 }} />
          <button className="btn" disabled={!newApp.trim()} onClick={() => { void setGroup(newApp.trim(), u.group(newApp.trim())); setNewApp(''); }}>추가</button>
        </div>
      </section>

      <section className="card" style={{ marginBottom: 12 }}>
        <h2>아이폰 단축어 연결</h2>
        <p className="card-sub">자세한 순서는 shortcuts/가이드.md에 있어요. 요약:</p>
        <ol className="sub" style={{ paddingLeft: 18, margin: 0, display: 'grid', gap: 4 }}>
          <li>단축어 앱 → 새 단축어 "폰매니저 기록"을 만들어요. 입력으로 받은 텍스트(예: <code>Instagram|open</code>)를 앱 이름과 open/close로 나눠요.</li>
          <li>"URL의 콘텐츠 가져오기"로 웹 앱 주소에 POST, 본문은 JSON으로 보내요: <code>{'{"token": "…", "action": "logUsage", "app": "…", "event": "open"}'}</code></li>
          <li>자동화 탭 → 앱 → 고른 앱이 "열릴 때"/"닫힐 때" → <b>즉시 실행</b> → "폰매니저 기록"을 <code>앱이름|open</code> 또는 <code>앱이름|close</code>로 실행해요.</li>
          <li>앱 하나를 열었다 닫은 뒤 이 화면의 새로고침을 눌러 확인해요.</li>
        </ol>
      </section>

      <section className="card">
        <h2>데이터</h2>
        <p className="sub" style={{ marginTop: 0 }}>
          모든 기록은 내 구글 드라이브의 시트에만 있어요. 이 기기에는 빠르게 보여 주려고 복사본만 둬요.
          지금 거래 {data.transactions.length}건, 사용 기록 {data.usage.length}건.
        </p>
        <button className="btn" onClick={() => void refresh()}>시트에서 다시 불러오기</button>
      </section>
    </>
  );
}

/** 복사할 때 섞이는 공백·줄바꿈, 계정 번호(/u/1/), 뒤에 붙은 ?… 를 정리한다 */
export function normalizeUrl(raw: string): string {
  return raw
    .replace(/\s+/g, '')
    .replace(/^http:\/\//, 'https://')
    .replace(/\/macros\/u\/\d+\//, '/macros/')
    .replace(/[?#].*$/, '')
    .replace(/\/(dev|exec)\/.*$/, '/$1');
}
