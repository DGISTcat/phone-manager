/**
 * 폰매니저 백엔드 (Google Apps Script)
 * - 데이터는 이 스크립트가 붙은 구글 시트(내 드라이브)에만 저장된다.
 * - 모든 요청은 POST(JSON 본문) + 비밀 토큰. 토큰은 setup() 실행 시 만들어져 로그에 찍힌다.
 *
 * 시트
 *   usage_events   : ts | app | event(open/close) | received_at
 *   transactions   : id | date | merchant | amount | card | category | memo | source | imported_at
 *   category_rules : keyword | category | updated_at
 *   settings       : key | value(JSON)
 */

var TZ = 'Asia/Seoul';
var SHEETS = {
  usage_events: ['ts', 'app', 'event', 'received_at'],
  transactions: ['id', 'date', 'merchant', 'amount', 'card', 'category', 'memo', 'source', 'imported_at'],
  category_rules: ['keyword', 'category', 'updated_at'],
  settings: ['key', 'value'],
};
var MISSING_CLOSE_MIN = 5;   // 닫힘 기록이 없으면 5분 쓴 것으로 본다
var MAX_SESSION_MIN = 180;   // 한 번에 3시간 넘는 세션은 3시간으로 자른다

/** 처음 한 번 편집기에서 실행: 시트 만들기 + 토큰 발급 */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEETS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.appendRow(SHEETS[name]);
      sh.setFrozenRows(1);
    }
  });
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('API_TOKEN');
  if (!token) {
    token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    props.setProperty('API_TOKEN', token);
  }
  Logger.log('API 토큰: ' + token);
}

/** 토큰이 새어 나갔을 때 편집기에서 실행 */
function rotateToken() {
  PropertiesService.getScriptProperties().deleteProperty('API_TOKEN');
  setup();
}

function doGet() {
  return json_({ ok: true, app: 'phone-manager', hint: 'POST로 호출하세요' });
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'JSON 형식이 아닙니다' });
  }
  var token = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
  if (!token || body.token !== token) return json_({ ok: false, error: '토큰이 맞지 않습니다' });

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var handlers = {
      ping: function () { return { now: new Date().toISOString() }; },
      logUsage: logUsage_,
      logUsageBatch: logUsageBatch_,
      todayStats: function (b) { return todayStats_(b.app); },
      importTransactions: importTransactions_,
      updateTransactions: updateTransactions_,
      deleteTransactions: deleteTransactions_,
      saveRules: saveRules_,
      saveSettings: saveSettings_,
      getData: getData_,
    };
    var fn = handlers[body.action];
    if (!fn) return json_({ ok: false, error: '모르는 action: ' + body.action });
    var result = fn(body) || {};
    result.ok = true;
    return json_(result);
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

/* ---------- 사용량 ---------- */

function normEvent_(ev) {
  var e = String(ev || '').toLowerCase().trim();
  if (e === 'open' || e === '열림' || e === 'opened') return 'open';
  if (e === 'close' || e === '닫힘' || e === 'closed') return 'close';
  throw new Error('event는 open 또는 close 여야 합니다');
}

function parseTs_(ts) {
  if (!ts) return new Date();
  var d = new Date(ts);
  return isNaN(d.getTime()) ? new Date() : d;
}

function logUsage_(b) {
  var app = String(b.app || '').trim();
  if (!app) throw new Error('app 이름이 비어 있습니다');
  var event = normEvent_(b.event);
  var ts = parseTs_(b.ts);
  sheet_('usage_events').appendRow([ts.toISOString(), app, event, new Date().toISOString()]);
  // 단축어가 알림에 바로 쓸 수 있도록 오늘 통계를 돌려준다 (2단계용)
  return todayStats_(app);
}

function logUsageBatch_(b) {
  var rows = (b.events || []).map(function (ev) {
    return [parseTs_(ev.ts).toISOString(), String(ev.app || '').trim(), normEvent_(ev.event), new Date().toISOString()];
  }).filter(function (r) { return r[1]; });
  if (rows.length) {
    var sh = sheet_('usage_events');
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, 4).setValues(rows);
  }
  return { added: rows.length };
}

/** 오늘(한국 시간) 이 앱을 연 횟수와 사용 분, 목표, 알림 문구 */
function todayStats_(app) {
  var today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  var start = new Date(today + 'T00:00:00+09:00').getTime();
  var end = start + 86400000;
  var events = readRows_('usage_events').filter(function (r) {
    if (r.app !== app) return false;
    var t = new Date(r.ts).getTime();
    return t >= start - MAX_SESSION_MIN * 60000 && t < end;
  });
  var opens = 0;
  events.forEach(function (r) {
    var t = new Date(r.ts).getTime();
    if (r.event === 'open' && t >= start) opens++;
  });
  var minutes = Math.round(sessionMinutesInRange_(events, start, Math.min(end, Date.now())));
  var settings = readSettings_();
  var goals = settings.goals || {};
  var groups = settings.appGroups || {};
  var limit = goals[app] || null;
  var label = app + ' 오늘 ' + opens + '번째, ' + minutes + '분';
  if (limit) label += ' (목표 ' + limit + '분' + (minutes > limit ? ', ' + (minutes - limit) + '분 초과' : '') + ')';
  return { app: app, opens: opens, minutes: minutes, goal: limit, group: groups[app] || null, overGoal: !!(limit && minutes > limit), message: label };
}

function sessionMinutesInRange_(events, start, end) {
  var sorted = events.slice().sort(function (a, b) { return new Date(a.ts) - new Date(b.ts); });
  var total = 0;
  var openAt = null;
  function add(s, e) {
    var cap = s + MAX_SESSION_MIN * 60000;
    e = Math.min(e, cap);
    var a = Math.max(s, start), z = Math.min(e, end);
    if (z > a) total += (z - a) / 60000;
  }
  sorted.forEach(function (r) {
    var t = new Date(r.ts).getTime();
    if (r.event === 'open') {
      if (openAt !== null) add(openAt, Math.min(t, openAt + MISSING_CLOSE_MIN * 60000));
      openAt = t;
    } else if (openAt !== null) {
      add(openAt, t);
      openAt = null;
    }
  });
  if (openAt !== null) add(openAt, Math.min(Date.now(), openAt + MISSING_CLOSE_MIN * 60000));
  return total;
}

/* ---------- 가계부 ---------- */

function txId_(r) {
  var key = [r.date, String(r.merchant || '').trim(), Number(r.amount), String(r.card || '').trim(), r.seq || 0].join('|');
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, key, Utilities.Charset.UTF_8);
  return 't_' + bytes.slice(0, 12).map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function importTransactions_(b) {
  var sh = sheet_('transactions');
  var existing = {};
  readRows_('transactions').forEach(function (r) { existing[r.id] = true; });
  var now = new Date().toISOString();
  var rows = [];
  var skipped = 0;
  (b.rows || []).forEach(function (r) {
    if (!r.date || r.amount === '' || r.amount === null || isNaN(Number(r.amount))) { skipped++; return; }
    var id = r.id || txId_(r);
    if (existing[id]) { skipped++; return; }
    existing[id] = true;
    rows.push([id, String(r.date), safe_(r.merchant), Number(r.amount), safe_(r.card),
      safe_(r.category), safe_(r.memo), safe_(b.source || r.source), now]);
  });
  if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
  return { added: rows.length, skipped: skipped };
}

function updateTransactions_(b) {
  var sh = sheet_('transactions');
  var values = sh.getDataRange().getValues();
  var head = values[0];
  var idCol = head.indexOf('id'), catCol = head.indexOf('category'), memoCol = head.indexOf('memo');
  var byId = {};
  (b.updates || []).forEach(function (u) { byId[u.id] = u; });
  var changed = 0;
  for (var i = 1; i < values.length; i++) {
    var u = byId[values[i][idCol]];
    if (!u) continue;
    if (u.category !== undefined) sh.getRange(i + 1, catCol + 1).setValue(u.category);
    if (u.memo !== undefined) sh.getRange(i + 1, memoCol + 1).setValue(u.memo);
    changed++;
  }
  return { changed: changed };
}

function deleteTransactions_(b) {
  var ids = {};
  (b.ids || []).forEach(function (id) { ids[id] = true; });
  var sh = sheet_('transactions');
  var values = sh.getDataRange().getValues();
  var deleted = 0;
  for (var i = values.length - 1; i >= 1; i--) {
    if (ids[values[i][0]]) { sh.deleteRow(i + 1); deleted++; }
  }
  return { deleted: deleted };
}

function saveRules_(b) {
  var sh = sheet_('category_rules');
  var map = {};
  readRows_('category_rules').forEach(function (r) { map[r.keyword] = r; });
  var now = new Date().toISOString();
  (b.rules || []).forEach(function (r) {
    var k = String(r.keyword || '').trim();
    if (!k) return;
    if (r.remove) delete map[k];
    else map[k] = { keyword: k, category: String(r.category || ''), updated_at: now };
  });
  var rows = Object.keys(map).map(function (k) { return [map[k].keyword, map[k].category, map[k].updated_at]; });
  sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 3).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, 3).setValues(rows);
  return { count: rows.length };
}

/* ---------- 설정 ---------- */

function readSettings_() {
  var out = {};
  readRows_('settings').forEach(function (r) {
    try { out[r.key] = JSON.parse(r.value); } catch (e) { out[r.key] = r.value; }
  });
  return out;
}

function saveSettings_(b) {
  var sh = sheet_('settings');
  var current = readSettings_();
  var incoming = b.settings || {};
  Object.keys(incoming).forEach(function (k) { current[k] = incoming[k]; });
  var rows = Object.keys(current).map(function (k) { return [k, JSON.stringify(current[k])]; });
  sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 2).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, 2).setValues(rows);
  return { settings: current };
}

/* ---------- 조회 ---------- */

function getData_(b) {
  var from = b.from ? new Date(b.from).getTime() : 0;
  var inRange = function (ts) { var t = new Date(ts).getTime(); return isNaN(t) || t >= from; };
  return {
    usage: readRows_('usage_events').filter(function (r) { return inRange(r.ts); })
      .map(function (r) { return { ts: r.ts, app: r.app, event: r.event }; }),
    transactions: readRows_('transactions').filter(function (r) { return inRange(r.date); }),
    rules: readRows_('category_rules'),
    settings: readSettings_(),
  };
}

/* ---------- 공통 ---------- */

function sheet_(name) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('시트 "' + name + '"가 없습니다. setup()을 먼저 실행하세요');
  return sh;
}

function readRows_(name) {
  var values = sheet_(name).getDataRange().getValues();
  if (values.length < 2) return [];
  var head = values[0];
  return values.slice(1).map(function (row) {
    var o = {};
    head.forEach(function (h, i) {
      var v = row[i];
      o[h] = v instanceof Date ? Utilities.formatDate(v, TZ, "yyyy-MM-dd'T'HH:mm:ssXXX") : v;
    });
    return o;
  });
}

/** 시트가 수식으로 해석하지 않도록 */
function safe_(v) {
  var s = String(v === undefined || v === null ? '' : v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
