import * as XLSX from 'xlsx';
import type { ColumnMapping, ImportPreset } from '../lib/types';
import { localStamp, parseDate } from '../lib/dates';

export type Grid = string[][];

/** xlsx / xls / csv / (카드사가 흔히 주는) html 표 형식 xls → 문자열 2차원 배열 */
let cptableLoaded = false;
/** 옛 .xls(EUC-KR) 한글을 읽으려면 코드페이지 표가 필요하다. 처음 한 번만 불러온다 */
export async function ensureCodepages() {
  if (cptableLoaded) return;
  const cptable = await import('xlsx/dist/cpexcel.full.mjs');
  XLSX.set_cptable(cptable);
  cptableLoaded = true;
}

export async function readFileToGrid(file: File): Promise<Grid> {
  await ensureCodepages();
  const buf = await file.arrayBuffer();
  let wb: XLSX.WorkBook;
  if (/\.csv$/i.test(file.name)) {
    // 카드사 CSV는 EUC-KR(CP949)인 경우가 많다
    const utf8 = new TextDecoder('utf-8').decode(buf);
    const text = utf8.includes('\uFFFD') ? new TextDecoder('euc-kr').decode(buf) : utf8;
    wb = XLSX.read(text, { type: 'string', raw: true });
  } else {
    wb = XLSX.read(buf, { type: 'array', cellDates: true, codepage: 949 });
  }
  // 행이 가장 많은 시트를 쓴다
  let best: Grid = [];
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: '' });
    const grid = rows.map((r) => r.map(cellToString));
    if (grid.length > best.length) best = grid;
  }
  return best.filter((r) => r.some((c) => c.trim() !== ''));
}

function cellToString(v: unknown): string {
  if (v instanceof Date) return localStamp(v);
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

const HEADER_HINTS = {
  date: ['이용일', '거래일', '승인일', '사용일', '일자', '날짜', '거래일시', '이용일시', '승인일시', 'date'],
  time: ['시간', '승인시각', '이용시간', 'time'],
  merchant: ['가맹점', '이용처', '사용처', '상호', '내용', '적요', '거래처', 'merchant', '기재내용'],
  amount: ['이용금액', '승인금액', '결제금액', '금액', '출금', '원화', 'amount', '사용금액', '거래금액'],
  status: ['상태', '구분', '취소', '승인구분', '결제구분'],
  card: ['카드명', '카드구분', '카드'],
};

/** 위쪽 30줄 중 헤더 단어가 가장 많은 줄을 헤더로 본다 */
export function findHeaderRow(grid: Grid): number {
  let best = 0;
  let bestScore = -1;
  const all = Object.values(HEADER_HINTS).flat();
  grid.slice(0, 30).forEach((row, i) => {
    const score = row.filter((c) => all.some((h) => c.replace(/\s/g, '').toLowerCase().includes(h))).length;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

export const signatureOf = (header: string[]) => header.map((h) => h.replace(/\s/g, '')).join('|');

/** 헤더 이름으로 열 매핑을 추측한다 */
export function guessMapping(header: string[]): ColumnMapping {
  const norm = header.map((h) => h.replace(/\s/g, '').toLowerCase());
  const used = new Set<number>();
  const pick = (hints: string[], avoid: string[] = []) => {
    for (const hint of hints) {
      const i = norm.findIndex((h, idx) => !used.has(idx) && h.includes(hint) && !avoid.some((a) => h.includes(a)));
      if (i >= 0) {
        used.add(i);
        return i;
      }
    }
    return -1;
  };
  const date = pick(HEADER_HINTS.date);
  const merchant = pick(HEADER_HINTS.merchant);
  // 해외 결제는 '원화' 금액을 우선, 수수료·포인트·잔액 열은 피한다
  const amount = pick(['원화', ...HEADER_HINTS.amount], ['수수료', '포인트', '잔액', '외화', '현지', '할인', '적립', '입금']);
  const time = pick(HEADER_HINTS.time);
  const status = pick(HEADER_HINTS.status);
  const card = pick(HEADER_HINTS.card, ['카드사', '번호']);
  return { date, time, merchant, amount, status, card };
}

export function findPreset(header: string[], presets: ImportPreset[]): ImportPreset | undefined {
  const sig = signatureOf(header);
  return presets.find((p) => p.signature === sig);
}

/** '12,300원', '-5,000', '(5,000)', '₩12,300' → 숫자 */
export function parseAmount(s: string): number | null {
  if (!s) return null;
  const neg = /^\(.*\)$/.test(s.trim()) || /^-/.test(s.trim()) || /△|▲/.test(s);
  const digits = s.replace(/[^\d.]/g, '');
  if (!digits) return null;
  const n = Number(digits);
  if (isNaN(n)) return null;
  return neg ? -n : n;
}

/** 엑셀 날짜 일련번호 (예: 46000) */
function fromExcelSerial(s: string): Date | null {
  if (!/^\d{5}(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  const ms = Math.round((n - 25569) * 86400000);
  const d = new Date(ms);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes());
}

export type ParsedRow = { date: string; merchant: string; amount: number; card: string; seq: number; cancelled: boolean };
export type ParseResult = { rows: ParsedRow[]; errors: { line: number; reason: string }[] };

/** 카드번호처럼 보이면 끝 4자리만 남긴다 */
export function maskCard(v: string): string {
  const digits = v.replace(/[^\d*]/g, '');
  if (digits.length >= 8 && /\d{4}$/.test(digits)) return `${v.replace(/[\d*\-\s]{8,}.*$/, '').trim()} …${digits.slice(-4)}`.trim();
  return v;
}

const CANCEL_WORDS = ['취소', '환불', '반품', '부분취소', 'cancel', 'refund'];

export function gridToRows(grid: Grid, headerRow: number, map: ColumnMapping, defaultCard = ''): ParseResult {
  const rows: ParsedRow[] = [];
  const errors: { line: number; reason: string }[] = [];
  const seen = new Map<string, number>();
  for (let i = headerRow + 1; i < grid.length; i++) {
    const r = grid[i];
    const get = (c: number) => (c >= 0 ? (r[c] ?? '').trim() : '');
    const rawDate = get(map.date);
    const rawAmount = get(map.amount);
    if (!rawDate && !rawAmount) continue;
    // 합계·소계 줄은 건너뜀
    if (r.some((c) => /^(합계|소계|총계|total)$/i.test(c.replace(/\s/g, '')))) continue;
    let d = fromExcelSerial(rawDate) ?? parseDate(rawDate);
    if (!d) {
      errors.push({ line: i + 1, reason: `날짜를 읽지 못함: "${rawDate}"` });
      continue;
    }
    const rawTime = get(map.time);
    const tm = rawTime.match(/(\d{1,2}):?(\d{2})/);
    if (tm && d.getHours() === 0 && d.getMinutes() === 0) {
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate(), +tm[1], +tm[2]);
    }
    let amount = parseAmount(rawAmount);
    if (amount === null) {
      errors.push({ line: i + 1, reason: `금액을 읽지 못함: "${rawAmount}"` });
      continue;
    }
    const status = get(map.status).toLowerCase();
    const cancelled = CANCEL_WORDS.some((w) => status.includes(w));
    if (cancelled && amount > 0) amount = -amount;
    const date = localStamp(d);
    const merchant = get(map.merchant);
    const card = maskCard(get(map.card)) || defaultCard;
    // 같은 파일 안에서 날짜·가맹점·금액이 똑같은 결제는 순번으로 구분 (중복 제거에 안 걸리게)
    const key = `${date}|${merchant}|${amount}|${card}`;
    const seq = seen.get(key) ?? 0;
    seen.set(key, seq + 1);
    rows.push({ date, merchant, amount, card, seq, cancelled });
  }
  return { rows, errors };
}
