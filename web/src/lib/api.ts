import type { AppData, Settings } from './types';
import { DEFAULT_SETTINGS, EMPTY_DATA } from './types';

const CONFIG_KEY = 'pm.config';
const CACHE_KEY = 'pm.cache';
const QUEUE_KEY = 'pm.queue';

export type Config = { apiUrl: string; token: string; demo: boolean };

export function loadConfig(): Config {
  try {
    return { apiUrl: '', token: '', demo: false, ...JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}') };
  } catch {
    return { apiUrl: '', token: '', demo: false };
  }
}

export function saveConfig(c: Config) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(c));
}

export const isConfigured = (c: Config) => !!(c.apiUrl && c.token);

export function loadCache(): AppData | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return normalize(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveCache(d: AppData) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(d));
  } catch {
    // 저장 공간이 꽉 차도 앱은 계속 돈다 (다음 동기화 때 서버에서 다시 받음)
  }
}

export function normalize(d: Partial<AppData> | undefined): AppData {
  const settings: Settings = { ...DEFAULT_SETTINGS, ...(d?.settings ?? {}) };
  return {
    ...EMPTY_DATA,
    usage: (d?.usage ?? []).filter((e) => e && e.app && e.ts),
    transactions: (d?.transactions ?? []).map((t) => ({ ...t, amount: Number(t.amount) || 0, merchant: String(t.merchant ?? ''), card: String(t.card ?? ''), category: String(t.category ?? ''), memo: String(t.memo ?? '') })),
    rules: (d?.rules ?? []).filter((r) => r && r.keyword),
    settings,
  };
}

export class ApiError extends Error {}

/** Apps Script 호출. text/plain으로 보내야 CORS 사전 요청이 생기지 않는다 */
export async function call<T = Record<string, unknown>>(cfg: Config, action: string, body: Record<string, unknown> = {}): Promise<T> {
  if (!isConfigured(cfg)) throw new ApiError('설정에서 Apps Script 주소와 토큰을 먼저 넣어 주세요');
  let res: Response;
  try {
    res = await fetch(cfg.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...body, token: cfg.token, action }),
      redirect: 'follow',
    });
  } catch (e) {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    throw new ApiError(
      offline
        ? '서버에 연결하지 못했어요: 인터넷이 끊겨 있어요'
        : `서버에 연결하지 못했어요. 웹 앱 주소가 배포 화면의 주소와 정확히 같은지 먼저 확인해 주세요 (한 글자만 달라도 이렇게 떠요). 주소를 새 탭에서 열어 {"ok":true…}가 보이면 그 주소를 다시 붙여 넣으면 돼요. 그래도 안 되면 광고 차단·보안 프로그램이 script.google.com을 막는지 봐 주세요 (${(e as Error).message})`,
    );
  }
  const text = await res.text();
  let json: { ok?: boolean; error?: string };
  try {
    json = JSON.parse(text);
  } catch {
    throw new ApiError('응답을 읽지 못했어요. 웹앱 배포 주소(/exec)와 "모든 사용자" 접근 설정을 확인하세요');
  }
  if (!json.ok) throw new ApiError(json.error || '알 수 없는 오류');
  return json as T;
}

/* ---- 오프라인 대기열: 실패한 쓰기 요청을 모아 두었다가 다시 보낸다 ---- */

export type Queued = { action: string; body: Record<string, unknown>; at: string };

export function loadQueue(): Queued[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveQueue(q: Queued[]) {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
}

/** 쓰기 요청: 바로 보내 보고, 네트워크 문제면 대기열에 넣는다. 서버가 거절한 오류는 그대로 던진다 */
export async function write(cfg: Config, action: string, body: Record<string, unknown>): Promise<{ queued: boolean; result?: Record<string, unknown> }> {
  if (cfg.demo) return { queued: false, result: {} };
  try {
    const result = await call(cfg, action, body);
    return { queued: false, result };
  } catch (e) {
    // 정말 오프라인일 때만 미뤄 둔다. 브라우저가 막은 경우는 오류를 그대로 보여 준다
    if (e instanceof ApiError && e.message.includes('인터넷이 끊겨')) {
      saveQueue([...loadQueue(), { action, body, at: new Date().toISOString() }]);
      return { queued: true };
    }
    throw e;
  }
}

/** 대기열을 순서대로 보낸다. 네트워크가 또 끊기면 멈추고 남은 것은 다음에 */
export async function flushQueue(cfg: Config): Promise<{ sent: number; failed: string[] }> {
  const q = loadQueue();
  const failed: string[] = [];
  let sent = 0;
  while (q.length) {
    const item = q[0];
    try {
      await call(cfg, item.action, item.body);
      sent++;
    } catch (e) {
      if (e instanceof ApiError && e.message.startsWith('서버에 연결하지 못했어요')) break;
      failed.push(`${item.action}: ${(e as Error).message}`);
    }
    q.shift();
    saveQueue(q);
  }
  return { sent, failed };
}

export async function fetchAll(cfg: Config): Promise<AppData> {
  const res = await call<Partial<AppData>>(cfg, 'getData', {});
  return normalize(res);
}
