export type UsageEvent = { ts: string; app: string; event: 'open' | 'close' };

export type Tx = {
  id: string;
  date: string; // ISO 또는 'yyyy-MM-dd HH:mm'
  merchant: string;
  amount: number; // 결제 +, 취소·환불 -
  card: string;
  category: string;
  memo: string;
  source?: string;
};

export type Rule = { keyword: string; category: string };

export type AppGroup = 'SNS' | '게임' | '영상' | '기타';

export type ImportPreset = {
  name: string;
  signature: string; // 헤더 열 이름을 이어 붙인 값
  mapping: ColumnMapping;
};

export type ColumnMapping = {
  date: number;
  time: number; // -1이면 없음
  merchant: number;
  amount: number;
  status: number; // 승인/취소 상태 열, -1이면 없음
  card: number; // -1이면 없음
};

export type Settings = {
  monthlyBudget: number;
  appGroups: Record<string, AppGroup>;
  goals: Record<string, number>; // 앱별 하루 목표 분 (2단계)
  importPresets: ImportPreset[];
};

export type AppData = {
  usage: UsageEvent[];
  transactions: Tx[];
  rules: Rule[];
  settings: Settings;
};

export const DEFAULT_SETTINGS: Settings = {
  monthlyBudget: 500000,
  appGroups: {},
  goals: {},
  importPresets: [],
};

export const EMPTY_DATA: AppData = { usage: [], transactions: [], rules: [], settings: DEFAULT_SETTINGS };
