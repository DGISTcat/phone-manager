import type { Rule, Tx } from './types';
import { monthKey, parseDate } from './dates';

export const CATEGORIES = ['식비', '카페·간식', '배달', '편의점', '교통', '쇼핑', '구독', '통신', '문화·여가', '게임', '교육', '의료', '생활', '이체·기타'] as const;
export const UNCATEGORIZED = '미분류';

/** 기본 규칙 — 내가 고친 규칙(rules)이 항상 먼저 적용된다 */
export const DEFAULT_RULES: Rule[] = [
  ...['배달의민족', '배민', '요기요', '쿠팡이츠', '땡겨요'].map((k) => ({ keyword: k, category: '배달' })),
  ...['스타벅스', '투썸', '이디야', '메가커피', '메가엠지씨', '컴포즈', '빽다방', '폴바셋', '할리스', '커피', '카페', '배스킨', '파리바게뜨', '뚜레쥬르', '설빙'].map((k) => ({ keyword: k, category: '카페·간식' })),
  ...['GS25', '지에스25', 'CU', '씨유', '세븐일레븐', '코리아세븐', '이마트24', '미니스톱'].map((k) => ({ keyword: k, category: '편의점' })),
  ...['교통', '지하철', '버스', '티머니', '카카오T', '카카오모빌리티', '택시', '코레일', 'KTX', 'SRT', '주유', '고속버스'].map((k) => ({ keyword: k, category: '교통' })),
  ...['넷플릭스', 'NETFLIX', '유튜브', 'YOUTUBE', 'GOOGLE', '스포티파이', 'SPOTIFY', '멜론', '디즈니', '티빙', '왓챠', '쿠팡와우', 'APPLE.COM/BILL', 'ICLOUD', '애플', 'CHATGPT', 'OPENAI', 'ANTHROPIC', 'CLAUDE', '네이버플러스'].map((k) => ({ keyword: k, category: '구독' })),
  ...['SKT', 'SK텔레콤', 'KT', 'LG유플러스', 'LGU+', '알뜰폰'].map((k) => ({ keyword: k, category: '통신' })),
  ...['쿠팡', '무신사', '네이버페이', '11번가', 'G마켓', '지마켓', '옥션', '에이블리', '지그재그', '올리브영', '다이소', '이마트', '홈플러스', '롯데마트', '알리익스프레스', 'ALIEXPRESS', 'TEMU', 'AMAZON'].map((k) => ({ keyword: k, category: '쇼핑' })),
  ...['CGV', '메가박스', '롯데시네마', '인터파크', '예스24', '교보문고', '알라딘', 'PC방', '노래'].map((k) => ({ keyword: k, category: '문화·여가' })),
  ...['STEAM', '스팀', '넥슨', 'NEXON', '넷마블', '엔씨', 'NCSOFT', '라이엇', 'RIOT', '플레이스테이션', 'PLAYSTATION', 'NINTENDO', '닌텐도', 'GOOGLE PLAY'].map((k) => ({ keyword: k, category: '게임' })),
  ...['약국', '병원', '의원', '치과', '한의원'].map((k) => ({ keyword: k, category: '의료' })),
  ...['학원', '서점', '인강', '클래스101', '인프런', '등록금'].map((k) => ({ keyword: k, category: '교육' })),
  ...['식당', '김밥', '국밥', '맥도날드', '버거킹', '롯데리아', '맘스터치', 'KFC', '서브웨이', '한솥', '본죽', '치킨', '피자', '분식', '푸드', '학생식당', '식권'].map((k) => ({ keyword: k, category: '식비' })),
];

/** 가맹점 이름으로 카테고리를 찾는다. 긴 키워드가 먼저 이긴다 (예: GOOGLE PLAY > GOOGLE) */
export function categorize(merchant: string, rules: Rule[]): string {
  const upper = merchant.toUpperCase();
  const m = upper.replace(/\s+/g, '');
  const matches = (k: string) => {
    // 'CU', 'KT' 같은 짧은 영문은 단어로 떨어져 있을 때만 (CUBE, KTX 오분류 방지)
    if (/^[A-Z0-9+]{1,3}$/.test(k)) return new RegExp(`(^|[^A-Z])${k.replace('+', '\\+')}([^A-Z]|$)`).test(upper);
    return m.includes(k);
  };
  const find = (list: Rule[]) => {
    let best: Rule | null = null;
    for (const r of list) {
      const k = r.keyword.toUpperCase().replace(/\s+/g, '');
      if (k && matches(k) && (!best || k.length > best.keyword.replace(/\s+/g, '').length)) best = r;
    }
    return best?.category;
  };
  return find(rules) ?? find(DEFAULT_RULES) ?? UNCATEGORIZED;
}

/** 내가 카테고리를 고치면 그 가맹점 이름을 규칙으로 저장할 키워드 (지점명 앞부분) */
export function ruleKeywordFor(merchant: string): string {
  const cleaned = merchant.replace(/\(.*?\)|\[.*?\]/g, ' ').trim();
  const first = cleaned.split(/\s+/)[0] ?? cleaned;
  return first.length >= 2 ? first : cleaned;
}

export const txCategory = (t: Tx, rules: Rule[]) => t.category || categorize(t.merchant, rules);

export function txInMonth(txs: Tx[], month: string): Tx[] {
  return txs.filter((t) => {
    const d = parseDate(t.date);
    return d && monthKey(d) === month;
  });
}

export const sum = (txs: Tx[]) => txs.reduce((a, t) => a + t.amount, 0);

export function totalsByMonth(txs: Tx[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of txs) {
    const d = parseDate(t.date);
    if (!d) continue;
    const k = monthKey(d);
    m.set(k, (m.get(k) ?? 0) + t.amount);
  }
  return m;
}

export function totalsByCategory(txs: Tx[], rules: Rule[]): { category: string; amount: number; count: number }[] {
  const m = new Map<string, { amount: number; count: number }>();
  for (const t of txs) {
    const c = txCategory(t, rules);
    const cur = m.get(c) ?? { amount: 0, count: 0 };
    cur.amount += t.amount;
    if (t.amount > 0) cur.count++;
    m.set(c, cur);
  }
  return [...m.entries()].map(([category, v]) => ({ category, ...v })).filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount);
}

/** 요일(0=일)×시(0~23) 지출 합. 시간 정보가 없는 거래(00:00)는 제외 */
export function weekdayHourGrid(txs: Tx[]): number[][] {
  const grid = Array.from({ length: 7 }, () => new Array(24).fill(0));
  for (const t of txs) {
    const d = parseDate(t.date);
    if (!d || t.amount <= 0) continue;
    if (d.getHours() === 0 && d.getMinutes() === 0) continue;
    grid[d.getDay()][d.getHours()] += t.amount;
  }
  return grid;
}

export function hasTimeInfo(txs: Tx[]): boolean {
  return txs.some((t) => {
    const d = parseDate(t.date);
    return d && (d.getHours() !== 0 || d.getMinutes() !== 0);
  });
}

export type Subscription = { merchant: string; amount: number; months: number; lastDate: string; nextGuess: string };

/** 같은 가맹점에서 비슷한 금액(±10%)이 2달 이상, 매달 25~35일 간격으로 나가면 정기결제로 본다 */
export function detectSubscriptions(txs: Tx[]): Subscription[] {
  const byMerchant = new Map<string, { d: Date; amount: number }[]>();
  for (const t of txs) {
    const d = parseDate(t.date);
    if (!d || t.amount <= 0) continue;
    const key = t.merchant.trim();
    const list = byMerchant.get(key) ?? [];
    list.push({ d, amount: t.amount });
    byMerchant.set(key, list);
  }
  const out: Subscription[] = [];
  for (const [merchant, list] of byMerchant) {
    if (list.length < 2) continue;
    list.sort((a, b) => a.d.getTime() - b.d.getTime());
    const last = list[list.length - 1];
    let run = 1;
    for (let i = list.length - 1; i > 0; i--) {
      const gap = (list[i].d.getTime() - list[i - 1].d.getTime()) / 86400000;
      const similar = Math.abs(list[i].amount - list[i - 1].amount) <= list[i].amount * 0.1;
      if (gap >= 25 && gap <= 35 && similar) run++;
      else break;
    }
    if (run >= 2) {
      const next = new Date(last.d);
      next.setMonth(next.getMonth() + 1);
      out.push({ merchant, amount: last.amount, months: run, lastDate: last.d.toISOString(), nextGuess: next.toISOString() });
    }
  }
  return out.sort((a, b) => b.amount - a.amount);
}
