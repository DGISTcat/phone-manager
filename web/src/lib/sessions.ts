import type { AppGroup, UsageEvent } from './types';
import { dayKey, parseDate } from './dates';

/** 닫힘 기록이 없을 때 쓴 것으로 칠 시간, 한 세션 최대 길이 (Apps Script와 같은 값) */
export const MISSING_CLOSE_MIN = 5;
export const MAX_SESSION_MIN = 180;

export type Session = {
  app: string;
  start: number; // ms
  end: number; // ms
  estimated: boolean; // 닫힘 기록이 없어 추정한 세션
};

/** 열림/닫힘 이벤트를 앱별 세션으로 묶는다 */
export function buildSessions(events: UsageEvent[], now = Date.now()): Session[] {
  const byApp = new Map<string, { t: number; event: 'open' | 'close' }[]>();
  for (const e of events) {
    const t = parseDate(e.ts)?.getTime();
    if (t === undefined || !e.app) continue;
    const list = byApp.get(e.app) ?? [];
    list.push({ t, event: e.event });
    byApp.set(e.app, list);
  }
  const out: Session[] = [];
  for (const [app, list] of byApp) {
    list.sort((a, b) => a.t - b.t);
    let openAt: number | null = null;
    const push = (start: number, end: number, estimated: boolean) => {
      const capped = Math.min(end, start + MAX_SESSION_MIN * 60000);
      if (capped > start) out.push({ app, start, end: capped, estimated });
    };
    for (const ev of list) {
      if (ev.event === 'open') {
        if (openAt !== null) push(openAt, Math.min(ev.t, openAt + MISSING_CLOSE_MIN * 60000), true);
        openAt = ev.t;
      } else if (openAt !== null) {
        push(openAt, ev.t, false);
        openAt = null;
      }
      // 열림 없이 온 닫힘은 무시
    }
    if (openAt !== null) push(openAt, Math.min(now, openAt + MISSING_CLOSE_MIN * 60000), true);
  }
  return out.sort((a, b) => a.start - b.start);
}

/** 세션을 자정 기준으로 나눠 날짜별·앱별 분을 낸다 */
export function minutesByDayApp(sessions: Session[]): Map<string, Map<string, number>> {
  const res = new Map<string, Map<string, number>>();
  for (const s of sessions) {
    let a = s.start;
    while (a < s.end) {
      const d = new Date(a);
      const nextMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
      const z = Math.min(s.end, nextMidnight);
      const key = dayKey(d);
      const m = res.get(key) ?? new Map<string, number>();
      m.set(s.app, (m.get(s.app) ?? 0) + (z - a) / 60000);
      res.set(key, m);
      a = z;
    }
  }
  return res;
}

/** 날짜별·앱별 연 횟수 */
export function opensByDayApp(events: UsageEvent[]): Map<string, Map<string, number>> {
  const res = new Map<string, Map<string, number>>();
  for (const e of events) {
    if (e.event !== 'open') continue;
    const d = parseDate(e.ts);
    if (!d) continue;
    const key = dayKey(d);
    const m = res.get(key) ?? new Map<string, number>();
    m.set(e.app, (m.get(e.app) ?? 0) + 1);
    res.set(key, m);
  }
  return res;
}

/** 시간대(0~23시)별 사용 분 — 세션을 시 경계로 나눈다 */
export function minutesByHour(sessions: Session[], from: number, to: number): number[] {
  const hours = new Array(24).fill(0);
  for (const s of sessions) {
    let a = Math.max(s.start, from);
    const end = Math.min(s.end, to);
    while (a < end) {
      const d = new Date(a);
      const nextHour = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime();
      const z = Math.min(end, nextHour);
      hours[d.getHours()] += (z - a) / 60000;
      a = z;
    }
  }
  return hours;
}

const SNS = ['instagram', '인스타', 'facebook', '페이스북', 'x', 'twitter', '트위터', 'threads', '스레드', 'tiktok', '틱톡', 'kakaotalk', '카카오톡', 'discord', '디스코드', 'reddit', 'band', '밴드', 'snapchat', 'everytime', '에브리타임'];
const VIDEO = ['youtube', '유튜브', 'netflix', '넷플릭스', 'tving', '티빙', 'wavve', '웨이브', 'coupang play', '쿠팡플레이', 'disney', '디즈니', 'twitch', '트위치', 'chzzk', '치지직', 'afreeca', 'soop', '숲', 'watcha', '왓챠'];
const GAME = ['game', '게임', 'brawl', '브롤', 'clash', '클래시', 'pubg', '배그', 'lol', '롤', 'genshin', '원신', 'roblox', '로블록스', 'minecraft', '마인크래프트', 'maple', '메이플', '쿠키런', 'cookie', '피파', 'fc ', 'fc온라인', 'valorant', '발로란트', '붕괴', '니케', 'nikke', '블루 아카이브', 'blue archive'];

/** 설정에 그룹이 없으면 이름으로 추측 */
export function groupOf(app: string, groups: Record<string, AppGroup>): AppGroup {
  if (groups[app]) return groups[app];
  const n = app.toLowerCase();
  // 'x' 같은 짧은 영문 이름은 정확히 같을 때만 (Xcode 오분류 방지)
  const has = (list: string[]) => list.some((k) => (/^[a-z]{1,2}$/.test(k) ? n === k : n.includes(k)));
  if (has(SNS)) return 'SNS';
  if (has(VIDEO)) return '영상';
  if (has(GAME)) return '게임';
  return '기타';
}
