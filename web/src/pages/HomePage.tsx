import { useMemo } from 'react';
import type { Tab } from '../App';
import { useStore } from '../lib/store';
import { dayKey, minutesLabel, monthKey, parseDate, won } from '../lib/dates';
import { sum, txCategory, txInMonth } from '../lib/finance';
import { GROUPS, sumMap, useUsageDerived } from '../lib/derived';
import { SERIES } from '../components/charts';
import SyncStatus from '../components/SyncStatus';

export default function HomePage({ go }: { go: (t: Tab) => void }) {
  const { data } = useStore();
  const usage = useUsageDerived();
  const now = new Date();
  const today = dayKey(now);
  const month = monthKey(now);

  const money = useMemo(() => {
    const monthTx = txInMonth(data.transactions, month);
    const spent = sum(monthTx);
    const todaySpent = sum(data.transactions.filter((t) => { const d = parseDate(t.date); return d && dayKey(d) === today; }));
    const day = now.getDate();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const budget = data.settings.monthlyBudget;
    const pace = budget ? (budget * day) / daysInMonth : 0;
    const recent = [...data.transactions].sort((a, b) => (parseDate(b.date)?.getTime() ?? 0) - (parseDate(a.date)?.getTime() ?? 0)).slice(0, 5);
    const lastDate = recent[0] ? parseDate(recent[0].date) : null;
    return { spent, todaySpent, budget, pace, daysLeft: daysInMonth - day, recent, lastDate };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.transactions, data.settings.monthlyBudget, month, today]);

  const todayMin = usage.minutes.get(today);
  const todayOpens = usage.opens.get(today);
  const totalToday = sumMap(todayMin);
  const byGroup = GROUPS.map((g) => ({ g, min: sumMap(todayMin, (app) => usage.group(app) === g) }));
  const topApps = [...(todayMin ?? new Map<string, number>())].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const goals = data.settings.goals;

  const left = money.budget - money.spent;
  const over = left < 0;
  const hasUsage = data.usage.length > 0;
  const hasMoney = data.transactions.length > 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{now.getMonth() + 1}월 {now.getDate()}일 {['일', '월', '화', '수', '목', '금', '토'][now.getDay()]}요일</h1>
          <SyncStatus />
        </div>
      </div>

      <div className="grid two" style={{ marginBottom: 12 }}>
        <section className="card tile">
          <div className="label">이번 달 남은 예산</div>
          {hasMoney ? (
            <>
              <div className="value" style={{ color: over ? '#ff8a8a' : undefined }}>{over ? `-${won(-left)}` : won(left)}</div>
              <div className={`meter${over ? ' over' : ''}`} role="meter" aria-valuenow={money.spent} aria-valuemax={money.budget} aria-label="예산 사용률">
                <div style={{ width: `${Math.min(100, (money.spent / Math.max(1, money.budget)) * 100)}%` }} />
              </div>
              <div className="meta">
                {won(money.spent)} / {won(money.budget)} 사용 · 남은 {money.daysLeft}일
                {money.spent > money.pace && !over ? ' · 평소 속도보다 빨라요' : ''}
              </div>
              {money.lastDate && <div className="meta">마지막 거래 {dayKey(money.lastDate)} (엑셀을 올린 날까지만 반영돼요)</div>}
            </>
          ) : (
            <Empty text="카드 내역 엑셀을 올리면 여기 보여요" action="엑셀 올리기" onClick={() => go('spending')} />
          )}
        </section>

        <section className="card tile">
          <div className="label">오늘 폰 사용 (추적 중인 앱)</div>
          {hasUsage ? (
            <>
              <div className="value">{minutesLabel(totalToday)}</div>
              <div className="meta">앱 {sumMap(todayOpens)}번 열었어요</div>
              <div className="row" style={{ marginTop: 10, gap: 14 }}>
                {byGroup.map(({ g, min }, i) => (
                  <span key={g} className="sub"><span className="swatch" style={{ background: SERIES[i] }} />{g} <b style={{ color: 'var(--text-primary)' }}>{minutesLabel(min)}</b></span>
                ))}
              </div>
            </>
          ) : (
            <Empty text="아이폰 단축어를 연결하면 여기 보여요" action="연결 방법 보기" onClick={() => go('settings')} />
          )}
        </section>
      </div>

      <div className="grid two">
        <section className="card">
          <h2>오늘 많이 쓴 앱</h2>
          <p className="card-sub">목표가 있는 앱은 목표 대비로 보여요</p>
          {topApps.length === 0 && <p className="sub">아직 오늘 기록이 없어요</p>}
          <div className="list">
            {topApps.map(([app, min]) => {
              const goal = goals[app];
              const opens = todayOpens?.get(app) ?? 0;
              return (
                <div className="list-item" key={app}>
                  <div className="main">
                    <div className="title">{app} <span className="sub">· {usage.group(app)} · {opens}번</span></div>
                    {goal ? (
                      <div className={`meter${min > goal ? ' over' : ''}`} style={{ margin: '6px 0 0' }}>
                        <div style={{ width: `${Math.min(100, (min / goal) * 100)}%` }} />
                      </div>
                    ) : null}
                  </div>
                  <div className="amount">
                    {minutesLabel(min)}
                    {goal ? <span className="sub" style={{ fontWeight: 400 }}> / {goal}분</span> : null}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="card">
          <h2>최근 결제</h2>
          <p className="card-sub">오늘 {won(money.todaySpent)}</p>
          {money.recent.length === 0 && <p className="sub">아직 거래가 없어요</p>}
          <div className="list">
            {money.recent.map((t) => (
              <div className="list-item" key={t.id}>
                <div className="main">
                  <div className="title">{t.merchant || '(이름 없음)'}</div>
                  <div className="sub">{t.date.slice(5, 16).replace('T', ' ')} · {txCategory(t, data.rules)}</div>
                </div>
                <div className="amount" style={{ color: t.amount < 0 ? 'var(--good-text)' : undefined }}>{won(t.amount)}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

function Empty({ text, action, onClick }: { text: string; action: string; onClick: () => void }) {
  return (
    <div style={{ padding: '10px 0 4px' }}>
      <p className="sub" style={{ margin: '0 0 10px' }}>{text}</p>
      <button className="btn small" onClick={onClick}>{action}</button>
    </div>
  );
}
