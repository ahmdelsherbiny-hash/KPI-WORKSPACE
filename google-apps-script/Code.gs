/**
 * KPI Studio — Google Apps Script Backend
 *
 * Attach this script to the Google Spreadsheet containing `Sheet1`
 * (uploaded/converted from Project_KPIs_Ranked (2).xlsx).
 *
 * Tabs used:
 *  - Sheet1           (Read-only master catalog: A=Data, C:F=Current KPIs, H:N=Suggested KPIs)
 *  - Sessions         (Auto-created: stores cross-device session states)
 *  - Session_Tracking (Auto-created: logs user, active/idle durations, status)
 */

var SHEET_MASTER = 'Sheet1';
var SHEET_SESSIONS = 'Sessions';
var SHEET_TRACKING = 'Session_Tracking';

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'bootstrap';
  try {
    if (action === 'bootstrap') {
      return jsonResponse({
        ok: true,
        catalog: readMasterCatalog(),
        sessions: readSessions(),
      });
    }
    if (action === 'sessions') {
      return jsonResponse({
        ok: true,
        sessions: readSessions(),
      });
    }
    if (action === 'ping') {
      return jsonResponse({ ok: true, time: new Date().toISOString() });
    }
    return jsonResponse({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var body = JSON.parse(raw);
    var action = body.action || '';

    if (action === 'saveSession') {
      var saved = upsertSession(body.session);
      return jsonResponse({ ok: true, session: saved });
    }
    if (action === 'seedSheet1') {
      var count = seedSheet1IfEmpty(body.catalog);
      return jsonResponse({ ok: true, seededRows: count });
    }
    if (action === 'trackHeartbeat') {
      var tracked = upsertTracking(body.tracking);
      return jsonResponse({ ok: true, tracking: tracked });
    }
    return jsonResponse({ ok: false, error: 'Unknown POST action: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function cleanStr(val) {
  if (val === null || val === undefined) return '';
  return String(val).replace(/[ \t]+/g, ' ').trim();
}

function readMasterCatalog() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ws = ss.getSheetByName(SHEET_MASTER);
  if (!ws) {
    return { dataItems: [], currentKpis: [], suggestedKpis: [] };
  }

  var lastRow = Math.min(ws.getLastRow(), 250);
  if (lastRow < 2) {
    return { dataItems: [], currentKpis: [], suggestedKpis: [] };
  }

  var values = ws.getRange(1, 1, lastRow, 14).getValues();
  var dataItems = [];
  var currentKpis = [];
  var suggestedKpis = [];

  for (var r = 1; r < values.length; r++) {
    var rowNum = r + 1;
    var row = values[r];

    // Col A (index 0): DATA items (rows 2..124+)
    var dataText = cleanStr(row[0]);
    if (dataText) {
      dataItems.push({
        id: 'data-' + rowNum,
        row: rowNum,
        text: dataText,
        isNewP2: false,
      });
    }

    // Col C..F (indexes 2..5): Current KPIs
    var curName = cleanStr(row[2]);
    if (curName) {
      var curType = cleanStr(row[4]).toLowerCase() || 'card';
      currentKpis.push({
        id: 'cur-' + rowNum,
        row: rowNum,
        source: 'current',
        name: curName,
        formula: cleanStr(row[3]),
        required: cleanStr(row[3]),
        type: curType,
        category: cleanStr(row[5]),
        subCategory: 'Current KPIs',
        groupRank: rowNum - 1,
      });
    }

    // Col H..N (indexes 7..13): Suggested KPIs (Eng. Zain, P1, P2)
    var sugName = cleanStr(row[7]);
    var sugCat = cleanStr(row[8]);
    var sugPrio = cleanStr(row[11]);
    var sugType = cleanStr(row[12]).toLowerCase();
    if (sugName && (sugCat || sugType)) {
      var subCat = sugPrio ? sugPrio : 'Eng. Zain';
      var rankVal = row[13];
      suggestedKpis.push({
        id: 'sug-' + rowNum,
        row: rowNum,
        source: 'suggested',
        name: sugName,
        category: sugCat,
        required: cleanStr(row[9]),
        formula: cleanStr(row[10]),
        subCategory: subCat,
        type: sugType || 'card',
        groupRank: (rankVal !== '' && rankVal !== null && !isNaN(Number(rankVal))) ? Number(rankVal) : null,
      });
    }
  }

  return {
    dataItems: dataItems,
    currentKpis: currentKpis,
    suggestedKpis: suggestedKpis,
  };
}

function ensureSessionsSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ws = ss.getSheetByName(SHEET_SESSIONS);
  if (!ws) {
    ws = ss.insertSheet(SHEET_SESSIONS);
    ws.appendRow([
      'sessionId',
      'sessionName',
      'createdBy',
      'lastModifiedBy',
      'createdAt',
      'updatedAt',
      'stateJson',
    ]);
    ws.setFrozenRows(1);
    ws.getRange(1, 1, 1, 7).setFontWeight('bold').setBackground('#F1F5F9');
  }
  return ws;
}

function ensureTrackingSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ws = ss.getSheetByName(SHEET_TRACKING);
  if (!ws) {
    ws = ss.insertSheet(SHEET_TRACKING);
    ws.appendRow([
      'trackingId',
      'sessionId',
      'sessionName',
      'userName',
      'startedAt',
      'lastHeartbeatAt',
      'endedAt',
      'activeSeconds',
      'idleSeconds',
      'totalSeconds',
      'status',
      'deviceInfo',
    ]);
    ws.setFrozenRows(1);
    ws.getRange(1, 1, 1, 12).setFontWeight('bold').setBackground('#F1F5F9');
  }
  return ws;
}

function readSessions() {
  var ws = ensureSessionsSheet();
  var lastRow = ws.getLastRow();
  if (lastRow < 2) return [];

  var values = ws.getRange(2, 1, lastRow - 1, 7).getValues();
  var sessions = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var id = cleanStr(row[0]);
    if (!id) continue;
    var parsedState = {};
    try {
      parsedState = row[6] ? JSON.parse(String(row[6])) : {};
    } catch (e) {
      parsedState = {};
    }
    sessions.push({
      sessionId: id,
      sessionName: cleanStr(row[1]),
      createdBy: cleanStr(row[2]),
      lastModifiedBy: cleanStr(row[3]),
      createdAt: String(row[4] || ''),
      updatedAt: String(row[5] || ''),
      state: parsedState,
    });
  }

  sessions.sort(function (a, b) {
    return String(b.updatedAt).localeCompare(String(a.updatedAt));
  });
  return sessions;
}

function upsertSession(session) {
  if (!session || !session.sessionId) {
    throw new Error('Missing sessionId');
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ws = ensureSessionsSheet();
    var lastRow = ws.getLastRow();
    var rowIndex = -1;

    if (lastRow >= 2) {
      var ids = ws.getRange(2, 1, lastRow - 1, 1).getValues();
      for (var i = 0; i < ids.length; i++) {
        if (cleanStr(ids[i][0]) === session.sessionId) {
          rowIndex = i + 2;
          break;
        }
      }
    }

    var rowValues = [
      session.sessionId,
      session.sessionName || 'Untitled Session',
      session.createdBy || 'Unknown',
      session.lastModifiedBy || session.createdBy || 'Unknown',
      session.createdAt || new Date().toISOString(),
      session.updatedAt || new Date().toISOString(),
      JSON.stringify(session.state || {}),
    ];

    if (rowIndex === -1) {
      ws.appendRow(rowValues);
    } else {
      ws.getRange(rowIndex, 1, 1, 7).setValues([rowValues]);
    }
    return session;
  } finally {
    lock.releaseLock();
  }
}

function upsertTracking(tracking) {
  if (!tracking || !tracking.trackingId) {
    throw new Error('Missing trackingId');
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ws = ensureTrackingSheet();
    var lastRow = ws.getLastRow();
    var rowIndex = -1;

    if (lastRow >= 2) {
      var ids = ws.getRange(2, 1, lastRow - 1, 1).getValues();
      for (var i = 0; i < ids.length; i++) {
        if (cleanStr(ids[i][0]) === tracking.trackingId) {
          rowIndex = i + 2;
          break;
        }
      }
    }

    var activeSec = Number(tracking.activeSeconds || 0);
    var idleSec = Number(tracking.idleSeconds || 0);
    var rowValues = [
      tracking.trackingId,
      tracking.sessionId || '',
      tracking.sessionName || '',
      tracking.userName || 'Unknown',
      tracking.startedAt || new Date().toISOString(),
      tracking.lastHeartbeatAt || new Date().toISOString(),
      tracking.endedAt || '',
      activeSec,
      idleSec,
      activeSec + idleSec,
      tracking.status || 'active',
      tracking.deviceInfo || '',
    ];

    if (rowIndex === -1) {
      ws.appendRow(rowValues);
    } else {
      ws.getRange(rowIndex, 1, 1, 12).setValues([rowValues]);
    }
    return tracking;
  } finally {
    lock.releaseLock();
  }
}

function seedSheet1IfEmpty(catalog) {
  if (!catalog) return 0;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ws = ss.getSheetByName(SHEET_MASTER);
  if (!ws) {
    ws = ss.insertSheet(SHEET_MASTER);
  }
  if (ws.getLastRow() >= 2) {
    return 0; // Already has data, never overwrite user's Sheet1
  }

  var dataItems = catalog.dataItems || [];
  var currentKpis = catalog.currentKpis || [];
  var suggestedKpis = catalog.suggestedKpis || [];

  var maxRow = 124;
  var i;
  for (i = 0; i < dataItems.length; i++) maxRow = Math.max(maxRow, dataItems[i].row || 0);
  for (i = 0; i < currentKpis.length; i++) maxRow = Math.max(maxRow, currentKpis[i].row || 0);
  for (i = 0; i < suggestedKpis.length; i++) maxRow = Math.max(maxRow, suggestedKpis[i].row || 0);

  var grid = [];
  for (var r = 0; r < maxRow; r++) {
    grid.push(['', '', '', '', '', '', '', '', '', '', '', '', '', '']);
  }
  grid[0] = [
    'DATA', '', 'KPI', 'inputs', 'type', 'Category', '',
    'Suggested KPI', 'Category', 'Required', 'طريقة الحساب والملاحظات',
    'Priority', 'type', 'Group Rank',
  ];

  for (i = 0; i < dataItems.length; i++) {
    var d = dataItems[i];
    if (d.row >= 2) grid[d.row - 1][0] = d.text || '';
  }
  for (i = 0; i < currentKpis.length; i++) {
    var c = currentKpis[i];
    if (c.row >= 2) {
      grid[c.row - 1][2] = c.name || '';
      grid[c.row - 1][3] = c.formula || '';
      grid[c.row - 1][4] = c.type || '';
      grid[c.row - 1][5] = c.category || '';
    }
  }
  for (i = 0; i < suggestedKpis.length; i++) {
    var s = suggestedKpis[i];
    if (s.row >= 2) {
      grid[s.row - 1][7] = s.name || '';
      grid[s.row - 1][8] = s.category || '';
      grid[s.row - 1][9] = s.required || '';
      grid[s.row - 1][10] = s.formula || '';
      grid[s.row - 1][11] = s.subCategory === 'Eng. Zain' ? '' : (s.subCategory || '');
      grid[s.row - 1][12] = s.type || '';
      grid[s.row - 1][13] = s.groupRank !== null && s.groupRank !== undefined ? s.groupRank : '';
    }
  }

  ws.getRange(1, 1, maxRow, 14).setValues(grid);
  ws.setFrozenRows(1);
  return maxRow;
}
