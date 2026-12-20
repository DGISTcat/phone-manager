import { lazy, Suspense, useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { monthKey, parseDate, WEEKDAYS, won } from '../lib/dates';
import { CATEGORIES, UNCATEGORIZED, detectSubscriptions, hasTimeInfo, ruleKeywordFor, sum, totalsByCategory, totalsByMonth, txCategory, txInMonth, weekdayHourGrid } from '../lib/finance';
import { Heatmap, RankBars, SingleBars, TableView } from '../components/charts';
// 엑셀 라이브러리는 무거우니 가져오기를 열 때만 불러온다
const ImportPanel = lazy(() => import('../import/ImportPanel'));
import type { Tx } from '../lib/types';

const shortWon = (n: number) => (Math.abs(n) >= 10000 ? `${Math.round(n / 10000)}만` : `${Math.round(n / 1000)}천`);

function monthLabel(k: string) {
  const [y, m] = k.split('-');
  return `${y.slice(2)}.${+m}월`;
}

export default function SpendingPage() {
  const { data } = useStore();
  const [showImport, setShowImport] = useState(false);
  const months = useMemo(() => {
    const set = new Set<string>([monthKey(new Date())]);
    for (const t of data.transactions) { const d = parseDate(t.date); if (d) set.add(monthKey(d)); }
    return [...set].sort().reverse();
  }, [data.transactions]);
  const [month, setMonth] = useState(months[0]);
  const [catFilter, setCatFilter] = useState<string | null>(null);

  const a = useMemo(() => {
    const monthTx = txInMonth(data.transactions, month);
    const [y, m] = month.split('-').map(Number);
    const prevKey = monthKey(new Date(y, m - 2, 1));
    const prev = sum(txInMonth(data.transactions, prevKey));
    const total = sum(monthTx);
    const byCat = totalsByCategory(monthTx, data.rules);
    const byMonth = totalsByMonth(data.transactions);
    const last6 = Array.from({ length: 6 }, (_, i) => monthKey(new Date(y, m - 1 - 5 + i, 1)));
    const monthBars = last6.map((k) => ({ month: monthLabel(k), key: k, amount: Math.max(0, byMonth.get(k) ?? 0) }));
    const subs = detectSubscriptions(data.transactions);
    const uncategorized = monthTx.filter((t) => txCategory(t, data.rules) === UNCATEGORIZED && t.amount > 0).length;
    const days = new Set(monthTx.map((t) => parseDate(t.date)?.getDate())).size;
    return { monthTx, total, prev, prevKey, byCat, monthBars, subs, uncategorized, days, grid: weekdayHourGrid(monthTx), timed: hasTimeInfo(monthTx) };
  }, [data.transactions, data.rules, month]);

  const diff = a.total - a.prev;
  const budget = data.settings.monthlyBudget;

  return (
    <>
      <div className="page-head">
        <h1>소비</h1>
        <div className="row">
          <select value={month} onChange={(e) => { setMonth(e.target.value); setCatFilter(null); }} aria-label="월 선택" style={{ width: 'auto' }}>
            {months.map((k) => <option key={k} value={k}>{k.replace('-', '년 ')}월</option>)}
          </select>
          <button className="btn primary" onClick={() => setShowImport((v) => !v)}>엑셀 가져오기</button>
        </div>
      </div>

      {showImport && (
        <Suspense fallback={<section className="card sub" style={{ marginBottom: 12 }}>불러오는 중…</section>}>
          <ImportPanel onClose={() => setShowImport(false)} />
        </Suspense>
      )}

      <div className="grid three" style={{ marginBottom: 12 }}>
        <section className="card tile">
          <div className="label">{+month.split('-')[1]}월 지출</div>
          <div className="value">{won(a.total)}</div>
          <div className="meta">
            {a.prev ? (
              <>지난달보다 <span className={diff > 0 ? 'delta-up' : 'delta-down'}>{diff > 0 ? '▲' : '▼'} {won(Math.abs(diff))}</span></>
            ) : '지난달 기록 없음'}
          </div>
        </section>
        <section className="card tile">
          <div className="label">가장 많이 쓴 곳</div>
          <div className="value" style={{ fontSize: 24 }}>{a.byCat[0]?.category ?? '-'}</div>
          <div className="meta">{a.byCat[0] ? `${won(a.byCat[0].amount)} · ${Math.round((a.byCat[0].amount / Math.max(1, a.total)) * 100)}%` : '내역 없음'}</div>
        </section>
        <section className="card tile">
          <div className="label">하루 평균 (쓴 날 기준)</div>
          <div className="value">{won(a.days ? a.total / a.days : 0)}</div>
          <div className="meta">{a.days}일 결제 · {a.monthTx.filter((t) => t.amount > 0).length}건</div>
        </section>
      </div>

      {a.uncategorized > 0 && (
        <div className="notice warn" style={{ marginBottom: 12 }}>
          분류 안 된 거래가 {a.uncategorized}건 있어요. 아래 목록에서 <b>미분류</b>를 눌러 고르면, 같은 가게는 다음부터 자동으로 분류돼요.
        </div>
      )}

      <div className="grid wide-left" style={{ marginBottom: 12 }}>
        <section className="card">
          <h2>월별 지출</h2>
          <p className="card-sub">최근 6개월{budget ? ` · 점선은 예산 ${won(budget)}` : ''}</p>
          <SingleBars data={a.monthBars} x="month" y="amount" fmt={won} tickFmt={shortWon} highlight={monthLabel(month)} refLine={budget ? { value: budget, label: '예산' } : undefined} />
          <TableView head={['월', '지출']} rows={a.monthBars.map((b) => [b.month, won(b.amount)])} />
        </section>
        <section className="card">
          <h2>카테고리</h2>
          <p className="card-sub">누르면 아래 목록이 그 카테고리만 보여요</p>
          {a.byCat.length === 0 ? <p className="sub">내역 없음</p> : (
            <RankBars
              items={a.byCat.map((c) => ({ name: c.category, value: c.amount }))}
              fmt={won}
              onClick={(n) => setCatFilter(n.startsWith('기타 ') ? null : n)}
            />
          )}
        </section>
      </div>

      <div className="grid two" style={{ marginBottom: 12 }}>
        <section className="card">
          <h2>언제 돈을 쓰나</h2>
          <p className="card-sub">요일 × 시간대별 지출 (진할수록 많이)</p>
          {a.timed ? (
            <>
              <Heatmap grid={a.grid} rowLabels={WEEKDAYS} fmt={won} />
              <TableView head={['요일', '가장 많이 쓴 시간', '합계']} rows={a.grid.map((row, i) => {
                const max = Math.max(...row);
                return [WEEKDAYS[i], max > 0 ? `${row.indexOf(max)}시` : '-', won(row.reduce((x, y) => x + y, 0))];
              })} />
            </>
          ) : <p className="sub">이 달 내역에는 결제 시간이 없어요. 시간이 들어 있는 엑셀(승인 내역)을 올리면 보여요.</p>}
        </section>
        <section className="card">
          <h2>정기결제로 보이는 것</h2>
          <p className="card-sub">매달 비슷한 금액이 같은 곳에서 나간 경우</p>
          {a.subs.length === 0 && <p className="sub">아직 찾지 못했어요 (2달 이상 내역이 필요해요)</p>}
          <div className="list">
            {a.subs.map((s) => (
              <div className="list-item" key={s.merchant}>
                <div className="main">
                  <div className="title">{s.merchant}</div>
                  <div className="sub">{s.months}달 연속 · 다음 예상 {new Date(s.nextGuess).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })}</div>
                </div>
                <div className="amount">{won(s.amount)}</div>
              </div>
            ))}
          </div>
          {a.subs.length > 0 && <p className="sub">한 달 합계 {won(a.subs.reduce((x, s) => x + s.amount, 0))}</p>}
        </section>
      </div>

      <TxList txs={a.monthTx} catFilter={catFilter} setCatFilter={setCatFilter} />
    </>
  );
}

function TxList({ txs, catFilter, setCatFilter }: { txs: Tx[]; catFilter: string | null; setCatFilter: (c: string | null) => void }) {
  const { data, updateTransactions, deleteTransactions, showToast } = useStore();
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Tx | null>(null);
  const [bulkCat, setBulkCat] = useState('');

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return txs
      .filter((t) => !catFilter || txCategory(t, data.rules) === catFilter)
      .filter((t) => !s || t.merchant.toLowerCase().includes(s) || t.memo.toLowerCase().includes(s) || t.card.toLowerCase().includes(s))
      .sort((a, b) => (parseDate(b.date)?.getTime() ?? 0) - (parseDate(a.date)?.getTime() ?? 0));
  }, [txs, q, catFilter, data.rules]);

  const allCats = [...CATEGORIES, ...new Set(data.rules.map((r) => r.category).filter((c) => !(CATEGORIES as readonly string[]).includes(c)))];

  async function applyBulk() {
    if (!bulkCat || !selected.size) return;
    try {
      await updateTransactions([...selected].map((id) => ({ id, category: bulkCat })));
      showToast(`${selected.size}건을 ${bulkCat}(으)로 바꿨어요`);
      setSelected(new Set());
    } catch (e) {
      showToast(`저장 실패: ${(e as Error).message}`);
    }
  }

  async function removeSelected() {
    if (!selected.size || !confirm(`선택한 ${selected.size}건을 시트에서 지울까요? 되돌릴 수 없어요.`)) return;
    try {
      await deleteTransactions([...selected]);
      setSelected(new Set());
    } catch (e) {
      showToast(`삭제 실패: ${(e as Error).message}`);
    }
  }

  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <section className="card">
      <div className="row" style={{ marginBottom: 10 }}>
        <h2 style={{ margin: 0 }}>거래 {list.length}건</h2>
        {catFilter && <button className="chip" onClick={() => setCatFilter(null)}>{catFilter} ✕</button>}
        <span className="spacer" />
        <input type="search" placeholder="가맹점·메모 검색" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 240 }} />
      </div>

      {selected.size > 0 && (
        <div className="row notice" style={{ marginBottom: 10 }}>
          <b>{selected.size}건 선택</b>
          <select value={bulkCat} onChange={(e) => setBulkCat(e.target.value)} style={{ width: 'auto' }}>
            <option value="">카테고리 고르기</option>
            {allCats.map((c) => <option key={c}>{c}</option>)}
          </select>
          <button className="btn small primary" disabled={!bulkCat} onClick={() => void applyBulk()}>한꺼번에 바꾸기</button>
          <button className="btn small danger" onClick={() => void removeSelected()}>지우기</button>
          <button className="btn small" onClick={() => setSelected(new Set())}>선택 해제</button>
        </div>
      )}

      {/* 노트북: 표 */}
      <div className="table-wrap hide-mobile">
        <table>
          <thead>
            <tr>
              <th><input type="checkbox" aria-label="모두 선택" checked={list.length > 0 && list.every((t) => selected.has(t.id))} onChange={(e) => setSelected(e.target.checked ? new Set(list.map((t) => t.id)) : new Set())} /></th>
              <th>날짜</th><th>가맹점</th><th>카테고리</th><th>카드</th><th>메모</th><th className="num">금액</th>
            </tr>
          </thead>
          <tbody>
            {list.slice(0, 400).map((t) => {
              const cat = txCategory(t, data.rules);
              return (
                <tr key={t.id} className={t.amount < 0 ? 'neg' : ''}>
                  <td><input type="checkbox" checked={selected.has(t.id)} onChange={() => toggle(t.id)} aria-label={`${t.merchant} 선택`} /></td>
                  <td>{t.date.slice(0, 16).replace('T', ' ')}</td>
                  <td className="merchant">{t.merchant}</td>
                  <td><button className={`chip${cat === UNCATEGORIZED ? ' uncat' : ''}`} onClick={() => setEditing(t)}>{cat}{t.category ? '' : ' ·자동'}</button></td>
                  <td className="sub">{t.card}</td>
                  <td className="sub">{t.memo}</td>
                  <td className="num">{won(t.amount)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* 폰: 목록 */}
      <div className="list hide-desktop">
        {list.slice(0, 200).map((t) => {
          const cat = txCategory(t, data.rules);
          return (
            <div className="list-item" key={t.id} onClick={() => setEditing(t)} style={{ cursor: 'pointer' }}>
              <div className="main">
                <div className="title">{t.merchant}</div>
                <div className="sub">{t.date.slice(5, 16).replace('T', ' ')} · <span className={`chip${cat === UNCATEGORIZED ? ' uncat' : ''}`}>{cat}</span>{t.memo ? ` · ${t.memo}` : ''}</div>
              </div>
              <div className="amount" style={{ color: t.amount < 0 ? 'var(--good-text)' : undefined }}>{won(t.amount)}</div>
            </div>
          );
        })}
      </div>
      {list.length > 400 && <p className="sub">앞의 400건만 보여요. 검색으로 좁혀 보세요.</p>}

      {editing && <EditTx tx={editing} cats={allCats} onClose={() => setEditing(null)} />}
    </section>
  );
}

function EditTx({ tx, cats, onClose }: { tx: Tx; cats: string[]; onClose: () => void }) {
  const { data, updateTransactions, showToast } = useStore();
  const [cat, setCat] = useState(txCategory(tx, data.rules));
  const [memo, setMemo] = useState(tx.memo);
  const keyword = ruleKeywordFor(tx.merchant);
  const [learn, setLearn] = useState(true);
  const sameShop = data.transactions.filter((t) => t.id !== tx.id && !t.category && t.merchant.includes(keyword));

  async function save() {
    try {
      const updates = [{ id: tx.id, category: cat, memo }];
      await updateTransactions(updates, learn && cat !== UNCATEGORIZED ? [{ keyword, category: cat }] : undefined);
      showToast(learn ? `"${keyword}"은(는) 앞으로 ${cat}(으)로 분류해요` : '저장했어요');
      onClose();
    } catch (e) {
      showToast(`저장 실패: ${(e as Error).message}`);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="거래 고치기" onClick={onClose} className="sheet-backdrop">
      <div className="card sheet" onClick={(e) => e.stopPropagation()}>
        <h2>{tx.merchant}</h2>
        <p className="card-sub">{tx.date.slice(0, 16).replace('T', ' ')} · {won(tx.amount)} · {tx.card}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
          {cats.map((c) => (
            <button key={c} className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}
              style={{ padding: '6px 12px', fontSize: 13.5, background: cat === c ? 'var(--accent)' : undefined, color: cat === c ? '#fff' : undefined }}>
              {c}
            </button>
          ))}
        </div>
        <label className="field" style={{ marginBottom: 10 }}><span>메모</span>
          <input type="text" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="예: 동아리 회식 (N빵 받을 것)" />
        </label>
        <label className="sub" style={{ marginBottom: 14, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          <input type="checkbox" checked={learn} onChange={(e) => setLearn(e.target.checked)} />
          "{keyword}"이 들어간 가게는 앞으로도 이 카테고리로 분류{sameShop.length ? ` (자동 분류된 ${sameShop.length}건도 같이 바뀜)` : ''}
        </label>
        <div className="row">
          <button className="btn primary" onClick={() => void save()}>저장</button>
          <button className="btn" onClick={onClose}>취소</button>
        </div>
      </div>
    </div>
  );
}
