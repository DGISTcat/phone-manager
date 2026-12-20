import type { AppData, Tx, UsageEvent } from './types';
import { DEFAULT_SETTINGS } from './types';
import { addDays, localStamp, startOfDay } from './dates';

/** 둘러보기용 가짜 데이터 (실제 기록 아님). 같은 seed면 항상 같은 값 */
export function makeDemoData(today = new Date(), seed = 7): AppData {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];

  const apps: { name: string; perDay: number; avgMin: number; hours: number[] }[] = [
    { name: 'Instagram', perDay: 14, avgMin: 4, hours: [8, 12, 13, 18, 21, 22, 23] },
    { name: 'YouTube', perDay: 5, avgMin: 14, hours: [19, 20, 21, 22, 23, 0] },
    { name: '카카오톡', perDay: 20, avgMin: 1.5, hours: [9, 10, 12, 15, 17, 19, 21] },
    { name: '브롤스타즈', perDay: 3, avgMin: 18, hours: [16, 20, 22, 23] },
    { name: 'X', perDay: 4, avgMin: 5, hours: [8, 13, 23] },
  ];
  const usage: UsageEvent[] = [];
  const day0 = startOfDay(today);
  for (let d = 13; d >= 0; d--) {
    const day = addDays(day0, -d);
    for (const a of apps) {
      const n = Math.max(0, Math.round(a.perDay * (0.6 + rnd() * 0.8)));
      for (let i = 0; i < n; i++) {
        const start = new Date(day.getTime() + pick(a.hours) * 3600000 + rnd() * 3600000);
        if (start.getTime() > today.getTime()) continue;
        const end = new Date(Math.min(start.getTime() + a.avgMin * (0.3 + rnd() * 1.4) * 60000, today.getTime()));
        usage.push({ ts: start.toISOString(), app: a.name, event: 'open' });
        if (rnd() > 0.04) usage.push({ ts: end.toISOString(), app: a.name, event: 'close' });
      }
    }
  }

  const shops: [string, number, number, number[]][] = [
    ['스타벅스 신촌점', 4800, 3, [9, 14]],
    ['메가MGC커피 학교앞', 2000, 4, [10, 13]],
    ['배달의민족', 21000, 2, [19, 21]],
    ['GS25 기숙사점', 4500, 5, [0, 23, 15]],
    ['학생식당', 5500, 5, [12]],
    ['카카오T 택시', 9800, 1, [23]],
    ['쿠팡', 27000, 1.5, [22]],
    ['올리브영 신촌', 18000, 0.7, [17]],
    ['티머니 교통', 1550, 8, [8, 18]],
    ['CGV 신촌', 15000, 0.4, [20]],
  ];
  const transactions: Tx[] = [];
  let id = 0;
  const add = (date: Date, merchant: string, amount: number) => {
    transactions.push({ id: `demo${id++}`, date: localStamp(date), merchant, amount, card: '체크카드', category: '', memo: '', source: 'demo' });
  };
  for (let d = 89; d >= 0; d--) {
    const day = addDays(day0, -d);
    for (const [name, base, perWeek, hours] of shops) {
      if (rnd() < perWeek / 7) {
        const t = new Date(day.getTime() + pick(hours) * 3600000 + Math.floor(rnd() * 60) * 60000);
        if (t > today) continue;
        add(t, name, Math.round((base * (0.8 + rnd() * 0.5)) / 100) * 100);
      }
    }
  }
  for (let m = 2; m >= 0; m--) {
    const subs: [string, number, number][] = [['NETFLIX.COM', 13500, 5], ['YOUTUBE PREMIUM', 14900, 12], ['SKT 통신요금', 55000, 25]];
    for (const [name, amt, dom] of subs) {
      const t = new Date(today.getFullYear(), today.getMonth() - m, dom, 9, 0);
      if (t <= today) add(t, name, amt);
    }
  }
  // 취소 1건
  const refundable = transactions.filter((x) => x.merchant === '쿠팡');
  if (refundable.length) {
    const t = refundable[refundable.length - 1];
    add(today, t.merchant + ' (취소)', -t.amount);
  }

  return {
    usage,
    transactions,
    rules: [],
    settings: { ...DEFAULT_SETTINGS, monthlyBudget: 600000, goals: { Instagram: 40, 브롤스타즈: 30 } },
  };
}
