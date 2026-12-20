import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ReactNode } from 'react';

/* 다크 모드용 차트 색 (dataviz 기본 팔레트의 다크 단계) */
export const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05'];
const GRID = '#303030';
const AXIS = '#474747';
const TICK = { fill: '#9c9c9c', fontSize: 11 };
// 순차(크기) 색: 파랑 한 가지 밝기 단계
const SEQ = ['#0e3d7e', '#0f4a96', '#1757ac', '#1b64be', '#2370cd', '#257de0', '#338ced', '#519ced', '#6aabf1', '#84b9f3'];

type Row = Record<string, string | number>;

function TipBox({ title, lines }: { title: string; lines: { color?: string; name: string; value: string }[] }) {
  return (
    <div className="viz-tooltip">
      <div className="t">{title}</div>
      {lines.map((l) => (
        <div key={l.name}>
          {l.color && <span className="swatch" style={{ background: l.color }} />}
          {l.name} <b>{l.value}</b>
        </div>
      ))}
    </div>
  );
}

/** 표로 보기 (색만으로 읽지 않아도 되도록) */
export function TableView({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="table-view">
      <summary>표로 보기</summary>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>{head.map((h, i) => <th key={h} className={i ? 'num' : ''}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>{r.map((c, j) => <td key={j} className={j ? 'num' : ''}>{c}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** 한 계열 세로 막대 (월별 지출, 시간대별 사용 등) */
export function SingleBars({ data, x, y, fmt, tickFmt, highlight, refLine, tall }: {
  data: Row[]; x: string; y: string; fmt: (n: number) => string; tickFmt?: (n: number) => string;
  highlight?: string; refLine?: { value: number; label: string }; tall?: boolean;
}) {
  return (
    <div className={`chart-box${tall ? ' tall' : ''}`}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey={x} tick={TICK} tickLine={false} axisLine={{ stroke: AXIS }} interval="preserveStartEnd" minTickGap={8} />
          <YAxis tick={TICK} tickLine={false} axisLine={false} width={48} tickFormatter={tickFmt ?? ((n: number) => fmt(n))} />
          <Tooltip
            cursor={{ fill: 'rgba(255,255,255,0.06)' }}
            content={({ active, payload, label }) =>
              active && payload?.length ? <TipBox title={String(label)} lines={[{ name: '', value: fmt(Number(payload[0].value)) }]} /> : null
            }
          />
          {refLine && <ReferenceLine y={refLine.value} stroke="#efefef" strokeDasharray="4 4" />}
          <Bar
            dataKey={y}
            radius={[4, 4, 0, 0]}
            maxBarSize={36}
            shape={(props: unknown) => {
              const p = props as { x: number; y: number; width: number; height: number; payload: Row };
              const dim = highlight && p.payload[x] !== highlight;
              const h = Math.max(0, p.height);
              const r = Math.min(4, h, p.width / 2);
              return (
                <path
                  d={`M${p.x},${p.y + h} L${p.x},${p.y + r} Q${p.x},${p.y} ${p.x + r},${p.y} L${p.x + p.width - r},${p.y} Q${p.x + p.width},${p.y} ${p.x + p.width},${p.y + r} L${p.x + p.width},${p.y + h} Z`}
                  fill={SERIES[0]}
                  opacity={dim ? 0.45 : 1}
                />
              );
            }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** 누적 세로 막대 (날짜별 그룹 사용 시간). 계열 4개 이하 → 범례 + 표 */
export function StackedBars({ data, x, keys, fmt, tickFmt, refLine }: {
  data: Row[]; x: string; keys: string[]; fmt: (n: number) => string; tickFmt?: (n: number) => string;
  refLine?: { value: number; label: string };
}) {
  return (
    <>
      <div className="legend" aria-hidden="true">
        {keys.map((k, i) => (
          <span key={k}><span className="swatch" style={{ background: SERIES[i] }} />{k}</span>
        ))}
      </div>
      <div className="chart-box tall">
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap={3}>
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey={x} tick={TICK} tickLine={false} axisLine={{ stroke: AXIS }} interval="preserveStartEnd" minTickGap={6} />
            <YAxis tick={TICK} tickLine={false} axisLine={false} width={48} tickFormatter={tickFmt ?? ((n: number) => fmt(n))} />
            <Tooltip
              cursor={{ fill: 'rgba(255,255,255,0.06)' }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const total = payload.reduce((a, p) => a + Number(p.value || 0), 0);
                return (
                  <TipBox
                    title={`${label} · 합계 ${fmt(total)}`}
                    lines={[...payload].reverse().map((p) => ({ color: String(p.color), name: String(p.name), value: fmt(Number(p.value || 0)) }))}
                  />
                );
              }}
            />
            {refLine && <ReferenceLine y={refLine.value} stroke="#efefef" strokeDasharray="4 4" label={{ value: refLine.label, fill: '#9c9c9c', fontSize: 11, position: 'insideTopRight' }} />}
            {keys.map((k, i) => (
              <Bar key={k} dataKey={k} stackId="a" fill={SERIES[i]} stroke="#191919" strokeWidth={1}
                radius={i === keys.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]} maxBarSize={36} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

/** 순위 가로 막대 (카테고리별 지출, 앱별 사용) — HTML로 그려서 긴 한글 이름도 잘 보이게 */
export function RankBars({ items, fmt, extra, onClick, max: maxItems = 8 }: {
  items: { name: string; value: number; color?: string; note?: ReactNode }[];
  fmt: (n: number) => string; extra?: (name: string) => ReactNode; onClick?: (name: string) => void; max?: number;
}) {
  const shown = items.slice(0, maxItems);
  const rest = items.slice(maxItems);
  const list = rest.length ? [...shown, { name: `기타 ${rest.length}개`, value: rest.reduce((a, b) => a + b.value, 0) }] : shown;
  const top = Math.max(1, ...list.map((i) => i.value));
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {list.map((it) => (
        <div
          key={it.name}
          title={`${it.name}: ${fmt(it.value)}`}
          onClick={onClick ? () => onClick(it.name) : undefined}
          style={{ cursor: onClick ? 'pointer' : undefined }}
        >
          <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 13.5, marginBottom: 4 }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, flex: 1 }}>{it.name}</span>
            {extra?.(it.name)}
            <b style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{fmt(it.value)}</b>
          </div>
          <div style={{ height: 8, background: 'var(--surface-3)', borderRadius: 4 }}>
            <div style={{ width: `${(it.value / top) * 100}%`, height: '100%', borderRadius: 4, background: ('color' in it && it.color) || SERIES[0] }} />
          </div>
          {'note' in it && it.note ? <div style={{ fontSize: 12, marginTop: 3 }}>{it.note}</div> : null}
        </div>
      ))}
    </div>
  );
}

/** 요일×시간 히트맵 (순차 파랑) */
export function Heatmap({ grid, rowLabels, fmt }: { grid: number[][]; rowLabels: string[]; fmt: (n: number) => string }) {
  const max = Math.max(1, ...grid.flat());
  return (
    <div>
      <div className="heat" role="img" aria-label="요일과 시간대별 지출 히트맵">
        <span />
        {Array.from({ length: 24 }, (_, h) => <span key={h} className="hl">{h % 6 === 0 ? h : ''}</span>)}
        {grid.map((row, r) => (
          <FragmentRow key={r} label={rowLabels[r]} row={row} max={max} fmt={fmt} />
        ))}
      </div>
      <div className="row sub" style={{ marginTop: 8, gap: 6 }}>
        적음
        {SEQ.filter((_, i) => i % 2 === 1).map((c) => <span key={c} className="swatch" style={{ background: c, margin: 0 }} />)}
        많음
      </div>
    </div>
  );
}

function FragmentRow({ label, row, max, fmt }: { label: string; row: number[]; max: number; fmt: (n: number) => string }) {
  return (
    <>
      <span style={{ alignSelf: 'center' }}>{label}</span>
      {row.map((v, h) => {
        // 다크 화면: 0에 가까울수록 바탕색 쪽(어두움), 많을수록 밝은 파랑
        const idx = v <= 0 ? -1 : Math.min(SEQ.length - 1, Math.floor(Math.sqrt(v / max) * SEQ.length));
        return (
          <span
            key={h}
            className="cell"
            title={`${label}요일 ${h}시: ${fmt(v)}`}
            style={{ background: idx < 0 ? 'var(--surface-2)' : SEQ[idx] }}
          />
        );
      })}
    </>
  );
}
