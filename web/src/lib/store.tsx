import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AppData, Rule, Settings, Tx } from './types';
import { EMPTY_DATA } from './types';
import { type Config, fetchAll, flushQueue, isConfigured, loadCache, loadConfig, loadQueue, saveCache, saveConfig, write } from './api';
import { makeDemoData } from './demo';

type Status = { kind: 'idle' | 'loading' | 'ok' | 'error'; message?: string; at?: string };

type Store = {
  cfg: Config;
  data: AppData;
  status: Status;
  pending: number;
  setConfig: (c: Config) => void;
  refresh: () => Promise<void>;
  importTransactions: (rows: ImportRow[], source: string) => Promise<string>;
  updateTransactions: (updates: { id: string; category?: string; memo?: string }[], newRules?: Rule[]) => Promise<void>;
  deleteTransactions: (ids: string[]) => Promise<void>;
  saveRules: (rules: (Rule & { remove?: boolean })[]) => Promise<void>;
  saveSettings: (patch: Partial<Settings>) => Promise<void>;
  toast: string | null;
  showToast: (m: string) => void;
};

export type ImportRow = Pick<Tx, 'date' | 'merchant' | 'amount' | 'card'> & { seq: number };

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [cfg, setCfg] = useState<Config>(loadConfig);
  const [data, setData] = useState<AppData>(() => (loadConfig().demo ? makeDemoData() : loadCache() ?? EMPTY_DATA));
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [pending, setPending] = useState(loadQueue().length);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((m: string) => {
    setToast(m);
    window.setTimeout(() => setToast((cur) => (cur === m ? null : cur)), 3500);
  }, []);

  const update = useCallback(
    (fn: (d: AppData) => AppData) => {
      setData((d) => {
        const next = fn(d);
        if (!cfg.demo) saveCache(next);
        return next;
      });
    },
    [cfg.demo],
  );

  const refresh = useCallback(async () => {
    if (cfg.demo) {
      setData(makeDemoData());
      setStatus({ kind: 'ok', message: '둘러보기(가짜 데이터)', at: new Date().toISOString() });
      return;
    }
    if (!isConfigured(cfg)) return;
    setStatus({ kind: 'loading' });
    try {
      const q = await flushQueue(cfg);
      setPending(loadQueue().length);
      if (q.failed.length) showToast(`대기 중이던 ${q.failed.length}건을 서버가 거절했어요`);
      const fresh = await fetchAll(cfg);
      setData(fresh);
      saveCache(fresh);
      setStatus({ kind: 'ok', at: new Date().toISOString() });
    } catch (e) {
      setStatus({ kind: 'error', message: (e as Error).message, at: new Date().toISOString() });
    }
  }, [cfg, showToast]);

  useEffect(() => {
    void refresh();
    const onOnline = () => void refresh();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [refresh]);

  const setConfig = useCallback((c: Config) => {
    saveConfig(c);
    setCfg(c);
    if (c.demo) setData(makeDemoData());
    else setData(loadCache() ?? EMPTY_DATA);
  }, []);

  const afterWrite = useCallback(
    (queued: boolean) => {
      setPending(loadQueue().length);
      if (queued) showToast('오프라인이라 저장을 미뤄 뒀어요. 연결되면 자동으로 보내요');
    },
    [showToast],
  );

  const importTransactions: Store['importTransactions'] = async (rows, source) => {
    if (cfg.demo) {
      const now = Date.now();
      update((d) => ({ ...d, transactions: [...d.transactions, ...rows.map((r, i) => ({ ...r, id: `local${now}_${i}`, category: '', memo: '', source }))] }));
      return `${rows.length}건을 추가했어요 (둘러보기 모드: 저장 안 됨)`;
    }
    // 한 번에 너무 크면 Apps Script 시간 제한에 걸리므로 500건씩
    let added = 0;
    let skipped = 0;
    let queued = false;
    for (let i = 0; i < rows.length; i += 500) {
      const r = await write(cfg, 'importTransactions', { rows: rows.slice(i, i + 500), source });
      queued ||= r.queued;
      added += Number(r.result?.added ?? 0);
      skipped += Number(r.result?.skipped ?? 0);
    }
    afterWrite(queued);
    if (queued) return '오프라인이라 연결되면 보낼게요';
    await refresh();
    return `${added}건 추가, ${skipped}건은 이미 있어서 건너뜀`;
  };

  const updateTransactions: Store['updateTransactions'] = async (updates, newRules) => {
    const byId = new Map(updates.map((u) => [u.id, u]));
    update((d) => ({
      ...d,
      transactions: d.transactions.map((t) => (byId.has(t.id) ? { ...t, ...byId.get(t.id) } : t)),
      rules: newRules?.length ? mergeRules(d.rules, newRules) : d.rules,
    }));
    const r = await write(cfg, 'updateTransactions', { updates });
    let queued = r.queued;
    if (newRules?.length) queued = (await write(cfg, 'saveRules', { rules: newRules })).queued || queued;
    afterWrite(queued);
  };

  const deleteTransactions: Store['deleteTransactions'] = async (ids) => {
    const set = new Set(ids);
    update((d) => ({ ...d, transactions: d.transactions.filter((t) => !set.has(t.id)) }));
    afterWrite((await write(cfg, 'deleteTransactions', { ids })).queued);
  };

  const saveRules: Store['saveRules'] = async (rules) => {
    update((d) => ({ ...d, rules: mergeRules(d.rules, rules) }));
    afterWrite((await write(cfg, 'saveRules', { rules })).queued);
  };

  const saveSettings: Store['saveSettings'] = async (patch) => {
    update((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
    afterWrite((await write(cfg, 'saveSettings', { settings: patch })).queued);
  };

  const value = useMemo<Store>(
    () => ({ cfg, data, status, pending, setConfig, refresh, importTransactions, updateTransactions, deleteTransactions, saveRules, saveSettings, toast, showToast }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cfg, data, status, pending, toast],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function mergeRules(cur: Rule[], incoming: (Rule & { remove?: boolean })[]): Rule[] {
  const m = new Map(cur.map((r) => [r.keyword, r]));
  for (const r of incoming) {
    if (r.remove) m.delete(r.keyword);
    else m.set(r.keyword, { keyword: r.keyword, category: r.category });
  }
  return [...m.values()];
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider 밖에서 useStore를 썼어요');
  return s;
}
