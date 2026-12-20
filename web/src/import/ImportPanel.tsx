import { useMemo, useRef, useState } from 'react';
import { useStore, type ImportRow } from '../lib/store';
import type { ColumnMapping } from '../lib/types';
import { won } from '../lib/dates';
import { findHeaderRow, findPreset, gridToRows, guessMapping, readFileToGrid, signatureOf, type Grid } from './parse';

const FIELDS: { key: keyof ColumnMapping; label: string; required: boolean }[] = [
  { key: 'date', label: '날짜(일시)', required: true },
  { key: 'time', label: '시간 (따로 있으면)', required: false },
  { key: 'merchant', label: '가맹점', required: true },
  { key: 'amount', label: '금액 (원화)', required: true },
  { key: 'status', label: '승인/취소 구분', required: false },
  { key: 'card', label: '카드', required: false },
];

export default function ImportPanel({ onClose }: { onClose: () => void }) {
  const { data, importTransactions, saveSettings, showToast } = useStore();
  const [fileName, setFileName] = useState('');
  const [grid, setGrid] = useState<Grid | null>(null);
  const [headerRow, setHeaderRow] = useState(0);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [cardName, setCardName] = useState('');
  const [presetName, setPresetName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const header = grid ? grid[headerRow] ?? [] : [];
  const result = useMemo(() => (grid && mapping ? gridToRows(grid, headerRow, mapping, cardName) : null), [grid, headerRow, mapping, cardName]);
  const missing = mapping ? FIELDS.filter((f) => f.required && mapping[f.key] < 0) : [];

  async function onFile(file: File) {
    setError('');
    setBusy(true);
    try {
      const g = await readFileToGrid(file);
      if (g.length < 2) throw new Error('표에서 내역을 찾지 못했어요');
      const h = findHeaderRow(g);
      const preset = findPreset(g[h], data.settings.importPresets);
      setGrid(g);
      setHeaderRow(h);
      setMapping(preset ? preset.mapping : guessMapping(g[h]));
      setPresetName(preset?.name ?? file.name.replace(/\.[^.]+$/, '').slice(0, 20));
      setCardName(preset?.name ?? '');
      setFileName(file.name);
      if (preset) showToast(`"${preset.name}" 형식으로 알아봤어요`);
    } catch (e) {
      setError(`파일을 읽지 못했어요: ${(e as Error).message}. 비밀번호가 걸린 파일이면 풀고 다시 저장해 주세요.`);
    } finally {
      setBusy(false);
    }
  }

  async function onImport() {
    if (!result || !mapping || missing.length) return;
    setBusy(true);
    setError('');
    try {
      const rows: ImportRow[] = result.rows.map((r) => ({ date: r.date, merchant: r.merchant, amount: r.amount, card: r.card, seq: r.seq }));
      // 이 파일 형식(헤더)을 기억해 두면 다음부터 자동으로 매핑된다
      const sig = signatureOf(header);
      const others = data.settings.importPresets.filter((p) => p.signature !== sig);
      await saveSettings({ importPresets: [...others, { name: presetName || '내 카드', signature: sig, mapping }] });
      const msg = await importTransactions(rows, fileName);
      showToast(msg);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const total = result ? result.rows.reduce((a, r) => a + r.amount, 0) : 0;
  const cancelled = result ? result.rows.filter((r) => r.cancelled || r.amount < 0).length : 0;

  return (
    <section className="card" style={{ marginBottom: 12 }}>
      <div className="row" style={{ marginBottom: 10 }}>
        <h2 style={{ margin: 0 }}>카드·은행 내역 가져오기</h2>
        <span className="spacer" />
        <button className="btn small" onClick={onClose}>닫기</button>
      </div>

      {!grid && (
        <>
          <div
            className={`dropzone${drag ? ' drag' : ''}`}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) void onFile(f); }}
          >
            {busy ? '읽는 중…' : <>엑셀(xlsx·xls)이나 CSV 파일을 끌어다 놓거나 <b style={{ color: 'var(--text-primary)' }}>눌러서 고르세요</b></>}
          </div>
          <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv,.htm,.html" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ''; }} />
          <p className="sub" style={{ marginBottom: 0 }}>파일은 이 기기 안에서만 읽어요. 날짜·가맹점·금액·카드 이름만 내 구글 시트로 보내요 (카드번호 열은 보내지 않아요).</p>
        </>
      )}

      {error && <div className="notice error" style={{ marginTop: 10 }}>{error}</div>}

      {grid && mapping && (
        <>
          <p className="sub" style={{ marginTop: 0 }}>{fileName} · 머리글은 {headerRow + 1}번째 줄로 봤어요. 열이 틀렸으면 고쳐 주세요. 한 번 고치면 다음부터 기억해요.</p>
          <div className="grid three" style={{ marginBottom: 12 }}>
            <label className="field"><span>머리글 줄</span>
              <select value={headerRow} onChange={(e) => { const h = +e.target.value; setHeaderRow(h); setMapping(guessMapping(grid[h])); }}>
                {grid.slice(0, 30).map((r, i) => <option key={i} value={i}>{i + 1}번째 줄: {r.filter(Boolean).slice(0, 4).join(', ').slice(0, 40)}</option>)}
              </select>
            </label>
            {FIELDS.map((f) => (
              <label key={f.key} className="field"><span>{f.label}{f.required ? ' *' : ''}</span>
                <select value={mapping[f.key]} onChange={(e) => setMapping({ ...mapping, [f.key]: +e.target.value })}>
                  <option value={-1}>{f.required ? '— 골라 주세요 —' : '없음'}</option>
                  {header.map((h, i) => <option key={i} value={i}>{h || `(${i + 1}번째 열)`}</option>)}
                </select>
              </label>
            ))}
            <label className="field"><span>카드 이름 (카드 열이 없을 때)</span>
              <input type="text" value={cardName} onChange={(e) => setCardName(e.target.value)} placeholder="예: 신한 체크" />
            </label>
            <label className="field"><span>이 형식 이름</span>
              <input type="text" value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="예: 신한카드 내역" />
            </label>
          </div>

          {missing.length > 0 && <div className="notice warn" style={{ marginBottom: 10 }}>{missing.map((m) => m.label).join(', ')} 열을 골라 주세요.</div>}

          {result && missing.length === 0 && (
            <>
              <div className="row" style={{ marginBottom: 8 }}>
                <b>{result.rows.length}건</b>
                <span className="sub">합계 {won(total)}{cancelled ? ` · 취소/환불 ${cancelled}건 (음수로 반영)` : ''}{result.errors.length ? ` · 못 읽은 줄 ${result.errors.length}개` : ''}</span>
              </div>
              <div className="table-wrap" style={{ maxHeight: 260, overflowY: 'auto', marginBottom: 10 }}>
                <table>
                  <thead><tr><th>날짜</th><th>가맹점</th><th className="num">금액</th><th>카드</th></tr></thead>
                  <tbody>
                    {result.rows.slice(0, 50).map((r, i) => (
                      <tr key={i} className={r.amount < 0 ? 'neg' : ''}>
                        <td>{r.date}</td><td className="merchant">{r.merchant}</td><td className="num">{won(r.amount)}</td><td>{r.card}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {result.rows.length > 50 && <p className="sub">앞의 50건만 미리 보여 줘요.</p>}
              {result.errors.length > 0 && (
                <details className="table-view" style={{ marginBottom: 10 }}>
                  <summary>못 읽은 줄 {result.errors.length}개 보기</summary>
                  <ul className="sub">{result.errors.slice(0, 30).map((e) => <li key={e.line}>{e.line}번째 줄: {e.reason}</li>)}</ul>
                </details>
              )}
            </>
          )}

          <div className="row">
            <button className="btn primary" disabled={busy || !!missing.length || !result?.rows.length} onClick={() => void onImport()}>
              {busy ? '보내는 중…' : `${result?.rows.length ?? 0}건 가져오기`}
            </button>
            <button className="btn" onClick={() => { setGrid(null); setMapping(null); }}>다른 파일</button>
            <span className="sub">이미 있는 거래는 자동으로 건너뛰어요</span>
          </div>
        </>
      )}
    </section>
  );
}
