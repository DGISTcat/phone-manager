import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import * as cptable from 'xlsx/dist/cpexcel.full.mjs';
import { buildSessions, groupOf, minutesByDayApp, minutesByHour, MISSING_CLOSE_MIN } from './sessions';
import { categorize, detectSubscriptions, ruleKeywordFor, totalsByCategory } from './finance';
import { parseDate } from './dates';
import { ensureCodepages, findHeaderRow, gridToRows, guessMapping, maskCard, parseAmount, readFileToGrid } from '../import/parse';
import { makeDemoData } from './demo';
import { normalizeUrl } from '../pages/SettingsPage';
import type { Tx, UsageEvent } from './types';

const T = (s: string) => new Date(s).toISOString();

describe('사용 세션', () => {
  it('열림-닫힘을 세션으로 묶는다', () => {
    const ev: UsageEvent[] = [
      { ts: T('2026-12-10T10:00:00'), app: 'Instagram', event: 'open' },
      { ts: T('2026-12-10T10:12:00'), app: 'Instagram', event: 'close' },
    ];
    const s = buildSessions(ev, new Date('2026-12-11').getTime());
    expect(s).toHaveLength(1);
    expect((s[0].end - s[0].start) / 60000).toBe(12);
    expect(s[0].estimated).toBe(false);
  });

  it('닫힘이 빠지면 5분으로 추정하고, 열림 없는 닫힘은 무시한다', () => {
    const ev: UsageEvent[] = [
      { ts: T('2026-12-10T10:00:00'), app: 'A', event: 'open' },
      { ts: T('2026-12-10T11:00:00'), app: 'A', event: 'open' },
      { ts: T('2026-12-10T11:02:00'), app: 'A', event: 'close' },
      { ts: T('2026-12-10T12:00:00'), app: 'A', event: 'close' },
    ];
    const s = buildSessions(ev, new Date('2026-12-11').getTime());
    expect(s.map((x) => (x.end - x.start) / 60000)).toEqual([MISSING_CLOSE_MIN, 2]);
    expect(s[0].estimated).toBe(true);
  });

  it('자정을 넘긴 세션은 날짜별로 나눈다', () => {
    const ev: UsageEvent[] = [
      { ts: T('2026-12-10T23:50:00'), app: 'YouTube', event: 'open' },
      { ts: T('2026-12-11T00:20:00'), app: 'YouTube', event: 'close' },
    ];
    const m = minutesByDayApp(buildSessions(ev));
    expect(Math.round(m.get('2026-12-10')!.get('YouTube')!)).toBe(10);
    expect(Math.round(m.get('2026-12-11')!.get('YouTube')!)).toBe(20);
    const hours = minutesByHour(buildSessions(ev), 0, Date.now());
    expect(Math.round(hours[23])).toBe(10);
    expect(Math.round(hours[0])).toBe(20);
  });

  it('3시간이 넘는 세션은 3시간으로 자른다', () => {
    const ev: UsageEvent[] = [
      { ts: T('2026-12-10T08:00:00'), app: 'A', event: 'open' },
      { ts: T('2026-12-10T20:00:00'), app: 'A', event: 'close' },
    ];
    const s = buildSessions(ev);
    expect((s[0].end - s[0].start) / 60000).toBe(180);
  });

  it('앱 이름으로 그룹을 추측하고, 설정이 있으면 설정을 따른다', () => {
    expect(groupOf('Instagram', {})).toBe('SNS');
    expect(groupOf('YouTube', {})).toBe('영상');
    expect(groupOf('브롤스타즈', {})).toBe('게임');
    expect(groupOf('X', {})).toBe('SNS');
    expect(groupOf('Xcode', {})).toBe('기타');
    expect(groupOf('YouTube', { YouTube: '기타' })).toBe('기타');
  });
});

describe('가계부', () => {
  it('가맹점을 분류한다 (긴 키워드 우선, 짧은 영문은 단어 단위)', () => {
    expect(categorize('스타벅스 신촌점', [])).toBe('카페·간식');
    expect(categorize('GOOGLE PLAY 결제', [])).toBe('게임');
    expect(categorize('CU 신촌점', [])).toBe('편의점');
    expect(categorize('CUBE 엔터', [])).toBe('미분류');
    expect(categorize('코레일 KTX', [])).toBe('교통');
    expect(categorize('스타벅스 신촌점', [{ keyword: '스타벅스', category: '식비' }])).toBe('식비');
  });

  it('규칙 키워드는 지점명을 뺀 첫 단어', () => {
    expect(ruleKeywordFor('메가MGC커피 신촌점')).toBe('메가MGC커피');
    expect(ruleKeywordFor('(주)우아한형제들')).toBe('우아한형제들');
  });

  it('정기결제를 찾는다', () => {
    const tx = (date: string, merchant: string, amount: number): Tx => ({ id: date + merchant, date, merchant, amount, card: '', category: '', memo: '' });
    const subs = detectSubscriptions([
      tx('2026-10-05 09:00', 'NETFLIX.COM', 13500),
      tx('2026-11-05 09:00', 'NETFLIX.COM', 13500),
      tx('2026-12-05 09:00', 'NETFLIX.COM', 13500),
      tx('2026-11-03 12:00', '스타벅스', 4800),
      tx('2026-11-20 12:00', '스타벅스', 4800),
    ]);
    expect(subs.map((s) => [s.merchant, s.months])).toEqual([['NETFLIX.COM', 3]]);
  });

  it('카테고리 합계에서 취소는 빠진다', () => {
    const t = (amount: number): Tx => ({ id: String(amount), date: '2026-12-01', merchant: '쿠팡', amount, card: '', category: '', memo: '' });
    expect(totalsByCategory([t(30000), t(-10000)], [])).toEqual([{ category: '쇼핑', amount: 20000, count: 1 }]);
  });
});

describe('엑셀 가져오기', () => {
  it('금액·날짜를 읽는다', () => {
    expect(parseAmount('12,300원')).toBe(12300);
    expect(parseAmount('-5,000')).toBe(-5000);
    expect(parseAmount('(5,000)')).toBe(-5000);
    expect(parseAmount('₩1,234')).toBe(1234);
    expect(parseAmount('')).toBeNull();
    expect(parseDate('2026.12.01 13:22')?.getHours()).toBe(13);
    expect(parseDate('2026-12-01')?.getDate()).toBe(1);
    expect(parseDate('2026년 12월 1일')?.getMonth()).toBe(11);
  });

  it('카드번호는 끝 4자리만 남긴다', () => {
    expect(maskCard('1234-5678-****-9012')).toBe('…9012');
    expect(maskCard('본인 1234-56**-****-9012')).toBe('본인 …9012');
    expect(maskCard('신한 체크')).toBe('신한 체크');
  });

  it('제목 줄이 있는 카드사 형식: 머리글 찾기 → 매핑 → 취소·합계 처리', () => {
    const grid = [
      ['○○카드 이용내역'],
      ['조회기간', '2026.11.01 ~ 2026.11.30'],
      ['이용일자', '이용시간', '카드번호', '가맹점명', '이용금액', '해외이용 현지금액', '승인구분'],
      ['2026.11.02', '12:31', '1234-****-****-5678', '스타벅스 신촌점', '4,800', '', '승인'],
      ['2026.11.02', '12:31', '1234-****-****-5678', '스타벅스 신촌점', '4,800', '', '승인'],
      ['2026.11.05', '09:10', '1234-****-****-5678', 'AMAZON.COM', '25,400', 'USD 18.20', '승인'],
      ['2026.11.06', '18:00', '1234-****-****-5678', '쿠팡', '30,000', '', '취소'],
      ['합계', '', '', '', '64,000', '', ''],
    ];
    const h = findHeaderRow(grid);
    expect(h).toBe(2);
    const map = guessMapping(grid[h]);
    expect(map).toMatchObject({ date: 0, time: 1, merchant: 3, amount: 4, status: 6, card: -1 });
    const { rows, errors } = gridToRows(grid, h, map, '신한 체크');
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({ date: '2026-11-02 12:31', amount: 4800, seq: 0, card: '신한 체크' });
    expect(rows[1].seq).toBe(1); // 같은 시각 같은 결제 2건은 순번으로 구분
    expect(rows[3].amount).toBe(-30000);
    expect(rows.reduce((a, r) => a + r.amount, 0)).toBe(4800 + 4800 + 25400 - 30000);
  });

  it('SheetJS로 만든 진짜 xlsx와 EUC-KR CSV를 읽는다', async () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ['거래일시', '적요', '출금액', '입금액', '잔액'],
      [new Date(2026, 10, 3, 8, 15), '배달의민족', 21000, '', 100000],
      [new Date(2026, 10, 4, 19, 40), 'GS25 기숙사점', 4500, '', 95500],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '내역');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const grid = await readFileToGrid(new File([buf], 'bank.xlsx'));
    const h = findHeaderRow(grid);
    const map = guessMapping(grid[h]);
    expect(map.amount).toBe(2); // 출금액 (잔액·입금 아님)
    const { rows } = gridToRows(grid, h, map);
    expect(rows.map((r) => [r.date, r.merchant, r.amount])).toEqual([
      ['2026-11-03 08:15', '배달의민족', 21000],
      ['2026-11-04 19:40', 'GS25 기숙사점', 4500],
    ]);

    // EUC-KR CSV (카드사에서 흔함)
    const csv = '이용일,가맹점,이용금액\n2026-11-07,한솥도시락,5900\n';
    await ensureCodepages();
    const eucKr = encodeEucKr(csv);
    expect(eucKr.length).toBeLessThan(new TextEncoder().encode(csv).length); // 정말 CP949(한글 2바이트)인지
    const g2 = await readFileToGrid(new File([eucKr], 'card.csv'));
    expect(g2[1]).toEqual(['2026-11-07', '한솥도시락', '5900']);
  });
});

describe('둘러보기 데이터', () => {
  it('같은 날짜면 항상 같은 가짜 데이터를 만든다', () => {
    const d = new Date(2026, 11, 20, 15, 0);
    const a = makeDemoData(d);
    const b = makeDemoData(d);
    expect(a.transactions.length).toBeGreaterThan(50);
    expect(a.usage.length).toBeGreaterThan(100);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

/** 테스트용: cpexcel 표로 CP949(EUC-KR) 인코딩 */
function encodeEucKr(s: string): Uint8Array<ArrayBuffer> {
  const bytes = cptable.utils.encode(949, s, 'arr') as number[];
  return new Uint8Array(bytes);
}

describe('웹 앱 주소 정리', () => {
  const ok = 'https://script.google.com/macros/s/AKfy_cb-1/exec';
  it('공백·계정 번호·뒤에 붙은 값을 지운다', () => {
    expect(normalizeUrl(` ${ok}\n`)).toBe(ok);
    expect(normalizeUrl('https://script.google.com/macros/u/1/s/AKfy_cb-1/exec')).toBe(ok);
    expect(normalizeUrl(`${ok}?usp=sharing`)).toBe(ok);
    expect(normalizeUrl(`${ok}/`)).toBe(ok);
  });
});
