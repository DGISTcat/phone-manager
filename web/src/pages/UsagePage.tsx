import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { addDays, lastDays, minutesLabel, startOfDay } from '../lib/dates';
import { GROUPS, sumMap, useUsageDerived } from '../lib/derived';
import { minutesByHour } from '../lib/sessions';
import { RankBars, SERIES, SingleBars, StackedBars, TableView } from '../components/charts';

const RANGES = [7, 14, 30] as const;

export default function UsagePage() {
  const { data } = useStore();
  const u = useUsageDerived();
  const [range, setRange] = useState<(typeof RANGES)[number]>(7);

  const a = useMemo(() => {
    const days = lastDays(range);
    const today = days[days.length - 1];
    const daily = days.map((d) => {
      const m = u.minutes.get(d);
      const row: Record<string, string | number> = { day: `${+d.slice(5, 7)}/${+d.slice(8)}`, key: d };
      for (const g of GROUPS) row[g] = Math.round(sumMap(m, (app) => u.group(app) === g));
      return row;
    });
    const totals = days.map((d) => sumMap(u.minutes.get(d)));
    const pastDays = totals.slice(0, -1).filter((v) => v > 0);
    const avg = pastDays.length ? pastDays.reduce((x, y) => x + y, 0) / pastDays.length : 0;
    const todayTotal = totals[totals.length - 1];

    const perApp = new Map<string, { min: number; opens: number }>();
    for (const d of days) {
      for (const [app, min] of u.minutes.get(d) ?? []) {
        const cur = perApp.get(app) ?? { min: 0, opens: 0 };
        cur.min += min;
        perApp.set(app, cur);
      }
      for (const [app, n] of u.opens.get(d) ?? []) {
        const cur = perApp.get(app) ?? { min: 0, opens: 0 };
        cur.opens += n;
        perApp.set(app, cur);
      }
    }
    const apps = [...perApp.entries()].map(([app, v]) => ({ app, ...v })).sort((x, y) => y.min - x.min);
    const from = addDays(startOfDay(), -range + 1).getTime();
    const hours = minutesByHour(u.sessions, from, Date.now()).map((m, h) => ({ hour: `${h}시`, min: Math.round(m / range) }));
    const lateNight = [23, 0, 1, 2, 3].reduce((s, h) => s + hours[h].min, 0);
    const opensPerDay = days.reduce((s, d) => s + sumMap(u.opens.get(d)), 0) / range;
    const estimated = u.sessions.filter((s) => s.estimated && s.start >= from).length;
    return { daily, avg, todayTotal, apps, hours, lateNight, opensPerDay, today, estimated };
  }, [u, range]);

  const goals = data.settings.goals;
  // 색은 그룹에 고정 (그룹이 비어도 색이 밀리지 않게 항상 4개 다)
  const keys = GROUPS;
  const groupColor = (g: string) => SERIES[GROUPS.indexOf(g as (typeof GROUPS)[number])];

  if (data.usage.length === 0) {
    return (
      <>
        <div className="page-head"><h1>사용량</h1></div>
        <section className="card">
          <h2>아직 기록이 없어요</h2>
          <p className="sub">아이폰 단축어 자동화를 만들면 앱을 열고 닫을 때마다 여기로 기록이 들어와요. 설정 탭 아래의 "아이폰 단축어 연결"을 따라 해 주세요.</p>
        </section>
      </>
    );
  }

  const diff = a.todayTotal - a.avg;

  return (
    <>
      <div className="page-head">
        <h1>사용량</h1>
        <div className="seg" role="group" aria-label="기간">
          {RANGES.map((r) => <button key={r} aria-pressed={range === r} onClick={() => setRange(r)}>{r}일</button>)}
        </div>
      </div>

      <div className="grid three" style={{ marginBottom: 12 }}>
        <section className="card tile">
          <div className="label">오늘</div>
          <div className="value">{minutesLabel(a.todayTotal)}</div>
          <div className="meta">
            {a.avg > 0 ? <>평소({range}일 평균)보다 <span className={diff > 0 ? 'delta-up' : 'delta-down'}>{diff > 0 ? '▲' : '▼'} {minutesLabel(Math.abs(diff))}</span></> : '비교할 기록이 아직 없어요'}
          </div>
        </section>
        <section className="card tile">
          <div className="label">하루 평균</div>
          <div className="value">{minutesLabel(a.avg)}</div>
          <div className="meta">하루 {Math.round(a.opensPerDay)}번 열어요</div>
        </section>
        <section className="card tile">
          <div className="label">밤 11시~새벽 4시 (하루 평균)</div>
          <div className="value">{minutesLabel(a.lateNight)}</div>
          <div className="meta">잠들기 전 사용</div>
        </section>
      </div>

      <div className="grid wide-left" style={{ marginBottom: 12 }}>
        <section className="card">
          <h2>날짜별 사용 시간</h2>
          <p className="card-sub">추적 중인 앱만 · 그룹별로 쌓아서</p>
          <StackedBars data={a.daily} x="day" keys={keys} fmt={(n) => minutesLabel(n)} tickFmt={(n) => (n >= 60 ? `${Math.round(n / 60)}시간` : `${n}분`)} />
          <TableView head={['날짜', ...keys, '합계']} rows={a.daily.map((r) => [String(r.day), ...keys.map((k) => minutesLabel(Number(r[k]))), minutesLabel(keys.reduce((s, k) => s + Number(r[k]), 0))])} />
        </section>
        <section className="card">
          <h2>앱별 ({range}일)</h2>
          <p className="card-sub">색은 그룹 · 오른쪽은 하루 평균 연 횟수</p>
          <RankBars
            items={a.apps.map((x) => ({
              name: x.app,
              value: x.min,
              color: groupColor(u.group(x.app)),
              note: <span className="sub">{Math.round(x.opens / range)}번/일{goals[x.app] ? ` · 목표 ${goals[x.app]}분` : ''}</span>,
            }))}
            fmt={(n) => minutesLabel(n)}
          />
        </section>
      </div>

      <section className="card">
        <h2>시간대별 (하루 평균)</h2>
        <p className="card-sub">몇 시에 폰을 많이 보는지</p>
        <SingleBars data={a.hours} x="hour" y="min" fmt={(n) => `${n}분`} />
        <TableView head={['시간', '평균 분']} rows={a.hours.map((h) => [h.hour, h.min])} />
        {a.estimated > 0 && <p className="sub">닫힘 기록이 빠진 {a.estimated}번은 5분 쓴 것으로 셌어요.</p>}
      </section>
    </>
  );
}
