import { useMemo } from 'react';
import { useStore } from './store';
import { buildSessions, groupOf, minutesByDayApp, opensByDayApp } from './sessions';
import type { AppGroup } from './types';

export const GROUPS: AppGroup[] = ['SNS', '영상', '게임', '기타'];

/** 사용량 계산은 무거우니 데이터가 바뀔 때만 한 번 */
export function useUsageDerived() {
  const { data } = useStore();
  return useMemo(() => {
    const sessions = buildSessions(data.usage);
    const minutes = minutesByDayApp(sessions);
    const opens = opensByDayApp(data.usage);
    const apps = [...new Set(data.usage.map((e) => e.app))].sort();
    const group = (app: string) => groupOf(app, data.settings.appGroups);
    return { sessions, minutes, opens, apps, group };
  }, [data.usage, data.settings.appGroups]);
}

export function sumMap(m: Map<string, number> | undefined, filter?: (k: string) => boolean): number {
  if (!m) return 0;
  let s = 0;
  for (const [k, v] of m) if (!filter || filter(k)) s += v;
  return s;
}
